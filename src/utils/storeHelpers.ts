import {
  CatalogSortOption,
  DEFAULT_CATEGORIES,
  DEFAULT_IMAGE_FRAME,
  ImageFrame,
  Product,
  StoreSettings,
  SUBSIDY_CATEGORY,
  WHATSAPP_NUMBER,
} from '../types';

export interface OperationalStatus {
  isOpen: boolean;
  wibTimeFormatted: string;
  hourWib: number;
  minuteWib: number;
}

export function getOperationalStatusWIB(now: Date = new Date()): OperationalStatus {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minutePart = parts.find((p) => p.type === 'minute')?.value ?? '00';

  const hourWib = Number.parseInt(hourPart, 10) % 24;
  const minuteWib = Number.parseInt(minutePart, 10);
  const totalMinutes = hourWib * 60 + minuteWib;

  // Buka setiap hari pukul 08.00 - 17.00 WIB
  const isOpen = totalMinutes >= 8 * 60 && totalMinutes < 17 * 60;
  const hh = String(hourWib).padStart(2, '0');
  const mm = String(minuteWib).padStart(2, '0');

  return {
    isOpen,
    wibTimeFormatted: `${hh}.${mm} WIB`,
    hourWib,
    minuteWib,
  };
}

export function formatRupiah(value: number): string {
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  return `Rp ${safeValue.toLocaleString('id-ID')}`;
}

export interface OrderReceiptLine {
  product: Product;
  quantity: number;
}

export function buildWhatsAppOrderMessage(params: {
  buyerName: string;
  deliveryMethod: 'pickup' | 'delivery';
  address?: string;
  items: OrderReceiptLine[];
  totalAmount: number;
}): string {
  const { buyerName, deliveryMethod, address, items, totalAmount } = params;
  const pickupLine =
    deliveryMethod === 'delivery'
      ? `Antar ke Alamat (${(address ?? '').trim()})`
      : 'Ambil di Gerai';

  const itemLines = items.map(({ product, quantity }) => {
    const subtotal = product.price * quantity;
    return `- ${product.name} x ${quantity} = ${formatRupiah(subtotal)}`;
  });

  return [
    '*PESANAN BARU - KDKMP KALURAHAN MOROREJO*',
    `Nama: ${buyerName.trim()}`,
    `Pengambilan: ${pickupLine}`,
    'Daftar Belanja:',
    ...itemLines,
    `Total Belanja: ${formatRupiah(totalAmount)}`,
  ].join('\n');
}

export function buildWhatsAppUrl(message: string): string {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export function getProductImageStyle(frame?: ImageFrame): React.CSSProperties {
  const f = frame ?? DEFAULT_IMAGE_FRAME;
  const posX = Math.min(100, Math.max(0, Number.isFinite(f.posX) ? f.posX : 50));
  const posY = Math.min(100, Math.max(0, Number.isFinite(f.posY) ? f.posY : 50));
  const zoom = Math.min(3, Math.max(1, Number.isFinite(f.zoom) ? f.zoom : 1));

  return {
    objectFit: f.fit === 'contain' ? 'contain' : 'cover',
    objectPosition: `${posX}% ${posY}%`,
    transform: `scale(${zoom})`,
    transformOrigin: `${posX}% ${posY}%`,
  };
}

export function compressImageFile(file: File, maxDimension = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File yang dipilih bukan gambar yang valid.'));
      img.onload = () => {
        const ratio = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * ratio));
        const height = Math.max(1, Math.round(img.height * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Tidak dapat memproses gambar di browser ini.'));
          return;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/webp', 0.8);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        }

        if (dataUrl.length > 550000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        }

        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function generateProductId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `prd_${Date.now()}_${randomPart}`;
}

export function generateSaleId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `sls_${Date.now()}_${randomPart}`;
}

export function resolveOrderedCategories(settings: StoreSettings): string[] {
  if (Array.isArray(settings.categories)) {
    return Array.from(
      new Set(
        settings.categories
          .map((c) => c.trim())
          .filter((c) => c.length > 0)
      )
    );
  }

  return Array.from(
    new Set([
      ...DEFAULT_CATEGORIES,
      ...settings.customCategories
        .map((c) => c.trim())
        .filter((c) => c.length > 0),
    ])
  );
}

export function resolveSubsidyCategoryName(settings: StoreSettings): string {
  if (settings.subsidyCategoryName !== undefined) {
    return settings.subsidyCategoryName.trim();
  }
  return SUBSIDY_CATEGORY;
}

export function resolveDefaultCatalogCategory(
  settings: StoreSettings,
  orderedCategories: string[]
): string {
  const candidate = settings.defaultCatalogCategory?.trim();
  if (!candidate || candidate === 'Semua') {
    return 'Semua';
  }
  return orderedCategories.includes(candidate) ? candidate : 'Semua';
}

export function reorderList<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

const VALID_CATALOG_SORTS: CatalogSortOption[] = [
  'prioritas',
  'terbaru',
  'terlaris',
  'harga_terendah',
  'harga_tertinggi',
];

export function resolveDefaultCatalogSort(
  settings: StoreSettings
): CatalogSortOption {
  const candidate = settings.defaultCatalogSort;
  if (candidate && VALID_CATALOG_SORTS.includes(candidate)) {
    return candidate;
  }
  return 'prioritas';
}

function getProductCreatedAtMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (value && typeof value === 'object') {
    const maybe = value as { toMillis?: () => number; seconds?: number };
    if (typeof maybe.toMillis === 'function') {
      return maybe.toMillis();
    }
    if (typeof maybe.seconds === 'number') {
      return maybe.seconds * 1000;
    }
  }
  return 0;
}

