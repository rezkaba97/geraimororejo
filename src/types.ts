export const STORE_NAME = 'KDKMP Kalurahan Mororejo';
export const STORE_ADDRESS = 'Karang Gawang Mororejo Tempel Sleman Yogyakarta';
export const STORE_MAPS_URL = 'https://maps.app.goo.gl/r53FBii2bJNKd2wR9';
export const STORE_HOURS_TEXT = 'Kami buka jam 08.00 - 17.00 WIB';
export const WHATSAPP_NUMBER = '6281228943377';
export const ADMIN_PIN = '1503';
export const BOOTSTRAPPED_ADMIN_EMAIL = 'geraimororejo@gmail.com';
export const OFFICIAL_LOGO_URL = '/assets/aistudio/logo-kdkmp_26519bb3.png';

export const SUBSIDY_CATEGORY = 'Barang Subsidi';
export const SUBSIDY_WARNING_TEXT =
  'Barang subsidi hanya untuk warga ber-KTP Kalurahan Mororejo. Apabila melanggar ketentuan, pembelian dapat ditolak';

export const DEFAULT_CATEGORIES = [
  'Barang Subsidi',
  'Makanan',
  'Minuman',
  'Obat',
  'Bumbu Dapur',
  'Rumah Tangga',
] as const;

export const DEFAULT_UNITS = [
  'pcs',
  'kg',
  'liter',
  'renteng',
  'bungkus',
  'botol',
  'karung',
  'dus',
  'pack',
  'ikat',
] as const;

export interface ImageFrame {
  fit: 'contain' | 'cover';
  posX: number;
  posY: number;
  zoom: number;
}

export const DEFAULT_IMAGE_FRAME: ImageFrame = {
  fit: 'cover',
  posX: 50,
  posY: 50,
  zoom: 1,
};

export type CatalogSortOption =
  | 'prioritas'
  | 'terbaru'
  | 'terlaris'
  | 'harga_terendah'
  | 'harga_tertinggi';

export interface Product {
  id: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  stock: number;
  soldCount: number;
  isPriority?: boolean;
  displayOrder?: number;
  imageUrl: string;
  imageFrame: ImageFrame;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoreSettings {
  deliveryEnabled: boolean;
  customCategories: string[];
  categories?: string[];
  defaultCatalogCategory?: string;
  defaultCatalogSort?: CatalogSortOption;
  subsidyCategoryName?: string;
  updatedAt?: unknown;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export type SaleSource = 'whatsapp' | 'manual';
export type DeliveryMethod = 'pickup' | 'delivery';

export interface SaleItem {
  productId: string;
  productName: string;
  category: string;
  unit: string;
  price: number;
  quantity: number;
  subtotal: number;
}

export interface SaleRecord {
  id: string;
  source: SaleSource;
  buyerName: string;
  deliveryMethod: DeliveryMethod;
  address: string;
  items: SaleItem[];
  categories: string[];
  totalAmount: number;
  totalItems: number;
  createdAt?: unknown;
}

export interface AdminUser {
  email: string;
  addedBy: string;
  createdAt?: unknown;
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  storeName: string;
  settings: {
    deliveryEnabled: boolean;
    customCategories: string[];
    categories?: string[];
    defaultCatalogCategory?: string;
    defaultCatalogSort?: CatalogSortOption;
    subsidyCategoryName?: string;
  };
  products: Array<{
    id: string;
    name: string;
    category: string;
    unit: string;
    price: number;
    stock: number;
    soldCount?: number;
    isPriority?: boolean;
    displayOrder?: number;
    imageUrl: string;
    imageFrame: ImageFrame;
  }>;
}
