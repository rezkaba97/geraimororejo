import {
  Calendar,
  Download,
  Minus,
  Plus,
  ReceiptText,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { deleteSaleById, recordManualSale } from '../services/storeService';
import {
  CartItem,
  DeliveryMethod,
  Product,
  SaleRecord,
  STORE_NAME,
} from '../types';
import {
  downloadSalesExcel,
  filterSalesReport,
  getCurrentWibMonthStr,
  getTodayWibDateStr,
  getWeekBoundsWib,
  ReportPeriod,
} from '../utils/salesReport';
import { formatRupiah } from '../utils/storeHelpers';

interface SalesReportSectionProps {
  sales: SaleRecord[];
  isLoadingSales: boolean;
  products: Product[];
  orderedCategories: string[];
  subsidyCategoryName: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const PERIOD_OPTIONS: Array<{ value: ReportPeriod; label: string }> = [
  { value: 'harian', label: 'Harian' },
  { value: 'mingguan', label: 'Mingguan' },
  { value: 'bulanan', label: 'Bulanan' },
  { value: 'keseluruhan', label: 'Keseluruhan' },
];

export function SalesReportSection({
  sales,
  isLoadingSales,
  products,
  orderedCategories,
  subsidyCategoryName,
  onToast,
}: SalesReportSectionProps) {
  const [period, setPeriod] = useState<ReportPeriod>('harian');
  const [dateStr, setDateStr] = useState<string>(() => getTodayWibDateStr());
  const [monthStr, setMonthStr] = useState<string>(() => getCurrentWibMonthStr());
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [confirmDeleteSaleId, setConfirmDeleteSaleId] = useState<string | null>(
    null
  );

  // Manual sale modal state
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [manualSearch, setManualSearch] = useState('');
  const [manualItems, setManualItems] = useState<CartItem[]>([]);
  const [manualBuyerName, setManualBuyerName] = useState('');
  const [manualDeliveryMethod, setManualDeliveryMethod] =
    useState<DeliveryMethod>('pickup');
  const [manualAddress, setManualAddress] = useState('');
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);

  const filterCategories = useMemo(() => {
    const fromSales = sales.flatMap((s) => s.categories);
    return Array.from(new Set([...orderedCategories, ...fromSales])).filter(Boolean);
  }, [orderedCategories, sales]);

  const report = useMemo(
    () =>
      filterSalesReport(sales, {
        period,
        dateStr,
        monthStr,
        category: selectedCategory,
      }),
    [sales, period, dateStr, monthStr, selectedCategory]
  );

  const periodLabel = useMemo(() => {
    if (period === 'harian') {
      return `Harian (${dateStr})`;
    }
    if (period === 'mingguan') {
      const bounds = getWeekBoundsWib(dateStr);
      return `Mingguan (${bounds.startLabel} - ${bounds.endLabel})`;
    }
    if (period === 'bulanan') {
      return `Bulanan (${monthStr})`;
    }
    return 'Keseluruhan Transaksi';
  }, [period, dateStr, monthStr]);

  const handleDownloadExcel = () => {
    try {
      const fileName = downloadSalesExcel(report, {
        storeName: STORE_NAME,
        period,
        periodLabel,
        category: selectedCategory,
      });
      onToast('success', `Laporan Excel "${fileName}" berhasil diunduh.`);
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat file Excel.'
      );
    }
  };

  const handleDeleteSale = async (saleId: string) => {
    try {
      await deleteSaleById(saleId);
      setConfirmDeleteSaleId(null);
      onToast('success', 'Catatan transaksi dihapus.');
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menghapus catatan transaksi.'
      );
    }
  };

  // Manual sale helpers
  const availableProducts = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    return products
      .filter((p) => p.stock > 0)
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      );
  }, [products, manualSearch]);

  const manualQtyById = useMemo(() => {
    const m = new Map<string, number>();
    for (const item of manualItems) {
      m.set(item.productId, item.quantity);
    }
    return m;
  }, [manualItems]);

  const manualTotal = useMemo(() => {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    return manualItems.reduce((sum, item) => {
      const p = prodMap.get(item.productId);
      return sum + (p ? p.price * item.quantity : 0);
    }, 0);
  }, [manualItems, products]);

  const handleAdjustManualQty = (product: Product, delta: number) => {
    const isSubsidy =
      Boolean(subsidyCategoryName) && product.category === subsidyCategoryName;
    const maxAllowed = isSubsidy ? Math.min(1, product.stock) : product.stock;

    setManualItems((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      const currQty = existing?.quantity ?? 0;
      const nextQty = Math.min(maxAllowed, currQty + delta);
      if (nextQty <= 0) {
        return prev.filter((i) => i.productId !== product.id);
      }
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: nextQty } : i
        );
      }
      return [...prev, { productId: product.id, quantity: nextQty }];
    });
  };

  const handleOpenManualModal = () => {
    setManualSearch('');
    setManualItems([]);
    setManualBuyerName('');
    setManualDeliveryMethod('pickup');
    setManualAddress('');
    setIsManualOpen(true);
  };

  const handleSubmitManualSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (manualItems.length === 0) {
      onToast('error', 'Pilih minimal 1 barang untuk dicatat.');
      return;
    }
    setIsSubmittingManual(true);
    try {
      await recordManualSale({
        cartItems: manualItems,
        buyerName: manualBuyerName.trim() || 'Pembeli Langsung di Gerai',
        deliveryMethod: manualDeliveryMethod,
        address: manualDeliveryMethod === 'delivery' ? manualAddress.trim() : '',
        subsidyCategoryName,
      });
      setIsManualOpen(false);
      onToast('success', 'Penjualan kasir manual berhasil dicatat & stok diperbarui.');
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Gagal mencatat penjualan manual.'
      );
    } finally {
      setIsSubmittingManual(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Laporan Penjualan
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Pantau transaksi WhatsApp dan kasir manual, lalu unduh rekap Excel (.xlsx).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenManualModal}
              className="min-h-[42px] px-3.5 py-2 bg-white border border-slate-200 hover:border-red-300 hover:text-red-600 text-slate-700 text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Catat Penjualan Manual</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadExcel}
              className="min-h-[42px] px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          <div className="md:col-span-2 space-y-2">
            <span className="block text-[11px] font-semibold text-slate-600">
              Periode Transaksi
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl">
                {PERIOD_OPTIONS.map((opt) => {
                  const active = period === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPeriod(opt.value)}
                      className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {(period === 'harian' || period === 'mingguan') && (
                <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 min-h-[42px]">
                  <Calendar className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  <input
                    type="date"
                    value={dateStr}
                    aria-label="Pilih tanggal laporan"
                    onChange={(e) => setDateStr(e.target.value)}
                    className="text-xs sm:text-sm font-medium text-slate-800 bg-transparent focus:outline-none"
                  />
                </div>
              )}

              {period === 'bulanan' && (
                <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 min-h-[42px]">
                  <Calendar className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  <input
                    type="month"
                    value={monthStr}
                    aria-label="Pilih bulan laporan"
                    onChange={(e) => setMonthStr(e.target.value)}
                    className="text-xs sm:text-sm font-medium text-slate-800 bg-transparent focus:outline-none"
                  />
                </div>
              )}
            </div>
            {period === 'mingguan' && (
              <p className="text-[11px] text-slate-500">
                Rentang minggu aktif: {getWeekBoundsWib(dateStr).startLabel} s/d{' '}
                {getWeekBoundsWib(dateStr).endLabel}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label
              htmlFor="report-category-filter"
              className="block text-[11px] font-semibold text-slate-600"
            >
              Filter Kategori (Tampilan & Excel)
            </label>
            <select
              id="report-category-filter"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-red-500"
            >
              <option value="Semua">Semua Kategori</option>
              {filterCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/60">
            <p className="text-[11px] font-medium text-slate-500">Total Omzet</p>
            <p className="font-display text-lg sm:text-xl font-bold text-red-600 tabular-nums mt-0.5">
              {formatRupiah(report.summary.totalRevenue)}
            </p>
          </div>
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/60">
            <p className="text-[11px] font-medium text-slate-500">Jumlah Transaksi</p>
            <p className="font-display text-lg sm:text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {report.summary.transactionCount}
            </p>
          </div>
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/60">
            <p className="text-[11px] font-medium text-slate-500">Total Unit Terjual</p>
            <p className="font-display text-lg sm:text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {report.summary.totalUnits}
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
            Daftar Transaksi ({report.rows.length})
          </h3>
          <span className="text-xs text-slate-500 truncate">{periodLabel}</span>
        </div>

        {isLoadingSales ? (
          <div className="space-y-2 py-4">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-14 rounded-xl bg-slate-100 animate-pulse"
              />
            ))}
          </div>
        ) : report.rows.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <ReceiptText className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800">
                Belum ada transaksi pada periode ini
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Pesanan WhatsApp pembeli maupun penjualan kasir manual akan otomatis
                tercatat di sini dan siap diunduh ke Excel.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenManualModal}
              className="min-h-[40px] px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              Catat Penjualan Manual
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {report.rows.map((row) => (
              <div
                key={row.saleId}
                className="p-3.5 sm:p-4 bg-white flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="font-semibold text-slate-900 text-sm">
                      {row.buyerName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {row.source === 'whatsapp' ? 'WhatsApp' : 'Kasir Manual'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {row.deliveryMethod === 'delivery'
                        ? `Antar (${row.address || '-'})`
                        : 'Ambil di Gerai'}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {row.createdAtLabel} · ID {row.saleId}
                  </p>

                  <ul className="text-xs text-slate-700 space-y-0.5 pt-1">
                    {row.items.map((item, i) => (
                      <li key={`${row.saleId}-${item.productId}-${i}`} className="tabular-nums">
                        {item.productName} ({item.category}) × {item.quantity} {item.unit} ={' '}
                        <span className="font-semibold text-slate-900">
                          {formatRupiah(item.subtotal)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-center justify-between sm:flex-col sm:items-end gap-2 shrink-0">
                  <div className="text-left sm:text-right">
                    <p className="text-sm sm:text-base font-bold text-red-600 tabular-nums">
                      {formatRupiah(row.filteredAmount)}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {row.filteredUnits} unit
                    </p>
                  </div>

                  {confirmDeleteSaleId === row.saleId ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDeleteSale(row.saleId)}
                        className="min-h-[34px] px-2.5 bg-red-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSaleId(null)}
                        className="min-h-[34px] px-2 bg-slate-100 text-slate-600 text-xs font-medium rounded-lg cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSaleId(row.saleId)}
                      aria-label={`Hapus transaksi ${row.buyerName}`}
                      className="w-8 h-8 flex items-center justify-center border border-slate-200 rounded-lg text-slate-400 hover:border-red-300 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {isManualOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Catat Penjualan Manual"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
        >
          <div className="w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="font-display text-base font-bold text-slate-900">
                Catat Penjualan Kasir Manual
              </h2>
              <button
                type="button"
                onClick={() => setIsManualOpen(false)}
                aria-label="Tutup form penjualan manual"
                className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitManualSale}
              className="flex flex-col flex-1 overflow-hidden"
            >
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                <div>
                  <label
                    htmlFor="manual-buyer"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nama Pembeli (opsional)
                  </label>
                  <input
                    id="manual-buyer"
                    type="text"
                    maxLength={80}
                    value={manualBuyerName}
                    onChange={(e) => setManualBuyerName(e.target.value)}
                    placeholder="Kosongkan untuk: Pembeli Langsung di Gerai"
                    className="w-full min-h-[42px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-red-500"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-1">
                    Pengambilan
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setManualDeliveryMethod('pickup')}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                        manualDeliveryMethod === 'pickup'
                          ? 'bg-red-50 border-red-600 text-red-700'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      Ambil di Gerai
                    </button>
                    <button
                      type="button"
                      onClick={() => setManualDeliveryMethod('delivery')}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                        manualDeliveryMethod === 'delivery'
                          ? 'bg-red-50 border-red-600 text-red-700'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      Antar ke Alamat
                    </button>
                  </div>
                </div>

                {manualDeliveryMethod === 'delivery' && (
                  <div>
                    <label
                      htmlFor="manual-address"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Alamat Pengantaran
                    </label>
                    <input
                      id="manual-address"
                      type="text"
                      maxLength={240}
                      value={manualAddress}
                      onChange={(e) => setManualAddress(e.target.value)}
                      placeholder="Contoh: Karang Gawang RT 02"
                      className="w-full min-h-[42px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-red-500"
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Pilih Barang Terjual
                    </span>
                    <span className="text-xs font-bold text-red-600 tabular-nums">
                      Total: {formatRupiah(manualTotal)}
                    </span>
                  </div>

                  <input
                    type="search"
                    value={manualSearch}
                    onChange={(e) => setManualSearch(e.target.value)}
                    placeholder="Cari barang tersedia..."
                    className="w-full min-h-[38px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-red-500"
                  />

                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {availableProducts.length === 0 ? (
                      <p className="p-4 text-center text-xs text-slate-500">
                        Tidak ada barang dengan stok tersedia.
                      </p>
                    ) : (
                      availableProducts.map((prod) => {
                        const qty = manualQtyById.get(prod.id) ?? 0;
                        const isSubsidy =
                          Boolean(subsidyCategoryName) &&
                          prod.category === subsidyCategoryName;
                        const maxAllowed = isSubsidy
                          ? Math.min(1, prod.stock)
                          : prod.stock;
                        return (
                          <div
                            key={prod.id}
                            className="p-2.5 flex items-center justify-between gap-2 bg-white"
                          >
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                {prod.name}
                              </p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {prod.category} · {formatRupiah(prod.price)} · Stok{' '}
                                {prod.stock}
                              </p>
                            </div>
                            <div className="flex items-center border border-slate-200 rounded-lg h-9 shrink-0">
                              <button
                                type="button"
                                disabled={qty <= 0}
                                onClick={() => handleAdjustManualQty(prod, -1)}
                                aria-label={`Kurangi ${prod.name}`}
                                className="w-8 h-full flex items-center justify-center text-slate-700 disabled:text-slate-300 cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-7 text-center text-xs font-bold tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                disabled={qty >= maxAllowed}
                                onClick={() => handleAdjustManualQty(prod, 1)}
                                aria-label={`Tambah ${prod.name}`}
                                className="w-8 h-full flex items-center justify-center text-slate-700 disabled:text-slate-300 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsManualOpen(false)}
                  className="min-h-[42px] px-4 py-2 border border-slate-200 text-slate-700 text-xs sm:text-sm font-medium rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingManual || manualItems.length === 0}
                  className="min-h-[42px] px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs sm:text-sm font-semibold rounded-xl cursor-pointer"
                >
                  {isSubmittingManual ? 'Menyimpan...' : 'Simpan Transaksi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
