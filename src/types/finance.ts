export type CashLedgerEntryType =
  | 'sale_inflow'
  | 'restock_outflow'
  | 'expense_ops'
  | 'loan_repayment'
  | 'consignment_payout'
  | 'capital_adjustment';

export type CashLedgerDirection = 'in' | 'out';

export interface CashLedgerRow {
  id: string;
  owner_id: string;
  entry_type: CashLedgerEntryType;
  amount: number;
  direction: CashLedgerDirection;
  occurred_at: string;
  reference_id: string | null;
  notes: string | null;
  created_at: string;
}

export interface ProfitBucketRow {
  id?: string;
  owner_id: string;
  code: string;
  name: string;
  percentage: number;
  target_amount: number | null;
  sort_order: number;
}

export interface AllocationBreakdownItem {
  code: string;
  name: string;
  percentage: number;
  amount: number;
}

export interface ProfitAllocationRow {
  id: string;
  owner_id: string;
  inventory_item_id: string;
  net_profit: number;
  emergency_amount: number;
  wedding_amount: number;
  capital_amount: number;
  breakdown_json: AllocationBreakdownItem[];
  created_at: string;
}

export interface CapitalAccountRow {
  owner_id: string;
  borrowed_principal_initial: number;
  borrowed_principal_active: number;
  rotating_cash_balance: number;
  bank_reported_balance: number;
  last_restock_hpp: number;
  last_cycle_surplus: number;
}

export interface SoldInventoryItem {
  id: string;
  label: string;
  status: string;
  hpp: number;
  sold_price: number;
  target_net_profit: number;
  estimated_net_profit: number;
  has_sale_ledger: boolean;
  created_at?: string;
}

export interface CreateLedgerPayload {
  entry_type: CashLedgerEntryType;
  amount: number;
  direction: CashLedgerDirection;
  occurred_at: string;
  reference_id?: string | null;
  notes?: string | null;
  applyToCapital: boolean;
}

export interface MonthlyCashflowPoint {
  monthKey: string;
  label: string;
  inflow: number;
  outflow: number;
  expenseOps: number;
  net: number;
}

export interface BucketSummary {
  code: string;
  name: string;
  percentage: number;
  target_amount: number | null;
  allocated: number;
  remaining: number | null;
  progressPct: number | null;
}

export interface FinanceSummary {
  totalInflow: number;
  totalOutflow: number;
  opsExpense: number;
  restockOutflow: number;
  loanRepaid: number;
  consignmentPayout: number;
  netCashflow: number;
  monthInflow: number;
  monthOutflow: number;
  monthNet: number;
  totalAllocatedProfit: number;
}

export interface CycleReconciliationInput {
  currentRotatingCash: number;
  saleInflowIncludingCapitalShare: number;
  restockHppOutflow: number;
  bankReportedBalance: number;
  totalBucketAllocated: number;
}

export interface CycleReconciliationPreview {
  projectedRotatingCash: number;
  cycleSurplus: number;
  varianceVsRotating: number;
  varianceVsCombined: number;
  isBalancedRotating: boolean;
  isBalancedCombined: boolean;
}

export const ENTRY_TYPE_META: Record<
  CashLedgerEntryType,
  {
    label: string;
    shortLabel: string;
    defaultDirection: CashLedgerDirection;
    badgeClass: string;
    defaultApplyToCapital: boolean;
    hint: string;
  }
> = {
  sale_inflow: {
    label: 'Kas Masuk Penjualan',
    shortLabel: 'Penjualan',
    defaultDirection: 'in',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    defaultApplyToCapital: true,
    hint: 'Menambah saldo kas putaran modal.',
  },
  restock_outflow: {
    label: 'Belanja Restock (HPP)',
    shortLabel: 'Restock',
    defaultDirection: 'out',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    defaultApplyToCapital: true,
    hint: 'Mengurangi kas putaran & memperbarui HPP restock terakhir.',
  },
  expense_ops: {
    label: 'Pengeluaran Operasional',
    shortLabel: 'Operasional',
    defaultDirection: 'out',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    defaultApplyToCapital: true,
    hint: 'Packaging, lakban, bensin, kuota, iklan, dll.',
  },
  loan_repayment: {
    label: 'Cicilan / Pelunasan Modal Pinjaman',
    shortLabel: 'Cicilan Modal',
    defaultDirection: 'out',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    defaultApplyToCapital: true,
    hint: 'Otomatis mengurangi sisa pokok pinjaman aktif.',
  },
  consignment_payout: {
    label: 'Setoran Titipan Teman',
    shortLabel: 'Titipan',
    defaultDirection: 'out',
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    defaultApplyToCapital: true,
    hint: 'Pembayaran hak pemilik barang titipan yang laku.',
  },
  capital_adjustment: {
    label: 'Penyesuaian / Rekonsiliasi Kas',
    shortLabel: 'Penyesuaian',
    defaultDirection: 'in',
    badgeClass: 'bg-zinc-500/20 text-zinc-200 border-zinc-500/35',
    defaultApplyToCapital: true,
    hint: 'Koreksi selisih saldo buku vs bank atau suntikan kas.',
  },
};

export const DEFAULT_BUCKETS: ProfitBucketRow[] = [
  {
    owner_id: '',
    code: 'emergency',
    name: 'Dana Darurat',
    percentage: 20,
    target_amount: 5_000_000,
    sort_order: 1,
  },
  {
    owner_id: '',
    code: 'wedding',
    name: 'Dana Persiapan Nikah',
    percentage: 35,
    target_amount: 50_000_000,
    sort_order: 2,
  },
  {
    owner_id: '',
    code: 'capital',
    name: 'Dana Putaran Modal',
    percentage: 45,
    target_amount: null,
    sort_order: 3,
  },
];