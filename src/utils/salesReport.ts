import * as XLSX from 'xlsx';
import { DeliveryMethod, SaleItem, SaleRecord, SaleSource } from '../types';

export type ReportPeriod = 'harian' | 'mingguan' | 'bulanan' | 'keseluruhan';

export interface SalesReportRow {
  saleId: string;
  createdAtMs: number;
  createdAtLabel: string;
  source: SaleSource;
  buyerName: string;
  deliveryMethod: DeliveryMethod;
  address: string;
  items: SaleItem[];
  filteredAmount: number;
  filteredUnits: number;
  saleTotalAmount: number;
}

export interface SalesItemExportRow {
  saleId: string;
  createdAtLabel: string;
  source: SaleSource;
  buyerName: string;
  deliveryMethod: DeliveryMethod;
  address: string;
  productName: string;
  category: string;
  unit: string;
  price: number;
  quantity: number;
  subtotal: number;
  saleTotalAmount: number;
}

export interface FilteredSalesReport {
  rows: SalesReportRow[];
  itemRows: SalesItemExportRow[];
  summary: {
    transactionCount: number;
    totalUnits: number;
    totalRevenue: number;
  };
}

export function getTimestampMs(value: unknown): number {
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

function getWibParts(ms: number): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dateStr: string;
  monthStr: string;
  label: string;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ms));

  const get = (type: string, fallback = '00') =>
    parts.find((p) => p.type === type)?.value ?? fallback;

  const yearStr = get('year', '1970');
  const monthStrPart = get('month', '01');
  const dayStr = get('day', '01');
  const hourStr = String(Number.parseInt(get('hour', '00'), 10) % 24).padStart(2, '0');
  const minStr = get('minute', '00');

  return {
    year: Number.parseInt(yearStr, 10),
    month: Number.parseInt(monthStrPart, 10),
    day: Number.parseInt(dayStr, 10),
    hour: Number.parseInt(hourStr, 10),
    minute: Number.parseInt(minStr, 10),
    dateStr: `${yearStr}-${monthStrPart}-${dayStr}`,
    monthStr: `${yearStr}-${monthStrPart}`,
    label: `${dayStr}/${monthStrPart}/${yearStr} ${hourStr}.${minStr} WIB`,
  };
}

export function getTodayWibDateStr(now: Date = new Date()): string {
  return getWibParts(now.getTime()).dateStr;
}

export function getCurrentWibMonthStr(now: Date = new Date()): string {
  return getWibParts(now.getTime()).monthStr;
}

export function getWeekBoundsWib(anchorDateStr: string): {
  startMs: number;
  endMs: number;
  startLabel: string;
  endLabel: string;
} {
  // Parse YYYY-MM-DD as UTC midnight, then compute WIB (+07:00) calendar week (Monday - Sunday)
  const [y, m, d] = anchorDateStr.split('-').map((n) => Number.parseInt(n, 10));
  const safeY = Number.isFinite(y) ? y : 2026;
  const safeM = Number.isFinite(m) ? m : 1;
  const safeD = Number.isFinite(d) ? d : 1;

  const anchorUtc = Date.UTC(safeY, safeM - 1, safeD);
  const dayOfWeek = new Date(anchorUtc).getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const mondayUtcMidnight = anchorUtc + diffToMonday * 86400000;
  const sundayUtcMidnight = mondayUtcMidnight + 6 * 86400000;

  // WIB midnight is UTC - 7 hours
  const wibOffsetMs = 7 * 3600000;
  const startMs = mondayUtcMidnight - wibOffsetMs;
  const endMs = sundayUtcMidnight + 86400000 - wibOffsetMs - 1;

  const fmt = (utcMs: number) => {
    const dt = new Date(utcMs);
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const yy = dt.getUTCFullYear();
    return `${dd}/${mm}/${yy}`;
  };

  return {
    startMs,
    endMs,
    startLabel: fmt(mondayUtcMidnight),
    endLabel: fmt(sundayUtcMidnight),
  };
}

