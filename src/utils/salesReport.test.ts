import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExcelWorkbookData,
  filterSalesReport,
  getWeekBoundsWib,
} from './salesReport';
import type { SaleRecord } from '../types';

const SAMPLE_SALES: SaleRecord[] = [
  {
    id: 'sls_1',
    source: 'whatsapp',
    buyerName: 'Siti Aminah',
    deliveryMethod: 'delivery',
    address: 'Karang Gawang RT 01',
    totalItems: 3,
    totalAmount: 95000,
    categories: ['Makanan', 'Minuman'],
    // 2026-06-17 01:00 WIB (2026-06-16 18:00 UTC)
    createdAt: new Date('2026-06-16T18:00:00Z'),
    items: [
      {
        productId: 'prd_1',
        productName: 'Beras 5kg',
        category: 'Makanan',
        unit: 'karung',
        price: 75000,
        quantity: 1,
        subtotal: 75000,
      },
      {
        productId: 'prd_2',
        productName: 'Teh Celup',
        category: 'Minuman',
        unit: 'kotak',
        price: 10000,
        quantity: 2,
        subtotal: 20000,
      },
    ],
  },
  {
    id: 'sls_2',
    source: 'manual',
    buyerName: 'Pak Joko',
    deliveryMethod: 'pickup',
    address: '',
    totalItems: 4,
    totalAmount: 40000,
    categories: ['Minuman'],
    // 2026-06-19 14:30 WIB (2026-06-19 07:30 UTC) — same week, different day
    createdAt: new Date('2026-06-19T07:30:00Z'),
    items: [
      {
        productId: 'prd_2',
        productName: 'Teh Celup',
        category: 'Minuman',
        unit: 'kotak',
        price: 10000,
        quantity: 4,
        subtotal: 40000,
      },
    ],
  },
  {
    id: 'sls_3',
    source: 'whatsapp',
    buyerName: 'Bu Rina',
    deliveryMethod: 'pickup',
    address: '',
    totalItems: 1,
    totalAmount: 18000,
    categories: ['Barang Subsidi'],
    // 2026-05-10 10:00 WIB — previous month
    createdAt: new Date('2026-05-10T03:00:00Z'),
    items: [
      {
        productId: 'prd_3',
        productName: 'Gas LPG 3kg',
        category: 'Barang Subsidi',
        unit: 'tabung',
        price: 18000,
        quantity: 1,
        subtotal: 18000,
      },
    ],
  },
];

test('getWeekBoundsWib computes Monday to Sunday bounds in WIB', () => {
  const bounds = getWeekBoundsWib('2026-06-17');
  assert.equal(bounds.startLabel, '15/06/2026');
  assert.equal(bounds.endLabel, '21/06/2026');
  assert.ok(bounds.endMs > bounds.startMs);
});

test('filterSalesReport filters by harian, mingguan, bulanan, keseluruhan in WIB', () => {
  const daily = filterSalesReport(SAMPLE_SALES, {
    period: 'harian',
    dateStr: '2026-06-17',
    monthStr: '2026-06',
    category: 'Semua',
  });
  assert.equal(daily.summary.transactionCount, 1);
  assert.equal(daily.summary.totalUnits, 3);
  assert.equal(daily.summary.totalRevenue, 95000);

  const weekly = filterSalesReport(SAMPLE_SALES, {
    period: 'mingguan',
    dateStr: '2026-06-17',
    monthStr: '2026-06',
    category: 'Semua',
  });
  assert.equal(weekly.summary.transactionCount, 2);
  assert.equal(weekly.summary.totalUnits, 7);
  assert.equal(weekly.summary.totalRevenue, 135000);

  const monthly = filterSalesReport(SAMPLE_SALES, {
    period: 'bulanan',
    dateStr: '2026-06-17',
    monthStr: '2026-06',
    category: 'Semua',
  });
  assert.equal(monthly.summary.transactionCount, 2);

  const all = filterSalesReport(SAMPLE_SALES, {
    period: 'keseluruhan',
    dateStr: '2026-06-17',
    monthStr: '2026-06',
    category: 'Semua',
  });
  assert.equal(all.summary.transactionCount, 3);
  assert.equal(all.summary.totalRevenue, 153000);
});

test('filterSalesReport scopes revenue and units strictly to the chosen category', () => {
  const minumanOnly = filterSalesReport(SAMPLE_SALES, {
    period: 'keseluruhan',
    dateStr: '2026-06-17',
    monthStr: '2026-06',
    category: 'Minuman',
  });

  assert.equal(minumanOnly.summary.transactionCount, 2);
  assert.equal(minumanOnly.summary.totalUnits, 6);
  assert.equal(minumanOnly.summary.totalRevenue, 60000);
  assert.equal(minumanOnly.rows[0].saleId, 'sls_2');
  assert.equal(minumanOnly.rows[1].filteredAmount, 20000);
  assert.equal(minumanOnly.rows[1].saleTotalAmount, 95000);
});

test('buildExcelWorkbookData prepares 3 structured sheets with buyer and delivery details', () => {
  const report = filterSalesReport(SAMPLE_SALES, {
    period: 'keseluruhan',
    dateStr: '2026-06-17',
    monthStr: '2026-06',
    category: 'Minuman',
  });

  const workbookData = buildExcelWorkbookData(report, {
    storeName: 'KDKMP Kalurahan Mororejo',
    periodLabel: 'Keseluruhan Transaksi',
    category: 'Minuman',
  });

  assert.equal(workbookData.summaryRows.find((r) => r.Keterangan === 'Total Omzet (Rp)')?.Nilai, 60000);
  assert.equal(workbookData.productSummaryRows.length, 1);
  assert.equal(workbookData.productSummaryRows[0]['Nama Barang'], 'Teh Celup');
  assert.equal(workbookData.productSummaryRows[0]['Jumlah Terjual'], 6);
  assert.equal(workbookData.detailRows.length, 2);
  assert.equal(workbookData.detailRows[0]['Nama Pembeli'], 'Pak Joko');
  assert.equal(workbookData.detailRows[0].Sumber, 'Kasir Manual');
  assert.equal(workbookData.detailRows[0].Metode, 'Ambil di Gerai');
  assert.equal(workbookData.detailRows[1]['Nama Pembeli'], 'Siti Aminah');
  assert.equal(workbookData.detailRows[1].Sumber, 'WhatsApp');
  assert.equal(workbookData.detailRows[1].Metode, 'Antar ke Alamat');
});