export function getProductPriorityTier(
  product: Product,
  options: { selectedCategory: string; subsidyCategoryName: string }
): number {
  if (product.isPriority) {
    return 0;
  }
  if (
    options.selectedCategory === 'Semua' &&
    options.subsidyCategoryName &&
    product.category === options.subsidyCategoryName
  ) {
    return 1;
  }
  return 2;
}

function compareByManualOrderThenNewest(a: Product, b: Product): number {
  const aHasOrder =
    typeof a.displayOrder === 'number' && Number.isFinite(a.displayOrder);
  const bHasOrder =
    typeof b.displayOrder === 'number' && Number.isFinite(b.displayOrder);

  if (aHasOrder && bHasOrder) {
    if (a.displayOrder !== b.displayOrder) {
      return (a.displayOrder as number) - (b.displayOrder as number);
    }
  } else if (aHasOrder) {
    return -1;
  } else if (bHasOrder) {
    return 1;
  }

  return getProductCreatedAtMs(b.createdAt) - getProductCreatedAtMs(a.createdAt);
}

export function sortCatalogProducts(
  products: Product[],
  options: {
    sortBy: CatalogSortOption;
    selectedCategory: string;
    subsidyCategoryName: string;
  }
): Product[] {
  const copy = [...products];
  const { sortBy, selectedCategory, subsidyCategoryName } = options;

  if (sortBy === 'harga_terendah') {
    return copy.sort((a, b) => {
      if (a.price !== b.price) return a.price - b.price;
      return compareByManualOrderThenNewest(a, b);
    });
  }

  if (sortBy === 'harga_tertinggi') {
    return copy.sort((a, b) => {
      if (b.price !== a.price) return b.price - a.price;
      return compareByManualOrderThenNewest(a, b);
    });
  }

  if (sortBy === 'terlaris') {
    return copy.sort((a, b) => {
      const diff = (b.soldCount ?? 0) - (a.soldCount ?? 0);
      if (diff !== 0) return diff;
      return compareByManualOrderThenNewest(a, b);
    });
  }

  if (sortBy === 'terbaru') {
    return copy.sort(
      (a, b) => getProductCreatedAtMs(b.createdAt) - getProductCreatedAtMs(a.createdAt)
    );
  }

  return copy.sort((a, b) => {
    const tierDiff =
      getProductPriorityTier(a, { selectedCategory, subsidyCategoryName }) -
      getProductPriorityTier(b, { selectedCategory, subsidyCategoryName });
    if (tierDiff !== 0) return tierDiff;
    return compareByManualOrderThenNewest(a, b);
  });
}

export function computeProductOrderUpdates(
  orderedProducts: Product[]
): Array<{ id: string; displayOrder: number }> {
  const updates: Array<{ id: string; displayOrder: number }> = [];
  for (let i = 0; i < orderedProducts.length; i++) {
    const prod = orderedProducts[i];
    if (prod.displayOrder !== i) {
      updates.push({ id: prod.id, displayOrder: i });
    }
  }
  return updates;
}

