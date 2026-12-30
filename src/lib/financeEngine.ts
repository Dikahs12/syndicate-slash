import type {
  ConsignmentSplitResult,
  ProfitAllocationBreakdown,
  ProfitAllocationItem,
  ProfitBucketConfig,
  RotatingCapitalResult,
  ShopeeAntiTergerusResult,
  ShopeeFeeConfig,
  SplitMode,
} from '../types/app';

function roundUpToStep(value: number, step: number): number {
  if (step <= 1) return Math.ceil(value);
  return Math.ceil(value / step) * step;
}

/**
 * Kalkulator Shopee Anti-Tergerus:
 * Biaya persentase Shopee dihitung dari Harga Before (Tayang), sehingga
 * laba bersih tetap utuh >= targetNetProfit tanpa tergerus admin marketplace.
 */
export function calculateShopeeAntiTergerus(
  hpp: number,
  targetNetProfit: number,
  config: ShopeeFeeConfig
): ShopeeAntiTergerusResult {
  const safeHpp = Math.max(0, Math.round(Number.isFinite(hpp) ? hpp : 0));
  const safeProfit = Math.max(0, Math.round(Number.isFinite(targetNetProfit) ? targetNetProfit : 0));
  const pctRate = Math.min(0.94, Math.max(0, (Number.isFinite(config.percentFee) ? config.percentFee : 0) / 100));
  const fixedFee = Math.max(0, Math.round(Number.isFinite(config.fixedFee) ? config.fixedFee : 0));
  const step = Math.max(1, Math.round(Number.isFinite(config.roundingStep) ? config.roundingStep : 1000));

  const neededNetPayout = safeHpp + safeProfit + fixedFee;
  const rawBefore = neededNetPayout / (1 - pctRate);
  let recommendedBeforePrice = roundUpToStep(rawBefore, step);

  let estimatedFeeAmount = Math.round(recommendedBeforePrice * pctRate) + fixedFee;
  let estimatedAfterPayout = recommendedBeforePrice - estimatedFeeAmount;
  let preservedNetProfit = estimatedAfterPayout - safeHpp;

  // Guard loop: jamin secara matematis preservedNetProfit tidak pernah turun di bawah target akibat pembulatan
  let guard = 0;
  while (preservedNetProfit < safeProfit && guard < 1000) {
    recommendedBeforePrice += step;
    estimatedFeeAmount = Math.round(recommendedBeforePrice * pctRate) + fixedFee;
    estimatedAfterPayout = recommendedBeforePrice - estimatedFeeAmount;
    preservedNetProfit = estimatedAfterPayout - safeHpp;
    guard += 1;
  }

  return {
    neededNetPayout,
    recommendedBeforePrice,
    estimatedFeeAmount,
    estimatedAfterPayout,
    preservedNetProfit,
  };
}

/**
 * Validasi total persentase alokasi laba harus tepat 100%.
 */
export function validateBucketPercentages(buckets: ProfitBucketConfig[]): {
  valid: boolean;
  total: number;
} {
  const total = buckets.reduce((acc, b) => acc + Number(b.percentage || 0), 0);
  return {
    valid: Math.abs(total - 100) < 0.001,
    total: Number(total.toFixed(2)),
  };
}

/**
 * Alokasi laba bersih otomatis per barang laku (largest-remainder method)
 * sehingga total semua kantong selalu pas dengan netProfit tanpa selisih 1 rupiah.
 */
