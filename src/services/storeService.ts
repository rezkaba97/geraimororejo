import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AdminUser,
  BackupPayload,
  BOOTSTRAPPED_ADMIN_EMAIL,
  CartItem,
  CatalogSortOption,
  DEFAULT_IMAGE_FRAME,
  DeliveryMethod,
  Product,
  SaleItem,
  SaleRecord,
  SaleSource,
  StoreSettings,
} from '../types';
import {
  generateSaleId,
  resolveOrderedCategories,
  resolveSubsidyCategoryName,
} from '../utils/storeHelpers';

const PRODUCTS_COLLECTION = 'products';
const SETTINGS_COLLECTION = 'settings';
const STORE_SETTINGS_DOC = 'store';
const ADMINS_COLLECTION = 'admins';
const SALES_COLLECTION = 'sales';

function sanitizeProductPayload(
  input: Omit<Product, 'createdAt' | 'updatedAt'>
): Omit<Product, 'createdAt' | 'updatedAt'> {
  const id = input.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  const name = input.name.trim().slice(0, 120);
  const category = input.category.trim().slice(0, 60);
  const unit = input.unit.trim().slice(0, 30);
  const price = Math.min(100000000, Math.max(0, Math.round(Number(input.price) || 0)));
  const stock = Math.min(1000000, Math.max(0, Math.round(Number(input.stock) || 0)));
  const soldCount = Math.min(
    10000000,
    Math.max(0, Math.round(Number(input.soldCount) || 0))
  );
  const imageUrl = (input.imageUrl || '').trim().slice(0, 600000);

  const frame = input.imageFrame ?? DEFAULT_IMAGE_FRAME;
  const imageFrame = {
    fit: frame.fit === 'contain' ? ('contain' as const) : ('cover' as const),
    posX: Math.min(100, Math.max(0, Math.round(Number(frame.posX) || 50))),
    posY: Math.min(100, Math.max(0, Math.round(Number(frame.posY) || 50))),
    zoom: Math.min(3, Math.max(1, Number((Number(frame.zoom) || 1).toFixed(2)))),
  };

  const clean: Omit<Product, 'createdAt' | 'updatedAt'> = {
    id,
    name,
    category,
    unit,
    price,
    stock,
    soldCount,
    isPriority: Boolean(input.isPriority),
    imageUrl,
    imageFrame,
  };

  if (
    typeof input.displayOrder === 'number' &&
    Number.isFinite(input.displayOrder)
  ) {
    clean.displayOrder = Math.min(
      1000000,
      Math.max(0, Math.round(input.displayOrder))
    );
  }

  return clean;
}

