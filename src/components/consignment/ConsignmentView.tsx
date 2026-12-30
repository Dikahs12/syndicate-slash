import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Calculator,
  CheckCircle2,
  CircleCheck,
  Handshake,
  Link2,
  Lock,
  Package,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShoppingBag,
  TriangleAlert,
  Unlink,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ConfirmModal, EmptyState, ModalShell } from '../ui/Feedback';
import {
  InventoryConflictError,
  type SaveConsignmentItemInput,
  type UpdateConsignmentItemPatch,
} from '../../hooks/useInventory';
import { calculateConsignmentSplit, calculateShopeeAntiTergerus } from '../../lib/financeEngine';
import { cn, formatDateId, formatRupiah } from '../../lib/utils';
import type {
  BrandRow,
  CategoryRow,
  DpOrderRow,
  InventoryItemRow,
  ItemStatus,
  PartnershipWithPartner,
  PaymentChannel,
  ShopeeFeeConfigRow,
  SplitMode,
  SyncConnectionStatus,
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

const SYNC_STATUS_META: Record<
  SyncConnectionStatus,
  { label: string; pillClass: string; dotClass: string }
> = {
  live: {
    label: 'Live Sync',
    pillClass: 'border-status-ok/35 bg-status-ok/10 text-status-ok',
    dotClass: 'bg-status-ok',
  },
  connecting: {
    label: 'Menghubungkan...',
    pillClass: 'border-status-warn/35 bg-status-warn/10 text-status-warn',
    dotClass: 'animate-pulse bg-status-warn',
  },
  error: {
    label: 'Sync Error',
    pillClass: 'border-status-danger/35 bg-status-danger/10 text-status-danger',
    dotClass: 'bg-status-danger',
  },
  offline: {
    label: 'Offline',
    pillClass: 'border-border-subtle bg-void text-silver-muted',
    dotClass: 'bg-silver-muted',
  },
};

function parseDigits(raw: string): number {
  const cleaned = raw.replace(/[^0-9]/g, '');
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export function ConsignmentView({
  userId,
  activePartnership,
  syncStatus,
  items,
  activeDpByItemId,
  loading,
  brands,
  categories,
  shopeeFees,
  activeShopeeFee,
  onOpenSettings,
  onRefresh,
  onNotify,
  onCreateConsignmentItem,
  onLinkItemToPartnership,
  onUpdateConsignmentItem,
  onMarkItemSold,
  onUpdatePayoutStatus,
  onSetItemStatus,
  onUnlinkItem,
}: {
  userId: string;
  activePartnership: PartnershipWithPartner | null;
  syncStatus: SyncConnectionStatus;
  items: InventoryItemRow[];
  activeDpByItemId: Map<string, DpOrderRow>;
  loading: boolean;
  brands: BrandRow[];
  categories: CategoryRow[];
  shopeeFees: ShopeeFeeConfigRow[];
  activeShopeeFee: ShopeeFeeConfigRow | null;
  onOpenSettings: () => void;
  onRefresh: () => void;
  onNotify: (type: ToastMessage['type'], title: string, description?: string) => void;
  onCreateConsignmentItem: (input: SaveConsignmentItemInput) => Promise<void>;
  onLinkItemToPartnership: (params: {
    item: InventoryItemRow;
    partnershipId: string;
    consignmentOwnerId: string;
    splitMode: SplitMode;
    splitValue: number;
  }) => Promise<void>;
  onUpdateConsignmentItem: (params: {
    id: string;
    expectedUpdatedAt: string;
    patch: UpdateConsignmentItemPatch;
  }) => Promise<void>;
  onMarkItemSold: (params: {
    item: InventoryItemRow;
    soldPrice: number;
    activeDp?: DpOrderRow | null;
    expectedUpdatedAt?: string;
  }) => Promise<void>;
  onUpdatePayoutStatus: (params: {
    item: InventoryItemRow;
    status: 'unpaid' | 'paid';
  }) => Promise<void>;
  onSetItemStatus: (
    itemId: string,
    status: 'ready' | 'cancelled',
    expectedUpdatedAt?: string
  ) => Promise<void>;
  onUnlinkItem: (item: InventoryItemRow) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ItemStatus>('all');
  const [ownerFilter, setOwnerFilter] = useState<'all' | 'mine' | 'partner'>('all');

  // Create / Edit Consignment Item Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingSnapshot, setEditingSnapshot] = useState<InventoryItemRow | null>(null);
  const [formName, setFormName] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formBrandId, setFormBrandId] = useState('');
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formSize, setFormSize] = useState('');
  const [formCondition, setFormCondition] = useState('');
  const [formPhotoUrl, setFormPhotoUrl] = useState('');
  const [formOwnerId, setFormOwnerId] = useState('');
  const [formSplitMode, setFormSplitMode] = useState<SplitMode>('percent_profit');
  const [formSplitValueText, setFormSplitValueText] = useState('20');
  const [formChannel, setFormChannel] = useState<PaymentChannel>('shopee');
  const [formPresetId, setFormPresetId] = useState('');
  const [formHppText, setFormHppText] = useState('');
  const [formProfitText, setFormProfitText] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formConflictLatest, setFormConflictLatest] = useState<InventoryItemRow | null>(null);

  // Link Existing Item Modal
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkItemId, setLinkItemId] = useState('');
  const [linkOwnerId, setLinkOwnerId] = useState('');
  const [linkSplitMode, setLinkSplitMode] = useState<SplitMode>('percent_profit');
  const [linkSplitValueText, setLinkSplitValueText] = useState('20');
  const [linkSubmitting, setLinkSubmitting] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Mark Sold Modal
  const [soldSnapshot, setSoldSnapshot] = useState<InventoryItemRow | null>(null);
  const [soldPriceText, setSoldPriceText] = useState('');
  const [soldSubmitting, setSoldSubmitting] = useState(false);
  const [soldError, setSoldError] = useState<string | null>(null);
  const [soldConflictLatest, setSoldConflictLatest] = useState<InventoryItemRow | null>(null);

  // Confirm Unlink Modal
  const [unlinkTarget, setUnlinkTarget] = useState<InventoryItemRow | null>(null);
  const [unlinkBusy, setUnlinkBusy] = useState(false);

  const partnerId = useMemo(() => {
    if (!activePartnership) return null;
    return activePartnership.requester_id === userId
      ? activePartnership.partner_id
      : activePartnership.requester_id;
  }, [activePartnership, userId]);

  const partnerName = activePartnership?.partner_profile?.display_name ?? 'Partner';
  const partnerHandle = activePartnership?.partner_profile?.handle ?? null;
  const isRequester = activePartnership ? activePartnership.requester_id === userId : false;

  const consignmentItems = useMemo(() => {
    if (!activePartnership) return [];
    return items.filter(
      (item) => item.is_consignment && item.partnership_id === activePartnership.id
    );
  }, [items, activePartnership]);

  const linkableOwnItems = useMemo(() => {
    return items.filter(
      (item) => !item.is_consignment && item.owner_id === userId && item.status !== 'cancelled'
    );
  }, [items, userId]);

  const canEditPrice = (item: InventoryItemRow | null): boolean => {
    if (!activePartnership) return false;
    if (!item) return true;
    return item.owner_id === userId || activePartnership.allow_partner_edit_price;
  };

  const priceLockedInForm = editingSnapshot !== null && !canEditPrice(editingSnapshot);

  // Populate form helper (also reused when clicking "Muat Data Terbaru" after conflict)
  function populateFormFromItem(item: InventoryItemRow) {
    setEditingSnapshot(item);
    setFormName(item.name);
    setFormSku(item.sku ?? '');
    setFormBrandId(item.brand_id ?? '');
    setFormCategoryId(item.category_id ?? '');
    setFormSize(item.size ?? '');
    setFormCondition(item.condition_note ?? '');
    setFormPhotoUrl(item.photo_url ?? '');
    setFormOwnerId(item.consignment_owner_id ?? partnerId ?? userId);
    setFormSplitMode(item.split_mode);
    setFormSplitValueText(String(item.split_value ?? 0));
    setFormChannel(item.channel);
    setFormHppText(item.hpp > 0 ? String(item.hpp) : '');
    setFormProfitText(item.target_net_profit > 0 ? String(item.target_net_profit) : '');

    const matchedPreset = shopeeFees.find(
      (f) => f.percent_fee === item.shopee_fee_percent && f.fixed_fee === item.shopee_fee_fixed
    );
    setFormPresetId(matchedPreset?.id ?? activeShopeeFee?.id ?? shopeeFees[0]?.id ?? '');
    setFormError(null);
    setFormConflictLatest(null);
  }

  function openCreateModal() {
    setEditingSnapshot(null);
    setFormName('');
    setFormSku('');
    setFormBrandId('');
    setFormCategoryId('');
    setFormSize('');
    setFormCondition('');
    setFormPhotoUrl('');
    setFormOwnerId(partnerId ?? userId);
    setFormSplitMode('percent_profit');
    setFormSplitValueText('20');
    setFormChannel('shopee');
    setFormPresetId(activeShopeeFee?.id ?? shopeeFees[0]?.id ?? '');
    setFormHppText('');
    setFormProfitText('');
    setFormError(null);
    setFormConflictLatest(null);
    setFormOpen(true);
  }

  function openEditModal(item: InventoryItemRow) {
    populateFormFromItem(item);
    setFormOpen(true);
  }

  function openLinkModal() {
    setLinkItemId(linkableOwnItems[0]?.id ?? '');
    setLinkOwnerId(partnerId ?? userId);
    setLinkSplitMode('percent_profit');
    setLinkSplitValueText('20');
    setLinkError(null);
    setLinkOpen(true);
  }

  function openSoldModal(item: InventoryItemRow) {
    const defaultPrice =
      item.channel === 'shopee' ? item.estimated_payout_after : item.selling_price;
    setSoldSnapshot(item);
    setSoldPriceText(defaultPrice > 0 ? String(defaultPrice) : '');
    setSoldError(null);
    setSoldConflictLatest(null);
  }

  useEffect(() => {
    if (!linkOpen) return;
    if (!linkItemId && linkableOwnItems[0]?.id) {
      setLinkItemId(linkableOwnItems[0].id);
    }
  }, [linkOpen, linkItemId, linkableOwnItems]);

  // Live pricing preview for create/edit form
  const selectedPreset = useMemo(
    () => shopeeFees.find((f) => f.id === formPresetId) ?? activeShopeeFee ?? null,
    [shopeeFees, formPresetId, activeShopeeFee]
  );

  const formHpp = parseDigits(formHppText);
  const formTargetProfit = parseDigits(formProfitText);
  const formSplitValue =
    formSplitMode === 'percent_profit'
      ? Math.min(100, Math.max(0, Number(formSplitValueText.replace(',', '.')) || 0))
      : parseDigits(formSplitValueText);

  const formPricing = useMemo(() => {
    if (priceLockedInForm && editingSnapshot) {
      return {
        sellingPrice: editingSnapshot.selling_price,
        shopeeFeePercent: editingSnapshot.shopee_fee_percent,
        shopeeFeeFixed: editingSnapshot.shopee_fee_fixed,
        estimatedShopeeFee: editingSnapshot.estimated_shopee_fee,
        estimatedPayoutAfter: editingSnapshot.estimated_payout_after,
        preservedNetProfit: editingSnapshot.estimated_payout_after - editingSnapshot.hpp,
      };
    }

    if (formChannel === 'shopee') {
      const percentFee = selectedPreset?.percent_fee ?? 0;
      const fixedFee = selectedPreset?.fixed_fee ?? 0;
      const roundingStep = selectedPreset?.rounding_step ?? 1000;
      const calc = calculateShopeeAntiTergerus(formHpp, formTargetProfit, {
        percentFee,
        fixedFee,
        roundingStep,
      });

      return {
        sellingPrice: calc.recommendedBeforePrice,
        shopeeFeePercent: percentFee,
        shopeeFeeFixed: fixedFee,
        estimatedShopeeFee: calc.estimatedFeeAmount,
        estimatedPayoutAfter: calc.estimatedAfterPayout,
        preservedNetProfit: calc.preservedNetProfit,
      };
    }

    const directPrice = formHpp + formTargetProfit;
    return {
      sellingPrice: directPrice,
      shopeeFeePercent: 0,
      shopeeFeeFixed: 0,
      estimatedShopeeFee: 0,
      estimatedPayoutAfter: directPrice,
      preservedNetProfit: formTargetProfit,
    };
  }, [priceLockedInForm, editingSnapshot, formChannel, formHpp, formTargetProfit, selectedPreset]);

  const formSplitPreview = useMemo(
    () =>
      calculateConsignmentSplit({
        soldPriceAfterFees: formPricing.estimatedPayoutAfter,
        basePrice: priceLockedInForm && editingSnapshot ? editingSnapshot.hpp : formHpp,
        splitMode:
          priceLockedInForm && editingSnapshot ? editingSnapshot.split_mode : formSplitMode,
        splitValue:
          priceLockedInForm && editingSnapshot ? editingSnapshot.split_value : formSplitValue,
      }),
    [
      formPricing.estimatedPayoutAfter,
      priceLockedInForm,
      editingSnapshot,
      formHpp,
      formSplitMode,
      formSplitValue,
    ]
  );

  // Live link modal preview
  const selectedLinkItem = useMemo(
    () => linkableOwnItems.find((i) => i.id === linkItemId) ?? null,
    [linkableOwnItems, linkItemId]
  );

  const linkSplitValue =
    linkSplitMode === 'percent_profit'
      ? Math.min(100, Math.max(0, Number(linkSplitValueText.replace(',', '.')) || 0))
      : parseDigits(linkSplitValueText);

  const linkSplitPreview = useMemo(() => {
    if (!selectedLinkItem) return null;
    return calculateConsignmentSplit({
      soldPriceAfterFees: selectedLinkItem.estimated_payout_after,
      basePrice: selectedLinkItem.hpp,
      splitMode: linkSplitMode,
      splitValue: linkSplitValue,
    });
  }, [selectedLinkItem, linkSplitMode, linkSplitValue]);

  // Live sold modal preview
  const soldPriceValue = parseDigits(soldPriceText);
  const soldSplitPreview = useMemo(() => {
    if (!soldSnapshot) return null;
    return calculateConsignmentSplit({
      soldPriceAfterFees: soldPriceValue,
      basePrice: soldSnapshot.hpp,
      splitMode: soldSnapshot.split_mode,
      splitValue: soldSnapshot.split_value,
    });
  }, [soldSnapshot, soldPriceValue]);

  // Stats KPI
  const stats = useMemo(() => {
    let activeCount = 0;
    let soldCount = 0;
    let soldRevenue = 0;
    let totalSyndicateShare = 0;
    let totalOwnerPayout = 0;
    let unpaidPayoutCount = 0;

    for (const item of consignmentItems) {
      if (item.status === 'ready' || item.status === 'dp') {
        activeCount += 1;
      } else if (item.status === 'sold') {
        soldCount += 1;
        const actualSold = item.sold_price ?? item.estimated_payout_after;
        soldRevenue += actualSold;
        const split = calculateConsignmentSplit({
          soldPriceAfterFees: actualSold,
          basePrice: item.hpp,
          splitMode: item.split_mode,
          splitValue: item.split_value,
        });
        totalSyndicateShare += split.syndicateShare;
        totalOwnerPayout += split.ownerPayout;
        if (item.consignment_payout_status === 'unpaid') {
          unpaidPayoutCount += 1;
        }
      }
    }

    return {
      totalCount: consignmentItems.length,
      activeCount,
      soldCount,
      soldRevenue,
      totalSyndicateShare,
      totalOwnerPayout,
      unpaidPayoutCount,
    };
  }, [consignmentItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return consignmentItems.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (ownerFilter === 'mine' && item.consignment_owner_id !== userId) return false;
      if (ownerFilter === 'partner' && item.consignment_owner_id === userId) return false;

      if (q) {
        const haystack = [
          item.name,
          item.sku ?? '',
          item.brand_label ?? '',
          item.category_label ?? '',
          item.size ?? '',
          item.condition_note ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [consignmentItems, statusFilter, ownerFilter, search, userId]);

  const hasActiveFilters =
    Boolean(search.trim()) || statusFilter !== 'all' || ownerFilter !== 'all';

  // Submit handlers
  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activePartnership) return;
    setFormError(null);
    setFormConflictLatest(null);

    const trimmedName = formName.trim();
    if (!trimmedName) {
      setFormError('Nama barang titipan wajib diisi.');
      return;
    }
    if (!priceLockedInForm && formPricing.sellingPrice <= 0) {
      setFormError('Masukkan HPP atau Target Laba Bersih agar harga jual lebih dari Rp 0.');
      return;
    }

    const brandRow = brands.find((b) => b.id === formBrandId) ?? null;
    const categoryRow = categories.find((c) => c.id === formCategoryId) ?? null;

    setFormSubmitting(true);
    try {
      if (editingSnapshot) {
        const patch: UpdateConsignmentItemPatch = {
          name: trimmedName,
          sku: formSku.trim() || null,
          brand_id: brandRow?.id ?? null,
          brand_label: brandRow?.name ?? editingSnapshot.brand_label ?? null,
          category_id: categoryRow?.id ?? null,
          category_label: categoryRow?.name ?? editingSnapshot.category_label ?? null,
          size: formSize.trim() || null,
          condition_note: formCondition.trim() || null,
          photo_url: formPhotoUrl.trim() || null,
        };

        if (!priceLockedInForm) {
          patch.channel = formChannel;
          patch.hpp = formHpp;
          patch.target_net_profit = formTargetProfit;
          patch.selling_price = formPricing.sellingPrice;
          patch.shopee_fee_percent = formPricing.shopeeFeePercent;
          patch.shopee_fee_fixed = formPricing.shopeeFeeFixed;
          patch.estimated_shopee_fee = formPricing.estimatedShopeeFee;
          patch.estimated_payout_after = formPricing.estimatedPayoutAfter;
          patch.split_mode = formSplitMode;
          patch.split_value = formSplitValue;
          patch.consignment_owner_id = formOwnerId || partnerId || userId;
        }

        await onUpdateConsignmentItem({
          id: editingSnapshot.id,
          expectedUpdatedAt: editingSnapshot.updated_at,
          patch,
        });
        onNotify('success', 'Barang titipan diperbarui', trimmedName);
      } else {
        await onCreateConsignmentItem({
          partnership_id: activePartnership.id,
          consignment_owner_id: formOwnerId || partnerId || userId,
          split_mode: formSplitMode,
          split_value: formSplitValue,
          name: trimmedName,
          sku: formSku.trim() || null,
          brand_id: brandRow?.id ?? null,
          brand_label: brandRow?.name ?? null,
          category_id: categoryRow?.id ?? null,
          category_label: categoryRow?.name ?? null,
          size: formSize.trim() || null,
          condition_note: formCondition.trim() || null,
          photo_url: formPhotoUrl.trim() || null,
          channel: formChannel,
          hpp: formHpp,
          target_net_profit: formTargetProfit,
          selling_price: formPricing.sellingPrice,
          shopee_fee_percent: formPricing.shopeeFeePercent,
          shopee_fee_fixed: formPricing.shopeeFeeFixed,
          estimated_shopee_fee: formPricing.estimatedShopeeFee,
          estimated_payout_after: formPricing.estimatedPayoutAfter,
        });
        onNotify(
          'success',
          'Barang titipan ditambahkan',
          `${trimmedName} • Tersinkron ke ${partnerName}.`
        );
      }

      setFormOpen(false);
    } catch (err) {
      if (err instanceof InventoryConflictError) {
        setFormConflictLatest(err.latestItem);
        setFormError(err.message);
        onNotify('error', 'Konflik Data Terdeteksi', err.message);
      } else {
        const message = err instanceof Error ? err.message : 'Gagal menyimpan barang titipan.';
        setFormError(message);
        onNotify('error', 'Gagal menyimpan', message);
      }
    } finally {
      setFormSubmitting(false);
    }
  }

  async function handleLinkSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activePartnership || !selectedLinkItem) return;
    setLinkError(null);

    setLinkSubmitting(true);
    try {
      await onLinkItemToPartnership({
        item: selectedLinkItem,
        partnershipId: activePartnership.id,
        consignmentOwnerId: linkOwnerId || partnerId || userId,
        splitMode: linkSplitMode,
        splitValue: linkSplitValue,
      });
      onNotify(
        'success',
        'Barang ditautkan ke Titipan',
        `${selectedLinkItem.name} sekarang tersinkron ke ${partnerName}.`
      );
      setLinkOpen(false);
    } catch (err) {
      if (err instanceof InventoryConflictError) {
        setLinkError(err.message);
        onNotify('error', 'Konflik Data Terdeteksi', err.message);
      } else {
        const message = err instanceof Error ? err.message : 'Gagal menautkan barang.';
        setLinkError(message);
        onNotify('error', 'Gagal menautkan', message);
      }
    } finally {
      setLinkSubmitting(false);
    }
  }

  async function handleSoldSubmit(e: FormEvent) {
    e.preventDefault();
    if (!soldSnapshot) return;
    setSoldError(null);
    setSoldConflictLatest(null);

    if (soldPriceValue <= 0) {
      setSoldError('Masukkan harga terjual / cair aktual lebih dari Rp 0.');
      return;
    }

    setSoldSubmitting(true);
    try {
      const activeDp = activeDpByItemId.get(soldSnapshot.id) ?? null;
      await onMarkItemSold({
        item: soldSnapshot,
        soldPrice: soldPriceValue,
        activeDp,
        expectedUpdatedAt: soldSnapshot.updated_at,
      });
      onNotify(
        'success',
        'Titipan ditandai terjual',
        `${soldSnapshot.name} • ${formatRupiah(soldPriceValue)} — partner akan menerima notifikasi.`
      );
      setSoldSnapshot(null);
    } catch (err) {
      if (err instanceof InventoryConflictError) {
        setSoldConflictLatest(err.latestItem);
        setSoldError(err.message);
        onNotify('error', 'Konflik Data Terdeteksi', err.message);
      } else {
        const message = err instanceof Error ? err.message : 'Gagal menandai terjual.';
        setSoldError(message);
        onNotify('error', 'Gagal memproses penjualan', message);
      }
    } finally {
      setSoldSubmitting(false);
    }
  }

  async function handleTogglePayout(item: InventoryItemRow) {
    const nextStatus: 'unpaid' | 'paid' =
      item.consignment_payout_status === 'paid' ? 'unpaid' : 'paid';
    try {
      await onUpdatePayoutStatus({ item, status: nextStatus });
      onNotify(
        'success',
        nextStatus === 'paid' ? 'Setoran ditandai LUNAS' : 'Setoran dikembalikan BELUM',
        item.name
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof InventoryConflictError ? 'Konflik Data Terdeteksi' : 'Gagal mengubah setoran',
        err instanceof Error ? err.message : undefined
      );
    }
  }

  async function handleReturnReady(item: InventoryItemRow) {
    try {
      await onSetItemStatus(item.id, 'ready', item.updated_at);
      onNotify('success', 'Dikembalikan ke READY', item.name);
    } catch (err) {
      onNotify(
        'error',
        err instanceof InventoryConflictError ? 'Konflik Data Terdeteksi' : 'Gagal mengubah status',
        err instanceof Error ? err.message : undefined
      );
    }
  }

  async function handleConfirmUnlink() {
    if (!unlinkTarget) return;
    setUnlinkBusy(true);
    try {
      await onUnlinkItem(unlinkTarget);
      onNotify(
        'info',
        'Tautan titipan dilepas',
        `${unlinkTarget.name} kembali menjadi stok Inventaris pribadi.`
      );
      setUnlinkTarget(null);
    } catch (err) {
      onNotify(
        'error',
        err instanceof InventoryConflictError ? 'Konflik Data Terdeteksi' : 'Gagal melepas tautan',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setUnlinkBusy(false);
    }
  }

  // Empty state jika belum ada partner aktif
  if (!activePartnership) {
    return (
      <EmptyState
        icon={<Users className="h-5 w-5" />}
        title="Belum ada partner titipan terhubung"
        description="Untuk mulai sinkronisasi dua arah, notifikasi real-time, dan bagi hasil otomatis, buat atau masukkan kode undangan partner di menu Master & Pengaturan."
        action={
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-silver px-4 py-2.5 text-xs font-semibold text-void transition hover:bg-white"
          >
            <Settings className="h-4 w-4" />
            Buka Master &amp; Pengaturan
          </button>
        }
      />
    );
  }

  const syncMeta = SYNC_STATUS_META[syncStatus];

  return (
    <div className="space-y-5">
      {/* Header Info Partner & Status Sync */}
      <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-silver/25 bg-teal-card text-silver">
              <Handshake className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-base font-semibold text-white">{partnerName}</h3>
                {partnerHandle && (
                  <span className="font-mono text-xs text-silver-muted">@{partnerHandle}</span>
                )}
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                    syncMeta.pillClass
                  )}
                >
                  <span className={cn('h-1.5 w-1.5 rounded-full', syncMeta.dotClass)} />
                  {syncMeta.label}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-lg border border-border-subtle bg-void px-2 py-0.5 font-mono text-silver">
                  Kode: {activePartnership.invite_code}
                </span>
                <span className="rounded-lg border border-border-subtle bg-void px-2 py-0.5 text-silver-muted">
                  Peran: {isRequester ? 'Pembuat Undangan' : 'Partner'}
                </span>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-medium',
                    activePartnership.allow_partner_edit_price
                      ? 'border-status-ok/35 bg-status-ok/10 text-status-ok'
                      : 'border-status-warn/35 bg-status-warn/10 text-status-warn'
                  )}
                >
                  {!activePartnership.allow_partner_edit_price && <Lock className="h-3 w-3" />}
                  Izin Edit Harga Partner:{' '}
                  {activePartnership.allow_partner_edit_price ? 'DIIZINKAN' : 'TERKUNCI'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border-subtle bg-void px-3 py-2 text-xs font-medium text-silver transition hover:bg-teal-card hover:text-white"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Muat Ulang
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border-subtle bg-void px-3 py-2 text-xs font-medium text-silver transition hover:bg-teal-card hover:text-white"
            >
              <Settings className="h-3.5 w-3.5" />
              Partner
            </button>
            <button
              type="button"
              onClick={openLinkModal}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-silver/25 bg-teal-card px-3 py-2 text-xs font-medium text-white transition hover:bg-silver hover:text-void"
            >
              <Link2 className="h-3.5 w-3.5" />
              Tautkan Stok Ada
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-silver px-3.5 py-2 text-xs font-semibold text-void transition hover:bg-white"
            >
              + Titipan Baru
            </button>
          </div>
        </div>
      </section>

      {/* KPI Ringkas */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border-subtle bg-abyss p-4">
          <p className="text-xs text-silver-muted">Barang Titipan Aktif</p>
          <p className="tabular-money mt-1.5 text-xl font-bold text-white">
            {stats.activeCount}{' '}
            <span className="text-xs font-normal text-silver-muted">
              / {stats.totalCount} total
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-silver-muted">Terhubung ke partner aktif</p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-abyss p-4">
          <p className="text-xs text-silver-muted">Titipan Terjual</p>
          <p className="tabular-money mt-1.5 text-xl font-bold text-status-ok">
            {stats.soldCount} <span className="text-xs font-normal text-silver-muted">item</span>
          </p>
          <p className="tabular-money mt-0.5 text-[11px] text-silver-muted">
            Cair aktual: <span className="text-silver">{formatRupiah(stats.soldRevenue)}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-abyss p-4">
          <p className="text-xs text-silver-muted">Hak Bagi Hasil Syndicate</p>
          <p className="tabular-money mt-1.5 text-xl font-bold text-silver">
            {formatRupiah(stats.totalSyndicateShare)}
          </p>
          <p className="mt-0.5 text-[11px] text-silver-muted">Akumulasi dari barang terjual</p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-abyss p-4">
          <p className="text-xs text-silver-muted">Setoran ke Pemilik Barang</p>
          <p className="tabular-money mt-1.5 text-xl font-bold text-white">
            {formatRupiah(stats.totalOwnerPayout)}
          </p>
          <p
            className={cn(
              'mt-0.5 text-[11px]',
              stats.unpaidPayoutCount > 0 ? 'text-status-warn' : 'text-status-ok'
            )}
          >
            {stats.unpaidPayoutCount > 0
              ? `${stats.unpaidPayoutCount} barang belum disetor`
              : 'Semua setoran terjual lunas'}
          </p>
        </div>
      </div>

      {/* Toolbar Search & Filter */}
      <div className="rounded-2xl border border-border-subtle bg-abyss p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-silver-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama barang titipan, SKU, merek, atau size..."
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

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua Pemilik' },
                { id: 'mine', label: 'Milik Saya' },
                { id: 'partner', label: 'Milik Partner' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOwnerFilter(opt.id)}
                className={cn(
                  'cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition',
                  ownerFilter === opt.id
                    ? 'border-silver/50 bg-teal-card text-white'
                    : 'border-border-subtle bg-void text-silver-muted hover:text-white'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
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

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setOwnerFilter('all');
              }}
              className="cursor-pointer rounded-lg border border-border-subtle bg-void px-2.5 py-1 text-[11px] text-silver-muted hover:text-white"
            >
              Reset Filter
            </button>
          )}
        </div>
      </div>

      {/* Daftar Barang Titipan */}
      {loading && consignmentItems.length === 0 ? (
        <div className="rounded-2xl border border-border-subtle bg-abyss py-12 text-center text-xs text-silver-muted">
          Memuat data barang titipan...
        </div>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<Package className="h-5 w-5" />}
          title={
            consignmentItems.length === 0
              ? 'Belum ada barang titipan terhubung'
              : 'Tidak ada barang titipan yang cocok dengan filter'
          }
          description={
            consignmentItems.length === 0
              ? `Tambahkan barang titipan baru atau tautkan stok yang sudah ada agar langsung tersinkron dua arah dengan ${partnerName}.`
              : 'Coba ubah kata kunci pencarian atau tekan Reset Filter.'
          }
          action={
            consignmentItems.length === 0 ? (
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={openLinkModal}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-silver/25 bg-teal-card px-4 py-2 text-xs font-medium text-white hover:bg-silver hover:text-void"
                >
                  <Link2 className="h-3.5 w-3.5" /> Tautkan Stok Ada
                </button>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-silver px-4 py-2 text-xs font-semibold text-void hover:bg-white"
                >
                  + Titipan Baru
                </button>
              </div>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {filteredItems.map((item) => {
            const badge = STATUS_BADGE[item.status];
            const isRecordOwner = item.owner_id === userId;
            const isItemOwnerMe = item.consignment_owner_id === userId;
            const itemPriceAllowed = canEditPrice(item);
            const activePrice =
              item.status === 'sold' && item.sold_price !== null
                ? item.sold_price
                : item.estimated_payout_after;
            const split = calculateConsignmentSplit({
              soldPriceAfterFees: activePrice,
              basePrice: item.hpp,
              splitMode: item.split_mode,
              splitValue: item.split_value,
            });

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
                          <span className="rounded-md border border-silver/25 bg-void px-1.5 py-0.5 text-[10px] text-silver">
                            {isItemOwnerMe ? 'Pemilik: Kamu' : `Pemilik: ${partnerName}`}
                          </span>
                          {!itemPriceAllowed && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-status-warn/35 bg-status-warn/10 px-1.5 py-0.5 text-[10px] font-medium text-status-warn">
                              <Lock className="h-2.5 w-2.5" /> Harga Terkunci
                            </span>
                          )}
                          {item.status === 'sold' && (
                            <span
                              className={cn(
                                'rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                                item.consignment_payout_status === 'paid'
                                  ? 'border-status-ok/35 bg-status-ok/10 text-status-ok'
                                  : 'border-status-warn/35 bg-status-warn/10 text-status-warn'
                              )}
                            >
                              {item.consignment_payout_status === 'paid'
                                ? 'SUDAH SETOR'
                                : 'BELUM SETOR'}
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

                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="cursor-pointer rounded-lg border border-border-subtle bg-void p-1.5 text-silver-muted transition hover:text-white"
                        title={
                          itemPriceAllowed
                            ? 'Edit barang titipan'
                            : 'Edit catatan/info (harga terkunci oleh izin partner)'
                        }
                        aria-label={`Edit ${item.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {isRecordOwner && (
                        <button
                          type="button"
                          onClick={() => setUnlinkTarget(item)}
                          className="cursor-pointer rounded-lg border border-border-subtle bg-void p-1.5 text-silver-muted transition hover:border-status-warn/40 hover:text-status-warn"
                          title="Lepas tautan dari partner (kembali ke Inventaris)"
                          aria-label={`Lepas tautan ${item.name}`}
                        >
                          <Unlink className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Ringkasan Harga & Bagi Hasil */}
                  <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                    <div className="rounded-xl border border-border-subtle bg-void p-2.5">
                      <p className="text-silver-muted">Modal Dasar / HPP</p>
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
                        {formatRupiah(activePrice)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border-subtle bg-void p-2.5">
                      <p className="text-silver-muted">
                        {item.split_mode === 'percent_profit'
                          ? `Komisi (${item.split_value}%)`
                          : 'Komisi Tetap'}
                      </p>
                      <p className="tabular-money mt-0.5 font-semibold text-status-ok">
                        {formatRupiah(split.syndicateShare)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-silver-muted">
                    <span className="tabular-money">
                      Est. Setoran Pemilik:{' '}
                      <strong className="text-white">{formatRupiah(split.ownerPayout)}</strong>
                    </span>
                    <span>
                      Update: {formatDateId(item.updated_at)}
                      {item.last_modified_by
                        ? ` • oleh ${item.last_modified_by === userId ? 'Kamu' : partnerName}`
                        : ''}
                    </span>
                  </div>

                  {item.condition_note && (
                    <p className="text-[11px] text-silver-muted">Catatan: {item.condition_note}</p>
                  )}

                  {item.status === 'sold' && item.sold_at && (
                    <p className="inline-flex items-center gap-1.5 text-[11px] text-silver-muted">
                      <CircleCheck className="h-3.5 w-3.5 text-status-ok" />
                      Terjual pada {formatDateId(item.sold_at)}
                    </p>
                  )}
                </div>

                {/* Tombol Aksi */}
                <div className="mt-4 flex flex-wrap gap-2 border-t border-border-subtle pt-3">
                  {(item.status === 'ready' || item.status === 'dp') && (
                    <button
                      type="button"
                      onClick={() => openSoldModal(item)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-silver px-3 py-1.5 text-[11px] font-semibold text-void transition hover:bg-white"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" /> Tandai Laku
                    </button>
                  )}

                  {item.status === 'sold' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleTogglePayout(item)}
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition',
                          item.consignment_payout_status === 'paid'
                            ? 'border-border-subtle bg-void text-silver hover:bg-teal-card'
                            : 'border-status-ok/35 bg-status-ok/15 text-status-ok hover:bg-status-ok/25'
                        )}
                      >
                        {item.consignment_payout_status === 'paid' ? (
                          <>
                            <Wallet className="h-3.5 w-3.5" /> Tandai Belum Setor
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Tandai Sudah Setor
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReturnReady(item)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-subtle bg-void px-3 py-1.5 text-[11px] font-medium text-silver transition hover:bg-teal-card"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Kembalikan ke Ready
                      </button>
                    </>
                  )}

                  {item.status === 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => void handleReturnReady(item)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-subtle bg-void px-3 py-1.5 text-[11px] font-medium text-silver transition hover:bg-teal-card"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Kembalikan ke Ready
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Barang Titipan */}
      <ModalShell
        open={formOpen}
        title={editingSnapshot ? 'Edit Barang Titipan' : 'Tambah Barang Titipan Baru'}
        subtitle={
          editingSnapshot
            ? 'Dilindungi Conflict Guard agar perubahan partner atau tab lain tidak tertimpa.'
            : `Otomatis tersinkronisasi dua arah dengan ${partnerName}.`
        }
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-4">
          {priceLockedInForm && (
            <div className="flex items-start gap-2 rounded-xl border border-status-warn/35 bg-status-warn/10 px-3.5 py-2.5 text-xs text-status-warn">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Izin edit harga oleh partner sedang dinonaktifkan. Kamu tetap bisa memperbarui info
                &amp; catatan barang, atau menandai barang terjual.
              </span>
            </div>
          )}

          {formError && (
            <div className="space-y-2 rounded-xl border border-status-danger/35 bg-status-danger/10 px-3.5 py-3 text-xs text-status-danger">
              <div className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
              {formConflictLatest && (
                <button
                  type="button"
                  onClick={() => populateFormFromItem(formConflictLatest)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-status-warn/40 bg-status-warn/15 px-3 py-1.5 text-[11px] font-semibold text-status-warn hover:bg-status-warn/25"
                >
                  <RefreshCw className="h-3 w-3" />
                  Muat Data Terbaru
                </button>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-silver-muted">Nama Barang *</label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Contoh: Hoodie Stussy Titipan"
                className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-silver-muted">SKU (opsional)</label>
              <input
                type="text"
                value={formSku}
                onChange={(e) => setFormSku(e.target.value)}
                placeholder="TTP-001"
                className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-silver-muted">Merek / Brand</label>
              <select
                value={formBrandId}
                onChange={(e) => setFormBrandId(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none"
              >
                <option value="">-- Tanpa Merek --</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-silver-muted">Kategori</label>
              <select
                value={formCategoryId}
                onChange={(e) => setFormCategoryId(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none"
              >
                <option value="">-- Tanpa Kategori --</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-silver-muted">Size (opsional)</label>
              <input
                type="text"
                value={formSize}
                onChange={(e) => setFormSize(e.target.value)}
                placeholder="L / 42 / Fit XL"
                className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-silver-muted">Catatan Kondisi</label>
              <input
                type="text"
                value={formCondition}
                onChange={(e) => setFormCondition(e.target.value)}
                placeholder="9/10 mulus, tag aman..."
                className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-silver-muted">URL Foto (opsional)</label>
            <input
              type="url"
              value={formPhotoUrl}
              onChange={(e) => setFormPhotoUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
            />
          </div>

          {/* Kepemilikan & Skema Bagi Hasil */}
          <div className="grid gap-3 border-t border-border-subtle pt-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-silver-muted">Pemilik Barang</label>
              <select
                disabled={priceLockedInForm}
                value={formOwnerId}
                onChange={(e) => setFormOwnerId(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-void px-3 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none disabled:opacity-50"
              >
                {partnerId && <option value={partnerId}>{partnerName} (Partner)</option>}
                <option value={userId}>Saya Sendiri</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-silver-muted">Skema Bagi Hasil</label>
              <select
                disabled={priceLockedInForm}
                value={formSplitMode}
                onChange={(e) => setFormSplitMode(e.target.value as SplitMode)}
                className="w-full rounded-xl border border-border-subtle bg-void px-3 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none disabled:opacity-50"
              >
                <option value="percent_profit">% dari Laba</option>
                <option value="fixed_amount">Nominal Tetap (Rp)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-silver-muted">
                {formSplitMode === 'percent_profit' ? 'Komisi Syndicate (%)' : 'Komisi Syndicate (Rp)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                disabled={priceLockedInForm}
                value={formSplitValueText}
                onChange={(e) => setFormSplitValueText(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder={formSplitMode === 'percent_profit' ? '20' : '50000'}
                className="tabular-money w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>

          {/* Channel & Harga */}
          <div>
            <label className="mb-1.5 block text-xs text-silver-muted">Channel Penjualan</label>
            <div className="grid grid-cols-3 gap-2">
              {(['shopee', 'transfer', 'cod'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  disabled={priceLockedInForm}
                  onClick={() => setFormChannel(opt)}
                  className={cn(
                    'cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50',
                    formChannel === opt
                      ? 'border-silver/60 bg-teal-card text-white'
                      : 'border-border-subtle bg-void text-silver-muted hover:text-white'
                  )}
                >
                  {CHANNEL_LABEL[opt]}
                </button>
              ))}
            </div>
          </div>

          {formChannel === 'shopee' && shopeeFees.length > 0 && (
            <div>
              <label className="mb-1 block text-xs text-silver-muted">Preset Fee Shopee</label>
              <select
                disabled={priceLockedInForm}
                value={formPresetId}
                onChange={(e) => setFormPresetId(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none disabled:opacity-50"
              >
                {shopeeFees.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label} ({f.percent_fee}% + {formatRupiah(f.fixed_fee)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-silver-muted">
                Modal Dasar / Harga Dasar Pemilik (Rp) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                disabled={priceLockedInForm}
                value={formHppText}
                onChange={(e) => setFormHppText(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="150000"
                className="tabular-money w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none disabled:opacity-50"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-silver-muted">
                Target Laba Bersih (Rp) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                disabled={priceLockedInForm}
                value={formProfitText}
                onChange={(e) => setFormProfitText(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="100000"
                className="tabular-money w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>

          {/* Preview Kalkulasi + Split */}
          <div className="rounded-2xl border border-silver/20 bg-void p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-silver">
              <Calculator className="h-4 w-4" />
              <span>Simulasi Harga &amp; Bagi Hasil</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
              <div className="rounded-xl border border-border-subtle bg-abyss p-2.5">
                <p className="text-[10px] text-silver-muted">
                  {formChannel === 'shopee' ? 'Tayang (Before)' : 'Harga Jual'}
                </p>
                <p className="tabular-money mt-1 font-bold text-white">
                  {formatRupiah(formPricing.sellingPrice)}
                </p>
              </div>
              <div className="rounded-xl border border-border-subtle bg-abyss p-2.5">
                <p className="text-[10px] text-silver-muted">Est. Cair (After)</p>
                <p className="tabular-money mt-1 font-bold text-silver">
                  {formatRupiah(formPricing.estimatedPayoutAfter)}
                </p>
              </div>
              <div className="rounded-xl border border-border-subtle bg-abyss p-2.5">
                <p className="text-[10px] text-silver-muted">Komisi Syndicate</p>
                <p className="tabular-money mt-1 font-bold text-status-ok">
                  {formatRupiah(formSplitPreview.syndicateShare)}
                </p>
              </div>
              <div className="rounded-xl border border-border-subtle bg-abyss p-2.5">
                <p className="text-[10px] text-silver-muted">Setoran Pemilik</p>
                <p className="tabular-money mt-1 font-bold text-white">
                  {formatRupiah(formSplitPreview.ownerPayout)}
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              disabled={formSubmitting}
              className="cursor-pointer rounded-xl border border-border-subtle bg-void px-4 py-2 text-xs font-medium text-silver hover:bg-teal-card disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={formSubmitting}
              className="cursor-pointer rounded-xl bg-silver px-4 py-2 text-xs font-semibold text-void hover:bg-white disabled:opacity-50"
            >
              {formSubmitting
                ? 'Menyimpan...'
                : editingSnapshot
                  ? 'Simpan Perubahan'
                  : 'Tambah & Sinkronkan'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Tautkan Stok Inventaris Yang Sudah Ada */}
      <ModalShell
        open={linkOpen}
        title="Tautkan Stok Inventaris ke Titipan"
        subtitle={`Pilih barang pribadi untuk dibagikan & disinkronkan dua arah dengan ${partnerName}.`}
        onClose={() => setLinkOpen(false)}
      >
        {linkableOwnItems.length === 0 ? (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-silver-muted">
              Tidak ada barang Inventaris pribadi yang tersedia untuk ditautkan. Tambahkan barang
              baru langsung di menu Titipan atau buat stok dulu di Inventaris.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setLinkOpen(false)}
                className="cursor-pointer rounded-xl bg-silver px-4 py-2 text-xs font-semibold text-void hover:bg-white"
              >
                Tutup
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleLinkSubmit(e)} className="space-y-4">
            {linkError && (
              <div className="flex items-start gap-2 rounded-xl border border-status-danger/35 bg-status-danger/10 px-3.5 py-2.5 text-xs text-status-danger">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{linkError}</span>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs text-silver-muted">Pilih Barang Inventaris</label>
              <select
                value={linkItemId}
                onChange={(e) => setLinkItemId(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none"
              >
                {linkableOwnItems.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} — {formatRupiah(i.selling_price)} ({i.status.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-silver-muted">Pemilik Barang</label>
                <select
                  value={linkOwnerId}
                  onChange={(e) => setLinkOwnerId(e.target.value)}
                  className="w-full rounded-xl border border-border-subtle bg-void px-3 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none"
                >
                  {partnerId && <option value={partnerId}>{partnerName}</option>}
                  <option value={userId}>Saya Sendiri</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-silver-muted">Skema</label>
                <select
                  value={linkSplitMode}
                  onChange={(e) => setLinkSplitMode(e.target.value as SplitMode)}
                  className="w-full rounded-xl border border-border-subtle bg-void px-3 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none"
                >
                  <option value="percent_profit">% Laba</option>
                  <option value="fixed_amount">Tetap (Rp)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-silver-muted">
                  {linkSplitMode === 'percent_profit' ? 'Komisi (%)' : 'Komisi (Rp)'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={linkSplitValueText}
                  onChange={(e) => setLinkSplitValueText(e.target.value.replace(/[^0-9.,]/g, ''))}
                  className="tabular-money w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none"
                />
              </div>
            </div>

            {linkSplitPreview && selectedLinkItem && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-border-subtle bg-void p-3.5 text-xs">
                <div>
                  <p className="text-[11px] text-silver-muted">Est. Komisi Syndicate</p>
                  <p className="tabular-money mt-0.5 font-semibold text-status-ok">
                    {formatRupiah(linkSplitPreview.syndicateShare)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-silver-muted">Est. Setoran Pemilik</p>
                  <p className="tabular-money mt-0.5 font-semibold text-white">
                    {formatRupiah(linkSplitPreview.ownerPayout)}
                  </p>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setLinkOpen(false)}
                disabled={linkSubmitting}
                className="cursor-pointer rounded-xl border border-border-subtle bg-void px-4 py-2 text-xs font-medium text-silver hover:bg-teal-card disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={linkSubmitting || !selectedLinkItem}
                className="cursor-pointer rounded-xl bg-silver px-4 py-2 text-xs font-semibold text-void hover:bg-white disabled:opacity-50"
              >
                {linkSubmitting ? 'Menautkan...' : 'Tautkan Sekarang'}
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      {/* Modal Tandai Barang Titipan Terjual */}
      <ModalShell
        open={Boolean(soldSnapshot)}
        title="Tandai Barang Titipan Terjual"
        subtitle={soldSnapshot?.name}
        onClose={() => setSoldSnapshot(null)}
      >
        {soldSnapshot && soldSplitPreview && (
          <form onSubmit={(e) => void handleSoldSubmit(e)} className="space-y-4">
            {soldError && (
              <div className="space-y-2 rounded-xl border border-status-danger/35 bg-status-danger/10 px-3.5 py-3 text-xs text-status-danger">
                <div className="flex items-start gap-2">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{soldError}</span>
                </div>
                {soldConflictLatest && (
                  <button
                    type="button"
                    onClick={() => openSoldModal(soldConflictLatest)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-status-warn/40 bg-status-warn/15 px-3 py-1.5 text-[11px] font-semibold text-status-warn hover:bg-status-warn/25"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Muat Data Terbaru
                  </button>
                )}
              </div>
            )}

            <div className="space-y-1.5 rounded-xl border border-border-subtle bg-void p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="text-silver-muted">Channel</span>
                <span className="font-medium text-white">{CHANNEL_LABEL[soldSnapshot.channel]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-silver-muted">Modal Dasar / HPP</span>
                <span className="tabular-money text-white">{formatRupiah(soldSnapshot.hpp)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-silver-muted">Skema Bagi Hasil</span>
                <span className="text-silver">
                  {soldSnapshot.split_mode === 'percent_profit'
                    ? `${soldSnapshot.split_value}% dari laba`
                    : `${formatRupiah(soldSnapshot.split_value)} tetap`}
                </span>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-silver-muted">
                {soldSnapshot.channel === 'shopee'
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
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-silver/20 bg-void p-3.5 text-xs">
              <div>
                <p className="text-[11px] text-silver-muted">Hak Komisi Syndicate</p>
                <p className="tabular-money mt-0.5 text-base font-bold text-status-ok">
                  {formatRupiah(soldSplitPreview.syndicateShare)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-silver-muted">Setoran ke Pemilik</p>
                <p className="tabular-money mt-0.5 text-base font-bold text-white">
                  {formatRupiah(soldSplitPreview.ownerPayout)}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setSoldSnapshot(null)}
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
                {soldSubmitting ? 'Memproses...' : 'Konfirmasi Terjual & Sinkron'}
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      {/* Konfirmasi Lepas Tautan Titipan */}
      <ConfirmModal
        open={Boolean(unlinkTarget)}
        title="Lepas Tautan Titipan?"
        message={
          unlinkTarget
            ? `Barang "${unlinkTarget.name}" akan dilepas dari partner ${partnerName} dan kembali menjadi stok pribadi di Inventaris.`
            : ''
        }
        confirmLabel="Lepas Tautan"
        busy={unlinkBusy}
        onCancel={() => setUnlinkTarget(null)}
        onConfirm={() => void handleConfirmUnlink()}
      />
    </div>
  );
}