export function removeBackgroundInstant(
  imageSrc: string,
  tolerance = 35,
  maxDimension = 480
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!imageSrc.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }

    img.onerror = () => {
      reject(
        new Error(
          'Gambar tidak dapat diproses. Jika menggunakan URL luar, unggah foto langsung dari galeri HP.'
        )
      );
    };

    img.onload = () => {
      try {
        const ratio = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * ratio));
        const height = Math.max(1, Math.round(img.height * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          reject(new Error('Browser tidak mendukung pemrosesan kanvas.'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;

        // Collect border pixel samples to find dominant outer background color
        const borderR: number[] = [];
        const borderG: number[] = [];
        const borderB: number[] = [];

        const pushBorderSample = (x: number, y: number) => {
          const idx = (y * width + x) * 4;
          borderR.push(data[idx]);
          borderG.push(data[idx + 1]);
          borderB.push(data[idx + 2]);
        };

        for (let x = 0; x < width; x++) {
          pushBorderSample(x, 0);
          if (height > 1) pushBorderSample(x, height - 1);
        }
        for (let y = 1; y < height - 1; y++) {
          pushBorderSample(0, y);
          if (width > 1) pushBorderSample(width - 1, y);
        }

        borderR.sort((a, b) => a - b);
        borderG.sort((a, b) => a - b);
        borderB.sort((a, b) => a - b);

        const mid = Math.floor(borderR.length / 2);
        const bgR = borderR[mid] ?? 255;
        const bgG = borderG[mid] ?? 255;
        const bgB = borderB[mid] ?? 255;

        const maxDist = Math.max(12, tolerance * 2.15);
        const maxDistSq = maxDist * maxDist;
        const seedMaxDistSq = (maxDist * 1.18) * (maxDist * 1.18);

        const totalPixels = width * height;
        const bgMask = new Uint8Array(totalPixels);
        const visited = new Uint8Array(totalPixels);
        const queue = new Int32Array(totalPixels);
        let head = 0;
        let tail = 0;

        const distSqToBg = (pixelIndex: number): number => {
          const i4 = pixelIndex * 4;
          const dr = data[i4] - bgR;
          const dg = data[i4 + 1] - bgG;
          const db = data[i4 + 2] - bgB;
          return dr * dr + dg * dg + db * db;
        };

        const trySeed = (x: number, y: number) => {
          const pIdx = y * width + x;
          if (visited[pIdx]) return;
          visited[pIdx] = 1;
          if (distSqToBg(pIdx) <= seedMaxDistSq || data[pIdx * 4 + 3] < 20) {
            bgMask[pIdx] = 1;
            queue[tail++] = pIdx;
          }
        };

        for (let x = 0; x < width; x++) {
          trySeed(x, 0);
          trySeed(x, height - 1);
        }
        for (let y = 1; y < height - 1; y++) {
          trySeed(0, y);
          trySeed(width - 1, y);
        }

        // 8-connected BFS flood-fill from image borders
        const dx = [-1, 0, 1, -1, 1, -1, 0, 1];
        const dy = [-1, -1, -1, 0, 0, 1, 1, 1];

        while (head < tail) {
          const curr = queue[head++];
          const cx = curr % width;
          const cy = Math.floor(curr / width);

          for (let k = 0; k < 8; k++) {
            const nx = cx + dx[k];
            const ny = cy + dy[k];
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

            const nIdx = ny * width + nx;
            if (visited[nIdx]) continue;
            visited[nIdx] = 1;

            if (distSqToBg(nIdx) <= maxDistSq || data[nIdx * 4 + 3] < 20) {
              bgMask[nIdx] = 1;
              queue[tail++] = nIdx;
            }
          }
        }

        // Replace background mask with pure white (#FFFFFF) and smooth immediate boundary
        const softDistSq = (maxDist * 1.4) * (maxDist * 1.4);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const pIdx = y * width + x;
            const i4 = pIdx * 4;

            if (bgMask[pIdx]) {
              data[i4] = 255;
              data[i4 + 1] = 255;
              data[i4 + 2] = 255;
              data[i4 + 3] = 255;
              continue;
            }

            // Anti-alias edge pixel if touching background and close in tone
            let touchesBg = false;
            if (x > 0 && bgMask[pIdx - 1]) touchesBg = true;
            else if (x < width - 1 && bgMask[pIdx + 1]) touchesBg = true;
            else if (y > 0 && bgMask[pIdx - width]) touchesBg = true;
            else if (y < height - 1 && bgMask[pIdx + width]) touchesBg = true;

            if (touchesBg && distSqToBg(pIdx) <= softDistSq) {
              data[i4] = Math.round(data[i4] * 0.65 + 255 * 0.35);
              data[i4 + 1] = Math.round(data[i4 + 1] * 0.65 + 255 * 0.35);
              data[i4 + 2] = Math.round(data[i4 + 2] * 0.65 + 255 * 0.35);
            }
          }
        }

        ctx.putImageData(imageData, 0, 0);

        let outUrl = canvas.toDataURL('image/webp', 0.82);
        if (!outUrl.startsWith('data:image/webp')) {
          outUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
        if (outUrl.length > 550000) {
          outUrl = canvas.toDataURL('image/jpeg', 0.68);
        }

        resolve(outUrl);
      } catch {
        reject(
          new Error(
            'Foto dari URL luar ini diblokir oleh kebijakan sumber gambar. Unggah foto langsung dari galeri HP untuk menghapus background.'
          )
        );
      }
    };

    img.src = imageSrc;
  });
}
