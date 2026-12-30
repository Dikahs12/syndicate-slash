import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Landmark,
  PieChart as PieChartIcon,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinance } from '../../hooks/useFinance';
import {
  allocateNetProfitExact,
  calculateCycleReconciliation,
  formatCompactIDR,
  formatDateID,
  formatIDR,
  monthKeyFromIso,
  toLocalDateTimeInput,
} from '../../lib/financePhase4';
import {
  ENTRY_TYPE_META,
  type CashLedgerDirection,
  type CashLedgerEntryType,
  type CashLedgerRow,
  type SoldInventoryItem,
} from '../../types/finance';

type FinanceSubTab = 'overview' | 'ledger' | 'reconcile';

const BUCKET_COLORS = ['#10b981', '#f59e0b', '#38bdf8', '#a78bfa', '#fb7185'];

export function FinanceView() {
  const {
    ledger,
    allocations,
    buckets,
    bucketSummaries,
    capitalAccount,
    summary,
    monthlySeries,
    unallocatedSoldItems,
    itemLabelMap,
    percentageTotal,
    loading,
    saving,
    error,
    refresh,
    addLedgerEntry,
    deleteLedgerEntry,
    syncSoldAllocation,
    saveCycleReconciliation,
  } = useFinance();

  const [subTab, setSubTab] = useState<FinanceSubTab>('overview');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filter buku kas
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | CashLedgerEntryType>('all');
  const [monthFilter, setMonthFilter] = useState('');

  // Modal Catat Transaksi Kas
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [entryType, setEntryType] = useState<CashLedgerEntryType>('expense_ops');
  const [entryDirection, setEntryDirection] = useState<CashLedgerDirection>('out');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryDate, setEntryDate] = useState(() => toLocalDateTimeInput());
  const [entryNotes, setEntryNotes] = useState('');
  const [entryApplyCapital, setEntryApplyCapital] = useState(true);

  // Modal Hapus Transaksi
  const [deleteTarget, setDeleteTarget] = useState<CashLedgerRow | null>(null);
  const [revertOnDelete, setRevertOnDelete] = useState(true);

  // Modal Alokasi Laba Item Terjual
  const [syncTarget, setSyncTarget] = useState<SoldInventoryItem | null>(null);
  const [syncNetProfit, setSyncNetProfit] = useState('');
  const [syncAlsoInflow, setSyncAlsoInflow] = useState(true);
  const [syncInflowAmount, setSyncInflowAmount] = useState('');

  // Kalkulator Rekonsiliasi Siklus Modal
  const [recRotatingCash, setRecRotatingCash] = useState('0');
  const [recSaleInflow, setRecSaleInflow] = useState('0');
  const [recRestockHpp, setRecRestockHpp] = useState('0');
  const [recBankBalance, setRecBankBalance] = useState('0');
  const [recLogAdjustment, setRecLogAdjustment] = useState(false);
  const [recNotes, setRecNotes] = useState('');

  useEffect(() => {
    if (!capitalAccount) return;
    setRecRotatingCash(String(capitalAccount.rotating_cash_balance));
    setRecBankBalance(String(capitalAccount.bank_reported_balance));
  }, [capitalAccount]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const showToast = (type: 'ok' | 'err', text: string) => setToast({ type, text });

  const openEntryModal = (presetType: CashLedgerEntryType = 'expense_ops') => {
    const meta = ENTRY_TYPE_META[presetType];
    setEntryType(presetType);
    setEntryDirection(meta.defaultDirection);
    setEntryApplyCapital(meta.defaultApplyToCapital);
    setEntryAmount('');
    setEntryDate(toLocalDateTimeInput());
    setEntryNotes('');
    setEntryModalOpen(true);
  };

  const handleEntryTypeChange = (nextType: CashLedgerEntryType) => {
    const meta = ENTRY_TYPE_META[nextType];
    setEntryType(nextType);
    setEntryDirection(meta.defaultDirection);
    setEntryApplyCapital(meta.defaultApplyToCapital);
  };

  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(entryAmount.replace(/[^\d]/g, ''));
    if (!num || num <= 0) {
      showToast('err', 'Masukkan nominal lebih dari Rp0.');
      return;
    }

    try {
      await addLedgerEntry({
        entry_type: entryType,
        direction: entryDirection,
        amount: num,
        occurred_at: entryDate,
        notes: entryNotes,
        applyToCapital: entryApplyCapital,
      });
      setEntryModalOpen(false);
      showToast('ok', 'Transaksi kas berhasil dicatat.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Gagal mencatat transaksi.');
    }
  };

  const openSyncModal = (item: SoldInventoryItem) => {
    setSyncTarget(item);
    setSyncNetProfit(String(item.estimated_net_profit));
    setSyncAlsoInflow(!item.has_sale_ledger && item.sold_price > 0);
    setSyncInflowAmount(String(item.sold_price || ''));
  };

  const syncPreview = useMemo(() => {
    const val = Number(syncNetProfit.replace(/[^\d]/g, '')) || 0;
    return allocateNetProfitExact(val, buckets);
  }, [buckets, syncNetProfit]);

  const handleConfirmSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!syncTarget) return;
    const netVal = Number(syncNetProfit.replace(/[^\d]/g, '')) || 0;
    const inflowVal = Number(syncInflowAmount.replace(/[^\d]/g, '')) || 0;

    try {
      await syncSoldAllocation({
        item: syncTarget,
        netProfit: netVal,
        alsoRecordSaleInflow: syncAlsoInflow,
        inflowAmount: inflowVal,
      });
      setSyncTarget(null);
      showToast('ok', `Laba "${syncTarget.label}" berhasil dialokasikan.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Gagal mengalokasikan laba.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteLedgerEntry(deleteTarget, revertOnDelete);
      setDeleteTarget(null);
      showToast('ok', 'Transaksi berhasil dihapus.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Gagal menghapus transaksi.');
    }
  };

  const filteredLedger = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ledger.filter((row) => {
      if (typeFilter !== 'all' && row.entry_type !== typeFilter) return false;
      if (monthFilter && monthKeyFromIso(row.occurred_at) !== monthFilter) return false;
      if (q) {
        const meta = ENTRY_TYPE_META[row.entry_type];
        const haystack = `${meta?.label ?? row.entry_type} ${row.notes ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [ledger, monthFilter, searchQuery, typeFilter]);

  const filteredStats = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    for (const r of filteredLedger) {
      if (r.direction === 'in') inflow += r.amount;
      else outflow += r.amount;
    }
    return { inflow, outflow, net: inflow - outflow };
  }, [filteredLedger]);

  const reconcilePreview = useMemo(() => {
    return calculateCycleReconciliation({
      currentRotatingCash: Number(recRotatingCash.replace(/[^\d-]/g, '')) || 0,
      saleInflowIncludingCapitalShare: Number(recSaleInflow.replace(/[^\d]/g, '')) || 0,
      restockHppOutflow: Number(recRestockHpp.replace(/[^\d]/g, '')) || 0,
      bankReportedBalance: Number(recBankBalance.replace(/[^\d-]/g, '')) || 0,
      totalBucketAllocated: summary.totalAllocatedProfit,
    });
  }, [
    recBankBalance,
    recRestockHpp,
    recRotatingCash,
    recSaleInflow,
    summary.totalAllocatedProfit,
  ]);

  const handleSaveReconciliation = async () => {
    try {
      await saveCycleReconciliation({
        projectedRotatingCash: reconcilePreview.projectedRotatingCash,
        bankReportedBalance: Number(recBankBalance.replace(/[^\d-]/g, '')) || 0,
        restockHppOutflow: Number(recRestockHpp.replace(/[^\d]/g, '')) || 0,
        cycleSurplus: reconcilePreview.cycleSurplus,
        logAdjustmentEntry: recLogAdjustment,
        adjustmentNotes: recNotes,
      });
      setRecSaleInflow('0');
      setRecRestockHpp('0');
      setRecLogAdjustment(false);
      setRecNotes('');
      showToast('ok', 'Rekonsiliasi siklus modal tersimpan.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Gagal menyimpan rekonsiliasi.');
    }
  };

  const pieData = useMemo(
    () =>
      bucketSummaries
        .filter((b) => b.allocated > 0)
        .map((b) => ({ name: b.name, value: b.allocated })),
    [bucketSummaries]
  );

  const isPctValid = Math.abs(percentageTotal - 100) <= 0.01;

  return (
    <div className="space-y-5 pb-24">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium shadow-xl backdrop-blur-md ${
            toast.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200'
              : 'border-rose-500/40 bg-rose-950/90 text-rose-200'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-zinc-100">
            Buku Kas & Alokasi Laba
          </h2>
          <p className="text-sm text-zinc-400">
            Pemisahan modal pokok, kas putaran, kantong laba, dan rekonsiliasi bank.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => openEntryModal('expense_ops')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Catat Transaksi Kas
          </button>
        </div>
      </div>

      {/* Error / Warning Banners */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!isPctValid && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Total persentase kantong laba saat ini{' '}
            <strong>{percentageTotal.toFixed(2)}%</strong>. Pastikan totalnya tepat{' '}
            <strong>100%</strong> di menu Master & Pengaturan sebelum menjalankan alokasi laba.
          </span>
        </div>
      )}

      {unallocatedSoldItems.length > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <div>
                <p className="text-sm font-semibold text-amber-100">
                  {unallocatedSoldItems.length} barang terjual belum dialokasikan ke kantong laba
                </p>
                <p className="text-xs text-amber-200/80">
                  Konfirmasi laba bersihnya biar langsung terpecah otomatis ke{' '}
                  {buckets.map((b) => `${b.name} (${b.percentage}%)`).join(', ')}.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openSyncModal(unallocatedSoldItems[0])}
              className="shrink-0 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-300"
            >
              Alokasikan Sekarang
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {unallocatedSoldItems.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => openSyncModal(item)}
                className="rounded-lg border border-amber-400/30 bg-zinc-950/60 px-2.5 py-1 text-xs text-amber-100 transition hover:border-amber-300"
              >
                {item.label} • Est. {formatIDR(item.estimated_net_profit)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Kas Putaran Modal (Buku)</span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-xl font-bold text-zinc-100">
            {formatIDR(capitalAccount?.rotating_cash_balance ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Bank terakhir: {formatIDR(capitalAccount?.bank_reported_balance ?? 0)}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Sisa Pokok Pinjaman</span>
            <Landmark className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-xl font-bold text-zinc-100">
            {formatIDR(capitalAccount?.borrowed_principal_active ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Modal awal: {formatIDR(capitalAccount?.borrowed_principal_initial ?? 0)}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total Laba Teralokasi</span>
            <PieChartIcon className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 text-xl font-bold text-zinc-100">
            {formatIDR(summary.totalAllocatedProfit)}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Dari {allocations.length} transaksi terjual
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Arus Kas Bulan Ini</span>
            <Scale className="h-4 w-4 text-zinc-300" />
          </div>
          <p
            className={`mt-2 text-xl font-bold ${
              summary.monthNet >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {summary.monthNet >= 0 ? '+' : ''}
            {formatIDR(summary.monthNet)}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Masuk {formatCompactIDR(summary.monthInflow)} • Keluar{' '}
            {formatCompactIDR(summary.monthOutflow)}
          </p>
        </div>
      </div>

      {/* Sub-Tab Switcher */}
      <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1">
        {(
          [
            { id: 'overview', label: 'Ringkasan & Grafik' },
            { id: 'ledger', label: `Buku Kas (${ledger.length})` },
            { id: 'reconcile', label: 'Rekonsiliasi Modal' },
          ] as { id: FinanceSubTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              subTab === tab.id
                ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: RINGKASAN & GRAFIK */}
      {subTab === 'overview' && (
        <div className="space-y-5">
          {/* Charts Grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Bar Chart 6 Bulan */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 lg:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Arus Kas 6 Bulan Terakhir
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Perbandingan kas masuk vs kas keluar bulanan
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                  <span className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                    Masuk
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
                    Keluar
                  </span>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke="#71717a"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#71717a"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => formatCompactIDR(Number(v ?? 0))}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                      contentStyle={{
                        backgroundColor: '#09090b',
                        borderColor: '#27272a',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: '#f4f4f5',
                      }}
                      formatter={(val) => formatIDR(Number(val ?? 0))}
                    />
                    <Bar dataKey="inflow" name="Kas Masuk" fill="#10b981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="outflow" name="Kas Keluar" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Donut Distribusi Kantong */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <h3 className="text-sm font-semibold text-zinc-100">Distribusi Kantong Laba</h3>
              <p className="text-xs text-zinc-400">Akumulasi nominal dari barang terjual</p>
              {pieData.length === 0 ? (
                <div className="flex h-64 items-center justify-center text-center text-xs text-zinc-500">
                  Belum ada alokasi laba tercatat.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={82}
                        paddingAngle={3}
                      >
                        {pieData.map((entry, idx) => (
                          <Cell
                            key={entry.name}
                            fill={BUCKET_COLORS[idx % BUCKET_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#09090b',
                          borderColor: '#27272a',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#f4f4f5',
                        }}
                        formatter={(val) => formatIDR(Number(val ?? 0))}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Progress Cards Kantong Laba */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {bucketSummaries.map((b, idx) => {
              const color = BUCKET_COLORS[idx % BUCKET_COLORS.length];
              return (
                <div
                  key={b.code}
                  className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-zinc-100">{b.name}</span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: `${color}22`,
                        color,
                      }}
                    >
                      {b.percentage}%
                    </span>
                  </div>
                  <p className="mt-2 text-lg font-bold text-zinc-100">{formatIDR(b.allocated)}</p>
                  {b.target_amount !== null ? (
                    <div className="mt-3 space-y-1.5">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${b.progressPct ?? 0}%`,
                            backgroundColor: color,
                          }}
                        />
                      </div>
                      <div className="flex justify-between text-[11px] text-zinc-400">
                        <span>{b.progressPct ?? 0}% tercapai</span>
                        <span>Target {formatIDR(b.target_amount)}</span>
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        Kurang: {formatIDR(b.remaining ?? 0)}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-3 text-[11px] text-zinc-500">
                      Tanpa batas target — terus diputar untuk scale-up stok.
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Ringkasan Pengeluaran */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
              <p className="text-[11px] text-zinc-500">Total Restock (HPP)</p>
              <p className="mt-1 text-sm font-semibold text-amber-300">
                {formatIDR(summary.restockOutflow)}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
              <p className="text-[11px] text-zinc-500">Total Biaya Ops</p>
              <p className="mt-1 text-sm font-semibold text-rose-300">
                {formatIDR(summary.opsExpense)}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
              <p className="text-[11px] text-zinc-500">Total Cicilan Modal</p>
              <p className="mt-1 text-sm font-semibold text-sky-300">
                {formatIDR(summary.loanRepaid)}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
              <p className="text-[11px] text-zinc-500">Setoran Titipan</p>
              <p className="mt-1 text-sm font-semibold text-violet-300">
                {formatIDR(summary.consignmentPayout)}
              </p>
            </div>
          </div>

          {/* Riwayat Alokasi Laba */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <h3 className="mb-3 text-sm font-semibold text-zinc-100">
              Riwayat Alokasi Laba per Item
            </h3>
            {allocations.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                Belum ada riwayat alokasi. Tandai barang menjadi sold lalu klik tombol alokasi di
                atas.
              </p>
            ) : (
              <div className="divide-y divide-zinc-800/80">
                {allocations.slice(0, 10).map((alloc) => {
                  const label =
                    itemLabelMap.get(alloc.inventory_item_id) ??
                    `Item #${alloc.inventory_item_id.slice(0, 8)}`;
                  return (
                    <div
                      key={alloc.id}
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-medium text-zinc-100">{label}</p>
                        <p className="text-[11px] text-zinc-500">
                          {formatDateID(alloc.created_at)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                          Laba {formatIDR(alloc.net_profit)}
                        </span>
                        {alloc.breakdown_json.length > 0 ? (
                          alloc.breakdown_json.map((it) => (
                            <span
                              key={`${alloc.id}-${it.code}`}
                              className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300"
                            >
                              {it.name}: {formatIDR(it.amount)}
                            </span>
                          ))
                        ) : (
                          <>
                            <span className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300">
                              Darurat: {formatIDR(alloc.emergency_amount)}
                            </span>
                            <span className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300">
                              Nikah: {formatIDR(alloc.wedding_amount)}
                            </span>
                            <span className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300">
                              Modal: {formatIDR(alloc.capital_amount)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BUKU KAS */}
      {subTab === 'ledger' && (
        <div className="space-y-4">
          {/* Search + Filter */}
          <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari catatan transaksi (mis. lakban, bensin, restock)..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2 pr-3 pl-9 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500"
                />
              </div>
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-200 outline-none focus:border-emerald-500"
              />
              {monthFilter && (
                <button
                  type="button"
                  onClick={() => setMonthFilter('')}
                  className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-400 hover:text-zinc-200"
                >
                  Reset Bulan
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setTypeFilter('all')}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  typeFilter === 'all'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Semua
              </button>
              {(Object.keys(ENTRY_TYPE_META) as CashLedgerEntryType[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTypeFilter(key)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    typeFilter === key
                      ? ENTRY_TYPE_META[key].badgeClass
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {ENTRY_TYPE_META[key].shortLabel}
                </button>
              ))}
            </div>

            {/* Filtered Strip */}
            <div className="flex flex-wrap items-center gap-4 border-t border-zinc-800/80 pt-3 text-xs">
              <span className="text-zinc-400">
                Menampilkan <strong className="text-zinc-200">{filteredLedger.length}</strong>{' '}
                entri
              </span>
              <span className="text-emerald-400">
                Masuk: <strong>{formatIDR(filteredStats.inflow)}</strong>
              </span>
              <span className="text-rose-400">
                Keluar: <strong>{formatIDR(filteredStats.outflow)}</strong>
              </span>
              <span className={filteredStats.net >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                Selisih: <strong>{formatIDR(filteredStats.net)}</strong>
              </span>
            </div>
          </div>

          {/* Quick Buttons */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openEntryModal('sale_inflow')}
              className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
            >
              + Kas Masuk Penjualan
            </button>
            <button
              type="button"
              onClick={() => openEntryModal('restock_outflow')}
              className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
            >
              + Belanja Restock
            </button>
            <button
              type="button"
              onClick={() => openEntryModal('loan_repayment')}
              className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
            >
              + Cicil Modal Pinjaman
            </button>
          </div>

          {/* Ledger List */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60">
            {filteredLedger.length === 0 ? (
              <div className="p-10 text-center text-sm text-zinc-500">
                Belum ada catatan kas yang cocok dengan filter.
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/80">
                {filteredLedger.map((row) => {
                  const meta = ENTRY_TYPE_META[row.entry_type];
                  const isIn = row.direction === 'in';
                  return (
                    <div
                      key={row.id}
                      className="flex items-start justify-between gap-3 p-4 transition hover:bg-zinc-900"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                            isIn
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                              : 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                          }`}
                        >
                          {isIn ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                            >
                              {meta.shortLabel}
                            </span>
                            <span className="text-[11px] text-zinc-500">
                              {formatDateID(row.occurred_at)}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-sm text-zinc-200">
                            {row.notes || meta.label}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <p
                          className={`text-sm font-bold ${
                            isIn ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {isIn ? '+' : '-'}
                          {formatIDR(row.amount)}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(row);
                            setRevertOnDelete(true);
                          }}
                          title="Hapus transaksi"
                          className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-rose-500/10 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REKONSILIASI MODAL */}
      {subTab === 'reconcile' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Form */}
          <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
            <div>
              <h3 className="text-base font-semibold text-zinc-100">
                Kalkulator Tutup Siklus & Rekonsiliasi Bank
              </h3>
              <p className="text-xs text-zinc-400">
                Pisahkan modal pinjaman awal dari kas putaran aktif dan cocokkan dengan saldo real
                rekening bank.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
              <div>
                <p className="text-zinc-500">Modal Pinjaman Awal</p>
                <p className="mt-0.5 font-semibold text-zinc-200">
                  {formatIDR(capitalAccount?.borrowed_principal_initial ?? 0)}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Sisa Pokok Aktif</p>
                <p className="mt-0.5 font-semibold text-sky-300">
                  {formatIDR(capitalAccount?.borrowed_principal_active ?? 0)}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Restock HPP Terakhir</p>
                <p className="mt-0.5 font-semibold text-amber-300">
                  {formatIDR(capitalAccount?.last_restock_hpp ?? 0)}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Surplus Siklus Terakhir</p>
                <p className="mt-0.5 font-semibold text-emerald-300">
                  {formatIDR(capitalAccount?.last_cycle_surplus ?? 0)}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Kas Putaran Modal Awal Siklus (Rp)
                </label>
                <input
                  type="number"
                  value={recRotatingCash}
                  onChange={(e) => setRecRotatingCash(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  + Kas Masuk Penjualan (Bagian Modal / Belum Tercatat) (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={recSaleInflow}
                  onChange={(e) => setRecSaleInflow(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  - Belanja Restock HPP Siklus Ini (Belum Tercatat) (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={recRestockHpp}
                  onChange={(e) => setRecRestockHpp(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Saldo Bank Aktual Saat Ini (Cek m-Banking) (Rp)
                </label>
                <input
                  type="number"
                  value={recBankBalance}
                  onChange={(e) => setRecBankBalance(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={recLogAdjustment}
                  onChange={(e) => setRecLogAdjustment(e.target.checked)}
                  className="mt-0.5 rounded border-zinc-700 accent-emerald-500"
                />
                <span>
                  Catat selisih sebagai entri <strong>capital_adjustment</strong> di Buku Kas &
                  samakan kas putaran dengan saldo bank aktual.
                </span>
              </label>

              {recLogAdjustment && (
                <input
                  type="text"
                  value={recNotes}
                  onChange={(e) => setRecNotes(e.target.value)}
                  placeholder="Catatan koreksi (mis. admin bank / selisih QRIS)"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500"
                />
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveReconciliation()}
                className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {saving ? 'Menyimpan...' : 'Simpan Hasil Rekonsiliasi'}
              </button>
            </div>
          </div>

          {/* Live Preview */}
          <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
            <h3 className="text-base font-semibold text-zinc-100">Hasil Cek Rekonsiliasi</h3>

            <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
              <p className="text-xs text-zinc-400">Estimasi Kas Putaran Baru</p>
              <p className="mt-1 text-2xl font-bold text-zinc-100">
                {formatIDR(reconcilePreview.projectedRotatingCash)}
              </p>
              <p
                className={`mt-1 text-xs font-medium ${
                  reconcilePreview.cycleSurplus >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                Surplus / Defisit siklus: {reconcilePreview.cycleSurplus >= 0 ? '+' : ''}
                {formatIDR(reconcilePreview.cycleSurplus)}
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 ${
                reconcilePreview.isBalancedRotating
                  ? 'border-emerald-500/40 bg-emerald-500/10'
                  : 'border-amber-500/40 bg-amber-500/10'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200">
                  Mode Rekening Terpisah (Khusus Kas Putaran)
                </span>
                {reconcilePreview.isBalancedRotating ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                )}
              </div>
              <p
                className={`mt-1 text-xl font-bold ${
                  reconcilePreview.isBalancedRotating ? 'text-emerald-300' : 'text-amber-200'
                }`}
              >
                {reconcilePreview.varianceVsRotating === 0
                  ? 'Klop (Rp0)'
                  : `${reconcilePreview.varianceVsRotating > 0 ? '+' : ''}${formatIDR(
                      reconcilePreview.varianceVsRotating
                    )}`}
              </p>
              <p className="mt-1 text-[11px] text-zinc-400">
                Saldo Bank Aktual − Estimasi Kas Putaran Baru.
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 ${
                reconcilePreview.isBalancedCombined
                  ? 'border-emerald-500/40 bg-emerald-500/10'
                  : 'border-zinc-800 bg-zinc-950/70'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200">
                  Mode Rekening Gabung (+ Tabungan Laba)
                </span>
                {reconcilePreview.isBalancedCombined && (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                )}
              </div>
              <p className="mt-1 text-lg font-bold text-zinc-100">
                {reconcilePreview.varianceVsCombined === 0
                  ? 'Klop (Rp0)'
                  : `${reconcilePreview.varianceVsCombined > 0 ? '+' : ''}${formatIDR(
                      reconcilePreview.varianceVsCombined
                    )}`}
              </p>
              <p className="mt-1 text-[11px] text-zinc-400">
                Bila seluruh kantong laba ({formatIDR(summary.totalAllocatedProfit)}) masih
                mengendap di rekening yang sama.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CATAT TRANSAKSI KAS */}
      {entryModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setEntryModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-100">Catat Transaksi Kas</h3>
              <button
                type="button"
                onClick={() => setEntryModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitEntry} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Jenis Transaksi
                </label>
                <select
                  value={entryType}
                  onChange={(e) => handleEntryTypeChange(e.target.value as CashLedgerEntryType)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500"
                >
                  {(Object.keys(ENTRY_TYPE_META) as CashLedgerEntryType[]).map((k) => (
                    <option key={k} value={k}>
                      {ENTRY_TYPE_META[k].label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-zinc-500">
                  {ENTRY_TYPE_META[entryType].hint}
                </p>
              </div>

              {entryType === 'capital_adjustment' && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEntryDirection('in')}
                    className={`rounded-xl border py-2 text-xs font-semibold ${
                      entryDirection === 'in'
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    + Tambah Kas (IN)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryDirection('out')}
                    className={`rounded-xl border py-2 text-xs font-semibold ${
                      entryDirection === 'out'
                        ? 'border-rose-500 bg-rose-500/15 text-rose-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    - Kurangi Kas (OUT)
                  </button>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Nominal (Rp)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={entryAmount}
                  onChange={(e) => setEntryAmount(e.target.value)}
                  placeholder="Contoh: 50000"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Tanggal & Waktu
                </label>
                <input
                  type="datetime-local"
                  required
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">Catatan</label>
                <textarea
                  rows={2}
                  value={entryNotes}
                  onChange={(e) => setEntryNotes(e.target.value)}
                  placeholder="Mis. Beli polymailer 100 pcs + lakban"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={entryApplyCapital}
                  onChange={(e) => setEntryApplyCapital(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>
                  Update saldo kas putaran modal
                  {entryType === 'loan_repayment' ? ' & sisa pokok pinjaman' : ''} secara otomatis
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEntryModalOpen(false)}
                  className="rounded-xl border border-zinc-800 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-900"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Transaksi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SYNC ALOKASI LABA */}
      {syncTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setSyncTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-zinc-100">Alokasikan Laba Bersih</h3>
                <p className="text-xs text-zinc-400">{syncTarget.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setSyncTarget(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmSync} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 text-xs">
                <div>
                  <span className="text-zinc-500">HPP</span>
                  <p className="font-semibold text-zinc-200">{formatIDR(syncTarget.hpp)}</p>
                </div>
                <div>
                  <span className="text-zinc-500">Harga Jual</span>
                  <p className="font-semibold text-zinc-200">{formatIDR(syncTarget.sold_price)}</p>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Laba Bersih Aktual Setelah Fee (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={syncNetProfit}
                  onChange={(e) => setSyncNetProfit(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500"
                />
              </div>

              {/* Preview split */}
              <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                  Preview Pembagian ({syncPreview.totalPercentage.toFixed(0)}%)
                </p>
                {!syncPreview.valid ? (
                  <p className="text-xs text-rose-300">{syncPreview.error}</p>
                ) : (
                  syncPreview.items.map((it) => (
                    <div key={it.code} className="flex justify-between text-xs">
                      <span className="text-zinc-300">
                        {it.name} ({it.percentage}%)
                      </span>
                      <span className="font-semibold text-emerald-300">
                        {formatIDR(it.amount)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {!syncTarget.has_sale_ledger && (
                <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={syncAlsoInflow}
                      onChange={(e) => setSyncAlsoInflow(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>Sekalian catat sebagai Kas Masuk Penjualan di Buku Kas</span>
                  </label>
                  {syncAlsoInflow && (
                    <input
                      type="number"
                      min={1}
                      value={syncInflowAmount}
                      onChange={(e) => setSyncInflowAmount(e.target.value)}
                      placeholder="Nominal cair bersih masuk rekening"
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-emerald-500"
                    />
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSyncTarget(null)}
                  className="rounded-xl border border-zinc-800 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-900"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || !syncPreview.valid}
                  className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Alokasi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: KONFIRMASI HAPUS */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-zinc-100">Hapus Transaksi?</h3>
            <p className="mt-1 text-xs text-zinc-400">
              {ENTRY_TYPE_META[deleteTarget.entry_type].label} sebesar{' '}
              <strong className="text-zinc-200">{formatIDR(deleteTarget.amount)}</strong> akan
              dihapus dari Buku Kas.
            </p>
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={revertOnDelete}
                onChange={(e) => setRevertOnDelete(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Kembalikan saldo kas putaran modal</span>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-zinc-800 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-900"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
              >
                {saving ? 'Menghapus...' : 'Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}