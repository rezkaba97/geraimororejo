import { onAuthStateChanged, User } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { CartDrawer } from './components/CartDrawer';
import { CatalogView } from './components/CatalogView';
import { CoverScreen } from './components/CoverScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth } from './lib/firebase';
import {
  checkoutAndDecrementStock,
  subscribeProducts,
  subscribeStoreSettings,
} from './services/storeService';
import { CartItem, Product, StoreSettings } from './types';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  getOperationalStatusWIB,
  resolveDefaultCatalogCategory,
  resolveDefaultCatalogSort,
  resolveOrderedCategories,
  resolveSubsidyCategoryName,
} from './utils/storeHelpers';

const CART_STORAGE_KEY = 'kdkmp_mororejo_cart_v1';

function loadInitialCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartItem =>
        item &&
        typeof item.productId === 'string' &&
        typeof item.quantity === 'number' &&
        item.quantity > 0
    );
  } catch {
    return [];
  }
}

function MinimarketApp() {
  const [view, setView] = useState<'cover' | 'catalog' | 'admin'>('cover');
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>({
    deliveryEnabled: false,
    customCategories: [],
  });
  const [cart, setCart] = useState<CartItem[]>(loadInitialCart);
  const [operationalStatus, setOperationalStatus] = useState(() =>
    getOperationalStatusWIB()
  );

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setOperationalStatus(getOperationalStatusWIB());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const unsubProducts = subscribeProducts(
      (list) => {
        setProducts(list);
        setIsLoadingProducts(false);
      },
      (err) => {
        console.error(err);
        setIsLoadingProducts(false);
      }
    );

    const unsubSettings = subscribeStoreSettings(
      (settings) => {
        setStoreSettings(settings);
      },
      (err) => {
        console.error(err);
      }
    );

    return () => {
      unsubProducts();
      unsubSettings();
    };
  }, []);

  // Keep cart synced with localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  const orderedCategories = resolveOrderedCategories(storeSettings);
  const subsidyCategoryName = resolveSubsidyCategoryName(storeSettings);
  const defaultCatalogCategory = resolveDefaultCatalogCategory(
    storeSettings,
    orderedCategories
  );
  const defaultCatalogSort = resolveDefaultCatalogSort(storeSettings);

  // Reconcile cart items when shared stock or product definitions change in real-time
  useEffect(() => {
    if (isLoadingProducts) return;
    const productMap = new Map(products.map((p) => [p.id, p]));
    setCart((prev) => {
      let changed = false;
      const next: CartItem[] = [];
      for (const item of prev) {
        const prod = productMap.get(item.productId);
        if (!prod || prod.stock <= 0) {
          changed = true;
          continue;
        }
        const maxQty =
          subsidyCategoryName && prod.category === subsidyCategoryName
            ? Math.min(1, prod.stock)
            : prod.stock;
        const clamped = Math.min(item.quantity, maxQty);
        if (clamped !== item.quantity) {
          changed = true;
        }
        if (clamped > 0) {
          next.push({ productId: item.productId, quantity: clamped });
        }
      }
      return changed ? next : prev;
    });
  }, [products, isLoadingProducts, subsidyCategoryName]);

  const handleAddToCart = (product: Product) => {
    if (product.stock <= 0) return;
    const maxQty =
      subsidyCategoryName && product.category === subsidyCategoryName
        ? Math.min(1, product.stock)
        : product.stock;

    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        const nextQty = Math.min(maxQty, existing.quantity + 1);
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: nextQty } : i
        );
      }
      return [...prev, { productId: product.id, quantity: 1 }];
    });
  };

  const handleUpdateCartQuantity = (product: Product, delta: number) => {
    const maxQty =
      subsidyCategoryName && product.category === subsidyCategoryName
        ? Math.min(1, product.stock)
        : product.stock;

    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (!existing) return prev;
      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((i) => i.productId !== product.id);
      }
      const clamped = Math.min(maxQty, nextQty);
      return prev.map((i) =>
        i.productId === product.id ? { ...i, quantity: clamped } : i
      );
    });
  };

  const handleRemoveCartItem = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  };

  const handleCheckout = async (payload: {
    buyerName: string;
    deliveryMethod: 'pickup' | 'delivery';
    address: string;
  }): Promise<{ waUrl: string; message: string }> => {
    const productMap = new Map(products.map((p) => [p.id, p]));
    const orderLines = cart
      .map((item) => {
        const prod = productMap.get(item.productId);
        return prod ? { product: prod, quantity: item.quantity } : null;
      })
      .filter((x): x is { product: Product; quantity: number } => x !== null);

    if (orderLines.length === 0) {
      throw new Error('Keranjang belanja kosong atau barang tidak ditemukan.');
    }

    await checkoutAndDecrementStock({
      cartItems: cart,
      buyerName: payload.buyerName,
      deliveryMethod: payload.deliveryMethod,
      address: payload.address,
      subsidyCategoryName,
    });

    const totalAmount = orderLines.reduce(
      (sum, line) => sum + line.product.price * line.quantity,
      0
    );

    const message = buildWhatsAppOrderMessage({
      buyerName: payload.buyerName,
      deliveryMethod: payload.deliveryMethod,
      address: payload.address,
      items: orderLines,
      totalAmount,
    });

    const waUrl = buildWhatsAppUrl(message);
    setCart([]);

    return { waUrl, message };
  };

  if (view === 'cover') {
    return (
      <CoverScreen
        operationalStatus={operationalStatus}
        onEnterCatalog={() => setView('catalog')}
        onOpenAdmin={() => setView('admin')}
      />
    );
  }

  if (view === 'admin') {
    return (
      <AdminPanel
        products={products}
        settings={storeSettings}
        operationalStatus={operationalStatus}
        authUser={authUser}
        authReady={authReady}
        onBackToCatalog={() => setView('catalog')}
      />
    );
  }

  return (
    <>
      <CatalogView
        products={products}
        orderedCategories={orderedCategories}
        defaultCategory={defaultCatalogCategory}
        defaultSort={defaultCatalogSort}
        subsidyCategoryName={subsidyCategoryName}
        cart={cart}
        isLoading={isLoadingProducts}
        operationalStatus={operationalStatus}
        onAddToCart={handleAddToCart}
        onUpdateCartQuantity={handleUpdateCartQuantity}
        onOpenAdmin={() => setView('admin')}
        onOpenCover={() => setView('cover')}
      />

      <CartDrawer
        cart={cart}
        products={products}
        deliveryEnabled={storeSettings.deliveryEnabled}
        subsidyCategoryName={subsidyCategoryName}
        operationalStatus={operationalStatus}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onCheckout={handleCheckout}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MinimarketApp />
    </ErrorBoundary>
  );
}
