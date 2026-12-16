import {
  ArrowLeft,
  ArrowRight,
  Check,
  GripVertical,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  deleteCategoryInStore,
  renameCategoryInStore,
  saveStoreSettings,
} from '../services/storeService';
import { Product, StoreSettings } from '../types';
import {
  reorderList,
  resolveDefaultCatalogCategory,
  resolveOrderedCategories,
  resolveSubsidyCategoryName,
} from '../utils/storeHelpers';

interface CategoryManagerSectionProps {
  products: Product[];
  settings: StoreSettings;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function CategoryManagerSection({
  products,
  settings,
  onToast,
}: CategoryManagerSectionProps) {
  const orderedCategories = resolveOrderedCategories(settings);
  const subsidyCategoryName = resolveSubsidyCategoryName(settings);
  const defaultCatalogCategory = resolveDefaultCatalogCategory(
    settings,
    orderedCategories
  );

  const [newCategory, setNewCategory] = useState('');
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [editCatValue, setEditCatValue] = useState('');
  const [deletingCat, setDeletingCat] = useState<string | null>(null);
  const [replacementCat, setReplacementCat] = useState('');
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const persistCategories = async (
    nextCategories: string[],
    nextDefault: string = defaultCatalogCategory
  ) => {
    await saveStoreSettings({
      deliveryEnabled: settings.deliveryEnabled,
      customCategories: nextCategories,
      categories: nextCategories,
      defaultCatalogCategory: nextDefault,
      defaultCatalogSort: settings.defaultCatalogSort,
      subsidyCategoryName,
    });
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategory.trim().slice(0, 40);
    if (!trimmed) return;
    if (
      orderedCategories.some((c) => c.toLowerCase() === trimmed.toLowerCase())
    ) {
      onToast('error', 'Kategori tersebut sudah ada.');
      return;
    }
    if (orderedCategories.length >= 30) {
      onToast('error', 'Maksimal 30 kategori tercapai.');
      return;
    }

    setIsBusy(true);
    try {
      const next = [...orderedCategories, trimmed];
      await persistCategories(next);
      setNewCategory('');
      onToast(
        'success',
        `Kategori "${trimmed}" ditambahkan. Geser posisinya bila ingin ditaruh di kiri atau tengah.`
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menambah kategori.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleMoveCategory = async (fromIdx: number, toIdx: number) => {
    if (
      isBusy ||
      toIdx < 0 ||
      toIdx >= orderedCategories.length ||
      fromIdx === toIdx
    ) {
      return;
    }
    const next = reorderList(orderedCategories, fromIdx, toIdx);
    setIsBusy(true);
    try {
      await persistCategories(next);
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Gagal mengubah urutan kategori.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleStartEdit = (cat: string) => {
    setDeletingCat(null);
    setEditingCat(cat);
    setEditCatValue(cat);
  };

  const handleSaveRename = async (oldName: string) => {
    const trimmed = editCatValue.trim().slice(0, 40);
    if (!trimmed) {
      onToast('error', 'Nama kategori tidak boleh kosong.');
      return;
    }
    if (trimmed === oldName) {
      setEditingCat(null);
      return;
    }
    if (
      orderedCategories.some(
        (c) => c !== oldName && c.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      onToast('error', 'Nama kategori tersebut sudah digunakan.');
      return;
    }

    setIsBusy(true);
    try {
      const affectedCount = products.filter((p) => p.category === oldName).length;
      await renameCategoryInStore({
        oldName,
        newName: trimmed,
        products,
        settings,
      });
      setEditingCat(null);
      onToast(
        'success',
        affectedCount > 0
          ? `Kategori "${oldName}" diubah menjadi "${trimmed}" (${affectedCount} barang ikut diperbarui).`
          : `Kategori "${oldName}" diubah menjadi "${trimmed}".`
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Gagal mengubah nama kategori.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleStartDelete = (cat: string) => {
    setEditingCat(null);
    const remaining = orderedCategories.filter((c) => c !== cat);
    const hasProducts = products.some((p) => p.category === cat);
    if (hasProducts && remaining.length === 0) {
      onToast(
        'error',
        'Tidak bisa menghapus satu-satunya kategori yang masih memiliki barang. Tambahkan kategori lain terlebih dahulu.'
      );
      return;
    }
    setDeletingCat(cat);
    setReplacementCat(remaining[0] ?? '');
  };

  const handleConfirmDelete = async (targetName: string) => {
    const affectedCount = products.filter((p) => p.category === targetName).length;
    if (affectedCount > 0 && !replacementCat) {
      onToast('error', 'Pilih kategori pengganti untuk barang yang sudah ada.');
      return;
    }

    setIsBusy(true);
    try {
      await deleteCategoryInStore({
        targetName,
        replacementCategory: replacementCat,
        products,
        settings,
      });
      setDeletingCat(null);
      onToast(
        'success',
        affectedCount > 0
          ? `Kategori "${targetName}" dihapus dan ${affectedCount} barang dipindahkan ke "${replacementCat}".`
          : `Kategori "${targetName}" dihapus.`
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menghapus kategori.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleDefaultCategoryChange = async (value: string) => {
    setIsBusy(true);
    try {
      await persistCategories(orderedCategories, value);
      onToast(
        'success',
        value === 'Semua'
          ? 'Katalog sekarang dibuka langsung pada tab "Semua".'
          : `Katalog sekarang dibuka langsung pada kategori "${value}".`
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan kategori awal katalog.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
            Kategori & Urutan Etalase
          </h2>
          <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
            Edit, hapus, atau geser urutan kategori. Posisi kiri akan tampil lebih dulu
            setelah tab &ldquo;Semua&rdquo; di etalase pembeli.
          </p>
        </div>

        <div className="sm:w-64 shrink-0">
          <label
            htmlFor="default-catalog-category"
            className="block text-[11px] font-semibold text-slate-600 mb-1"
          >
            Kategori Awal Saat Katalog Dibuka
          </label>
          <select
            id="default-catalog-category"
            value={defaultCatalogCategory}
            disabled={isBusy}
            onChange={(e) => handleDefaultCategoryChange(e.target.value)}
            className="w-full min-h-[40px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-red-500"
          >
            <option value="Semua">Semua (Tampilkan Semua Barang)</option>
            {orderedCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      <form onSubmit={handleAddCategory} className="flex gap-2">
        <input
          type="text"
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
          placeholder="Nama kategori baru (mis. Sembako, Alat Tulis)"
          maxLength={40}
          disabled={isBusy}
          className="flex-1 min-h-[42px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-red-500"
        />
        <button
          type="submit"
          disabled={isBusy || !newCategory.trim()}
          className="min-h-[42px] px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap cursor-pointer"
        >
          Tambah
        </button>
      </form>

      <div className="space-y-2">
        {orderedCategories.map((cat, index) => {
          const isEditing = editingCat === cat;
          const isDeleting = deletingCat === cat;
          const isSubsidy = Boolean(subsidyCategoryName) && cat === subsidyCategoryName;
          const itemCount = products.filter((p) => p.category === cat).length;
          const remainingForDelete = orderedCategories.filter((c) => c !== cat);

          return (
            <div
              key={cat}
              draggable={!isEditing && !isDeleting && !isBusy}
              onDragStart={() => setDraggedIndex(index)}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverIndex !== index) {
                  setDragOverIndex(index);
                }
              }}
              onDragLeave={() => {
                if (dragOverIndex === index) setDragOverIndex(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (draggedIndex !== null && draggedIndex !== index) {
                  void handleMoveCategory(draggedIndex, index);
                }
                setDraggedIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={() => {
                setDraggedIndex(null);
                setDragOverIndex(null);
              }}
              className={`border rounded-xl p-3 transition-colors ${
                dragOverIndex === index
                  ? 'border-red-500 bg-red-50/40'
                  : 'border-slate-200 bg-slate-50/50'
              }`}
            >
              {isEditing ? (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="text"
                    value={editCatValue}
                    onChange={(e) => setEditCatValue(e.target.value)}
                    maxLength={40}
                    autoFocus
                    aria-label={`Ubah nama kategori ${cat}`}
                    className="flex-1 min-h-[38px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-red-500"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSaveRename(cat)}
                      className="min-h-[38px] px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Simpan</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setEditingCat(null)}
                      className="min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 text-slate-600 text-xs font-medium rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Batal</span>
                    </button>
                  </div>
                </div>
              ) : isDeleting ? (
                <div className="space-y-2.5">
                  <p className="text-xs text-slate-700">
                    Hapus kategori <strong>{cat}</strong>?
                    {itemCount > 0 &&
                      ` Ada ${itemCount} barang di kategori ini yang akan dipindahkan ke:`}
                  </p>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    {itemCount > 0 && (
                      <select
                        value={replacementCat}
                        onChange={(e) => setReplacementCat(e.target.value)}
                        aria-label="Pilih kategori pengganti"
                        className="flex-1 min-h-[38px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:border-red-500"
                      >
                        {remainingForDelete.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    )}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleConfirmDelete(cat)}
                        className="min-h-[38px] px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Konfirmasi Hapus
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeletingCat(null)}
                        className="min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 text-slate-600 text-xs font-medium rounded-lg cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      title="Seret untuk menggeser urutan"
                      className="text-slate-400 cursor-grab active:cursor-grabbing shrink-0 hidden sm:inline-flex"
                      aria-hidden="true"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {cat}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums truncate">
                        Urutan #{index + 1} · {itemCount} barang
                        {isSubsidy ? ' · Aturan Subsidi (Maks. 1/pesanan)' : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy || index === 0}
                      onClick={() => handleMoveCategory(index, index - 1)}
                      aria-label={`Geser kiri kategori ${cat}`}
                      title="Geser ke kiri / atas"
                      className="w-9 h-9 flex items-center justify-center bg-white border border-slate-200 rounded-lg text-slate-600 hover:border-red-300 hover:text-red-600 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || index === orderedCategories.length - 1}
                      onClick={() => handleMoveCategory(index, index + 1)}
                      aria-label={`Geser kanan kategori ${cat}`}
                      title="Geser ke kanan / bawah"
                      className="w-9 h-9 flex items-center justify-center bg-white border border-slate-200 rounded-lg text-slate-600 hover:border-red-300 hover:text-red-600 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStartEdit(cat)}
                      aria-label={`Edit kategori ${cat}`}
                      title="Ubah nama kategori"
                      className="w-9 h-9 flex items-center justify-center bg-white border border-slate-200 rounded-lg text-slate-600 hover:border-red-300 hover:text-red-600 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStartDelete(cat)}
                      aria-label={`Hapus kategori ${cat}`}
                      title="Hapus kategori"
                      className="w-9 h-9 flex items-center justify-center bg-white border border-slate-200 rounded-lg text-slate-500 hover:border-red-300 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