export function filterSalesReport(
  sales: SaleRecord[],
  options: {
    period: ReportPeriod;
    dateStr: string;
    monthStr: string;
    category: string;
  }
): FilteredSalesReport {
  const { period, dateStr, monthStr, category } = options;
  const weekBounds = period === 'mingguan' ? getWeekBoundsWib(dateStr) : null;

  const rows: SalesReportRow[] = [];
  const itemRows: SalesItemExportRow[] = [];
  let totalUnits = 0;
  let totalRevenue = 0;

  const sortedSales = [...sales].sort(
    (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
  );

  for (const sale of sortedSales) {
    const ms = getTimestampMs(sale.createdAt);
    if (ms <= 0 && period !== 'keseluruhan') continue;

    const wib = ms > 0 ? getWibParts(ms) : null;

    if (period === 'harian') {
      if (!wib || wib.dateStr !== dateStr) continue;
    } else if (period === 'mingguan' && weekBounds) {
      if (ms < weekBounds.startMs || ms > weekBounds.endMs) continue;
    } else if (period === 'bulanan') {
      if (!wib || wib.monthStr !== monthStr) continue;
    }

    const matchingItems =
      category === 'Semua'
        ? sale.items
        : sale.items.filter((item) => item.category === category);

    if (matchingItems.length === 0) continue;

    const filteredAmount = matchingItems.reduce((sum, it) => sum + it.subtotal, 0);
    const filteredUnits = matchingItems.reduce((sum, it) => sum + it.quantity, 0);
    const createdAtLabel = wib ? wib.label : '-';

    rows.push({
      saleId: sale.id,
      createdAtMs: ms,
      createdAtLabel,
      source: sale.source,
      buyerName: sale.buyerName,
      deliveryMethod: sale.deliveryMethod,
      address: sale.address,
      items: matchingItems,
      filteredAmount,
      filteredUnits,
      saleTotalAmount: sale.totalAmount,
    });

    totalUnits += filteredUnits;
    totalRevenue += filteredAmount;

    for (const item of matchingItems) {
      itemRows.push({
        saleId: sale.id,
        createdAtLabel,
        source: sale.source,
        buyerName: sale.buyerName,
        deliveryMethod: sale.deliveryMethod,
        address: sale.address,
        productName: item.productName,
        category: item.category,
        unit: item.unit,
        price: item.price,
        quantity: item.quantity,
        subtotal: item.subtotal,
        saleTotalAmount: sale.totalAmount,
      });
    }
  }

  return {
    rows,
    itemRows,
    summary: {
      transactionCount: rows.length,
      totalUnits,
      totalRevenue,
    },
  };
}

export function buildExcelWorkbookData(
  report: FilteredSalesReport,
  meta: {
    storeName: string;
    periodLabel: string;
    category: string;
  }
) {
  const productAggregate = new Map<
    string,
    { productName: string; category: string; unit: string; qty: number; revenue: number }
  >();

  for (const row of report.itemRows) {
    const key = `${row.productName}__${row.category}__${row.unit}`;
    const existing = productAggregate.get(key);
    if (existing) {
      existing.qty += row.quantity;
      existing.revenue += row.subtotal;
    } else {
      productAggregate.set(key, {
        productName: row.productName,
        category: row.category,
        unit: row.unit,
        qty: row.quantity,
        revenue: row.subtotal,
      });
    }
  }

  const summaryRows = [
    { Keterangan: 'Nama Gerai', Nilai: meta.storeName },
    { Keterangan: 'Periode Laporan', Nilai: meta.periodLabel },
    {
      Keterangan: 'Filter Kategori',
      Nilai: meta.category === 'Semua' ? 'Semua Kategori' : meta.category,
    },
    { Keterangan: 'Tanggal Unduh', Nilai: getWibParts(Date.now()).label },
    { Keterangan: 'Total Transaksi', Nilai: report.summary.transactionCount },
    { Keterangan: 'Total Unit Terjual', Nilai: report.summary.totalUnits },
    { Keterangan: 'Total Omzet (Rp)', Nilai: report.summary.totalRevenue },
  ];

  const productSummaryRows = Array.from(productAggregate.values())
    .sort((a, b) => b.revenue - a.revenue)
    .map((item, index) => ({
      No: index + 1,
      'Nama Barang': item.productName,
      Kategori: item.category,
      Satuan: item.unit,
      'Jumlah Terjual': item.qty,
      'Total Omzet (Rp)': item.revenue,
    }));

  const detailRows = report.itemRows.map((item, index) => ({
    No: index + 1,
    'ID Transaksi': item.saleId,
    'Waktu (WIB)': item.createdAtLabel,
    Sumber: item.source === 'whatsapp' ? 'WhatsApp' : 'Kasir Manual',
    'Nama Pembeli': item.buyerName,
    Metode: item.deliveryMethod === 'delivery' ? 'Antar ke Alamat' : 'Ambil di Gerai',
    Alamat: item.address || '-',
    'Nama Barang': item.productName,
    Kategori: item.category,
    Satuan: item.unit,
    'Harga Satuan (Rp)': item.price,
    Jumlah: item.quantity,
    'Subtotal (Rp)': item.subtotal,
    'Total Transaksi (Rp)': item.saleTotalAmount,
  }));

  return {
    summaryRows,
    productSummaryRows,
    detailRows,
  };
}

export function downloadSalesExcel(
  report: FilteredSalesReport,
  meta: {
    storeName: string;
    period: ReportPeriod;
    periodLabel: string;
    category: string;
  }
): string {
  const { summaryRows, productSummaryRows, detailRows } = buildExcelWorkbookData(
    report,
    meta
  );

  const workbook = XLSX.utils.book_new();

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 24 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Ringkasan');

  const productSheet = XLSX.utils.json_to_sheet(
    productSummaryRows.length > 0
      ? productSummaryRows
      : [{ Info: 'Belum ada penjualan pada filter ini.' }]
  );
  productSheet['!cols'] = [
    { wch: 6 },
    { wch: 32 },
    { wch: 18 },
    { wch: 12 },
    { wch: 16 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(workbook, productSheet, 'Rekap Per Barang');

  const detailSheet = XLSX.utils.json_to_sheet(
    detailRows.length > 0
      ? detailRows
      : [{ Info: 'Belum ada transaksi pada filter ini.' }]
  );
  detailSheet['!cols'] = [
    { wch: 6 },
    { wch: 24 },
    { wch: 22 },
    { wch: 14 },
    { wch: 22 },
    { wch: 18 },
    { wch: 28 },
    { wch: 28 },
    { wch: 18 },
    { wch: 10 },
    { wch: 16 },
    { wch: 10 },
    { wch: 16 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(workbook, detailSheet, 'Detail Transaksi');

  const safeCat =
    meta.category === 'Semua'
      ? 'semua-kategori'
      : meta.category
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '') || 'kategori';

  const today = getTodayWibDateStr();
  const fileName = `laporan-penjualan-kdkmp-mororejo-${meta.period}-${safeCat}-${today}.xlsx`;
  XLSX.writeFile(workbook, fileName);
  return fileName;
}
