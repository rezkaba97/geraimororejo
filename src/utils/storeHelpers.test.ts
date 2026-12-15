import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  formatRupiah,
  getOperationalStatusWIB,
  getProductImageStyle,
} from './storeHelpers';
import type { Product } from '../types';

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
