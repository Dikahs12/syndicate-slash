import { useCallback, useEffect, useMemo, useState } from 'react';
import { requireSupabase } from '../lib/supabase';
import {
  allocateNetProfitExact,
  extractItemLabel,
  monthKeyFromIso,
  monthLabelFromKey,
} from '../lib/financePhase4';
import {
  DEFAULT_BUCKETS,
  type AllocationBreakdownItem,
  type BucketSummary,
  type CapitalAccountRow,
  type CashLedgerEntryType,
  type CashLedgerRow,
  type CreateLedgerPayload,
  type FinanceSummary,
  type MonthlyCashflowPoint,
  type ProfitAllocationRow,
  type ProfitBucketRow,
  type SoldInventoryItem,
} from '../types/finance';

function parseBreakdown(raw: unknown): AllocationBreakdownItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      return {
        code: String(obj.code ?? ''),
        name: String(obj.name ?? obj.code ?? 'Kantong'),
        percentage: Number(obj.percentage ?? 0),
        amount: Math.round(Number(obj.amount ?? 0)),
      };
    })
    .filter((x): x is AllocationBreakdownItem => x !== null && x.code.length > 0);
}

export function useFinance() {
  const [userId, setUserId] = useState<string | null>(null);
  const [ledger, setLedger] = useState<CashLedgerRow[]>([]);
  const [allocations, setAllocations] = useState<ProfitAllocationRow[]>([]);
  const [buckets, setBuckets] = useState<ProfitBucketRow[]>(DEFAULT_BUCKETS);
  const [capitalAccount, setCapitalAccount] = useState<CapitalAccountRow | null>(null);
  const [soldInventoryRaw, setSoldInventoryRaw] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const supabase = requireSupabase();
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr) throw authErr;
      const uid = authData.user?.id ?? null;
      setUserId(uid);

      if (!uid) {
        setLoading(false);
        return;
      }

      const [ledgerRes, allocRes, bucketsRes, capRes, invRes] = await Promise.all([
        supabase
          .from('cash_ledger')
          .select('*')
          .eq('owner_id', uid)
          .order('occurred_at', { ascending: false }),
        supabase
          .from('profit_allocations')
          .select('*')
          .eq('owner_id', uid)
          .order('created_at', { ascending: false }),
        supabase
          .from('profit_buckets')
          .select('*')
          .eq('owner_id', uid)
          .order('sort_order', { ascending: true }),
        supabase
          .from('capital_accounts')
          .select('*')
          .eq('owner_id', uid)
          .maybeSingle(),
        supabase
          .from('inventory_items')
          .select('*')
          .eq('owner_id', uid)
          .eq('status', 'sold'),
      ]);

      if (ledgerRes.error) throw ledgerRes.error;
      if (allocRes.error) throw allocRes.error;
      if (bucketsRes.error) throw bucketsRes.error;
      if (capRes.error) throw capRes.error;
      if (invRes.error) throw invRes.error;

      setLedger(
        (ledgerRes.data ?? []).map((r) => ({
          ...(r as CashLedgerRow),
          amount: Math.round(Number((r as { amount: number }).amount ?? 0)),
        }))
      );

      setAllocations(
        (allocRes.data ?? []).map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: String(row.id),
            owner_id: String(row.owner_id),
            inventory_item_id: String(row.inventory_item_id),
            net_profit: Math.round(Number(row.net_profit ?? 0)),
            emergency_amount: Math.round(Number(row.emergency_amount ?? 0)),
            wedding_amount: Math.round(Number(row.wedding_amount ?? 0)),
            capital_amount: Math.round(Number(row.capital_amount ?? 0)),
            breakdown_json: parseBreakdown(row.breakdown_json),
            created_at: String(row.created_at),
          };
        })
      );

      if (bucketsRes.data && bucketsRes.data.length > 0) {
        setBuckets(
          (bucketsRes.data as ProfitBucketRow[]).map((b) => ({
            ...b,
            percentage: Number(b.percentage ?? 0),
            target_amount: b.target_amount === null ? null : Math.round(Number(b.target_amount)),
            sort_order: Number(b.sort_order ?? 0),
          }))
        );
      } else {
        setBuckets(DEFAULT_BUCKETS.map((b) => ({ ...b, owner_id: uid })));
      }

      if (capRes.data) {
        const c = capRes.data as Record<string, unknown>;
        setCapitalAccount({
          owner_id: String(c.owner_id),
          borrowed_principal_initial: Math.round(Number(c.borrowed_principal_initial ?? 0)),
          borrowed_principal_active: Math.round(Number(c.borrowed_principal_active ?? 0)),
          rotating_cash_balance: Math.round(Number(c.rotating_cash_balance ?? 0)),
          bank_reported_balance: Math.round(Number(c.bank_reported_balance ?? 0)),
          last_restock_hpp: Math.round(Number(c.last_restock_hpp ?? 0)),
          last_cycle_surplus: Math.round(Number(c.last_cycle_surplus ?? 0)),
        });
      } else {
        setCapitalAccount({
          owner_id: uid,
          borrowed_principal_initial: 0,
          borrowed_principal_active: 0,
          rotating_cash_balance: 0,
          bank_reported_balance: 0,
          last_restock_hpp: 0,
          last_cycle_surplus: 0,
        });
      }

      setSoldInventoryRaw((invRes.data ?? []) as Record<string, unknown>[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data keuangan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const persistCapitalPatch = useCallback(
    async (uid: string, next: CapitalAccountRow) => {
      const supabase = requireSupabase();
      const { data: existing } = await supabase
        .from('capital_accounts')
        .select('owner_id')
        .eq('owner_id', uid)
        .maybeSingle();

      if (existing) {
        const { error: updErr } = await supabase
          .from('capital_accounts')
          .update({
            borrowed_principal_active: Math.max(0, Math.round(next.borrowed_principal_active)),
            rotating_cash_balance: Math.round(next.rotating_cash_balance),
            bank_reported_balance: Math.round(next.bank_reported_balance),
            last_restock_hpp: Math.max(0, Math.round(next.last_restock_hpp)),
            last_cycle_surplus: Math.round(next.last_cycle_surplus),
          })
          .eq('owner_id', uid);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from('capital_accounts').insert({
          owner_id: uid,
          borrowed_principal_initial: Math.max(0, Math.round(next.borrowed_principal_initial)),
          borrowed_principal_active: Math.max(0, Math.round(next.borrowed_principal_active)),
          rotating_cash_balance: Math.round(next.rotating_cash_balance),
          bank_reported_balance: Math.round(next.bank_reported_balance),
          last_restock_hpp: Math.max(0, Math.round(next.last_restock_hpp)),
          last_cycle_surplus: Math.round(next.last_cycle_surplus),
        });
        if (insErr) throw insErr;
      }
    },
    []
  );

  const addLedgerEntry = useCallback(
    async (payload: CreateLedgerPayload) => {
      if (!userId) throw new Error('Sesi login tidak ditemukan.');
      const cleanAmount = Math.round(payload.amount);
      if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
        throw new Error('Nominal harus lebih dari Rp0.');
      }

      setSaving(true);
      setError(null);
      try {
        const supabase = requireSupabase();
        const { error: insErr } = await supabase.from('cash_ledger').insert({
          owner_id: userId,
          entry_type: payload.entry_type,
          amount: cleanAmount,
          direction: payload.direction,
          occurred_at: new Date(payload.occurred_at).toISOString(),
          reference_id: payload.reference_id ?? null,
          notes: payload.notes?.trim() || null,
        });
        if (insErr) throw insErr;

        if (payload.applyToCapital && capitalAccount) {
          const delta = payload.direction === 'in' ? cleanAmount : -cleanAmount;
          const nextCap: CapitalAccountRow = {
            ...capitalAccount,
            rotating_cash_balance: capitalAccount.rotating_cash_balance + delta,
            last_restock_hpp:
              payload.entry_type === 'restock_outflow'
                ? cleanAmount
                : capitalAccount.last_restock_hpp,
            borrowed_principal_active:
              payload.entry_type === 'loan_repayment'
                ? Math.max(0, capitalAccount.borrowed_principal_active - cleanAmount)
                : capitalAccount.borrowed_principal_active,
          };
          await persistCapitalPatch(userId, nextCap);
        }

        await refresh();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menyimpan transaksi kas.';
        setError(msg);
        throw new Error(msg);
      } finally {
        setSaving(false);
      }
    },
    [capitalAccount, persistCapitalPatch, refresh, userId]
  );

  const deleteLedgerEntry = useCallback(
    async (entry: CashLedgerRow, revertCapital: boolean) => {
      if (!userId) throw new Error('Sesi login tidak ditemukan.');
      setSaving(true);
      setError(null);
      try {
        const supabase = requireSupabase();
        const { error: delErr } = await supabase
          .from('cash_ledger')
          .delete()
          .eq('id', entry.id)
          .eq('owner_id', userId);
        if (delErr) throw delErr;

        if (revertCapital && capitalAccount) {
          const reverseDelta = entry.direction === 'in' ? -entry.amount : entry.amount;
          const nextCap: CapitalAccountRow = {
            ...capitalAccount,
            rotating_cash_balance: capitalAccount.rotating_cash_balance + reverseDelta,
            borrowed_principal_active:
              entry.entry_type === 'loan_repayment'
                ? Math.min(
                    capitalAccount.borrowed_principal_initial > 0
                      ? capitalAccount.borrowed_principal_initial
                      : Number.MAX_SAFE_INTEGER,
                    capitalAccount.borrowed_principal_active + entry.amount
                  )
                : capitalAccount.borrowed_principal_active,
          };
          await persistCapitalPatch(userId, nextCap);
        }

        await refresh();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menghapus transaksi kas.';
        setError(msg);
        throw new Error(msg);
      } finally {
        setSaving(false);
      }
    },
    [capitalAccount, persistCapitalPatch, refresh, userId]
  );

  const syncSoldAllocation = useCallback(
    async (params: {
      item: SoldInventoryItem;
      netProfit: number;
      alsoRecordSaleInflow: boolean;
      inflowAmount?: number;
    }) => {
      if (!userId) throw new Error('Sesi login tidak ditemukan.');
      const calc = allocateNetProfitExact(params.netProfit, buckets);
      if (!calc.valid) throw new Error(calc.error ?? 'Persentase kantong laba tidak valid.');

      setSaving(true);
      setError(null);
      try {
        const supabase = requireSupabase();
        const { error: upErr } = await supabase.from('profit_allocations').upsert(
          {
            owner_id: userId,
            inventory_item_id: params.item.id,
            net_profit: Math.round(params.netProfit),
            emergency_amount: calc.emergency_amount,
            wedding_amount: calc.wedding_amount,
            capital_amount: calc.capital_amount,
            breakdown_json: calc.items,
          },
          { onConflict: 'inventory_item_id' }
        );
        if (upErr) throw upErr;

        if (params.alsoRecordSaleInflow && !params.item.has_sale_ledger) {
          const inflow = Math.round(
            params.inflowAmount && params.inflowAmount > 0
              ? params.inflowAmount
              : params.item.sold_price
          );
          if (inflow > 0) {
            const { error: ledgerErr } = await supabase.from('cash_ledger').insert({
              owner_id: userId,
              entry_type: 'sale_inflow' as CashLedgerEntryType,
              amount: inflow,
              direction: 'in',
              occurred_at: new Date().toISOString(),
              reference_id: params.item.id,
              notes: `Penjualan: ${params.item.label}`,
            });
            if (ledgerErr) throw ledgerErr;

            if (capitalAccount) {
              await persistCapitalPatch(userId, {
                ...capitalAccount,
                rotating_cash_balance: capitalAccount.rotating_cash_balance + inflow,
              });
            }
          }
        }

        await refresh();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal mengalokasikan laba.';
        setError(msg);
        throw new Error(msg);
      } finally {
        setSaving(false);
      }
    },
    [buckets, capitalAccount, persistCapitalPatch, refresh, userId]
  );

  const saveCycleReconciliation = useCallback(
    async (params: {
      projectedRotatingCash: number;
      bankReportedBalance: number;
      restockHppOutflow: number;
      cycleSurplus: number;
      logAdjustmentEntry: boolean;
      adjustmentNotes?: string;
    }) => {
      if (!userId || !capitalAccount) throw new Error('Data modal belum siap.');
      setSaving(true);
      setError(null);
      try {
        const supabase = requireSupabase();
        const variance = Math.round(params.bankReportedBalance - params.projectedRotatingCash);

        await persistCapitalPatch(userId, {
          ...capitalAccount,
          rotating_cash_balance: params.logAdjustmentEntry
            ? Math.round(params.bankReportedBalance)
            : Math.round(params.projectedRotatingCash),
          bank_reported_balance: Math.round(params.bankReportedBalance),
          last_restock_hpp:
            params.restockHppOutflow > 0
              ? Math.round(params.restockHppOutflow)
              : capitalAccount.last_restock_hpp,
          last_cycle_surplus: Math.round(params.cycleSurplus),
        });

        if (params.logAdjustmentEntry && variance !== 0) {
          const { error: adjErr } = await supabase.from('cash_ledger').insert({
            owner_id: userId,
            entry_type: 'capital_adjustment',
            amount: Math.abs(variance),
            direction: variance > 0 ? 'in' : 'out',
            occurred_at: new Date().toISOString(),
            reference_id: null,
            notes:
              params.adjustmentNotes?.trim() ||
              'Penyesuaian otomatis dari rekonsiliasi siklus modal',
          });
          if (adjErr) throw adjErr;
        }

        await refresh();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menyimpan rekonsiliasi.';
        setError(msg);
        throw new Error(msg);
      } finally {
        setSaving(false);
      }
    },
    [capitalAccount, persistCapitalPatch, refresh, userId]
  );

  const itemLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const raw of soldInventoryRaw) {
      if (typeof raw.id === 'string') {
        map.set(raw.id, extractItemLabel(raw));
      }
    }
    return map;
  }, [soldInventoryRaw]);

  const unallocatedSoldItems = useMemo<SoldInventoryItem[]>(() => {
    const allocatedIds = new Set(allocations.map((a) => a.inventory_item_id));
    const saleLedgerRefIds = new Set(
      ledger
        .filter((e) => e.entry_type === 'sale_inflow' && e.reference_id)
        .map((e) => String(e.reference_id))
    );

    return soldInventoryRaw
      .map((raw) => {
        const id = String(raw.id ?? '');
        const hpp = Math.round(Number(raw.hpp ?? 0));
        const soldPrice = Math.round(Number(raw.sold_price ?? 0));
        const targetNet = Math.round(Number(raw.target_net_profit ?? 0));
        const estNet =
          soldPrice > 0 && hpp >= 0 ? Math.max(0, soldPrice - hpp) : Math.max(0, targetNet);
        return {
          id,
          label: extractItemLabel(raw),
          status: String(raw.status ?? 'sold'),
          hpp,
          sold_price: soldPrice,
          target_net_profit: targetNet,
          estimated_net_profit: estNet,
          has_sale_ledger: saleLedgerRefIds.has(id),
          created_at: typeof raw.created_at === 'string' ? raw.created_at : undefined,
        };
      })
      .filter((item) => item.id.length > 0 && !allocatedIds.has(item.id));
  }, [allocations, ledger, soldInventoryRaw]);

  const bucketSummaries = useMemo<BucketSummary[]>(() => {
    const totals = new Map<string, number>();

    for (const alloc of allocations) {
      if (alloc.breakdown_json.length > 0) {
        for (const item of alloc.breakdown_json) {
          totals.set(item.code, (totals.get(item.code) ?? 0) + item.amount);
        }
      } else {
        totals.set('emergency', (totals.get('emergency') ?? 0) + alloc.emergency_amount);
        totals.set('wedding', (totals.get('wedding') ?? 0) + alloc.wedding_amount);
        totals.set('capital', (totals.get('capital') ?? 0) + alloc.capital_amount);
      }
    }

    return [...buckets]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((b) => {
        const allocated = Math.round(totals.get(b.code) ?? 0);
        const hasTarget = b.target_amount !== null && b.target_amount > 0;
        return {
          code: b.code,
          name: b.name,
          percentage: Number(b.percentage),
          target_amount: b.target_amount,
          allocated,
          remaining: hasTarget ? Math.max(0, (b.target_amount as number) - allocated) : null,
          progressPct: hasTarget
            ? Math.min(100, Math.round((allocated / (b.target_amount as number)) * 100))
            : null,
        };
      });
  }, [allocations, buckets]);

  const summary = useMemo<FinanceSummary>(() => {
    const currentMonth = monthKeyFromIso(new Date().toISOString());
    let totalInflow = 0;
    let totalOutflow = 0;
    let opsExpense = 0;
    let restockOutflow = 0;
    let loanRepaid = 0;
    let consignmentPayout = 0;
    let monthInflow = 0;
    let monthOutflow = 0;

    for (const row of ledger) {
      const inCurrentMonth = monthKeyFromIso(row.occurred_at) === currentMonth;
      if (row.direction === 'in') {
        totalInflow += row.amount;
        if (inCurrentMonth) monthInflow += row.amount;
      } else {
        totalOutflow += row.amount;
        if (inCurrentMonth) monthOutflow += row.amount;
      }

      if (row.entry_type === 'expense_ops') opsExpense += row.amount;
      if (row.entry_type === 'restock_outflow') restockOutflow += row.amount;
      if (row.entry_type === 'loan_repayment') loanRepaid += row.amount;
      if (row.entry_type === 'consignment_payout') consignmentPayout += row.amount;
    }

    const totalAllocatedProfit = bucketSummaries.reduce((acc, b) => acc + b.allocated, 0);

    return {
      totalInflow,
      totalOutflow,
      opsExpense,
      restockOutflow,
      loanRepaid,
      consignmentPayout,
      netCashflow: totalInflow - totalOutflow,
      monthInflow,
      monthOutflow,
      monthNet: monthInflow - monthOutflow,
      totalAllocatedProfit,
    };
  }, [bucketSummaries, ledger]);

  const monthlySeries = useMemo<MonthlyCashflowPoint[]>(() => {
    const map = new Map<string, MonthlyCashflowPoint>();
    const now = new Date();

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      map.set(key, {
        monthKey: key,
        label: monthLabelFromKey(key),
        inflow: 0,
        outflow: 0,
        expenseOps: 0,
        net: 0,
      });
    }

    for (const row of ledger) {
      const key = monthKeyFromIso(row.occurred_at);
      if (!key) continue;
      if (!map.has(key)) continue;
      const point = map.get(key)!;
      if (row.direction === 'in') {
        point.inflow += row.amount;
      } else {
        point.outflow += row.amount;
      }
      if (row.entry_type === 'expense_ops') {
        point.expenseOps += row.amount;
      }
      point.net = point.inflow - point.outflow;
    }

    return Array.from(map.values());
  }, [ledger]);

  const percentageTotal = useMemo(
    () => buckets.reduce((acc, b) => acc + Number(b.percentage || 0), 0),
    [buckets]
  );

  return {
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
  };
}