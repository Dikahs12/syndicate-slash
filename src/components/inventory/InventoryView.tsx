import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Ban,
  Calculator,
  Calendar,
  CircleCheck,
  Clock,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { ConfirmModal, EmptyState, ModalShell } from '../ui/Feedback';
import { DpOrderModal } from './DpOrderModal';
import { ItemFormModal, type ItemFormPrefill } from './ItemFormModal';
import { calculateShopeeAntiTergerus } from '../../lib/financeEngine';
import { cn, formatDateId, formatRupiah, getDpUrgency } from '../../lib/utils';
import { InventoryConflictError, type SaveInventoryItemInput } from '../../hooks/useInventory';
import type {
  BrandRow,
  CategoryRow,
  DpOrderRow,
  DpStatus,
  InventoryItemRow,
  ItemStatus,
  PaymentChannel,
  ShopeeFeeConfigRow,
  ToastMessage,
} from '../../types/app';

const STATUS_BADGE: Record<ItemStatus, { label: string; className: string }> = {
  ready: {
    label: 'READY',
    className: 'border-status-ok/35 bg-status-ok/10 text-status-ok',
  },
  dp: {
    label: 'DP AKTIF',
    className: 'border-status-warn/35 bg-status-warn/10 text-status-warn',
  },
  sold: {
    label: 'TERJUAL',
    className: 'border-silver/30 bg-teal-card text-silver',
  },
  cancelled: {
    label: 'BATAL',
    className: 'border-status-danger/35 bg-status-danger/10 text-status-danger',
  },
};

const CHANNEL_LABEL: Record<PaymentChannel, string> = {
  shopee: 'Shopee',
  transfer: 'Transfer',
  cod: 'COD',
};

