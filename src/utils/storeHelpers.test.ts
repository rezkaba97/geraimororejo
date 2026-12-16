import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  computeProductOrderUpdates,
  formatRupiah,
  getOperationalStatusWIB,
  getProductImageStyle,
  reorderList,
  resolveDefaultCatalogCategory,
  resolveDefaultCatalogSort,
  resolveOrderedCategories,
  resolveSubsidyCategoryName,
  sortCatalogProducts,
} from './storeHelpers';
import type { Product, StoreSettings } from '../types';

test('getOperationalStatusWIB accurately determines open hours (08:00-17:00 WIB)', () => {
  // 08:00 WIB = 01:00 UTC
  const openMorning = new Date('2026-01-01T01:00:00Z');
  assert.equal(getOperationalStatusWIB(openMorning).isOpen, true);
  assert.equal(getOperationalStatusWIB(openMorning).wibTimeFormatted, '08.00 WIB');

  // 16:59 WIB = 09:59 UTC
  const openAfternoon = new Date('2026-01-01T09:59:00Z');
  assert.equal(getOperationalStatusWIB(openAfternoon).isOpen, true);

  // 17:00 WIB = 10:00 UTC (closed)
  const closedEvening = new Date('2026-01-01T10:00:00Z');
  assert.equal(getOperationalStatusWIB(closedEvening).isOpen, false);
});

test('formatRupiah formats positive integers and clamps invalid inputs', () => {
  assert.match(formatRupiah(15000), /^Rp 15[.,]000$/);
  assert.equal(formatRupiah(-500), 'Rp 0');
  assert.equal(formatRupiah(Number.NaN), 'Rp 0');
});

test('buildWhatsAppOrderMessage & buildWhatsAppUrl include buyer, items, and total', () => {
  const sampleProduct: Product = {
    id: 'prd_1',
    name: 'Beras Premium 5kg',
    category: 'Makanan',
    unit: 'karung',
    price: 75000,
    stock: 10,
    soldCount: 0,
    imageUrl: '',
    imageFrame: { fit: 'cover', posX: 50, posY: 50, zoom: 1 },
  };

  const msg = buildWhatsAppOrderMessage({
    buyerName: 'Budi',
    deliveryMethod: 'delivery',
    address: 'RT 01 RW 09',
    items: [{ product: sampleProduct, quantity: 2 }],
    totalAmount: 150000,
  });

  assert.match(msg, /KDKMP KALURAHAN MOROREJO/);
  assert.match(msg, /Nama: Budi/);
  assert.match(msg, /Antar ke Alamat \(RT 01 RW 09\)/);
  assert.match(msg, /Beras Premium 5kg x 2/);
  const url = buildWhatsAppUrl(msg);
  assert.ok(url.startsWith('https://wa.me/6281228943377?text='));
});

test('getProductImageStyle clamps framing coordinates and zoom', () => {
  const style = getProductImageStyle({
    fit: 'contain',
    posX: 150,
    posY: -10,
    zoom: 5,
  });
  assert.equal(style.objectFit, 'contain');
  assert.equal(style.objectPosition, '100% 0%');
  assert.equal(style.transform, 'scale(3)');
});

test('resolveOrderedCategories respects custom order and migrates legacy settings', () => {
  const legacy: StoreSettings = {
    deliveryEnabled: false,
    customCategories: ['Sembako', 'Makanan'],
  };
  const legacyResolved = resolveOrderedCategories(legacy);
  assert.equal(legacyResolved[0], 'Barang Subsidi');
  assert.ok(legacyResolved.includes('Makanan'));
  assert.ok(legacyResolved.includes('Sembako'));

  const customOrdered: StoreSettings = {
    deliveryEnabled: true,
    customCategories: ['Sembako'],
    categories: ['Sembako', 'Minuman', 'Barang Subsidi'],
  };
  assert.deepEqual(resolveOrderedCategories(customOrdered), [
    'Sembako',
    'Minuman',
    'Barang Subsidi',
  ]);
});

