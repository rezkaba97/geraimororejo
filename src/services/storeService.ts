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
  DEFAULT_IMAGE_FRAME,
  Product,
  StoreSettings,
  SUBSIDY_CATEGORY,
} from '../types';

const PRODUCTS_COLLECTION = 'products';
const SETTINGS_COLLECTION = 'settings';
const STORE_SETTINGS_DOC = 'store';
const ADMINS_COLLECTION = 'admins';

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

  return {
    id,
    name,
    category,
    unit,
    price,
    stock,
    soldCount,
    imageUrl,
    imageFrame,
  };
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
      await updateDoc(ref, {
        name: clean.name,
        category: clean.category,
        unit: clean.unit,
        price: clean.price,
        stock: clean.stock,
        soldCount: clean.soldCount,
        imageUrl: clean.imageUrl,
        imageFrame: clean.imageFrame,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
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

export async function saveStoreSettings(settings: {
  deliveryEnabled: boolean;
  customCategories: string[];
}): Promise<void> {
  const path = `${SETTINGS_COLLECTION}/${STORE_SETTINGS_DOC}`;
  const cleanCategories = Array.from(
    new Set(
      settings.customCategories
        .map((c) => c.trim().slice(0, 40))
        .filter((c) => c.length > 0)
    )
  ).slice(0, 30);

  try {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, STORE_SETTINGS_DOC),
      {
        deliveryEnabled: Boolean(settings.deliveryEnabled),
        customCategories: cleanCategories,
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function checkoutAndDecrementStock(
  cartItems: CartItem[]
): Promise<void> {
  if (cartItems.length === 0) {
    throw new Error('Keranjang belanja masih kosong.');
  }

  try {
    await runTransaction(db, async (transaction) => {
      const snaps = await Promise.all(
        cartItems.map((item) =>
          transaction.get(doc(db, PRODUCTS_COLLECTION, item.productId))
        )
      );

      for (let i = 0; i < cartItems.length; i++) {
        const item = cartItems[i];
        const snap = snaps[i];
        if (!snap.exists()) {
          throw new Error('Salah satu barang di keranjang sudah tidak tersedia.');
        }

        const data = snap.data();
        const name = String(data.name ?? 'Barang');
        const category = String(data.category ?? '');
        const currentStock = Number(data.stock ?? 0);
        const currentSold = Number(data.soldCount ?? 0);

        if (category === SUBSIDY_CATEGORY && item.quantity > 1) {
          throw new Error(
            `"${name}" termasuk Barang Subsidi dan maksimal 1 item per pesanan.`
          );
        }

        if (currentStock < item.quantity) {
          throw new Error(
            currentStock <= 0
              ? `Stok "${name}" baru saja habis.`
              : `Stok "${name}" tersisa ${currentStock}. Mohon sesuaikan jumlahnya.`
          );
        }

        transaction.update(doc(db, PRODUCTS_COLLECTION, item.productId), {
          stock: currentStock - item.quantity,
          soldCount: currentSold + item.quantity,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('Stok ') ||
        error.message.includes('Keranjang') ||
        error.message.includes('Barang Subsidi') ||
        error.message.includes('sudah tidak tersedia'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, PRODUCTS_COLLECTION);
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

    batch.set(doc(db, SETTINGS_COLLECTION, STORE_SETTINGS_DOC), {
      deliveryEnabled: Boolean(payload.settings?.deliveryEnabled),
      customCategories: cleanCategories,
      updatedAt: serverTimestamp(),
    });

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