export function subscribeProducts(
  onData: (products: Product[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, PRODUCTS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Product[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          name: String(data.name ?? ''),
          category: String(data.category ?? ''),
          unit: String(data.unit ?? 'pcs'),
          price: Number(data.price ?? 0),
          stock: Number(data.stock ?? 0),
          soldCount: Number(data.soldCount ?? 0),
          isPriority: Boolean(data.isPriority),
          displayOrder:
            typeof data.displayOrder === 'number' &&
            Number.isFinite(data.displayOrder)
              ? data.displayOrder
              : undefined,
          imageUrl: String(data.imageUrl ?? ''),
          imageFrame: data.imageFrame ?? DEFAULT_IMAGE_FRAME,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, PRODUCTS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeStoreSettings(
  onData: (settings: StoreSettings) => void,
  onError: (err: Error) => void
): () => void {
  const ref = doc(db, SETTINGS_COLLECTION, STORE_SETTINGS_DOC);
  return onSnapshot(
    ref,
    (docSnap) => {
      if (!docSnap.exists()) {
        onData({
          deliveryEnabled: false,
          customCategories: [],
        });
        return;
      }
      const data = docSnap.data();
      onData({
        deliveryEnabled: Boolean(data.deliveryEnabled),
        customCategories: Array.isArray(data.customCategories)
          ? data.customCategories.map((c) => String(c)).slice(0, 30)
          : [],
        categories: Array.isArray(data.categories)
          ? data.categories.map((c) => String(c)).slice(0, 30)
          : undefined,
        defaultCatalogCategory:
          typeof data.defaultCatalogCategory === 'string'
            ? data.defaultCatalogCategory
            : undefined,
        defaultCatalogSort:
          typeof data.defaultCatalogSort === 'string'
            ? (data.defaultCatalogSort as CatalogSortOption)
            : undefined,
        subsidyCategoryName:
          typeof data.subsidyCategoryName === 'string'
            ? data.subsidyCategoryName
            : undefined,
        updatedAt: data.updatedAt,
      });
    },
    (error) => {
      try {
        handleFirestoreError(
          error,
          OperationType.GET,
          `${SETTINGS_COLLECTION}/${STORE_SETTINGS_DOC}`
        );
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createOrUpdateProduct(
  product: Omit<Product, 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  const clean = sanitizeProductPayload(product);
  const path = `${PRODUCTS_COLLECTION}/${clean.id}`;
  const ref = doc(db, PRODUCTS_COLLECTION, clean.id);

  try {
    if (isNew) {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, unknown> = {
        name: clean.name,
        category: clean.category,
        unit: clean.unit,
        price: clean.price,
        stock: clean.stock,
        soldCount: clean.soldCount,
        isPriority: Boolean(clean.isPriority),
        imageUrl: clean.imageUrl,
        imageFrame: clean.imageFrame,
        updatedAt: serverTimestamp(),
      };
      if (typeof clean.displayOrder === 'number') {
        updatePayload.displayOrder = clean.displayOrder;
      }
      await updateDoc(ref, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function toggleProductPriority(
  productId: string,
  isPriority: boolean
): Promise<void> {
  const path = `${PRODUCTS_COLLECTION}/${productId}`;
  try {
    await updateDoc(doc(db, PRODUCTS_COLLECTION, productId), {
      isPriority: Boolean(isPriority),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveProductDisplayOrders(
  updates: Array<{ id: string; displayOrder: number }>
): Promise<void> {
  if (updates.length === 0) return;
  try {
    for (let i = 0; i < updates.length; i += 450) {
      const batch = writeBatch(db);
      for (const item of updates.slice(i, i + 450)) {
        batch.update(doc(db, PRODUCTS_COLLECTION, item.id), {
          displayOrder: Math.min(1000000, Math.max(0, Math.round(item.displayOrder))),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, PRODUCTS_COLLECTION);
  }
}

export async function adjustProductStock(
  productId: string,
  newStock: number
): Promise<void> {
  const safeStock = Math.min(1000000, Math.max(0, Math.round(newStock)));
  const path = `${PRODUCTS_COLLECTION}/${productId}`;
  try {
    await updateDoc(doc(db, PRODUCTS_COLLECTION, productId), {
      stock: safeStock,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProductById(productId: string): Promise<void> {
  const path = `${PRODUCTS_COLLECTION}/${productId}`;
  try {
    await deleteDoc(doc(db, PRODUCTS_COLLECTION, productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function sanitizeCategoryList(list: string[]): string[] {
  return Array.from(
    new Set(
      list
        .map((c) => c.trim().slice(0, 40))
        .filter((c) => c.length > 0)
    )
  ).slice(0, 30);
}

function buildStoreSettingsPayload(settings: {
  deliveryEnabled: boolean;
  customCategories: string[];
  categories?: string[];
  defaultCatalogCategory?: string;
  defaultCatalogSort?: CatalogSortOption;
  subsidyCategoryName?: string;
}) {
  const cleanCustom = sanitizeCategoryList(settings.customCategories);
  const payload: Record<string, unknown> = {
    deliveryEnabled: Boolean(settings.deliveryEnabled),
    customCategories: cleanCustom,
    updatedAt: serverTimestamp(),
  };

  if (Array.isArray(settings.categories)) {
    payload.categories = sanitizeCategoryList(settings.categories);
  }
  if (typeof settings.defaultCatalogCategory === 'string' && settings.defaultCatalogCategory.trim()) {
    payload.defaultCatalogCategory = settings.defaultCatalogCategory.trim().slice(0, 40);
  }
  if (settings.defaultCatalogSort) {
    payload.defaultCatalogSort = settings.defaultCatalogSort;
  }
  if (typeof settings.subsidyCategoryName === 'string') {
    payload.subsidyCategoryName = settings.subsidyCategoryName.trim().slice(0, 40);
  }

  return payload;
}

export async function saveStoreSettings(settings: {
  deliveryEnabled: boolean;
  customCategories: string[];
  categories?: string[];
  defaultCatalogCategory?: string;
  defaultCatalogSort?: CatalogSortOption;
  subsidyCategoryName?: string;
}): Promise<void> {
  const path = `${SETTINGS_COLLECTION}/${STORE_SETTINGS_DOC}`;
  try {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, STORE_SETTINGS_DOC),
      buildStoreSettingsPayload(settings),
      { merge: false }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function renameCategoryInStore(params: {
  oldName: string;
  newName: string;
  products: Product[];
  settings: StoreSettings;
}): Promise<void> {
  const oldTrimmed = params.oldName.trim();
  const newTrimmed = params.newName.trim().slice(0, 40);
  if (!oldTrimmed || !newTrimmed || oldTrimmed === newTrimmed) return;

  const currentCategories = resolveOrderedCategories(params.settings);
  const updatedCategories = sanitizeCategoryList(
    currentCategories.map((c) => (c === oldTrimmed ? newTrimmed : c))
  );
  const updatedCustom = sanitizeCategoryList(
    params.settings.customCategories.map((c) => (c === oldTrimmed ? newTrimmed : c))
  );
  const currentSubsidy = resolveSubsidyCategoryName(params.settings);
  const nextSubsidy =
    currentSubsidy === oldTrimmed ? newTrimmed : currentSubsidy;
  const currentDefault = params.settings.defaultCatalogCategory;
  const nextDefault =
    currentDefault === oldTrimmed ? newTrimmed : currentDefault;

  const affectedProducts = params.products.filter((p) => p.category === oldTrimmed);
  const path = `${SETTINGS_COLLECTION}/${STORE_SETTINGS_DOC}`;

  try {
    const firstBatch = writeBatch(db);
    firstBatch.set(
      doc(db, SETTINGS_COLLECTION, STORE_SETTINGS_DOC),
      buildStoreSettingsPayload({
        deliveryEnabled: params.settings.deliveryEnabled,
        customCategories: updatedCustom,
        categories: updatedCategories,
        defaultCatalogCategory: nextDefault,
        defaultCatalogSort: params.settings.defaultCatalogSort,
        subsidyCategoryName: nextSubsidy,
      }),
      { merge: false }
    );

    const firstChunk = affectedProducts.slice(0, 400);
    for (const prod of firstChunk) {
      firstBatch.update(doc(db, PRODUCTS_COLLECTION, prod.id), {
        category: newTrimmed,
        updatedAt: serverTimestamp(),
      });
    }
    await firstBatch.commit();

    for (let i = 400; i < affectedProducts.length; i += 450) {
      const batch = writeBatch(db);
      for (const prod of affectedProducts.slice(i, i + 450)) {
        batch.update(doc(db, PRODUCTS_COLLECTION, prod.id), {
          category: newTrimmed,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCategoryInStore(params: {
  targetName: string;
  replacementCategory: string;
  products: Product[];
  settings: StoreSettings;
}): Promise<void> {
  const targetTrimmed = params.targetName.trim();
  const replacement = params.replacementCategory.trim().slice(0, 40);
  if (!targetTrimmed) return;

  const currentCategories = resolveOrderedCategories(params.settings);
  const updatedCategories = sanitizeCategoryList(
    currentCategories.filter((c) => c !== targetTrimmed)
  );
  const updatedCustom = sanitizeCategoryList(
    params.settings.customCategories.filter((c) => c !== targetTrimmed)
  );

  const currentSubsidy = resolveSubsidyCategoryName(params.settings);
  const nextSubsidy = currentSubsidy === targetTrimmed ? '' : currentSubsidy;
  const currentDefault = params.settings.defaultCatalogCategory;
  const nextDefault =
    currentDefault === targetTrimmed ? 'Semua' : currentDefault;

  const affectedProducts = params.products.filter(
    (p) => p.category === targetTrimmed
  );
  const path = `${SETTINGS_COLLECTION}/${STORE_SETTINGS_DOC}`;

  try {
    const firstBatch = writeBatch(db);
    firstBatch.set(
      doc(db, SETTINGS_COLLECTION, STORE_SETTINGS_DOC),
      buildStoreSettingsPayload({
        deliveryEnabled: params.settings.deliveryEnabled,
        customCategories: updatedCustom,
        categories: updatedCategories,
        defaultCatalogCategory: nextDefault,
        defaultCatalogSort: params.settings.defaultCatalogSort,
        subsidyCategoryName: nextSubsidy,
      }),
      { merge: false }
    );

    if (replacement) {
      const firstChunk = affectedProducts.slice(0, 400);
      for (const prod of firstChunk) {
        firstBatch.update(doc(db, PRODUCTS_COLLECTION, prod.id), {
          category: replacement,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await firstBatch.commit();

    if (replacement) {
      for (let i = 400; i < affectedProducts.length; i += 450) {
        const batch = writeBatch(db);
        for (const prod of affectedProducts.slice(i, i + 450)) {
          batch.update(doc(db, PRODUCTS_COLLECTION, prod.id), {
            category: replacement,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function executeSaleTransaction(params: {
  cartItems: CartItem[];
  buyerName: string;
  deliveryMethod: DeliveryMethod;
  address: string;
  source: SaleSource;
  subsidyCategoryName: string;
}): Promise<string> {
  const { cartItems, buyerName, deliveryMethod, address, source, subsidyCategoryName } =
    params;

  if (cartItems.length === 0) {
    throw new Error('Keranjang belanja masih kosong.');
  }

  const saleId = generateSaleId();

  try {
    await runTransaction(db, async (transaction) => {
      const snaps = await Promise.all(
        cartItems.map((item) =>
          transaction.get(doc(db, PRODUCTS_COLLECTION, item.productId))
        )
      );

      const saleItems: SaleItem[] = [];
      let totalAmount = 0;
      let totalItems = 0;

      for (let i = 0; i < cartItems.length; i++) {
        const item = cartItems[i];
        const snap = snaps[i];
        if (!snap.exists()) {
          throw new Error('Salah satu barang di keranjang sudah tidak tersedia.');
        }

        const data = snap.data();
        const name = String(data.name ?? 'Barang').slice(0, 120);
        const category = String(data.category ?? 'Umum').slice(0, 60);
        const unit = String(data.unit ?? 'pcs').slice(0, 30);
        const price = Math.max(0, Math.round(Number(data.price ?? 0)));
        const currentStock = Number(data.stock ?? 0);
        const currentSold = Number(data.soldCount ?? 0);
        const qty = Math.max(1, Math.round(item.quantity));

        if (subsidyCategoryName && category === subsidyCategoryName && qty > 1) {
          throw new Error(
            `"${name}" termasuk ${subsidyCategoryName} dan maksimal 1 item per pesanan.`
          );
        }

        if (currentStock < qty) {
          throw new Error(
            currentStock <= 0
              ? `Stok "${name}" baru saja habis.`
              : `Stok "${name}" tersisa ${currentStock}. Mohon sesuaikan jumlahnya.`
          );
        }

        const subtotal = price * qty;
        totalAmount += subtotal;
        totalItems += qty;

        saleItems.push({
          productId: item.productId,
          productName: name,
          category,
          unit,
          price,
          quantity: qty,
          subtotal,
        });

        transaction.update(doc(db, PRODUCTS_COLLECTION, item.productId), {
          stock: currentStock - qty,
          soldCount: currentSold + qty,
          updatedAt: serverTimestamp(),
        });
      }

      const uniqueCategories = Array.from(
        new Set(saleItems.map((it) => it.category))
      ).slice(0, 30);

      transaction.set(doc(db, SALES_COLLECTION, saleId), {
        id: saleId,
        source,
        buyerName: (buyerName.trim() || 'Pembeli Gerai').slice(0, 80),
        deliveryMethod,
        address: address.trim().slice(0, 240),
        items: saleItems,
        categories: uniqueCategories,
        totalAmount: Math.min(1000000000, totalAmount),
        totalItems: Math.min(100000, totalItems),
        createdAt: serverTimestamp(),
      });
    });

    return saleId;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('Stok ') ||
        error.message.includes('Keranjang') ||
        error.message.includes('maksimal 1 item per pesanan') ||
        error.message.includes('sudah tidak tersedia'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, SALES_COLLECTION);
  }
}

export async function checkoutAndDecrementStock(params: {
  cartItems: CartItem[];
  buyerName: string;
  deliveryMethod: DeliveryMethod;
  address: string;
  subsidyCategoryName: string;
}): Promise<string> {
  return executeSaleTransaction({
    ...params,
    source: 'whatsapp',
  });
}

export async function recordManualSale(params: {
  cartItems: CartItem[];
  buyerName: string;
  deliveryMethod: DeliveryMethod;
  address: string;
  subsidyCategoryName: string;
}): Promise<string> {
  return executeSaleTransaction({
    ...params,
    source: 'manual',
  });
}

export function subscribeSales(
  onData: (sales: SaleRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, SALES_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: SaleRecord[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const rawItems = Array.isArray(data.items) ? data.items : [];
        const items: SaleItem[] = rawItems.map((raw: Record<string, unknown>) => ({
          productId: String(raw.productId ?? ''),
          productName: String(raw.productName ?? ''),
          category: String(raw.category ?? ''),
          unit: String(raw.unit ?? 'pcs'),
          price: Number(raw.price ?? 0),
          quantity: Number(raw.quantity ?? 1),
          subtotal: Number(raw.subtotal ?? 0),
        }));

        return {
          id: docSnap.id,
          source: data.source === 'manual' ? 'manual' : 'whatsapp',
          buyerName: String(data.buyerName ?? 'Pembeli'),
          deliveryMethod: data.deliveryMethod === 'delivery' ? 'delivery' : 'pickup',
          address: String(data.address ?? ''),
          items,
          categories: Array.isArray(data.categories)
            ? data.categories.map((c: unknown) => String(c))
            : Array.from(new Set(items.map((it) => it.category))),
          totalAmount: Number(data.totalAmount ?? 0),
          totalItems: Number(data.totalItems ?? 0),
          createdAt: data.createdAt,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, SALES_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function deleteSaleById(saleId: string): Promise<void> {
  const path = `${SALES_COLLECTION}/${saleId}`;
  try {
    await deleteDoc(doc(db, SALES_COLLECTION, saleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function checkIsAdminEmail(email: string | null | undefined): Promise<boolean> {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (normalized === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const path = `${ADMINS_COLLECTION}/${normalized}`;
  try {
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, normalized));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchAdmins(): Promise<AdminUser[]> {
  try {
    const q = query(collection(db, ADMINS_COLLECTION), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        email: String(data.email ?? d.id),
        addedBy: String(data.addedBy ?? ''),
        createdAt: data.createdAt,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ADMINS_COLLECTION);
  }
}

export async function addAdminEmail(
  targetEmail: string,
  addedByEmail: string
): Promise<void> {
  const email = targetEmail.trim().toLowerCase();
  const path = `${ADMINS_COLLECTION}/${email}`;
  try {
    await setDoc(doc(db, ADMINS_COLLECTION, email), {
      email,
      addedBy: addedByEmail.trim().toLowerCase(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeAdminEmail(targetEmail: string): Promise<void> {
  const email = targetEmail.trim().toLowerCase();
  const path = `${ADMINS_COLLECTION}/${email}`;
  try {
    await deleteDoc(doc(db, ADMINS_COLLECTION, email));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importBackupToFirestore(payload: BackupPayload): Promise<void> {
  try {
    const batch = writeBatch(db);
    const cleanCategories = Array.from(
      new Set(
        (payload.settings?.customCategories ?? [])
          .map((c) => String(c).trim().slice(0, 40))
          .filter(Boolean)
      )
    ).slice(0, 30);

    const cleanUnified = Array.isArray(payload.settings?.categories)
      ? sanitizeCategoryList(payload.settings.categories.map((c) => String(c)))
      : undefined;

    batch.set(
      doc(db, SETTINGS_COLLECTION, STORE_SETTINGS_DOC),
      buildStoreSettingsPayload({
        deliveryEnabled: Boolean(payload.settings?.deliveryEnabled),
        customCategories: cleanCategories,
        categories: cleanUnified,
        defaultCatalogCategory: payload.settings?.defaultCatalogCategory,
        defaultCatalogSort: payload.settings?.defaultCatalogSort,
        subsidyCategoryName: payload.settings?.subsidyCategoryName,
      })
    );

    const items = (payload.products ?? []).slice(0, 150);
    for (const raw of items) {
      const clean = sanitizeProductPayload({
        id: raw.id || `prd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: raw.name,
        category: raw.category,
        unit: raw.unit,
        price: raw.price,
        stock: raw.stock,
        soldCount: raw.soldCount ?? 0,
        isPriority: Boolean(raw.isPriority),
        displayOrder:
          typeof raw.displayOrder === 'number' ? raw.displayOrder : undefined,
        imageUrl: raw.imageUrl ?? '',
        imageFrame: raw.imageFrame ?? DEFAULT_IMAGE_FRAME,
      });
      if (!clean.id || !clean.name) continue;
      batch.set(doc(db, PRODUCTS_COLLECTION, clean.id), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, PRODUCTS_COLLECTION);
  }
}
