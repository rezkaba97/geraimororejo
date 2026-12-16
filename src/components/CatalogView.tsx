import {
  AlertCircle,
  Check,
  Info,
  Minus,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CartItem,
  CatalogSortOption,
  OFFICIAL_LOGO_URL,
  Product,
  STORE_NAME,
  SUBSIDY_WARNING_TEXT,
} from '../types';
import {
  formatRupiah,
  getProductImageStyle,
  OperationalStatus,
  sortCatalogProducts,
} from '../utils/storeHelpers';

const SORT_OPTIONS: Array<{ value: CatalogSortOption; label: string }> = [
  { value: 'prioritas', label: 'Pilihan Gerai' },
  { value: 'terbaru', label: 'Terbaru' },
  { value: 'terlaris', label: 'Terlaris' },
  { value: 'harga_terendah', label: 'Harga Terendah' },
  { value: 'harga_tertinggi', label: 'Harga Tertinggi' },
];

interface CatalogViewProps {
  products: Product[];
  orderedCategories: string[];
  defaultCategory: string;
  defaultSort: CatalogSortOption;
  subsidyCategoryName: string;
  cart: CartItem[];
  isLoading: boolean;
  operationalStatus: OperationalStatus;
  onAddToCart: (product: Product) => void;
  onUpdateCartQuantity: (product: Product, delta: number) => void;
  onOpenAdmin: () => void;
  onOpenCover: () => void;
}

