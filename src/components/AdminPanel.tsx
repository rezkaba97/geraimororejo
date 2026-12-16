import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Download,
  Eraser,
  GripVertical,
  Lock,
  LogOut,
  Minus,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { auth, googleAuthProvider } from '../lib/firebase';
import {
  addAdminEmail,
  adjustProductStock,
  checkIsAdminEmail,
  createOrUpdateProduct,
  deleteProductById,
  fetchAdmins,
  importBackupToFirestore,
  removeAdminEmail,
  saveProductDisplayOrders,
  saveStoreSettings,
  subscribeSales,
  toggleProductPriority,
} from '../services/storeService';
import {
  ADMIN_PIN,
  AdminUser,
  BackupPayload,
  BOOTSTRAPPED_ADMIN_EMAIL,
  CatalogSortOption,
  DEFAULT_IMAGE_FRAME,
  DEFAULT_UNITS,
  ImageFrame,
  OFFICIAL_LOGO_URL,
  Product,
  SaleRecord,
  STORE_NAME,
  StoreSettings,
} from '../types';
import {
  compressImageFile,
  computeProductOrderUpdates,
  formatRupiah,
  generateProductId,
  getProductImageStyle,
  getProductPriorityTier,
  OperationalStatus,
  removeBackgroundInstant,
  reorderList,
  resolveDefaultCatalogSort,
  resolveOrderedCategories,
  resolveSubsidyCategoryName,
  sortCatalogProducts,
} from '../utils/storeHelpers';
import { CategoryManagerSection } from './CategoryManagerSection';
import { SalesReportSection } from './SalesReportSection';

interface AdminPanelProps {
  products: Product[];
  settings: StoreSettings;
  operationalStatus: OperationalStatus;
  authUser: User | null;
  authReady: boolean;
  onBackToCatalog: () => void;
}

interface ProductFormState {
  id: string | null;
  name: string;
  category: string;
  unit: string;
  price: string;
  stock: string;
  soldCount: string;
  isPriority: boolean;
  displayOrder?: number;
  imageUrl: string;
  originalImageUrl: string;
  bgRemoved: boolean;
  bgTolerance: number;
  imageSource: 'upload' | 'url';
  imageFrame: ImageFrame;
}

const INITIAL_FORM: ProductFormState = {
  id: null,
  name: '',
  category: 'Makanan',
  unit: 'pcs',
  price: '',
  stock: '0',
  soldCount: '0',
  isPriority: false,
  displayOrder: undefined,
  imageUrl: '',
  originalImageUrl: '',
  bgRemoved: false,
  bgTolerance: 35,
  imageSource: 'upload',
  imageFrame: { ...DEFAULT_IMAGE_FRAME },
};