export function InventoryView({
  items,
  activeDpByItemId,
  loading,
  brands,
  categories,
  shopeeFees,
  activeShopeeFee,
  onNotify,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
  onCreateDpOrder,
  onMarkItemSold,
  onCloseDpOrder,
  onSetItemStatus,
  onInventoryMutated,
}: {
  items: InventoryItemRow[];
  activeDpByItemId: Map<string, DpOrderRow>;
  loading: boolean;
  brands: BrandRow[];
  categories: CategoryRow[];
  shopeeFees: ShopeeFeeConfigRow[];
  activeShopeeFee: ShopeeFeeConfigRow | null;
  onNotify: (type: ToastMessage['type'], title: string, description?: string) => void;
  onCreateItem: (input: SaveInventoryItemInput) => Promise<void>;
  onUpdateItem: (
    id: string,
    input: SaveInventoryItemInput,
    expectedUpdatedAt?: string
  ) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onCreateDpOrder: (params: {
    item: InventoryItemRow;
    buyerName: string;
    buyerContact?: string | null;
    notes?: string | null;
    dpPaid: number;
    daysToPay: number;
  }) => Promise<void>;
  onMarkItemSold: (params: {
    item: InventoryItemRow;
    soldPrice: number;
    activeDp?: DpOrderRow | null;
    expectedUpdatedAt?: string;
  }) => Promise<void>;
  onCloseDpOrder: (params: {
    dpOrder: DpOrderRow;
    dpStatus: Extract<DpStatus, 'cancelled' | 'expired'>;
    nextItemStatus: 'ready' | 'cancelled';
  }) => Promise<void>;
  onSetItemStatus: (
    itemId: string,
    status: 'ready' | 'cancelled',
    expectedUpdatedAt?: string
  ) => Promise<void>;
  onInventoryMutated: () => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ItemStatus>('all');
  const [brandFilter, setBrandFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState<'all' | PaymentChannel>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItemRow | null>(null);
  const [formPrefill, setFormPrefill] = useState<ItemFormPrefill | null>(null);

  const [dpItem, setDpItem] = useState<InventoryItemRow | null>(null);

  const [soldTarget, setSoldTarget] = useState<{
    item: InventoryItemRow;
    dpOrder: DpOrderRow | null;
  } | null>(null);
  const [soldPriceText, setSoldPriceText] = useState('');
  const [soldSubmitting, setSoldSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<InventoryItemRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [dpCancelTarget, setDpCancelTarget] = useState<{
    item: InventoryItemRow;
    dpOrder: DpOrderRow;
    mode: 'return_ready' | 'expire_cancel';
  } | null>(null);
  const [dpCancelBusy, setDpCancelBusy] = useState(false);

  // Standalone Kalkulator Shopee
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcHppText, setCalcHppText] = useState('150000');
  const [calcProfitText, setCalcProfitText] = useState('100000');
  const [calcPresetId, setCalcPresetId] = useState('');

  useEffect(() => {
    if (!calcPresetId && (activeShopeeFee?.id || shopeeFees[0]?.id)) {
      setCalcPresetId(activeShopeeFee?.id ?? shopeeFees[0]?.id ?? '');
    }
  }, [calcPresetId, activeShopeeFee, shopeeFees]);

  const calcPreset = useMemo(
    () => shopeeFees.find((f) => f.id === calcPresetId) ?? activeShopeeFee ?? null,
    [shopeeFees, calcPresetId, activeShopeeFee]
  );

  const calcResult = useMemo(() => {
    const hpp = Number(calcHppText.replace(/[^0-9]/g, '') || 0);
    const profit = Number(calcProfitText.replace(/[^0-9]/g, '') || 0);
    return calculateShopeeAntiTergerus(hpp, profit, {
      percentFee: calcPreset?.percent_fee ?? 0,
      fixedFee: calcPreset?.fixed_fee ?? 0,
      roundingStep: calcPreset?.rounding_step ?? 1000,
    });
  }, [calcHppText, calcProfitText, calcPreset]);

  // Statistik KPI
  const stats = useMemo(() => {
    let readyCount = 0;
    let readyHpp = 0;
    let dpCount = 0;
    let dpPaidTotal = 0;
    let soldCount = 0;
    let soldRevenue = 0;

    for (const item of items) {
      if (item.status === 'ready') {
        readyCount += 1;
        readyHpp += item.hpp;
      } else if (item.status === 'dp') {
        dpCount += 1;
        dpPaidTotal += activeDpByItemId.get(item.id)?.dp_paid ?? 0;
      } else if (item.status === 'sold') {
        soldCount += 1;
        soldRevenue += item.sold_price ?? item.estimated_payout_after;
      }
    }

    return { readyCount, readyHpp, dpCount, dpPaidTotal, soldCount, soldRevenue };
  }, [items, activeDpByItemId]);

  // Alert DP mendesak (<= H-2 atau lewat tempo)
  const urgentDpAlerts = useMemo(() => {
    const list: Array<{ item: InventoryItemRow; dp: DpOrderRow; urgency: ReturnType<typeof getDpUrgency> }> = [];
    for (const item of items) {
      if (item.status !== 'dp') continue;
      const dp = activeDpByItemId.get(item.id);
      if (!dp) continue;
      const urgency = getDpUrgency(dp.due_date, dp.status);
      if (urgency.level === 'overdue' || urgency.level === 'urgent' || urgency.level === 'soon') {
        list.push({ item, dp, urgency });
      }
    }
    return list.sort((a, b) => a.urgency.daysLeft - b.urgency.daysLeft);
  }, [items, activeDpByItemId]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (brandFilter && item.brand_id !== brandFilter) return false;
      if (categoryFilter && item.category_id !== categoryFilter) return false;
      if (channelFilter !== 'all' && item.channel !== channelFilter) return false;

      if (q) {
        const dpBuyer = activeDpByItemId.get(item.id)?.buyer_name ?? '';
        const haystack = [
          item.name,
          item.sku ?? '',
          item.brand_label ?? '',
          item.category_label ?? '',
          item.size ?? '',
          dpBuyer,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [items, statusFilter, brandFilter, categoryFilter, channelFilter, search, activeDpByItemId]);

  function openCreateModal(prefill?: ItemFormPrefill | null) {
    setEditingItem(null);
    setFormPrefill(prefill ?? null);
    setFormOpen(true);
  }

  function openEditModal(item: InventoryItemRow) {
    setEditingItem(item);
    setFormPrefill(null);
    setFormOpen(true);
  }

  function openSoldModal(item: InventoryItemRow, dpOrder: DpOrderRow | null) {
    const defaultPrice =
      item.channel === 'shopee' ? item.estimated_payout_after : item.selling_price;
    setSoldTarget({ item, dpOrder });
    setSoldPriceText(defaultPrice > 0 ? String(defaultPrice) : '');
  }

  async function handleSaveItem(
    input: SaveInventoryItemInput,
    editingId: string | null,
    expectedUpdatedAt?: string
  ) {
    try {
      if (editingId) {
        await onUpdateItem(editingId, input, expectedUpdatedAt);
        onNotify('success', 'Barang diperbarui', input.name);
      } else {
        await onCreateItem(input);
        onNotify('success', 'Barang ditambahkan', input.name);
      }
      onInventoryMutated();
    } catch (err) {
      if (err instanceof InventoryConflictError) {
        onNotify('error', 'Konflik Data Terdeteksi', err.message);
      }
      throw err;
    }
  }

  async function handleSubmitDp(params: {
    item: InventoryItemRow;
    buyerName: string;
    buyerContact?: string | null;
    notes?: string | null;
    dpPaid: number;
    daysToPay: number;
  }) {
    await onCreateDpOrder(params);
    onNotify(
      'success',
      'DP tercatat',
      `${params.buyerName.trim()} — tempo ${params.daysToPay} hari.`
    );
    onInventoryMutated();
  }

  async function handleSubmitSold(e: FormEvent) {
    e.preventDefault();
    if (!soldTarget) return;
    const price = Number(soldPriceText.replace(/[^0-9]/g, '') || 0);
    if (price <= 0) {
      onNotify('error', 'Nominal tidak valid', 'Masukkan harga cair / terjual lebih dari Rp 0.');
      return;
    }

    setSoldSubmitting(true);
    try {
      await onMarkItemSold({
        item: soldTarget.item,
        soldPrice: price,
        activeDp: soldTarget.dpOrder,
        expectedUpdatedAt: soldTarget.item.updated_at,
      });
      onNotify(
        'success',
        soldTarget.dpOrder ? 'DP lunas & barang terjual' : 'Barang ditandai terjual',
        `${soldTarget.item.name} • ${formatRupiah(price)}`
      );
      setSoldTarget(null);
      onInventoryMutated();
    } catch (err) {
      onNotify('error', 'Gagal memproses penjualan', err instanceof Error ? err.message : undefined);
    } finally {
      setSoldSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await onDeleteItem(deleteTarget.id);
      onNotify('success', 'Barang dihapus', deleteTarget.name);
      setDeleteTarget(null);
      onInventoryMutated();
    } catch (err) {
      onNotify('error', 'Gagal menghapus barang', err instanceof Error ? err.message : undefined);
    } finally {
      setDeleteBusy(false);
    }
  }

  async function handleConfirmCloseDp() {
    if (!dpCancelTarget) return;
    setDpCancelBusy(true);
    try {
      const isReturn = dpCancelTarget.mode === 'return_ready';
      await onCloseDpOrder({
        dpOrder: dpCancelTarget.dpOrder,
        dpStatus: isReturn ? 'cancelled' : 'expired',
        nextItemStatus: isReturn ? 'ready' : 'cancelled',
      });
      onNotify(
        'info',
        isReturn ? 'DP dibatalkan' : 'DP ditandai hangus',
        isReturn
          ? `${dpCancelTarget.item.name} kembali ke status READY.`
          : `${dpCancelTarget.item.name} dipindahkan ke status BATAL.`
      );
      setDpCancelTarget(null);
      onInventoryMutated();
    } catch (err) {
      onNotify('error', 'Gagal memperbarui DP', err instanceof Error ? err.message : undefined);
    } finally {
      setDpCancelBusy(false);
    }
  }

  async function handleStatusToggle(item: InventoryItemRow, status: 'ready' | 'cancelled') {
    try {
      await onSetItemStatus(item.id, status, item.updated_at);
      onNotify(
        'success',
        status === 'ready' ? 'Dikembalikan ke READY' : 'Barang dibatalkan',
        item.name
      );
      onInventoryMutated();
    } catch (err) {
      onNotify(
        'error',
        err instanceof InventoryConflictError ? 'Konflik Data Terdeteksi' : 'Gagal mengubah status',
        err instanceof Error ? err.message : undefined
      );
    }
  }

  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== 'all' ||
    Boolean(brandFilter) ||
    Boolean(categoryFilter) ||
    channelFilter !== 'all';

  return (
    <div className="space-y-5">
      {/* KPI Ringkas */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border-subtle bg-abyss p-4">
          <p className="text-xs text-silver-muted">Stok Ready</p>
          <p className="tabular-money mt-1.5 text-xl font-bold text-white">
            {stats.readyCount} <span className="text-xs font-normal text-silver-muted">item</span>
          </p>
          <p className="tabular-money mt-0.5 text-[11px] text-silver-muted">
            Modal tertahan: <span className="text-silver">{formatRupiah(stats.readyHpp)}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-abyss p-4">
          <p className="text-xs text-silver-muted">Dalam Masa DP (≤ 7 Hr)</p>
          <p className="tabular-money mt-1.5 text-xl font-bold text-status-warn">
            {stats.dpCount} <span className="text-xs font-normal text-silver-muted">order</span>
          </p>
          <p className="tabular-money mt-0.5 text-[11px] text-silver-muted">
            DP terkumpul: <span className="text-silver">{formatRupiah(stats.dpPaidTotal)}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-abyss p-4">
          <p className="text-xs text-silver-muted">Barang Terjual</p>
          <p className="tabular-money mt-1.5 text-xl font-bold text-status-ok">
            {stats.soldCount} <span className="text-xs font-normal text-silver-muted">item</span>
          </p>
          <p className="tabular-money mt-0.5 text-[11px] text-silver-muted">
            Cair/Omzet: <span className="text-silver">{formatRupiah(stats.soldRevenue)}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-abyss p-4">
          <p className="text-xs text-silver-muted">Fee Shopee Aktif</p>
          <p className="tabular-money mt-1.5 text-xl font-bold text-white">
            {activeShopeeFee ? `${activeShopeeFee.percent_fee}%` : '0%'}
          </p>
          <p className="tabular-money mt-0.5 truncate text-[11px] text-silver-muted">
            {activeShopeeFee
              ? `+ ${formatRupiah(activeShopeeFee.fixed_fee)} • ${activeShopeeFee.label}`
              : 'Belum diatur di Master'}
          </p>
        </div>
      </div>

      {/* Peringatan DP Mendesak */}
      {urgentDpAlerts.length > 0 && (
        <div className="rounded-2xl border border-status-warn/35 bg-status-warn/10 p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-status-warn">
            <Clock className="h-4 w-4" />
            <span>Peringatan Tempo DP ({urgentDpAlerts.length} order)</span>
          </div>
          <div className="space-y-1.5">
            {urgentDpAlerts.map(({ item, dp, urgency }) => (
              <div
                key={dp.id}
                className="flex flex-wrap items-center justify-between gap-2 text-xs text-silver"
              >
                <span>
                  <strong className="text-white">{item.name}</strong> — {dp.buyer_name} (
                  {formatDateId(dp.due_date)})
                </span>
                <span
                  className={cn(
                    'rounded-lg border px-2 py-0.5 text-[11px] font-semibold',
                    urgency.level === 'overdue'
                      ? 'border-status-danger/40 bg-status-danger/15 text-status-danger'
                      : 'border-status-warn/40 bg-status-warn/15 text-status-warn'
                  )}
                >
                  {urgency.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Toolbar Aksi & Filter */}
      <div className="rounded-2xl border border-border-subtle bg-abyss p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-silver-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama barang, SKU, merek, atau nama pembeli DP..."
              className="w-full rounded-xl border border-border-subtle bg-void py-2.5 pr-9 pl-10 text-xs text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-silver-muted hover:text-white"
                aria-label="Hapus pencarian"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCalcOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-xs font-medium text-silver transition hover:bg-teal-card hover:text-white"
            >
              <Calculator className="h-3.5 w-3.5" />
              Kalkulator Shopee
            </button>
            <button
              type="button"
              onClick={() => openCreateModal(null)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-silver px-4 py-2.5 text-xs font-semibold text-void transition hover:bg-white"
            >
              <Plus className="h-4 w-4" />
              Tambah Barang
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-2.5 border-t border-border-subtle pt-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'ready', label: 'Ready' },
                { id: 'dp', label: 'DP Aktif' },
                { id: 'sold', label: 'Terjual' },
                { id: 'cancelled', label: 'Batal' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={cn(
                  'cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition',
                  statusFilter === chip.id
                    ? 'border-silver/50 bg-teal-card text-white'
                    : 'border-border-subtle bg-void text-silver-muted hover:text-white'
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="rounded-lg border border-border-subtle bg-void px-2.5 py-1.5 text-[11px] text-silver focus:border-silver/50 focus:outline-none"
            >
              <option value="">Semua Merek</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-border-subtle bg-void px-2.5 py-1.5 text-[11px] text-silver focus:border-silver/50 focus:outline-none"
            >
              <option value="">Semua Kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value as 'all' | PaymentChannel)}
              className="rounded-lg border border-border-subtle bg-void px-2.5 py-1.5 text-[11px] text-silver focus:border-silver/50 focus:outline-none"
            >
              <option value="all">Semua Channel</option>
              <option value="shopee">Shopee</option>
              <option value="transfer">Transfer</option>
              <option value="cod">COD</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                  setBrandFilter('');
                  setCategoryFilter('');
                  setChannelFilter('all');
                }}
                className="cursor-pointer rounded-lg border border-border-subtle bg-void px-2.5 py-1.5 text-[11px] text-silver-muted hover:text-white"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Daftar Barang */}
      {loading && items.length === 0 ? (
        <div className="rounded-2xl border border-border-subtle bg-abyss py-12 text-center text-xs text-silver-muted">
          Memuat data inventaris...
        </div>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<Package className="h-5 w-5" />}
          title={
            items.length === 0
              ? 'Belum ada barang di inventaris'
              : 'Tidak ada barang yang cocok dengan filter'
          }
          description={
            items.length === 0
              ? 'Mulai tambahkan stok pertama kamu — harga tayang Shopee & target laba bersih dihitung otomatis.'
              : 'Coba ubah kata kunci pencarian atau tekan tombol Reset filter.'
          }
          action={
            items.length === 0 ? (
              <button
                type="button"
                onClick={() => openCreateModal(null)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-silver px-4 py-2 text-xs font-semibold text-void hover:bg-white"
              >
                <Plus className="h-4 w-4" /> Tambah Barang Pertama
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {filteredItems.map((item) => {
            const badge = STATUS_BADGE[item.status];
            const activeDp = activeDpByItemId.get(item.id) ?? null;
            const dpUrgency = activeDp ? getDpUrgency(activeDp.due_date, activeDp.status) : null;
            const estimatedProfit = item.estimated_payout_after - item.hpp;
            const actualProfit =
              item.sold_price !== null ? item.sold_price - item.hpp : estimatedProfit;

            return (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-abyss p-4 transition hover:border-silver/30"
              >
                <div className="space-y-3">
                  {/* Header Card */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 gap-3">
                      {item.photo_url ? (
                        <img
                          src={item.photo_url}
                          alt={item.name}
                          className="h-14 w-14 shrink-0 rounded-xl border border-border-subtle bg-void object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-void text-silver-muted">
                          <Package className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              'rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide',
                              badge.className
                            )}
                          >
                            {badge.label}
                          </span>
                          <span className="rounded-md border border-border-subtle bg-void px-1.5 py-0.5 text-[10px] text-silver-muted">
                            {CHANNEL_LABEL[item.channel]}
                          </span>
                          {item.is_consignment && (
                            <span className="rounded-md border border-silver/25 bg-void px-1.5 py-0.5 text-[10px] text-silver">
                              Titipan
                            </span>
                          )}
                        </div>
                        <h4 className="mt-1 truncate text-sm font-semibold text-white">
                          {item.name}
                        </h4>
                        <p className="truncate text-[11px] text-silver-muted">
                          {[
                            item.sku,
                            item.brand_label,
                            item.category_label,
                            item.size ? `Size ${item.size}` : null,
                          ]
                            .filter(Boolean)
                            .join(' • ') || 'Tanpa metadata tambahan'}
                        </p>
                      </div>
                    </div>

                    {!item.is_consignment && (
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="cursor-pointer rounded-lg border border-border-subtle bg-void p-1.5 text-silver-muted transition hover:text-white"
                          title="Edit barang"
                          aria-label={`Edit ${item.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="cursor-pointer rounded-lg border border-border-subtle bg-void p-1.5 text-silver-muted transition hover:border-status-danger/40 hover:text-status-danger"
                          title="Hapus barang"
                          aria-label={`Hapus ${item.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Ringkasan Harga */}
                  <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                    <div className="rounded-xl border border-border-subtle bg-void p-2.5">
                      <p className="text-silver-muted">HPP</p>
                      <p className="tabular-money mt-0.5 font-semibold text-white">
                        {formatRupiah(item.hpp)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border-subtle bg-void p-2.5">
                      <p className="text-silver-muted">
                        {item.channel === 'shopee' ? 'Tayang (Before)' : 'Harga Jual'}
                      </p>
                      <p className="tabular-money mt-0.5 font-semibold text-white">
                        {formatRupiah(item.selling_price)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border-subtle bg-void p-2.5">
                      <p className="text-silver-muted">
                        {item.status === 'sold' ? 'Cair Aktual' : 'Est. After'}
                      </p>
                      <p className="tabular-money mt-0.5 font-semibold text-silver">
                        {formatRupiah(
                          item.status === 'sold' && item.sold_price !== null
                            ? item.sold_price
                            : item.estimated_payout_after
                        )}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border-subtle bg-void p-2.5">
                      <p className="text-silver-muted">
                        {item.status === 'sold' ? 'Laba Aktual' : 'Target Laba'}
                      </p>
                      <p
                        className={cn(
                          'tabular-money mt-0.5 font-semibold',
                          actualProfit >= 0 ? 'text-status-ok' : 'text-status-danger'
                        )}
                      >
                        {formatRupiah(item.status === 'sold' ? actualProfit : estimatedProfit)}
                      </p>
                    </div>
                  </div>

                  {item.channel === 'shopee' && item.estimated_shopee_fee > 0 && (
                    <p className="tabular-money text-[11px] text-silver-muted">
                      Est. Potongan Shopee: -{formatRupiah(item.estimated_shopee_fee)} (
                      {item.shopee_fee_percent}% + {formatRupiah(item.shopee_fee_fixed)})
                    </p>
                  )}

                  {item.condition_note && (
                    <p className="text-[11px] text-silver-muted">Catatan: {item.condition_note}</p>
                  )}

                  {/* Box Detail DP Aktif */}
                  {item.status === 'dp' && activeDp && dpUrgency && (
                    <div className="rounded-xl border border-status-warn/30 bg-status-warn/10 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-semibold text-white">
                            DP: {activeDp.buyer_name}
                          </span>
                          {activeDp.buyer_contact && (
                            <span className="ml-2 text-[11px] text-silver-muted">
                              ({activeDp.buyer_contact})
                            </span>
                          )}
                        </div>
                        <span
                          className={cn(
                            'rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                            dpUrgency.level === 'overdue'
                              ? 'border-status-danger/40 bg-status-danger/15 text-status-danger'
                              : dpUrgency.level === 'urgent' || dpUrgency.level === 'soon'
                                ? 'border-status-warn/40 bg-status-warn/15 text-status-warn'
                                : 'border-silver/25 bg-void text-silver'
                          )}
                        >
                          {dpUrgency.label}
                        </span>
                      </div>
                      <div className="tabular-money mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-silver">
                        <span>
                          Masuk:{' '}
                          <strong className="text-status-ok">
                            {formatRupiah(activeDp.dp_paid)}
                          </strong>
                        </span>
                        <span>
                          Sisa:{' '}
                          <strong className="text-white">
                            {formatRupiah(
                              activeDp.remaining_balance ??
                                Math.max(0, activeDp.total_price - activeDp.dp_paid)
                            )}
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1 text-silver-muted">
                          <Calendar className="h-3 w-3" /> {formatDateId(activeDp.dp_date)} →{' '}
                          {formatDateId(activeDp.due_date)}
                        </span>
                      </div>
                      {activeDp.notes && (
                        <p className="mt-1.5 text-[11px] text-silver-muted">
                          Catatan DP: {activeDp.notes}
                        </p>
                      )}
                    </div>
                  )}

                  {item.status === 'sold' && item.sold_at && (
                    <p className="inline-flex items-center gap-1.5 text-[11px] text-silver-muted">
                      <CircleCheck className="h-3.5 w-3.5 text-status-ok" />
                      Terjual pada {formatDateId(item.sold_at)}
                    </p>
                  )}
                </div>

                {/* Tombol Aksi */}
                {!item.is_consignment && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-border-subtle pt-3">
                    {item.status === 'ready' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setDpItem(item)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-status-warn/35 bg-status-warn/10 px-3 py-1.5 text-[11px] font-semibold text-status-warn transition hover:bg-status-warn/20"
                        >
                          <Clock className="h-3.5 w-3.5" /> Catat DP (≤7 hr)
                        </button>
                        <button
                          type="button"
                          onClick={() => openSoldModal(item, null)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-silver px-3 py-1.5 text-[11px] font-semibold text-void transition hover:bg-white"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" /> Tandai Laku
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleStatusToggle(item, 'cancelled')}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border-subtle bg-void px-2.5 py-1.5 text-[11px] text-silver-muted transition hover:text-status-danger"
                        >
                          <Ban className="h-3.5 w-3.5" /> Batal
                        </button>
                      </>
                    )}

                    {item.status === 'dp' && activeDp && (
                      <>
                        <button
                          type="button"
                          onClick={() => openSoldModal(item, activeDp)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-silver px-3 py-1.5 text-[11px] font-semibold text-void transition hover:bg-white"
                        >
                          <CircleCheck className="h-3.5 w-3.5" /> Pelunasan (Laku)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDpCancelTarget({ item, dpOrder: activeDp, mode: 'return_ready' })
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-subtle bg-void px-3 py-1.5 text-[11px] font-medium text-silver transition hover:bg-teal-card"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Batal DP → Ready
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDpCancelTarget({ item, dpOrder: activeDp, mode: 'expire_cancel' })
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-status-danger/35 bg-status-danger/10 px-3 py-1.5 text-[11px] font-medium text-status-danger transition hover:bg-status-danger/20"
                        >
                          <TriangleAlert className="h-3.5 w-3.5" /> DP Hangus
                        </button>
                      </>
                    )}

                    {(item.status === 'sold' || item.status === 'cancelled') && (
                      <button
                        type="button"
                        onClick={() => void handleStatusToggle(item, 'ready')}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-subtle bg-void px-3 py-1.5 text-[11px] font-medium text-silver transition hover:bg-teal-card"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Kembalikan ke Ready
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Barang */}
      <ItemFormModal
        open={formOpen}
        editingItem={editingItem}
        prefill={formPrefill}
        brands={brands}
        categories={categories}
        shopeeFees={shopeeFees}
        activeShopeeFee={activeShopeeFee}
        onClose={() => setFormOpen(false)}
        onSave={handleSaveItem}
      />

      {/* Modal Catat DP */}
      <DpOrderModal
        open={Boolean(dpItem)}
        item={dpItem}
        onClose={() => setDpItem(null)}
        onSubmit={handleSubmitDp}
      />

      {/* Modal Tandai Laku / Pelunasan DP */}
      <ModalShell
        open={Boolean(soldTarget)}
        title={soldTarget?.dpOrder ? 'Konfirmasi Pelunasan DP' : 'Tandai Barang Terjual'}
        subtitle={soldTarget?.item.name}
        onClose={() => setSoldTarget(null)}
      >
        {soldTarget && (
          <form onSubmit={(e) => void handleSubmitSold(e)} className="space-y-4">
            <div className="rounded-xl border border-border-subtle bg-void p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-silver-muted">Channel</span>
                <span className="font-medium text-white">
                  {CHANNEL_LABEL[soldTarget.item.channel]}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-silver-muted">HPP / Modal</span>
                <span className="tabular-money text-white">
                  {formatRupiah(soldTarget.item.hpp)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-silver-muted">
                  {soldTarget.item.channel === 'shopee'
                    ? 'Harga Tayang (Before)'
                    : 'Harga Jual Awal'}
                </span>
                <span className="tabular-money text-silver">
                  {formatRupiah(soldTarget.item.selling_price)}
                </span>
              </div>
              {soldTarget.item.channel === 'shopee' && (
                <div className="flex justify-between">
                  <span className="text-silver-muted">Estimasi Cair (After)</span>
                  <span className="tabular-money text-silver">
                    {formatRupiah(soldTarget.item.estimated_payout_after)}
                  </span>
                </div>
              )}
              {soldTarget.dpOrder && (
                <div className="flex justify-between border-t border-border-subtle pt-1.5">
                  <span className="text-silver-muted">
                    DP Masuk ({soldTarget.dpOrder.buyer_name})
                  </span>
                  <span className="tabular-money font-semibold text-status-ok">
                    {formatRupiah(soldTarget.dpOrder.dp_paid)}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs text-silver-muted">
                {soldTarget.item.channel === 'shopee'
                  ? 'Total Cair Bersih Aktual (After Fee Shopee) (Rp)'
                  : 'Total Harga Terjual Aktual (Rp)'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={soldPriceText}
                onChange={(e) => setSoldPriceText(e.target.value.replace(/[^0-9]/g, ''))}
                className="tabular-money w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none"
              />
              <p className="tabular-money mt-1.5 text-[11px] text-silver-muted">
                Estimasi Laba Bersih Aktual:{' '}
                <strong
                  className={
                    Number(soldPriceText || 0) - soldTarget.item.hpp >= 0
                      ? 'text-status-ok'
                      : 'text-status-danger'
                  }
                >
                  {formatRupiah(Number(soldPriceText || 0) - soldTarget.item.hpp)}
                </strong>
              </p>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setSoldTarget(null)}
                disabled={soldSubmitting}
                className="cursor-pointer rounded-xl border border-border-subtle bg-void px-4 py-2 text-xs font-medium text-silver hover:bg-teal-card disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={soldSubmitting}
                className="cursor-pointer rounded-xl bg-silver px-4 py-2 text-xs font-semibold text-void hover:bg-white disabled:opacity-50"
              >
                {soldSubmitting ? 'Memproses...' : 'Konfirmasi Terjual'}
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      {/* Modal Standalone Kalkulator Shopee Anti-Tergerus */}
      <ModalShell
        open={calcOpen}
        title="Kalkulator Shopee Anti-Tergerus"
        subtitle="Simulasi cepat Harga Tayang (Before) agar laba bersih tetap utuh."
        onClose={() => setCalcOpen(false)}
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-silver-muted">Preset Fee Shopee</label>
            <select
              value={calcPresetId}
              onChange={(e) => setCalcPresetId(e.target.value)}
              className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none"
            >
              {shopeeFees.length === 0 && <option value="">Default (0% + Rp 0)</option>}
              {shopeeFees.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label} ({f.percent_fee}% + {formatRupiah(f.fixed_fee)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-silver-muted">HPP / Modal (Rp)</label>
              <input
                type="text"
                inputMode="numeric"
                value={calcHppText}
                onChange={(e) => setCalcHppText(e.target.value.replace(/[^0-9]/g, ''))}
                className="tabular-money w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-silver-muted">Target Laba Bersih (Rp)</label>
              <input
                type="text"
                inputMode="numeric"
                value={calcProfitText}
                onChange={(e) => setCalcProfitText(e.target.value.replace(/[^0-9]/g, ''))}
                className="tabular-money w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-2xl border border-silver/20 bg-void p-4 text-xs">
            <div>
              <p className="text-[11px] text-silver-muted">Rekomendasi Before</p>
              <p className="tabular-money mt-1 text-lg font-bold text-white">
                {formatRupiah(calcResult.recommendedBeforePrice)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-silver-muted">Estimasi Cair (After)</p>
              <p className="tabular-money mt-1 text-lg font-bold text-silver">
                {formatRupiah(calcResult.estimatedAfterPayout)}
              </p>
            </div>
            <div className="border-t border-border-subtle pt-2.5">
              <p className="text-[11px] text-silver-muted">Potongan Admin</p>
              <p className="tabular-money mt-0.5 font-semibold text-status-warn">
                -{formatRupiah(calcResult.estimatedFeeAmount)}
              </p>
            </div>
            <div className="border-t border-border-subtle pt-2.5">
              <p className="text-[11px] text-silver-muted">Laba Bersih Utuh</p>
              <p className="tabular-money mt-0.5 font-semibold text-status-ok">
                {formatRupiah(calcResult.preservedNetProfit)}
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setCalcOpen(false)}
              className="cursor-pointer rounded-xl border border-border-subtle bg-void px-4 py-2 text-xs font-medium text-silver hover:bg-teal-card"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={() => {
                setCalcOpen(false);
                openCreateModal({
                  channel: 'shopee',
                  hpp: Number(calcHppText.replace(/[^0-9]/g, '') || 0),
                  targetNetProfit: Number(calcProfitText.replace(/[^0-9]/g, '') || 0),
                  presetId: calcPresetId,
                });
              }}
              className="cursor-pointer rounded-xl bg-silver px-4 py-2 text-xs font-semibold text-void hover:bg-white"
            >
              Pakai ke Form Barang Baru
            </button>
          </div>
        </div>
      </ModalShell>

      {/* Konfirmasi Hapus Barang */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Barang?"
        message={
          deleteTarget
            ? `Barang "${deleteTarget.name}" beserta riwayat DP yang terkait akan dihapus permanen.`
            : ''
        }
        confirmLabel="Hapus Permanen"
        busy={deleteBusy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />

      {/* Konfirmasi Tutup DP */}
      <ConfirmModal
        open={Boolean(dpCancelTarget)}
        title={dpCancelTarget?.mode === 'return_ready' ? 'Batalkan DP & Kembalikan Ready?' : 'Tandai DP Hangus?'}
        message={
          dpCancelTarget
            ? dpCancelTarget.mode === 'return_ready'
              ? `Order DP atas nama ${dpCancelTarget.dpOrder.buyer_name} akan dibatalkan dan barang "${dpCancelTarget.item.name}" kembali berstatus READY.`
              : `Order DP atas nama ${dpCancelTarget.dpOrder.buyer_name} akan ditandai expired/hangus dan barang "${dpCancelTarget.item.name}" dipindahkan ke status BATAL.`
            : ''
        }
        confirmLabel={dpCancelTarget?.mode === 'return_ready' ? 'Batalkan DP' : 'Tandai Hangus'}
        busy={dpCancelBusy}
        onCancel={() => setDpCancelTarget(null)}
        onConfirm={() => void handleConfirmCloseDp()}
      />
    </div>
  );
}