test('resolveSubsidyCategoryName and resolveDefaultCatalogCategory handle renames and deletions', () => {
  const settings: StoreSettings = {
    deliveryEnabled: false,
    customCategories: [],
    categories: ['Sembako', 'Subsidi Pangan'],
    subsidyCategoryName: 'Subsidi Pangan',
    defaultCatalogCategory: 'Sembako',
  };
  assert.equal(resolveSubsidyCategoryName(settings), 'Subsidi Pangan');
  assert.equal(
    resolveDefaultCatalogCategory(settings, ['Sembako', 'Subsidi Pangan']),
    'Sembako'
  );
  // Falls back to 'Semua' if configured category was deleted
  assert.equal(
    resolveDefaultCatalogCategory(settings, ['Subsidi Pangan']),
    'Semua'
  );
  // Preserves explicit empty string when subsidy category was deleted
  assert.equal(
    resolveSubsidyCategoryName({
      deliveryEnabled: false,
      customCategories: [],
      subsidyCategoryName: '',
    }),
    ''
  );
});

test('reorderList moves categories to leftmost, middle, or rightmost positions', () => {
  const base = ['Makanan', 'Minuman', 'Barang Subsidi', 'Baru'];
  assert.deepEqual(reorderList(base, 3, 0), ['Baru', 'Makanan', 'Minuman', 'Barang Subsidi']);
  assert.deepEqual(reorderList(base, 3, 1), ['Makanan', 'Baru', 'Minuman', 'Barang Subsidi']);
  assert.deepEqual(reorderList(base, 0, 2), ['Minuman', 'Barang Subsidi', 'Makanan', 'Baru']);
  // Out-of-bounds returns original reference unchanged
  assert.equal(reorderList(base, -1, 2), base);
});

test('resolveDefaultCatalogSort defaults to prioritas and honors configured values', () => {
  assert.equal(
    resolveDefaultCatalogSort({ deliveryEnabled: false, customCategories: [] }),
    'prioritas'
  );
  assert.equal(
    resolveDefaultCatalogSort({
      deliveryEnabled: false,
      customCategories: [],
      defaultCatalogSort: 'terlaris',
    }),
    'terlaris'
  );
});

