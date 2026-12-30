import type {
  AllocationBreakdownItem,
  CycleReconciliationInput,
  CycleReconciliationPreview,
  ProfitBucketRow,
} from '../types/finance';

export function formatIDR(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  const prefix = safe < 0 ? '-Rp' : 'Rp';
  return `${prefix}${Math.abs(safe).toLocaleString('id-ID')}`;
}

export function formatCompactIDR(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}jt`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}rb`;
  return `${sign}${abs}`;
}

export function formatDateID(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function toLocalDateTimeInput(date = new Date()): string {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function extractItemLabel(raw: Record<string, unknown>): string {
  const candidates = [raw.name, raw.item_name, raw.title, raw.product_name, raw.sku];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  const id = typeof raw.id === 'string' ? raw.id.slice(0, 8) : 'item';
  return `Barang #${id}`;
}

export function allocateNetProfitExact(
  netProfitInput: number,
  buckets: ProfitBucketRow[]
): {
  valid: boolean;
  totalPercentage: number;
  error?: string;
  items: AllocationBreakdownItem[];
  emergency_amount: number;
  wedding_amount: number;
  capital_amount: number;
} {
  const netProfit = Math.round(Number(netProfitInput) || 0);
  const sorted = [...buckets].sort((a, b) => a.sort_order - b.sort_order);
  const totalPercentage = sorted.reduce((acc, b) => acc + Number(b.percentage || 0), 0);

  if (sorted.length === 0) {
    return {
      valid: false,
      totalPercentage: 0,
      error: 'Belum ada konfigurasi kantong laba (profit_buckets).',
      items: [],
      emergency_amount: 0,
      wedding_amount: 0,
      capital_amount: 0,
    };
  }

  if (Math.abs(totalPercentage - 100) > 0.01) {
    return {
      valid: false,
      totalPercentage,
      error: `Total persentase kantong laba saat ini ${totalPercentage.toFixed(2)}% (harus tepat 100%). Rapikan dulu di tab Master & Pengaturan.`,
      items: [],
      emergency_amount: 0,
      wedding_amount: 0,
      capital_amount: 0,
    };
  }

  if (netProfit <= 0) {
    const zeroItems = sorted.map((b) => ({
      code: b.code,
      name: b.name,
      percentage: Number(b.percentage),
      amount: 0,
    }));
    return {
      valid: true,
      totalPercentage,
      items: zeroItems,
      emergency_amount: 0,
      wedding_amount: 0,
      capital_amount: 0,
    };
  }

  // Largest Remainder Method agar jumlah semua kantong tepat === netProfit
  const working = sorted.map((b, index) => {
    const pct = Number(b.percentage);
    const exact = (netProfit * pct) / 100;
    const floored = Math.floor(exact);
    return {
      index,
      code: b.code,
      name: b.name,
      percentage: pct,
      amount: floored,
      remainder: exact - floored,
      sort_order: b.sort_order,
    };
  });

  const sumFloored = working.reduce((acc, w) => acc + w.amount, 0);
  let leftover = netProfit - sumFloored;

  const orderForRemainder = [...working].sort((a, b) => {
    if (Math.abs(b.remainder - a.remainder) > 1e-9) return b.remainder - a.remainder;
    if (a.code === 'capital' && b.code !== 'capital') return -1;
    if (b.code === 'capital' && a.code !== 'capital') return 1;
    return a.sort_order - b.sort_order;
  });

  for (let i = 0; i < orderForRemainder.length && leftover > 0; i++) {
    orderForRemainder[i].amount += 1;
    leftover -= 1;
  }

  const items: AllocationBreakdownItem[] = working.map((w) => ({
    code: w.code,
    name: w.name,
    percentage: w.percentage,
    amount: w.amount,
  }));

  const findAmt = (code: string) => items.find((i) => i.code === code)?.amount ?? 0;

  return {
    valid: true,
    totalPercentage,
    items,
    emergency_amount: findAmt('emergency'),
    wedding_amount: findAmt('wedding'),
    capital_amount: findAmt('capital'),
  };
}

export function calculateCycleReconciliation(
  input: CycleReconciliationInput
): CycleReconciliationPreview {
  const projectedRotatingCash = Math.round(
    input.currentRotatingCash + input.saleInflowIncludingCapitalShare - input.restockHppOutflow
  );
  const cycleSurplus = Math.round(
    input.saleInflowIncludingCapitalShare - input.restockHppOutflow
  );
  const varianceVsRotating = Math.round(input.bankReportedBalance - projectedRotatingCash);
  const varianceVsCombined = Math.round(
    input.bankReportedBalance - (projectedRotatingCash + input.totalBucketAllocated)
  );

  return {
    projectedRotatingCash,
    cycleSurplus,
    varianceVsRotating,
    varianceVsCombined,
    isBalancedRotating: varianceVsRotating === 0,
    isBalancedCombined: varianceVsCombined === 0,
  };
}

export function monthKeyFromIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function monthLabelFromKey(key: string): string {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  return new Intl.DateTimeFormat('id-ID', {
    month: 'short',
    year: '2-digit',
  }).format(new Date(y, m - 1, 1));
}