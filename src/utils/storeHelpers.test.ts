import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  formatRupiah,
  getOperationalStatusWIB,
  getProductImageStyle,
  reorderList,
  resolveDefaultCatalogCategory,
  resolveOrderedCategories,
  resolveSubsidyCategoryName,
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