export function AdminPanel({
  products,
  settings,
  operationalStatus,
  authUser,
  authReady,
  onBackToCatalog,
}: AdminPanelProps) {
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [isPinUnlocked, setIsPinUnlocked] = useState(false);

  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'catalog' | 'reports'>('catalog');
  const [adminSearch, setAdminSearch] = useState('');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formState, setFormState] = useState<ProductFormState>(INITIAL_FORM);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [isProcessingBg, setIsProcessingBg] = useState(false);
  const [bgError, setBgError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [adminsList, setAdminsList] = useState<AdminUser[]>([]);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [isBackingUp, setIsBackingUp] = useState(false);

  const [draggedProductIndex, setDraggedProductIndex] = useState<number | null>(null);
  const [dragOverProductIndex, setDragOverProductIndex] = useState<number | null>(null);
  const [isReorderingProducts, setIsReorderingProducts] = useState(false);

  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [isLoadingSales, setIsLoadingSales] = useState(false);

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const verify = async () => {
      if (!authReady || !authUser) {
        if (active) {
          setIsAuthorizedAdmin(false);
          setCheckingAdmin(false);
        }
        return;
      }
      setCheckingAdmin(true);
      const ok = await checkIsAdminEmail(authUser.email);
      if (active) {
        setIsAuthorizedAdmin(ok);
        setCheckingAdmin(false);
      }
    };
    void verify();
    return () => {
      active = false;
    };
  }, [authReady, authUser]);

  useEffect(() => {
    if (!isPinUnlocked || !isAuthorizedAdmin) return;
    fetchAdmins()
      .then(setAdminsList)
      .catch(() => {
        // Ignore non-critical list error here
      });
  }, [isPinUnlocked, isAuthorizedAdmin]);

  useEffect(() => {
    if (!isPinUnlocked || !isAuthorizedAdmin) return;
    setIsLoadingSales(true);
    const unsub = subscribeSales(
      (list) => {
        setSales(list);
        setIsLoadingSales(false);
      },
      (err) => {
        console.error(err);
        setIsLoadingSales(false);
      }
    );
    return unsub;
  }, [isPinUnlocked, isAuthorizedAdmin]);

  const allCategories = useMemo(
    () => resolveOrderedCategories(settings),
    [settings]
  );
  const subsidyCategoryName = resolveSubsidyCategoryName(settings);
  const defaultCatalogSort = resolveDefaultCatalogSort(settings);

  const orderedAdminProducts = useMemo(
    () =>
      sortCatalogProducts(products, {
        sortBy: 'prioritas',
        selectedCategory: 'Semua',
        subsidyCategoryName,
      }),
    [products, subsidyCategoryName]
  );

  const isSearchingProducts = adminSearch.trim().length > 0;

  const filteredProducts = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    if (!q) return orderedAdminProducts;
    return orderedAdminProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [orderedAdminProducts, adminSearch]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === ADMIN_PIN) {
      setIsPinUnlocked(true);
      setPinError(null);
      setPinInput('');
    } else {
      setPinError('PIN Pengelola tidak sesuai.');
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan Google. Pastikan pop-up diizinkan.'
      );
    }
  };

  const handleGoogleSignOut = async () => {
    await signOut(auth);
  };

  const handleToggleDelivery = async () => {
    try {
      await saveStoreSettings({
        deliveryEnabled: !settings.deliveryEnabled,
        customCategories: settings.customCategories,
        categories: allCategories,
        defaultCatalogCategory: settings.defaultCatalogCategory,
        defaultCatalogSort,
        subsidyCategoryName,
      });
      showToast(
        'success',
        `Fitur Antar ke Rumah ${!settings.deliveryEnabled ? 'diaktifkan (ON)' : 'dimatikan (OFF)'}.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal mengubah pengaturan antar.'
      );
    }
  };

  const handleDefaultSortChange = async (nextSort: CatalogSortOption) => {
    try {
      await saveStoreSettings({
        deliveryEnabled: settings.deliveryEnabled,
        customCategories: settings.customCategories,
        categories: allCategories,
        defaultCatalogCategory: settings.defaultCatalogCategory,
        defaultCatalogSort: nextSort,
        subsidyCategoryName,
      });
      showToast('success', 'Urutan awal barang di katalog berhasil diperbarui.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan urutan awal katalog.'
      );
    }
  };

  const handleTogglePriority = async (product: Product) => {
    const nextPriority = !product.isPriority;
    try {
      await toggleProductPriority(product.id, nextPriority);
      showToast(
        'success',
        nextPriority
          ? `"${product.name}" ditandai Prioritas dan tampil di paling atas.`
          : `"${product.name}" dilepas dari daftar Prioritas.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal mengubah status prioritas.'
      );
    }
  };

  const handleMoveProductOrder = async (fromIndex: number, toIndex: number) => {
    if (
      isReorderingProducts ||
      isSearchingProducts ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= orderedAdminProducts.length ||
      toIndex >= orderedAdminProducts.length ||
      fromIndex === toIndex
    ) {
      return;
    }

    const sourceProd = orderedAdminProducts[fromIndex];
    const targetProd = orderedAdminProducts[toIndex];
    const sourceTier = getProductPriorityTier(sourceProd, {
      selectedCategory: 'Semua',
      subsidyCategoryName,
    });
    const targetTier = getProductPriorityTier(targetProd, {
      selectedCategory: 'Semua',
      subsidyCategoryName,
    });

    if (sourceTier !== targetTier) {
      showToast(
        'error',
        'Gunakan tombol Bintang (Prioritas) untuk mengangkat barang ke kelompok paling atas atau memindahkannya antar kelompok.'
      );
      return;
    }

    const reordered = reorderList(orderedAdminProducts, fromIndex, toIndex);
    const updates = computeProductOrderUpdates(reordered);
    if (updates.length === 0) return;

    setIsReorderingProducts(true);
    try {
      await saveProductDisplayOrders(updates);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal mengubah urutan barang.'
      );
    } finally {
      setIsReorderingProducts(false);
    }
  };

  const handleOpenAddForm = () => {
    setBgError(null);
    const defaultProductCat =
      allCategories.find((c) => c !== subsidyCategoryName) ??
      allCategories[0] ??
      'Umum';
    setFormState({
      ...INITIAL_FORM,
      category: defaultProductCat,
      isPriority: false,
      displayOrder: undefined,
      imageFrame: { ...DEFAULT_IMAGE_FRAME },
    });
    setIsFormOpen(true);
  };

  const handleOpenEditForm = (product: Product) => {
    setBgError(null);
    setFormState({
      id: product.id,
      name: product.name,
      category: product.category,
      unit: product.unit,
      price: String(product.price),
      stock: String(product.stock),
      soldCount: String(product.soldCount ?? 0),
      isPriority: Boolean(product.isPriority),
      displayOrder: product.displayOrder,
      imageUrl: product.imageUrl,
      originalImageUrl: product.imageUrl,
      bgRemoved: false,
      bgTolerance: 35,
      imageSource: product.imageUrl.startsWith('data:') ? 'upload' : 'url',
      imageFrame: product.imageFrame ?? { ...DEFAULT_IMAGE_FRAME },
    });
    setIsFormOpen(true);
  };

  const handlePhotoFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBgError(null);
    try {
      const compressed = await compressImageFile(file);
      setFormState((prev) => ({
        ...prev,
        imageUrl: compressed,
        originalImageUrl: compressed,
        bgRemoved: false,
        imageSource: 'upload',
      }));
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal memproses foto.'
      );
    } finally {
      if (photoInputRef.current) {
        photoInputRef.current.value = '';
      }
    }
  };

  const handleRemoveBackground = async (toleranceOverride?: number) => {
    const sourceUrl = formState.originalImageUrl || formState.imageUrl;
    if (!sourceUrl) return;
    const tol = toleranceOverride ?? formState.bgTolerance;
    setIsProcessingBg(true);
    setBgError(null);
    try {
      const cleanedUrl = await removeBackgroundInstant(sourceUrl, tol);
      setFormState((prev) => ({
        ...prev,
        originalImageUrl: prev.originalImageUrl || sourceUrl,
        imageUrl: cleanedUrl,
        bgRemoved: true,
        bgTolerance: tol,
      }));
    } catch (err) {
      setBgError(
        err instanceof Error
          ? err.message
          : 'Gagal membersihkan background foto.'
      );
    } finally {
      setIsProcessingBg(false);
    }
  };

  const handleRevertOriginalPhoto = () => {
    setBgError(null);
    setFormState((prev) => ({
      ...prev,
      imageUrl: prev.originalImageUrl || prev.imageUrl,
      bgRemoved: false,
    }));
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.name.trim()) {
      showToast('error', 'Nama barang wajib diisi.');
      return;
    }

    const priceNum = Number.parseInt(formState.price, 10);
    const stockNum = Number.parseInt(formState.stock, 10);
    const soldCountNum = Number.parseInt(formState.soldCount, 10);

    if (Number.isNaN(priceNum) || priceNum < 0) {
      showToast('error', 'Harga barang harus berupa angka valid.');
      return;
    }
    if (Number.isNaN(stockNum) || stockNum < 0) {
      showToast('error', 'Stok barang tidak boleh kurang dari 0.');
      return;
    }
    if (Number.isNaN(soldCountNum) || soldCountNum < 0) {
      showToast('error', 'Jumlah terjual tidak boleh kurang dari 0.');
      return;
    }

    setIsSavingProduct(true);
    try {
      const isNew = !formState.id;
      const productId = formState.id ?? generateProductId();

      await createOrUpdateProduct(
        {
          id: productId,
          name: formState.name.trim(),
          category: formState.category.trim() || allCategories[0] || 'Umum',
          unit: formState.unit.trim() || 'pcs',
          price: priceNum,
          stock: stockNum,
          soldCount: soldCountNum,
          isPriority: formState.isPriority,
          displayOrder: formState.displayOrder,
          imageUrl: formState.imageUrl.trim(),
          imageFrame: formState.imageFrame,
        },
        isNew
      );

      setIsFormOpen(false);
      showToast(
        'success',
        isNew
          ? `Barang "${formState.name.trim()}" berhasil ditambahkan.`
          : `Barang "${formState.name.trim()}" berhasil diperbarui.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menyimpan barang.'
      );
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleQuickStock = async (product: Product, delta: number) => {
    const nextStock = Math.max(0, product.stock + delta);
    if (nextStock === product.stock) return;
    try {
      await adjustProductStock(product.id, nextStock);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal memperbarui stok.'
      );
    }
  };

  const handleConfirmDelete = async (productId: string) => {
    try {
      await deleteProductById(productId);
      setConfirmDeleteId(null);
      showToast('success', 'Barang telah dihapus dari katalog.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menghapus barang.'
      );
    }
  };

  const handleExportJson = () => {
    const payload: BackupPayload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      storeName: STORE_NAME,
      settings: {
        deliveryEnabled: settings.deliveryEnabled,
        customCategories: settings.customCategories,
        categories: allCategories,
        defaultCatalogCategory: settings.defaultCatalogCategory ?? 'Semua',
        defaultCatalogSort,
        subsidyCategoryName,
      },
      products: orderedAdminProducts.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        unit: p.unit,
        price: p.price,
        stock: p.stock,
        soldCount: p.soldCount ?? 0,
        isPriority: Boolean(p.isPriority),
        displayOrder: p.displayOrder,
        imageUrl: p.imageUrl,
        imageFrame: p.imageFrame,
      })),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `kdkmp-mororejo-cadangan-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('success', 'File cadangan JSON berhasil diunduh.');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsBackingUp(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (!parsed || !Array.isArray(parsed.products)) {
        throw new Error('Format file cadangan JSON tidak valid.');
      }
      await importBackupToFirestore(parsed);
      showToast(
        'success',
        `Berhasil mengimpor ${parsed.products.length} barang ke database bersama.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal mengimpor file JSON.'
      );
    } finally {
      setIsBackingUp(false);
      if (backupInputRef.current) {
        backupInputRef.current.value = '';
      }
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = newAdminEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      showToast('error', 'Masukkan alamat email Google yang valid.');
      return;
    }
    try {
      await addAdminEmail(email, authUser?.email ?? BOOTSTRAPPED_ADMIN_EMAIL);
      setNewAdminEmail('');
      const updated = await fetchAdmins();
      setAdminsList(updated);
      showToast('success', `Email Pengelola ${email} ditambahkan.`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menambah Pengelola.'
      );
    }
  };

  const handleRemoveAdmin = async (email: string) => {
    try {
      await removeAdminEmail(email);
      setAdminsList((prev) => prev.filter((a) => a.email !== email));
      showToast('success', `Akses Pengelola ${email} dicabut.`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menghapus Pengelola.'
      );
    }
  };

  if (!isPinUnlocked) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-5 py-8">
        <div className="w-full max-w-sm mx-auto bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-xs">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="font-display text-lg font-bold text-slate-900">
              Akses Pengelola
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">
              Masukkan PIN Pengelola untuk mengelola barang, stok, dan pengaturan gerai.
            </p>
          </div>

          <form onSubmit={handlePinSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-pin" className="sr-only">
                PIN Pengelola
              </label>
              <input
                id="admin-pin"
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoFocus
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError(null);
                }}
                placeholder="Masukkan PIN"
                className="w-full min-h-[48px] px-4 py-2 text-center text-lg tracking-widest font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
            </div>

            {pinError && (
              <p role="alert" className="text-xs text-red-600 text-center font-medium">
                {pinError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[46px] bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
            >
              Buka Kelola Barang
            </button>
          </form>

          <button
            type="button"
            onClick={onBackToCatalog}
            className="w-full min-h-[44px] text-xs sm:text-sm font-medium text-slate-500 hover:text-slate-900 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Kembali ke Katalog</span>
          </button>
        </div>
      </div>
    );
  }

  if (!authReady || checkingAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Memeriksa sesi Pengelola...</p>
      </div>
    );
  }

  if (!authUser || !isAuthorizedAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-5 py-8">
        <div className="w-full max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-xs text-center">
          <div className="flex justify-center">
            <img
              src={OFFICIAL_LOGO_URL}
              alt={`Logo ${STORE_NAME}`}
              className="h-14 w-auto object-contain"
            />
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-lg font-bold text-slate-900">
              Verifikasi Akun Pengelola
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Karena katalog ini dibagikan ke seluruh warga secara real-time, masuk
              dengan akun Google Pengelola untuk mengizinkan perubahan data di server.
            </p>
          </div>

          {authUser && !isAuthorizedAdmin && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-800 text-left space-y-2"
            >
              <p>
                Akun <strong>{authUser.email}</strong> belum terdaftar sebagai Pengelola.
                Silakan masuk dengan akun Pengelola utama atau minta Pengelola utama
                mendaftarkan email ini.
              </p>
              <button
                type="button"
                onClick={handleGoogleSignOut}
                className="text-red-700 font-semibold underline cursor-pointer"
              >
                Keluar dan ganti akun
              </button>
            </div>
          )}

          {authError && (
            <p role="alert" className="text-xs text-red-600">
              {authError}
            </p>
          )}

          {!authUser && (
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="w-full min-h-[48px] px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
            >
              Masuk dengan Google Pengelola
            </button>
          )}

          <button
            type="button"
            onClick={onBackToCatalog}
            className="w-full min-h-[44px] text-xs sm:text-sm font-medium text-slate-500 hover:text-slate-900 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Kembali ke Katalog</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackToCatalog}
              aria-label="Kembali ke katalog"
              className="w-9 h-9 flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:border-red-300 hover:text-red-600 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-sm sm:text-base text-slate-900 truncate">
                Kelola Barang (Pengelola)
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGoogleSignOut}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-600 border border-slate-200 rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {statusMessage && (
          <div
            role="status"
            className={`rounded-xl px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 border ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <span>{statusMessage.text}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-xs font-semibold underline shrink-0 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        <div
          role="tablist"
          aria-label="Menu Pengelola"
          className="inline-flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'catalog'}
            onClick={() => setActiveTab('catalog')}
            className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'catalog'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kelola Barang & Pengaturan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reports'}
            onClick={() => setActiveTab('reports')}
            className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'reports'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Laporan Penjualan
          </button>
        </div>

        {activeTab === 'reports' ? (
          <SalesReportSection
            sales={sales}
            isLoadingSales={isLoadingSales}
            products={products}
            orderedCategories={allCategories}
            subsidyCategoryName={subsidyCategoryName}
            onToast={showToast}
          />
        ) : (
          <>
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                      Layanan Antar ke Rumah
                    </h2>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Default tidak aktif (OFF). Di luar jam 08.00 - 17.00 WIB, opsi antar
                      juga otomatis dinonaktifkan untuk pembeli.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.deliveryEnabled}
                    onClick={handleToggleDelivery}
                    className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                      settings.deliveryEnabled
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {settings.deliveryEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
                {!operationalStatus.isOpen && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    Saat ini {operationalStatus.wibTimeFormatted} (di luar jam buka), sehingga
                    di tampilan pembeli opsi antar tetap nonaktif sampai jam 08.00 WIB.
                  </p>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
                <div>
                  <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                    Cadangan Data JSON
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Ekspor atau impor seluruh katalog barang, stok, kategori, dan pengaturan.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="flex-1 min-h-[42px] px-3.5 py-2 bg-white border border-slate-200 hover:border-red-300 hover:text-red-600 text-slate-700 text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Ekspor JSON</span>
                  </button>

                  <label className="flex-1 min-h-[42px] px-3.5 py-2 bg-white border border-slate-200 hover:border-red-300 hover:text-red-600 text-slate-700 text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer">
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>{isBackingUp ? 'Mengimpor...' : 'Impor JSON'}</span>
                    <input
                      ref={backupInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleImportJson}
                      disabled={isBackingUp}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </section>

            <CategoryManagerSection
              products={products}
              settings={settings}
              onToast={showToast}
            />

        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Daftar Barang & Urutan Tampil ({products.length})
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Tandai Bintang untuk barang Prioritas (paling atas), lalu geser atau seret
                posisi barang di dalam kelompoknya.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenAddForm}
              className="min-h-[44px] px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Tambah Barang</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div>
              <label
                htmlFor="default-catalog-sort"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Urutan Awal Saat Pembeli Membuka Katalog
              </label>
              <select
                id="default-catalog-sort"
                value={defaultCatalogSort}
                onChange={(e) =>
                  handleDefaultSortChange(e.target.value as CatalogSortOption)
                }
                className="w-full min-h-[42px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-red-500"
              >
                <option value="prioritas">
                  Pilihan Gerai (Prioritas paling atas, lalu Subsidi & urutan manual)
                </option>
                <option value="terbaru">Terbaru</option>
                <option value="terlaris">Terlaris</option>
                <option value="harga_terendah">Harga Terendah</option>
                <option value="harga_tertinggi">Harga Tertinggi</option>
              </select>
            </div>

            {products.length > 0 && (
              <div>
                <label
                  htmlFor="admin-product-search"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Cari Barang
                </label>
                <input
                  id="admin-product-search"
                  type="search"
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  placeholder="Cari nama atau kategori barang..."
                  className="w-full min-h-[42px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-red-500"
                />
              </div>
            )}
          </div>

          {isSearchingProducts && (
            <p className="text-[11px] text-slate-500">
              Pencarian aktif: hapus kata kunci pencarian untuk menggeser urutan naik/turun
              barang secara menyeluruh.
            </p>
          )}

          {filteredProducts.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              {products.length === 0
                ? 'Belum ada barang. Klik "Tambah Barang" untuk mulai mengisi katalog.'
                : 'Barang yang dicari tidak ditemukan.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {filteredProducts.map((product, index) => {
                const tier = getProductPriorityTier(product, {
                  selectedCategory: 'Semua',
                  subsidyCategoryName,
                });
                const prevSameTier =
                  !isSearchingProducts &&
                  index > 0 &&
                  getProductPriorityTier(filteredProducts[index - 1], {
                    selectedCategory: 'Semua',
                    subsidyCategoryName,
                  }) === tier;
                const nextSameTier =
                  !isSearchingProducts &&
                  index < filteredProducts.length - 1 &&
                  getProductPriorityTier(filteredProducts[index + 1], {
                    selectedCategory: 'Semua',
                    subsidyCategoryName,
                  }) === tier;

                return (
                  <div
                    key={product.id}
                    draggable={!isSearchingProducts && !isReorderingProducts}
                    onDragStart={() => setDraggedProductIndex(index)}
                    onDragOver={(e) => {
                      if (isSearchingProducts) return;
                      e.preventDefault();
                      if (dragOverProductIndex !== index) {
                        setDragOverProductIndex(index);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverProductIndex === index) {
                        setDragOverProductIndex(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (
                        !isSearchingProducts &&
                        draggedProductIndex !== null &&
                        draggedProductIndex !== index
                      ) {
                        void handleMoveProductOrder(draggedProductIndex, index);
                      }
                      setDraggedProductIndex(null);
                      setDragOverProductIndex(null);
                    }}
                    onDragEnd={() => {
                      setDraggedProductIndex(null);
                      setDragOverProductIndex(null);
                    }}
                    className={`p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      dragOverProductIndex === index
                        ? 'bg-red-50/50'
                        : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                      {!isSearchingProducts && (
                        <span
                          title="Seret untuk mengatur urutan"
                          aria-hidden="true"
                          className="text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing hidden sm:inline-flex shrink-0"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>
                      )}

                      <div className="w-16 h-12 rounded-lg bg-slate-100 overflow-hidden shrink-0">
                        {product.imageUrl ? (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            style={getProductImageStyle(product.imageFrame)}
                            className="w-full h-full"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <Package className="w-5 h-5" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {product.name}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {!isSearchingProducts && (
                            <>
                              <span className="tabular-nums font-medium text-slate-600">
                                #{index + 1}
                              </span>
                              {' · '}
                            </>
                          )}
                          {product.isPriority && (
                            <>
                              <span className="font-semibold text-red-600">
                                Prioritas
                              </span>
                              {' · '}
                            </>
                          )}
                          {product.category} · {product.unit} ·{' '}
                          <span className="font-semibold text-red-600 tabular-nums">
                            {formatRupiah(product.price)}
                          </span>{' '}
                          ·{' '}
                          <span className="tabular-nums">
                            Terjual {product.soldCount ?? 0}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2 shrink-0">
                      <div className="flex items-center border border-slate-200 rounded-lg h-9 bg-slate-50">
                        <button
                          type="button"
                          onClick={() => handleQuickStock(product, -1)}
                          disabled={product.stock <= 0}
                          aria-label={`Kurangi stok ${product.name}`}
                          className="w-8 h-full flex items-center justify-center text-slate-700 hover:bg-slate-200 disabled:text-slate-300 rounded-l-lg cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 text-xs font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          Stok {product.stock}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleQuickStock(product, 1)}
                          aria-label={`Tambah stok ${product.name}`}
                          className="w-8 h-full flex items-center justify-center text-slate-700 hover:bg-slate-200 rounded-r-lg cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePriority(product)}
                          aria-pressed={Boolean(product.isPriority)}
                          aria-label={
                            product.isPriority
                              ? `Hapus prioritas ${product.name}`
                              : `Jadikan prioritas ${product.name}`
                          }
                          title={
                            product.isPriority
                              ? 'Prioritas aktif (klik untuk lepas)'
                              : 'Jadikan barang Prioritas (tampil paling atas)'
                          }
                          className={`w-9 h-9 flex items-center justify-center border rounded-lg transition-colors cursor-pointer ${
                            product.isPriority
                              ? 'bg-red-50 border-red-300 text-red-600'
                              : 'bg-white border-slate-200 text-slate-400 hover:border-red-300 hover:text-red-600'
                          }`}
                        >
                          <Star
                            className={`w-4 h-4 ${
                              product.isPriority ? 'fill-red-600' : ''
                            }`}
                          />
                        </button>

                        {!isSearchingProducts && (
                          <>
                            <button
                              type="button"
                              disabled={!prevSameTier || isReorderingProducts}
                              onClick={() => handleMoveProductOrder(index, index - 1)}
                              aria-label={`Naikkan urutan ${product.name}`}
                              title="Geser ke atas"
                              className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg text-slate-600 hover:border-red-300 hover:text-red-600 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={!nextSameTier || isReorderingProducts}
                              onClick={() => handleMoveProductOrder(index, index + 1)}
                              aria-label={`Turunkan urutan ${product.name}`}
                              title="Geser ke bawah"
                              className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg text-slate-600 hover:border-red-300 hover:text-red-600 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenEditForm(product)}
                          aria-label={`Edit ${product.name}`}
                          className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg text-slate-700 hover:border-red-300 hover:text-red-600 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>

                        {confirmDeleteId === product.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(product.id)}
                              className="min-h-[36px] px-2.5 bg-red-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[36px] px-2 bg-slate-100 text-slate-600 text-xs font-medium rounded-lg cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(product.id)}
                            aria-label={`Hapus ${product.name}`}
                            className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg text-slate-500 hover:border-red-300 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Akses Akun Google Pengelola
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Akun utama: {BOOTSTRAPPED_ADMIN_EMAIL}. Tambahkan email Google kasir/pengelola
              lain bila perlu.
            </p>
          </div>

          <form onSubmit={handleAddAdmin} className="flex gap-2">
            <input
              type="email"
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              placeholder="email.pengelola@gmail.com"
              className="flex-1 min-h-[42px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-red-500"
            />
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap cursor-pointer"
            >
              Tambah Email
            </button>
          </form>

          {adminsList.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {adminsList.map((adm) => (
                <span
                  key={adm.email}
                  className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-100 rounded-lg text-xs text-slate-700"
                >
                  <span>{adm.email}</span>
                  {adm.email !== BOOTSTRAPPED_ADMIN_EMAIL && (
                    <button
                      type="button"
                      onClick={() => handleRemoveAdmin(adm.email)}
                      aria-label={`Hapus akses ${adm.email}`}
                      className="text-red-600 font-bold cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </section>
          </>
        )}
      </main>

      {isFormOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={formState.id ? 'Edit Barang' : 'Tambah Barang'}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
        >
          <div className="w-full sm:max-w-lg max-h-[94vh] bg-white rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="font-display text-base font-bold text-slate-900">
                {formState.id ? 'Edit Barang' : 'Tambah Barang Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="text-sm font-medium text-slate-500 hover:text-slate-900 px-2 py-1 cursor-pointer"
              >
                Batal
              </button>
            </div>

            <form
              onSubmit={handleSaveProduct}
              className="flex flex-col flex-1 overflow-hidden"
            >
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                <div>
                  <label
                    htmlFor="prod-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nama Barang <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="prod-name"
                    type="text"
                    required
                    maxLength={120}
                    value={formState.name}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, name: e.target.value }))
                    }
                    placeholder="Contoh: Beras Premium 5 kg"
                    className="w-full min-h-[42px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-red-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="prod-cat"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Kategori
                    </label>
                    <select
                      id="prod-cat"
                      value={formState.category}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, category: e.target.value }))
                      }
                      className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-red-500"
                    >
                      {(formState.category && !allCategories.includes(formState.category)
                        ? [formState.category, ...allCategories]
                        : allCategories
                      ).map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="prod-unit"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Satuan
                    </label>
                    <input
                      id="prod-unit"
                      type="text"
                      list="unit-suggestions"
                      required
                      maxLength={30}
                      value={formState.unit}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, unit: e.target.value }))
                      }
                      placeholder="pcs / kg / liter"
                      className="w-full min-h-[42px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-red-500"
                    />
                    <datalist id="unit-suggestions">
                      {DEFAULT_UNITS.map((u) => (
                        <option key={u} value={u} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="prod-price"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Harga Pas (Rp) <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="prod-price"
                      type="number"
                      min={0}
                      required
                      value={formState.price}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, price: e.target.value }))
                      }
                      placeholder="15000"
                      className="w-full min-h-[42px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm tabular-nums focus:outline-none focus:border-red-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="prod-stock"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Stok <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="prod-stock"
                      type="number"
                      min={0}
                      required
                      value={formState.stock}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, stock: e.target.value }))
                      }
                      className="w-full min-h-[42px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm tabular-nums focus:outline-none focus:border-red-500"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="prod-sold"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Jumlah Terjual
                  </label>
                  <input
                    id="prod-sold"
                    type="number"
                    min={0}
                    required
                    value={formState.soldCount}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, soldCount: e.target.value }))
                    }
                    className="w-full min-h-[42px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm tabular-nums focus:outline-none focus:border-red-500"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Bertambah otomatis saat pembeli memesan, atau ubah manual di sini.
                  </p>
                </div>

                <label className="flex items-start gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.isPriority}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, isPriority: e.target.checked }))
                    }
                    className="mt-0.5 w-4 h-4 accent-red-600 shrink-0"
                  />
                  <div>
                    <span className="block text-xs font-semibold text-slate-900">
                      Jadikan Barang Prioritas (Tampil di Paling Atas)
                    </span>
                    <span className="block text-[11px] text-slate-500 mt-0.5">
                      Barang prioritas selalu tampil lebih dulu di atas Barang Subsidi
                      maupun barang reguler saat pembeli melihat pilihan utama.
                    </span>
                  </div>
                </label>

                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Foto Barang & Bingkai
                    </span>
                    <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((p) => ({ ...p, imageSource: 'upload' }))
                        }
                        className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                          formState.imageSource === 'upload'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Galeri HP
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((p) => ({ ...p, imageSource: 'url' }))
                        }
                        className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                          formState.imageSource === 'url'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        URL Gambar
                      </button>
                    </div>
                  </div>

                  {formState.imageSource === 'upload' ? (
                    <label className="min-h-[44px] px-4 py-2.5 border border-dashed border-slate-300 hover:border-red-400 rounded-xl flex items-center justify-center gap-2 text-xs sm:text-sm font-medium text-slate-700 cursor-pointer bg-slate-50">
                      <Upload className="w-4 h-4 text-red-600" aria-hidden="true" />
                      <span>Pilih Foto dari Galeri HP / Perangkat</span>
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoFileChange}
                        className="hidden"
                      />
                    </label>
                  ) : (
                    <input
                      type="url"
                      value={
                        formState.imageUrl.startsWith('data:') ? '' : formState.imageUrl
                      }
                      onChange={(e) => {
                        setBgError(null);
                        const val = e.target.value;
                        setFormState((p) => ({
                          ...p,
                          imageUrl: val,
                          originalImageUrl: val,
                          bgRemoved: false,
                        }));
                      }}
                      placeholder="https://contoh.com/foto-produk.jpg"
                      className="w-full min-h-[42px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-red-500"
                    />
                  )}

                  {formState.imageUrl && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-600">
                          Pratinjau Kartu Katalog
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setBgError(null);
                            setFormState((p) => ({
                              ...p,
                              imageUrl: '',
                              originalImageUrl: '',
                              bgRemoved: false,
                              imageFrame: { ...DEFAULT_IMAGE_FRAME },
                            }));
                          }}
                          className="text-xs text-red-600 font-medium cursor-pointer"
                        >
                          Hapus Foto
                        </button>
                      </div>

                      <div className="w-44 mx-auto aspect-[4/3] bg-white border border-slate-200 rounded-lg overflow-hidden">
                        <img
                          src={formState.imageUrl}
                          alt="Pratinjau foto barang"
                          referrerPolicy="no-referrer"
                          style={getProductImageStyle(formState.imageFrame)}
                          className="w-full h-full"
                        />
                      </div>

                      <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {!formState.bgRemoved ? (
                            <button
                              type="button"
                              disabled={isProcessingBg}
                              onClick={() => handleRemoveBackground()}
                              className="w-full min-h-[38px] px-3 py-1.5 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                {isProcessingBg
                                  ? 'Membersihkan...'
                                  : 'Hapus Background (Latar Putih)'}
                              </span>
                            </button>
                          ) : (
                            <>
                              <span className="text-xs font-semibold text-emerald-700">
                                Latar putih diterapkan
                              </span>
                              <button
                                type="button"
                                onClick={handleRevertOriginalPhoto}
                                className="text-xs font-semibold text-slate-600 hover:text-red-600 underline cursor-pointer"
                              >
                                Gunakan Foto Asli
                              </button>
                            </>
                          )}
                        </div>

                        {formState.bgRemoved && (
                          <label className="block text-xs text-slate-600 pt-1">
                            Toleransi Pembersih ({formState.bgTolerance})
                            <input
                              type="range"
                              min={15}
                              max={85}
                              step={1}
                              value={formState.bgTolerance}
                              onChange={(e) => {
                                const nextTol = Number(e.target.value);
                                setFormState((p) => ({
                                  ...p,
                                  bgTolerance: nextTol,
                                }));
                                void handleRemoveBackground(nextTol);
                              }}
                              className="w-full accent-red-600"
                            />
                          </label>
                        )}

                        {bgError && (
                          <p role="alert" className="text-[11px] text-red-600 leading-snug">
                            {bgError}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-600">Bingkai:</span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setFormState((p) => ({
                                ...p,
                                imageFrame: { ...p.imageFrame, fit: 'contain' },
                              }))
                            }
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                              formState.imageFrame.fit === 'contain'
                                ? 'bg-red-600 text-white border-red-600'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            Pas / Utuh
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFormState((p) => ({
                                ...p,
                                imageFrame: { ...p.imageFrame, fit: 'cover' },
                              }))
                            }
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                              formState.imageFrame.fit === 'cover'
                                ? 'bg-red-600 text-white border-red-600'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            Penuh
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="block text-xs text-slate-600">
                          Geser Kiri / Kanan ({formState.imageFrame.posX}%)
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={formState.imageFrame.posX}
                            onChange={(e) =>
                              setFormState((p) => ({
                                ...p,
                                imageFrame: {
                                  ...p.imageFrame,
                                  posX: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-red-600"
                          />
                        </label>

                        <label className="block text-xs text-slate-600">
                          Geser Atas / Bawah ({formState.imageFrame.posY}%)
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={formState.imageFrame.posY}
                            onChange={(e) =>
                              setFormState((p) => ({
                                ...p,
                                imageFrame: {
                                  ...p.imageFrame,
                                  posY: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-red-600"
                          />
                        </label>

                        <label className="block text-xs text-slate-600">
                          Zoom ({formState.imageFrame.zoom.toFixed(2)}x)
                          <input
                            type="range"
                            min={1}
                            max={2.5}
                            step={0.05}
                            value={formState.imageFrame.zoom}
                            onChange={(e) =>
                              setFormState((p) => ({
                                ...p,
                                imageFrame: {
                                  ...p.imageFrame,
                                  zoom: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-red-600"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() =>
                            setFormState((p) => ({
                              ...p,
                              imageFrame: { ...DEFAULT_IMAGE_FRAME },
                            }))
                          }
                          className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-red-600 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset Bingkai</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="p-4 border-t border-slate-200 bg-white shrink-0">
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="w-full min-h-[46px] bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  {isSavingProduct ? 'Menyimpan...' : 'Simpan Barang'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
