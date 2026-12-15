import {
  Check,
  Copy,
  ExternalLink,
  Minus,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CartItem, Product } from '../types';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  formatRupiah,
  getProductImageStyle,
  OperationalStatus,
} from '../utils/storeHelpers';

interface CartDrawerProps {
  cart: CartItem[];
  products: Product[];
  deliveryEnabled: boolean;
  subsidyCategoryName: string;
  operationalStatus: OperationalStatus;
  onUpdateQuantity: (product: Product, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onCheckout: (payload: {
    buyerName: string;
    deliveryMethod: 'pickup' | 'delivery';
    address: string;
  }) => Promise<{ waUrl: string; message: string }>;
}

export function CartDrawer({
  cart,
  products,
  deliveryEnabled,
  subsidyCategoryName,
  operationalStatus,
  onUpdateQuantity,
  onRemoveItem,
  onCheckout,
}: CartDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [buyerName, setBuyerName] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<'pickup' | 'delivery'>('pickup');
  const [address, setAddress] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    waUrl: string;
    message: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const canDeliver = deliveryEnabled && operationalStatus.isOpen;

  useEffect(() => {
    if (!canDeliver && deliveryMethod === 'delivery') {
      setDeliveryMethod('pickup');
    }
  }, [canDeliver, deliveryMethod]);

  const resolvedItems = useMemo(() => {
    const productMap = new Map(products.map((p) => [p.id, p]));
    return cart
      .map((item) => {
        const product = productMap.get(item.productId);
        if (!product) return null;
        return { product, quantity: item.quantity };
      })
      .filter((x): x is { product: Product; quantity: number } => x !== null);
  }, [cart, products]);

  const totalItems = useMemo(
    () => resolvedItems.reduce((sum, item) => sum + item.quantity, 0),
    [resolvedItems]
  );

  const totalPrice = useMemo(
    () =>
      resolvedItems.reduce(
        (sum, item) => sum + item.product.price * item.quantity,
        0
      ),
    [resolvedItems]
  );

  const handleOpen = () => {
    setFormError(null);
    setSubmittedReceipt(null);
    setIsOpen(true);
  };

  const handleClose = () => {
    setIsOpen(false);
    setSubmittedReceipt(null);
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!buyerName.trim()) {
      setFormError('Nama pembeli wajib diisi.');
      return;
    }

    if (deliveryMethod === 'delivery' && !canDeliver) {
      setDeliveryMethod('pickup');
      setFormError('Opsi antar ke rumah saat ini tidak tersedia.');
      return;
    }

    if (deliveryMethod === 'delivery' && !address.trim()) {
      setFormError('Alamat pengantaran wajib diisi.');
      return;
    }

    if (resolvedItems.length === 0) {
      setFormError('Keranjang belanja masih kosong.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await onCheckout({
        buyerName: buyerName.trim(),
        deliveryMethod,
        address: address.trim(),
      });
      setSubmittedReceipt(result);

      const anchor = document.createElement('a');
      anchor.href = result.waUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal memproses pesanan. Silakan coba lagi.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyReceipt = async () => {
    if (!submittedReceipt) return;
    try {
      await navigator.clipboard.writeText(submittedReceipt.message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  if (totalItems === 0 && !isOpen) {
    return null;
  }

  const previewUrl =
    submittedReceipt?.waUrl ??
    buildWhatsAppUrl(
      buildWhatsAppOrderMessage({
        buyerName: buyerName || 'Pembeli',
        deliveryMethod,
        address,
        items: resolvedItems,
        totalAmount: totalPrice,
      })
    );

  return (
    <>
      {totalItems > 0 && !isOpen && (
        <div className="fixed bottom-3 left-0 right-0 z-40 px-4 pointer-events-none">
          <div className="max-w-2xl mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={handleOpen}
              className="w-full h-14 px-4 bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white rounded-xl shadow-lg shadow-red-900/15 flex items-center justify-between gap-3 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ShoppingBag className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="text-sm font-semibold tabular-nums truncate">
                  {totalItems} barang · {formatRupiah(totalPrice)}
                </span>
              </div>
              <span className="text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 bg-white/15 px-3 py-1.5 rounded-lg">
                Lihat Keranjang
              </span>
            </button>
          </div>
        </div>
      )}

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Keranjang Belanja dan Checkout"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
        >
          <div className="w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                {submittedReceipt ? 'Pesanan Siap Dikirim' : 'Keranjang Belanja'}
              </h2>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Tutup keranjang"
                className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {submittedReceipt ? (
              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900">
                  Stok barang telah diperbarui otomatis. Jika halaman WhatsApp belum
                  terbuka, gunakan tombol di bawah ini.
                </div>

                <pre className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                  {submittedReceipt.message}
                </pre>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[46px] px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>Buka WhatsApp</span>
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyReceipt}
                    className="min-h-[46px] px-4 py-2.5 bg-white border border-slate-200 hover:border-slate-300 text-slate-700 text-sm font-medium rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Salin Struk</span>
                      </>
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full min-h-[44px] text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Kembali ke Katalog
                </button>
              </div>
            ) : resolvedItems.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-600">Keranjang belanja masih kosong.</p>
                <button
                  type="button"
                  onClick={handleClose}
                  className="min-h-[44px] px-5 py-2 bg-red-600 text-white text-sm font-semibold rounded-xl cursor-pointer"
                >
                  Pilih Barang
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="flex flex-col flex-1 overflow-hidden"
              >
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {resolvedItems.map(({ product, quantity }) => {
                      const isSubsidy =
                        Boolean(subsidyCategoryName) &&
                        product.category === subsidyCategoryName;
                      const maxAllowed = isSubsidy
                        ? Math.min(1, product.stock)
                        : product.stock;

                      return (
                        <div
                          key={product.id}
                          className="p-3 bg-white flex items-center gap-3"
                        >
                          <div className="w-14 h-12 rounded-lg bg-slate-100 overflow-hidden shrink-0">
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

                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {product.name}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {formatRupiah(product.price)} · {product.unit}
                            </p>
                            <p className="text-xs font-semibold text-red-600 tabular-nums mt-0.5">
                              {formatRupiah(product.price * quantity)}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <div className="flex items-center border border-slate-200 rounded-lg h-9">
                              <button
                                type="button"
                                onClick={() => onUpdateQuantity(product, -1)}
                                aria-label={`Kurangi ${product.name}`}
                                className="w-8 h-full flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-7 text-center text-xs font-bold tabular-nums">
                                {quantity}
                              </span>
                              <button
                                type="button"
                                disabled={quantity >= maxAllowed}
                                onClick={() => onUpdateQuantity(product, 1)}
                                aria-label={`Tambah ${product.name}`}
                                className={`w-8 h-full flex items-center justify-center ${
                                  quantity >= maxAllowed
                                    ? 'text-slate-300 cursor-not-allowed'
                                    : 'text-slate-700 hover:bg-slate-100 cursor-pointer'
                                }`}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => onRemoveItem(product.id)}
                              aria-label={`Hapus ${product.name}`}
                              className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between px-1">
                    <span className="text-sm font-medium text-slate-600">
                      Total Belanja
                    </span>
                    <span className="text-lg font-bold text-red-600 tabular-nums">
                      {formatRupiah(totalPrice)}
                    </span>
                  </div>

                  <div className="border-t border-slate-200 pt-4 space-y-4">
                    <div>
                      <label
                        htmlFor="buyer-name"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Nama Pembeli <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="buyer-name"
                        type="text"
                        required
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        placeholder="Masukkan nama lengkap Anda"
                        className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
                      />
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Pengambilan
                      </span>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setDeliveryMethod('pickup')}
                          className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                            deliveryMethod === 'pickup'
                              ? 'bg-red-50 border-red-600 text-red-700'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          Ambil di Gerai
                        </button>

                        <button
                          type="button"
                          disabled={!canDeliver}
                          onClick={() => {
                            if (canDeliver) setDeliveryMethod('delivery');
                          }}
                          className={`min-h-[46px] px-3 py-2 rounded-xl border text-left transition-colors ${
                            !canDeliver
                              ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                              : deliveryMethod === 'delivery'
                              ? 'bg-red-50 border-red-600 text-red-700 cursor-pointer'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 cursor-pointer'
                          }`}
                        >
                          <span className="block text-xs sm:text-sm font-semibold">
                            Antar ke Rumah
                          </span>
                          {!canDeliver && (
                            <span className="block text-[10px] text-slate-400 leading-tight mt-0.5">
                              {!operationalStatus.isOpen
                                ? 'Buka jam 08.00 - 17.00 WIB'
                                : 'Nonaktif oleh Pengelola'}
                            </span>
                          )}
                        </button>
                      </div>
                    </div>

                    {deliveryMethod === 'delivery' && canDeliver && (
                      <div>
                        <label
                          htmlFor="delivery-address"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Alamat Pengantaran <span className="text-red-600">*</span>
                        </label>
                        <textarea
                          id="delivery-address"
                          required
                          rows={2}
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Contoh: Karang Gawang, Mororejo, dekat masjid..."
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
                        />
                      </div>
                    )}
                  </div>

                  {formError && (
                    <div
                      role="alert"
                      className="bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm rounded-xl p-3"
                    >
                      {formError}
                    </div>
                  )}
                </div>

                <div className="p-4 border-t border-slate-200 bg-white shrink-0">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-[48px] px-5 py-3 bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white text-sm sm:text-base font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    {isSubmitting
                      ? 'Memproses Pesanan...'
                      : 'Kirim Pesanan ke WhatsApp'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