export function CatalogView({
  products,
  orderedCategories,
  defaultCategory,
  defaultSort,
  subsidyCategoryName,
  cart,
  isLoading,
  operationalStatus,
  onAddToCart,
  onUpdateCartQuantity,
  onOpenAdmin,
  onOpenCover,
}: CatalogViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(defaultCategory || 'Semua');
  const userPickedCategoryRef = useRef(false);
  const [sortBy, setSortBy] = useState<CatalogSortOption>(defaultSort);
  const userPickedSortRef = useRef(false);
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const [activeSubsidyPopup, setActiveSubsidyPopup] = useState<{
    productId: string;
    mode: 'add' | 'info';
  } | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!userPickedCategoryRef.current) {
      setSelectedCategory(defaultCategory || 'Semua');
    }
  }, [defaultCategory]);

  useEffect(() => {
    if (!userPickedSortRef.current) {
      setSortBy(defaultSort);
    }
  }, [defaultSort]);

  useEffect(() => {
    if (!isSortMenuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        sortMenuRef.current &&
        !sortMenuRef.current.contains(event.target as Node)
      ) {
        setIsSortMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsSortMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSortMenuOpen]);

  const categories = useMemo(() => {
    return Array.from(new Set(['Semua', ...orderedCategories]));
  }, [orderedCategories]);

  const cartQtyById = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      map.set(item.productId, item.quantity);
    }
    return map;
  }, [cart]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = products.filter((p) => {
      const matchCat =
        selectedCategory === 'Semua' || p.category === selectedCategory;
      const matchQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.unit.toLowerCase().includes(q);
      return matchCat && matchQuery;
    });

    return sortCatalogProducts(filtered, {
      sortBy,
      selectedCategory,
      subsidyCategoryName,
    });
  }, [products, searchQuery, selectedCategory, sortBy, subsidyCategoryName]);

  const handleSelectCategory = (cat: string) => {
    userPickedCategoryRef.current = true;
    setSelectedCategory(cat);
  };

  const activeSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === sortBy)?.label ?? 'Pilihan Gerai';
  const hasCustomSort = sortBy !== defaultSort;

  const handleSelectSort = (nextSort: CatalogSortOption) => {
    userPickedSortRef.current = true;
    setSortBy(nextSort);
    setIsSortMenuOpen(false);
  };

  const handleRegularOrSubsidyAddClick = (product: Product) => {
    if (product.stock <= 0) return;
    if (subsidyCategoryName && product.category === subsidyCategoryName) {
      setActiveSubsidyPopup({ productId: product.id, mode: 'add' });
      return;
    }
    onAddToCart(product);
  };

  return (
    <div className="min-h-screen bg-slate-50/60 pb-28">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onOpenCover}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <img
              src={OFFICIAL_LOGO_URL}
              alt={`Logo ${STORE_NAME}`}
              className="h-8 w-auto object-contain shrink-0"
            />
            <span className="font-display font-bold text-sm sm:text-base text-slate-900 truncate">
              {STORE_NAME}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenAdmin}
            className="min-h-[38px] px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:border-red-300 hover:text-red-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Kelola Barang
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 space-y-4">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama barang..."
                aria-label="Cari barang"
                className="w-full min-h-[44px] pl-10 pr-10 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div ref={sortMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setIsSortMenuOpen((prev) => !prev)}
                aria-label={`Filter dan urutkan (${activeSortLabel})`}
                title={`Urutkan: ${activeSortLabel}`}
                aria-haspopup="menu"
                aria-expanded={isSortMenuOpen}
                className={`w-11 h-11 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                  isSortMenuOpen || hasCustomSort
                    ? 'bg-red-50 border-red-400 text-red-600'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <SlidersHorizontal className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>

              {isSortMenuOpen && (
                <div
                  role="menu"
                  aria-label="Urutkan tampilan"
                  className="absolute right-0 top-full mt-2 z-30 w-52 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5"
                >
                  <div className="px-3 py-1.5 text-xs font-medium text-slate-400 border-b border-slate-100">
                    Urutkan tampilan
                  </div>
                  <div className="py-1">
                    {SORT_OPTIONS.map((opt) => {
                      const isSelected = sortBy === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          onClick={() => handleSelectSort(opt.value)}
                          className={`w-full min-h-[40px] px-3 py-2 text-left text-sm flex items-center justify-between gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                            isSelected
                              ? 'bg-red-50/70 text-red-600 font-semibold'
                              : 'text-slate-700 hover:bg-slate-50 font-medium'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {isSelected && (
                            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Kategori barang"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
          >
            {categories.map((cat) => {
              const isActive = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectCategory(cat)}
                  className={`min-h-[38px] px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-red-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {!operationalStatus.isOpen && (
          <div
            role="status"
            className="bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs sm:text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>Pengambilan atau pengantaran dilakukan besok saat jam buka</span>
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-slate-100" />
                <div className="p-3 space-y-2">
                  <div className="h-3 bg-slate-100 rounded w-1/2" />
                  <div className="h-4 bg-slate-100 rounded w-5/6" />
                  <div className="h-4 bg-slate-100 rounded w-1/3" />
                  <div className="h-9 bg-slate-100 rounded-lg mt-2" />
                </div>
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md mx-auto my-8 space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <Package className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Katalog barang masih kosong
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Pengelola belum menambahkan barang ke etalase. Silakan tambahkan barang
              melalui menu Kelola Barang.
            </p>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="min-h-[44px] px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
            >
              Kelola Barang
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md mx-auto my-8 space-y-3">
            <p className="text-sm text-slate-600">
              Tidak ada barang yang sesuai dengan pencarian atau kategori terpilih.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('Semua');
              }}
              className="min-h-[40px] px-4 py-2 border border-slate-200 text-slate-700 hover:border-red-300 hover:text-red-600 text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              Tampilkan Semua Barang
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {filteredProducts.map((product) => {
              const qtyInCart = cartQtyById.get(product.id) ?? 0;
              const isSubsidy = Boolean(subsidyCategoryName) && product.category === subsidyCategoryName;
              const maxAllowed = isSubsidy
                ? Math.min(1, product.stock)
                : product.stock;
              const showPopup = activeSubsidyPopup?.productId === product.id;
              const showImage = Boolean(product.imageUrl) && !brokenImages[product.id];

              return (
                <article
                  key={product.id}
                  className="relative bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-[4/3] bg-white border-b border-slate-100 overflow-hidden">
                    {showImage ? (
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [product.id]: true }))
                        }
                        style={getProductImageStyle(product.imageFrame)}
                        className="w-full h-full"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-3 text-center">
                        <Package className="w-7 h-7 mb-1" aria-hidden="true" />
                        <span className="text-[11px] font-medium line-clamp-1">
                          {product.name}
                        </span>
                      </div>
                    )}

                    {isSubsidy && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveSubsidyPopup({
                            productId: product.id,
                            mode: qtyInCart > 0 || product.stock <= 0 ? 'info' : 'add',
                          })
                        }
                        aria-label={`Ketentuan barang subsidi untuk ${product.name}`}
                        className="absolute top-2 right-2 w-8 h-8 rounded-full bg-white/95 border border-slate-200 text-red-600 flex items-center justify-center shadow-sm hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Info className="w-4 h-4" />
                      </button>
                    )}

                    {showPopup && (
                      <div
                        role="dialog"
                        aria-label="Ketentuan Barang Subsidi"
                        className="absolute inset-0 z-20 bg-white/95 backdrop-blur-xs p-2.5 sm:p-3 flex flex-col justify-between text-left border-b border-red-200"
                      >
                        <p className="text-[11px] sm:text-xs font-medium text-slate-800 leading-snug overflow-y-auto">
                          {SUBSIDY_WARNING_TEXT}
                        </p>
                        <div className="flex items-center gap-1.5 pt-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setActiveSubsidyPopup(null)}
                            className="flex-1 min-h-[34px] px-2 py-1 text-[11px] sm:text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                          >
                            Tutup
                          </button>
                          {activeSubsidyPopup.mode === 'add' &&
                            qtyInCart === 0 &&
                            product.stock > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onAddToCart(product);
                                  setActiveSubsidyPopup(null);
                                }}
                                className="flex-[1.4] min-h-[34px] px-2 py-1 text-[11px] sm:text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer whitespace-nowrap"
                              >
                                Lanjut Tambah
                              </button>
                            )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="p-3 sm:p-3.5 flex flex-col flex-1 justify-between gap-2.5">
                    <div className="space-y-1">
                      <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                        {product.isPriority && (
                          <>
                            <span className="font-semibold text-red-600">Prioritas</span>
                            <span aria-hidden="true"> · </span>
                          </>
                        )}
                        {product.category}
                        <span aria-hidden="true"> · </span>
                        {product.unit}
                      </p>
                      <h3 className="text-sm sm:text-[15px] font-semibold text-slate-900 leading-snug line-clamp-2">
                        {product.name}
                      </h3>
                    </div>

                    <div className="space-y-2">
                      <div className="space-y-0.5">
                        <div className="text-sm sm:text-base font-bold text-red-600 tabular-nums">
                          {formatRupiah(product.price)}
                        </div>
                        <p className="text-[11px] sm:text-xs font-medium tabular-nums text-slate-500">
                          <span
                            className={
                              product.stock > 0 ? 'text-slate-600' : 'text-red-600'
                            }
                          >
                            {product.stock > 0 ? `Stok ${product.stock}` : 'Habis'}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>Terjual {product.soldCount ?? 0}</span>
                        </p>
                      </div>

                      {product.stock <= 0 ? (
                        <button
                          type="button"
                          disabled
                          className="w-full min-h-[40px] px-3 py-1.5 bg-slate-100 text-slate-400 text-xs sm:text-sm font-medium rounded-lg cursor-not-allowed"
                        >
                          Habis
                        </button>
                      ) : qtyInCart === 0 ? (
                        <button
                          type="button"
                          onClick={() => handleRegularOrSubsidyAddClick(product)}
                          className="w-full min-h-[40px] px-3 py-1.5 bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer"
                        >
                          + Tambah
                        </button>
                      ) : (
                        <div>
                          <div className="flex items-center justify-between border border-red-200 bg-red-50/60 rounded-lg min-h-[40px] px-1">
                            <button
                              type="button"
                              onClick={() => onUpdateCartQuantity(product, -1)}
                              aria-label={`Kurangi ${product.name}`}
                              className="w-9 h-9 flex items-center justify-center text-red-700 hover:bg-red-100 rounded-md transition-colors cursor-pointer"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="text-sm font-bold text-slate-900 tabular-nums">
                              {qtyInCart}
                            </span>
                            <button
                              type="button"
                              disabled={qtyInCart >= maxAllowed}
                              onClick={() => onUpdateCartQuantity(product, 1)}
                              aria-label={`Tambah ${product.name}`}
                              className={`w-9 h-9 flex items-center justify-center rounded-md transition-colors ${
                                qtyInCart >= maxAllowed
                                  ? 'text-slate-300 cursor-not-allowed'
                                  : 'text-red-700 hover:bg-red-100 cursor-pointer'
                              }`}
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                          {isSubsidy && (
                            <p className="text-[11px] text-slate-500 mt-1 text-center">
                              Maks. 1 item per pesanan
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