test('sortCatalogProducts orders priority first, then subsidy in Semua, then displayOrder/newest', () => {
  const makeProd = (overrides: Partial<Product>): Product => ({
    id: overrides.id ?? 'prd',
    name: overrides.name ?? 'Item',
    category: overrides.category ?? 'Makanan',
    unit: 'pcs',
    price: overrides.price ?? 10000,
    stock: 10,
    soldCount: overrides.soldCount ?? 0,
    isPriority: overrides.isPriority ?? false,
    displayOrder: overrides.displayOrder,
    createdAt: overrides.createdAt ?? 1000,
    imageUrl: '',
    imageFrame: { fit: 'cover', posX: 50, posY: 50, zoom: 1 },
  });

  const pNewRegular = makeProd({
    id: 'new_reg',
    category: 'Makanan',
    price: 5000,
    soldCount: 1,
    displayOrder: 5,
    createdAt: 5000,
  });
  const pSubsidy = makeProd({
    id: 'subsidy',
    category: 'Barang Subsidi',
    price: 16000,
    soldCount: 20,
    displayOrder: 2,
    createdAt: 2000,
  });
  const pPrioritySecond = makeProd({
    id: 'prio_2',
    category: 'Minuman',
    price: 12000,
    soldCount: 5,
    isPriority: true,
    displayOrder: 1,
    createdAt: 1000,
  });
  const pPriorityFirst = makeProd({
    id: 'prio_1',
    category: 'Makanan',
    price: 25000,
    soldCount: 3,
    isPriority: true,
    displayOrder: 0,
    createdAt: 1500,
  });
  const pOlderOrderedRegular = makeProd({
    id: 'old_ordered',
    category: 'Makanan',
    price: 8000,
    soldCount: 10,
    displayOrder: 3,
    createdAt: 1000,
  });

  const items = [
    pNewRegular,
    pSubsidy,
    pPrioritySecond,
    pPriorityFirst,
    pOlderOrderedRegular,
  ];

  // In 'Semua' with 'prioritas': Priority (by displayOrder) -> Subsidi -> Regular (by displayOrder)
  const semuaPrioritas = sortCatalogProducts(items, {
    sortBy: 'prioritas',
    selectedCategory: 'Semua',
    subsidyCategoryName: 'Barang Subsidi',
  });
  assert.deepEqual(
    semuaPrioritas.map((p) => p.id),
    ['prio_1', 'prio_2', 'subsidy', 'old_ordered', 'new_reg']
  );

  // Inside 'Makanan' with 'prioritas': Priority first, then displayOrder
  const makananOnly = items.filter((p) => p.category === 'Makanan');
  const makananPrioritas = sortCatalogProducts(makananOnly, {
    sortBy: 'prioritas',
    selectedCategory: 'Makanan',
    subsidyCategoryName: 'Barang Subsidi',
  });
  assert.deepEqual(
    makananPrioritas.map((p) => p.id),
    ['prio_1', 'old_ordered', 'new_reg']
  );

  // 'terbaru' mode sorts strictly by createdAt descending
  const terbaru = sortCatalogProducts(items, {
    sortBy: 'terbaru',
    selectedCategory: 'Semua',
    subsidyCategoryName: 'Barang Subsidi',
  });
  assert.equal(terbaru[0].id, 'new_reg');

  // 'terlaris' mode sorts by soldCount descending
  const terlaris = sortCatalogProducts(items, {
    sortBy: 'terlaris',
    selectedCategory: 'Semua',
    subsidyCategoryName: 'Barang Subsidi',
  });
  assert.equal(terlaris[0].id, 'subsidy');

  // 'harga_terendah' and 'harga_tertinggi'
  assert.equal(
    sortCatalogProducts(items, {
      sortBy: 'harga_terendah',
      selectedCategory: 'Semua',
      subsidyCategoryName: 'Barang Subsidi',
    })[0].id,
    'new_reg'
  );
  assert.equal(
    sortCatalogProducts(items, {
      sortBy: 'harga_tertinggi',
      selectedCategory: 'Semua',
      subsidyCategoryName: 'Barang Subsidi',
    })[0].id,
    'prio_1'
  );
});

test('computeProductOrderUpdates only emits changed displayOrder entries', () => {
  const base: Product[] = [
    {
      id: 'a',
      name: 'A',
      category: 'Makanan',
      unit: 'pcs',
      price: 1000,
      stock: 1,
      soldCount: 0,
      displayOrder: 0,
      imageUrl: '',
      imageFrame: { fit: 'cover', posX: 50, posY: 50, zoom: 1 },
    },
    {
      id: 'b',
      name: 'B',
      category: 'Makanan',
      unit: 'pcs',
      price: 1000,
      stock: 1,
      soldCount: 0,
      displayOrder: 1,
      imageUrl: '',
      imageFrame: { fit: 'cover', posX: 50, posY: 50, zoom: 1 },
    },
    {
      id: 'c',
      name: 'C',
      category: 'Makanan',
      unit: 'pcs',
      price: 1000,
      stock: 1,
      soldCount: 0,
      displayOrder: 2,
      imageUrl: '',
      imageFrame: { fit: 'cover', posX: 50, posY: 50, zoom: 1 },
    },
  ];

  // Swapping B and C should only update B and C (2 writes, not 3)
  const swapped = reorderList(base, 1, 2);
  assert.deepEqual(computeProductOrderUpdates(swapped), [
    { id: 'c', displayOrder: 1 },
    { id: 'b', displayOrder: 2 },
  ]);
});