export function allocateNetProfit(
  netProfit: number,
  buckets: ProfitBucketConfig[]
): ProfitAllocationBreakdown {
  const safeProfit = Math.round(Number.isFinite(netProfit) ? netProfit : 0);
  const validation = validateBucketPercentages(buckets);

  if (!validation.valid || buckets.length === 0) {
    throw new Error(`Total persentase alokasi laba wajib 100% (saat ini: ${validation.total}%).`);
  }

  // Untuk laba <= 0 (impas / rugi), tidak ada alokasi tabungan positif
  if (safeProfit <= 0) {
    const emptyItems: ProfitAllocationItem[] = buckets.map((b) => ({
      bucketId: b.id,
      name: b.name,
      code: b.code,
      percentage: b.percentage,
      amount: 0,
    }));
    return { netProfit: safeProfit, emergency: 0, wedding: 0, capital: 0, items: emptyItems };
  }

  const raw = buckets.map((b) => {
    const exact = (safeProfit * b.percentage) / 100;
    const floorVal = Math.floor(exact);
    return {
      bucketId: b.id,
      name: b.name,
      code: b.code,
      percentage: b.percentage,
      amount: floorVal,
      remainder: exact - floorVal,
    };
  });

  const distributed = raw.reduce((sum, item) => sum + item.amount, 0);
  let diff = safeProfit - distributed;

  const order = raw
    .map((item, idx) => ({ idx, remainder: item.remainder }))
    .sort((a, b) => b.remainder - a.remainder);

  let pointer = 0;
  while (diff > 0 && order.length > 0) {
    raw[order[pointer % order.length].idx].amount += 1;
    diff -= 1;
    pointer += 1;
  }

  const items: ProfitAllocationItem[] = raw.map((item) => ({
    bucketId: item.bucketId,
    name: item.name,
    code: item.code,
    percentage: item.percentage,
    amount: item.amount,
  }));

  const sumByCode = (code: ProfitBucketConfig['code']) =>
    items.filter((i) => i.code === code).reduce((sum, i) => sum + i.amount, 0);

  return {
    netProfit: safeProfit,
    emergency: sumByCode('emergency'),
    wedding: sumByCode('wedding'),
    capital: sumByCode('capital'),
    items,
  };
}

/**
 * Bagi hasil titipan teman (Consignment):
 * syndicateShare + ownerPayout selalu tepat sama dengan soldPriceAfterFees.
 */
export function calculateConsignmentSplit(params: {
  soldPriceAfterFees: number;
  basePrice: number;
  splitMode: SplitMode;
  splitValue: number;
}): ConsignmentSplitResult {
  const sold = Math.max(0, Math.round(params.soldPriceAfterFees));
  const base = Math.max(0, Math.round(params.basePrice));
  const grossProfit = Math.max(0, sold - base);

  let syndicateShare = 0;
  if (params.splitMode === 'percent_profit') {
    const clampedPct = Math.min(100, Math.max(0, params.splitValue));
    syndicateShare = Math.round((grossProfit * clampedPct) / 100);
  } else {
    syndicateShare = Math.min(sold, Math.max(0, Math.round(params.splitValue)));
  }

  const ownerPayout = sold - syndicateShare;

  return {
    grossProfit,
    syndicateShare,
    ownerPayout,
  };
}

/**
 * Siklus Putaran Modal & Rekonsiliasi Bank:
 * Contoh: sisa awal Rp 60.000 + masuk Rp 550.000 (sudah termasuk porsi laba modal)
 *         = Rp 610.000. Restock baru Rp 490.000 -> sisa kas Rp 120.000.
 *         Selisih siklus (surplus) = Rp 550.000 - Rp 490.000 = +Rp 60.000.
 */
export function calculateRotatingCapitalCycle(params: {
  currentRotatingCash: number;
  saleInflowToCapital: number;
  restockHppOutflow: number;
  bankReportedBalance: number;
}): RotatingCapitalResult {
  const previousRotatingCash = Math.round(params.currentRotatingCash);
  const saleInflowToCapital = Math.max(0, Math.round(params.saleInflowToCapital));
  const restockHppOutflow = Math.max(0, Math.round(params.restockHppOutflow));
  const bankReportedBalance = Math.round(params.bankReportedBalance);

  const balanceAfterSale = previousRotatingCash + saleInflowToCapital;
  const nextRotatingCash = balanceAfterSale - restockHppOutflow;
  const cycleSurplus = saleInflowToCapital - restockHppOutflow;
  const bankDiscrepancy = bankReportedBalance - nextRotatingCash;

  return {
    previousRotatingCash,
    saleInflowToCapital,
    balanceAfterSale,
    restockHppOutflow,
    nextRotatingCash,
    cycleSurplus,
    bankDiscrepancy,
  };
}