import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Layers,
  Link2,
  Pencil,
  Percent,
  PieChart,
  Plus,
  Tag,
  Trash2,
  TriangleAlert,
  Users,
  Wallet,
} from 'lucide-react';
import { calculateShopeeAntiTergerus } from '../../lib/financeEngine';
import { cn, formatDateId, formatRupiah } from '../../lib/utils';
import type {
  BrandRow,
  CapitalAccountRow,
  CategoryRow,
  PartnershipWithPartner,
  ProfileRow,
  ProfitBucketRow,
  SettingsSubTab,
  ShopeeFeeConfigRow,
} from '../../types/app';
import { ConfirmModal, EmptyState, ModalShell } from '../ui/Feedback';

const SUB_TABS: Array<{ id: SettingsSubTab; label: string; icon: typeof Tag }> = [
  { id: 'categories', label: 'Kategori', icon: Layers },
  { id: 'brands', label: 'Merek / Brand', icon: Tag },
  { id: 'shopee', label: 'Fee Shopee', icon: Percent },
  { id: 'buckets', label: 'Alokasi Laba', icon: PieChart },
  { id: 'capital', label: 'Modal Awal', icon: Wallet },
  { id: 'partners', label: 'Partner Titipan', icon: Users },
];

export function MasterSettingsView({
  userId,
  profile,
  brands,
  categories,
  shopeeFees,
  buckets,
  capital,
  partnerships,
  onNotify,
  onUpdateDisplayName,
  onCreateBrand,
  onUpdateBrand,
  onDeleteBrand,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onCreateShopeeFee,
  onUpdateShopeeFee,
  onSetActiveShopeeFee,
  onDeleteShopeeFee,
  onCreateBucket,
  onUpdateBucket,
  onSaveBucketPercentages,
  onDeleteBucket,
  onUpdateCapitalAccount,
  onCreateInvite,
  onJoinByCode,
  onTogglePartnerEditPrice,
  onDeletePartnership,
}: {
  userId: string;
  profile: ProfileRow | null;
  brands: BrandRow[];
  categories: CategoryRow[];
  shopeeFees: ShopeeFeeConfigRow[];
  buckets: ProfitBucketRow[];
  capital: CapitalAccountRow | null;
  partnerships: PartnershipWithPartner[];
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
  onUpdateDisplayName: (displayName: string, handle?: string) => Promise<void>;
  onCreateBrand: (name: string) => Promise<void>;
  onUpdateBrand: (id: string, name: string) => Promise<void>;
  onDeleteBrand: (id: string) => Promise<void>;
  onCreateCategory: (name: string) => Promise<void>;
  onUpdateCategory: (id: string, name: string) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
  onCreateShopeeFee: (input: {
    label: string;
    percent_fee: number;
    fixed_fee: number;
    rounding_step: number;
    is_active: boolean;
  }) => Promise<void>;
  onUpdateShopeeFee: (
    id: string,
    input: {
      label: string;
      percent_fee: number;
      fixed_fee: number;
      rounding_step: number;
      is_active: boolean;
    }
  ) => Promise<void>;
  onSetActiveShopeeFee: (id: string) => Promise<void>;
  onDeleteShopeeFee: (id: string) => Promise<void>;
  onCreateBucket: (input: {
    name: string;
    code: ProfitBucketRow['code'];
    target_amount: number | null;
  }) => Promise<void>;
  onUpdateBucket: (
    id: string,
    input: {
      name: string;
      code: ProfitBucketRow['code'];
      target_amount: number | null;
    }
  ) => Promise<void>;
  onSaveBucketPercentages: (map: Record<string, number>) => Promise<void>;
  onDeleteBucket: (id: string) => Promise<void>;
  onUpdateCapitalAccount: (input: {
    borrowed_principal_initial: number;
    borrowed_principal_active: number;
    rotating_cash_balance: number;
    bank_reported_balance: number;
  }) => Promise<void>;
  onCreateInvite: (allowPartnerEditPrice: boolean) => Promise<{ invite_code: string }>;
  onJoinByCode: (code: string) => Promise<unknown>;
  onTogglePartnerEditPrice: (partnershipId: string, allow: boolean) => Promise<void>;
  onDeletePartnership: (partnershipId: string) => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<SettingsSubTab>('categories');
  const [busy, setBusy] = useState(false);

  // Confirm delete modal state
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    action: () => Promise<void>;
  } | null>(null);

  // 1. Simple Name Modal (Kategori / Brand)
  const [nameModal, setNameModal] = useState<{
    kind: 'category' | 'brand';
    id?: string;
    value: string;
  } | null>(null);

  // 2. Shopee Fee Modal
  const [feeModal, setFeeModal] = useState<{
    id?: string;
    label: string;
    percent_fee: number;
    fixed_fee: number;
    rounding_step: number;
    is_active: boolean;
  } | null>(null);

  // 3. Bucket Modal + Batch Percentages Draft
  const [bucketModal, setBucketModal] = useState<{
    id?: string;
    name: string;
    code: ProfitBucketRow['code'];
    target_amount: string;
  } | null>(null);
  const [pctDraft, setPctDraft] = useState<Record<string, number>>({});

  useEffect(() => {
    const map: Record<string, number> = {};
    for (const b of buckets) {
      map[b.id] = b.percentage;
    }
    setPctDraft(map);
  }, [buckets]);

  const draftTotalPct = Number(
    buckets.reduce((sum, b) => sum + Number(pctDraft[b.id] ?? 0), 0).toFixed(2)
  );
  const pctIsValid = Math.abs(draftTotalPct - 100) < 0.001;

  // 4. Capital Form State
  const [capInitial, setCapInitial] = useState(14000000);
  const [capActive, setCapActive] = useState(2000000);
  const [capRotating, setCapRotating] = useState(0);
  const [capBank, setCapBank] = useState(0);

  useEffect(() => {
    if (!capital) return;
    setCapInitial(capital.borrowed_principal_initial);
    setCapActive(capital.borrowed_principal_active);
    setCapRotating(capital.rotating_cash_balance);
    setCapBank(capital.bank_reported_balance);
  }, [capital]);

  // 5. Partner State + Display Name
  const [profileName, setProfileName] = useState(profile?.display_name ?? '');
  const [profileHandle, setProfileHandle] = useState(profile?.handle ?? '');
  const [allowPartnerEdit, setAllowPartnerEdit] = useState(false);
  const [joinCode, setJoinCode] = useState('');

  useEffect(() => {
    setProfileName(profile?.display_name ?? '');
    setProfileHandle(profile?.handle ?? '');
  }, [profile]);

  async function runAction(fn: () => Promise<void>, successTitle: string, successDesc?: string) {
    setBusy(true);
    try {
      await fn();
      onNotify('success', successTitle, successDesc);
    } catch (err) {
      onNotify('error', 'Gagal memproses', err instanceof Error ? err.message : 'Coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  async function handleNameSubmit(e: FormEvent) {
    e.preventDefault();
    if (!nameModal || !nameModal.value.trim()) return;
    const { kind, id, value } = nameModal;
    await runAction(
      async () => {
        if (kind === 'category') {
          if (id) await onUpdateCategory(id, value);
          else await onCreateCategory(value);
        } else {
          if (id) await onUpdateBrand(id, value);
          else await onCreateBrand(value);
        }
        setNameModal(null);
      },
      kind === 'category'
        ? id
          ? 'Kategori diperbarui'
          : 'Kategori ditambahkan'
        : id
          ? 'Merek diperbarui'
          : 'Merek ditambahkan'
    );
  }

  async function handleFeeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!feeModal || !feeModal.label.trim()) return;
    await runAction(
      async () => {
        const payload = {
          label: feeModal.label,
          percent_fee: Number(feeModal.percent_fee),
          fixed_fee: Number(feeModal.fixed_fee),
          rounding_step: Math.max(1, Number(feeModal.rounding_step)),
          is_active: feeModal.is_active,
        };
        if (feeModal.id) await onUpdateShopeeFee(feeModal.id, payload);
        else await onCreateShopeeFee(payload);
        setFeeModal(null);
      },
      feeModal.id ? 'Preset Fee Shopee diperbarui' : 'Preset Fee Shopee ditambahkan'
    );
  }

  async function handleBucketSubmit(e: FormEvent) {
    e.preventDefault();
    if (!bucketModal || !bucketModal.name.trim()) return;
    const parsedTarget =
      bucketModal.target_amount.trim() === '' ? null : Math.max(0, Number(bucketModal.target_amount));
    await runAction(
      async () => {
        if (bucketModal.id) {
          await onUpdateBucket(bucketModal.id, {
            name: bucketModal.name,
            code: bucketModal.code,
            target_amount: parsedTarget,
          });
        } else {
          await onCreateBucket({
            name: bucketModal.name,
            code: bucketModal.code,
            target_amount: parsedTarget,
          });
        }
        setBucketModal(null);
      },
      bucketModal.id ? 'Kantong dana diperbarui' : 'Kantong dana ditambahkan',
      bucketModal.id ? undefined : 'Default 0%. Sesuaikan persentase agar total tetap 100%.'
    );
  }

  const bankDiffPreview = capBank - capRotating;

  return (
    <div className="space-y-6">
      {/* Horizontal Sub-Tab Bar (tanpa tab Pembeli) */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={cn(
                'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition',
                active
                  ? 'border-silver/25 bg-teal-card text-white'
                  : 'border-border-subtle bg-abyss text-silver-muted hover:text-silver'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 1. KATEGORI */}
      {subTab === 'categories' && (
        <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Master Kategori Barang</h3>
              <p className="text-xs text-silver-muted">
                Kelola kategori untuk pengelompokan dan filter di Inventaris.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNameModal({ kind: 'category', value: '' })}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-silver px-3.5 py-2 text-xs font-semibold text-void transition hover:bg-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Kategori
            </button>
          </div>

          {categories.length === 0 ? (
            <EmptyState
              icon={<Layers className="h-5 w-5" />}
              title="Belum ada kategori"
              description="Tambahkan kategori seperti Hoodie, Tee, Denim, atau Accessories."
            />
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between rounded-xl border border-border-subtle bg-void px-4 py-3"
                >
                  <span className="truncate text-sm font-medium text-white">{cat.name}</span>
                  <div className="ml-2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setNameModal({ kind: 'category', id: cat.id, value: cat.name })}
                      className="cursor-pointer rounded-lg p-1.5 text-silver-muted transition hover:bg-abyss hover:text-white"
                      aria-label={`Edit ${cat.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: 'Hapus Kategori',
                          message: `Yakin ingin menghapus kategori "${cat.name}"? Barang yang sudah memakainya tidak akan ikut terhapus.`,
                          action: () => onDeleteCategory(cat.id),
                        })
                      }
                      className="cursor-pointer rounded-lg p-1.5 text-silver-muted transition hover:bg-abyss hover:text-status-danger"
                      aria-label={`Hapus ${cat.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2. MEREK / BRAND */}
      {subTab === 'brands' && (
        <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Master Merek / Brand</h3>
              <p className="text-xs text-silver-muted">
                Dipakai untuk pencatatan stok dan filter Merek di halaman Inventaris.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNameModal({ kind: 'brand', value: '' })}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-silver px-3.5 py-2 text-xs font-semibold text-void transition hover:bg-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Merek
            </button>
          </div>

          {brands.length === 0 ? (
            <EmptyState
              icon={<Tag className="h-5 w-5" />}
              title="Belum ada merek"
              description="Tambahkan brand utama dan brand lain yang sering kamu jual."
            />
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {brands.map((brand) => (
                <div
                  key={brand.id}
                  className="flex items-center justify-between rounded-xl border border-border-subtle bg-void px-4 py-3"
                >
                  <span className="truncate text-sm font-medium text-white">{brand.name}</span>
                  <div className="ml-2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setNameModal({ kind: 'brand', id: brand.id, value: brand.name })}
                      className="cursor-pointer rounded-lg p-1.5 text-silver-muted transition hover:bg-abyss hover:text-white"
                      aria-label={`Edit ${brand.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: 'Hapus Merek',
                          message: `Yakin ingin menghapus merek "${brand.name}"?`,
                          action: () => onDeleteBrand(brand.id),
                        })
                      }
                      className="cursor-pointer rounded-lg p-1.5 text-silver-muted transition hover:bg-abyss hover:text-status-danger"
                      aria-label={`Hapus ${brand.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. FEE SHOPEE */}
      {subTab === 'shopee' && (
        <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Preset Biaya Admin Shopee</h3>
              <p className="text-xs text-silver-muted">
                Preset aktif dipakai kalkulator Shopee Anti-Tergerus saat input barang baru.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setFeeModal({
                  label: '',
                  percent_fee: 12,
                  fixed_fee: 1250,
                  rounding_step: 1000,
                  is_active: shopeeFees.length === 0,
                })
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-silver px-3.5 py-2 text-xs font-semibold text-void transition hover:bg-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Preset Fee
            </button>
          </div>

          {shopeeFees.length === 0 ? (
            <EmptyState
              icon={<Percent className="h-5 w-5" />}
              title="Belum ada preset biaya Shopee"
              description="Tambahkan persen admin kategori + Gratis Ongkir Xtra + biaya tetap proses pesanan."
            />
          ) : (
            <div className="space-y-3">
              {shopeeFees.map((fee) => {
                const sample = calculateShopeeAntiTergerus(700000, 150000, {
                  percentFee: fee.percent_fee,
                  fixedFee: fee.fixed_fee,
                  roundingStep: fee.rounding_step,
                });
                return (
                  <div
                    key={fee.id}
                    className={cn(
                      'rounded-xl border bg-void p-4',
                      fee.is_active ? 'border-status-ok/40' : 'border-border-subtle'
                    )}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-white">{fee.label}</p>
                          {fee.is_active && (
                            <span className="rounded-full border border-status-ok/35 bg-status-ok/10 px-2 py-0.5 text-[10px] font-semibold text-status-ok">
                              Aktif Default
                            </span>
                          )}
                        </div>
                        <p className="tabular-money mt-1 text-xs text-silver-muted">
                          Admin: <span className="text-silver">{fee.percent_fee}%</span> + Biaya
                          Tetap: <span className="text-silver">{formatRupiah(fee.fixed_fee)}</span>{' '}
                          • Pembulatan: <span className="text-silver">{formatRupiah(fee.rounding_step)}</span>
                        </p>
                        <p className="tabular-money mt-1 text-[11px] text-silver-muted/80">
                          Simulasi (HPP 700rb, Target Laba 150rb): Tayang{' '}
                          <span className="text-white">{formatRupiah(sample.recommendedBeforePrice)}</span>{' '}
                          → Cair <span className="text-status-ok">{formatRupiah(sample.estimatedAfterPayout)}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {!fee.is_active && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                () => onSetActiveShopeeFee(fee.id),
                                'Preset aktif diubah'
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border-subtle bg-abyss px-2.5 py-1.5 text-xs font-medium text-silver transition hover:bg-teal-card"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Pakai
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setFeeModal({
                              id: fee.id,
                              label: fee.label,
                              percent_fee: fee.percent_fee,
                              fixed_fee: fee.fixed_fee,
                              rounding_step: fee.rounding_step,
                              is_active: fee.is_active,
                            })
                          }
                          className="cursor-pointer rounded-lg p-1.5 text-silver-muted transition hover:bg-abyss hover:text-white"
                          aria-label={`Edit ${fee.label}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: 'Hapus Preset Fee Shopee',
                              message: `Hapus preset "${fee.label}"?`,
                              action: () => onDeleteShopeeFee(fee.id),
                            })
                          }
                          className="cursor-pointer rounded-lg p-1.5 text-silver-muted transition hover:bg-abyss hover:text-status-danger"
                          aria-label={`Hapus ${fee.label}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 4. KANTONG ALOKASI LABA (TOTAL WAJIB 100%) */}
      {subTab === 'buckets' && (
        <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Kantong Alokasi Laba Bersih</h3>
              <p className="text-xs text-silver-muted">
                Otomatis memecah laba bersih setiap barang yang statusnya berubah menjadi Laku (Sold).
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setBucketModal({
                  name: '',
                  code: 'custom',
                  target_amount: '',
                })
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-silver px-3.5 py-2 text-xs font-semibold text-void transition hover:bg-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Kantong
            </button>
          </div>

          {buckets.length === 0 ? (
            <EmptyState
              icon={<PieChart className="h-5 w-5" />}
              title="Belum ada kantong alokasi"
              description="Tambahkan Dana Darurat, Dana Persiapan Nikah, dan Dana Putaran Modal."
            />
          ) : (
            <div className="space-y-3">
              {buckets.map((bucket) => (
                <div
                  key={bucket.id}
                  className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-void p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-white">{bucket.name}</p>
                      <span className="rounded-md border border-border-subtle bg-abyss px-2 py-0.5 font-mono text-[10px] text-silver-muted uppercase">
                        {bucket.code}
                      </span>
                    </div>
                    <p className="tabular-money mt-1 text-xs text-silver-muted">
                      Target:{' '}
                      {bucket.target_amount !== null
                        ? formatRupiah(bucket.target_amount)
                        : 'Tanpa target nominal'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="100"
                        value={pctDraft[bucket.id] ?? 0}
                        onChange={(e) =>
                          setPctDraft((prev) => ({
                            ...prev,
                            [bucket.id]: Number(e.target.value) || 0,
                          }))
                        }
                        className="tabular-money w-20 rounded-lg border border-border-subtle bg-abyss px-2.5 py-1.5 text-right text-sm text-white outline-none focus:border-silver/50"
                      />
                      <span className="text-xs text-silver-muted">%</span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setBucketModal({
                          id: bucket.id,
                          name: bucket.name,
                          code: bucket.code,
                          target_amount:
                            bucket.target_amount === null ? '' : String(bucket.target_amount),
                        })
                      }
                      className="cursor-pointer rounded-lg p-1.5 text-silver-muted transition hover:bg-abyss hover:text-white"
                      aria-label={`Edit ${bucket.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: 'Hapus Kantong Dana',
                          message: `Hapus kantong "${bucket.name}"? Setelah dihapus, pastikan total persentase kantong lainnya kembali disesuaikan ke 100%.`,
                          action: () => onDeleteBucket(bucket.id),
                        })
                      }
                      className="cursor-pointer rounded-lg p-1.5 text-silver-muted transition hover:bg-abyss hover:text-status-danger"
                      aria-label={`Hapus ${bucket.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}

              {/* Bar validasi total 100% + Simpan Batch */}
              <div className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-abyss p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-xs">
                  {!pctIsValid && <TriangleAlert className="h-4 w-4 text-status-warn" />}
                  <span className="text-silver-muted">Total Persentase:</span>
                  <span
                    className={cn(
                      'tabular-money font-semibold',
                      pctIsValid ? 'text-status-ok' : 'text-status-warn'
                    )}
                  >
                    {draftTotalPct}%
                  </span>
                  {!pctIsValid && (
                    <span className="text-status-warn">
                      (
                      {draftTotalPct < 100
                        ? `kurang ${(100 - draftTotalPct).toFixed(2)}%`
                        : `lebih ${(draftTotalPct - 100).toFixed(2)}%`}
                      )
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!pctIsValid || busy}
                  onClick={() =>
                    void runAction(
                      () => onSaveBucketPercentages(pctDraft),
                      'Persentase alokasi laba disimpan'
                    )
                  }
                  className="cursor-pointer rounded-xl bg-silver px-4 py-2 text-xs font-semibold text-void transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Simpan Pembagian (%)
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 5. MODAL AWAL & KAS PUTARAN */}
      {subTab === 'capital' && (
        <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
          <div className="mb-5">
            <h3 className="text-sm font-semibold text-white">Modal Pokok &amp; Kas Putaran</h3>
            <p className="text-xs text-silver-muted">
              Pisahkan utang/modal pinjaman awal dari kas putaran aktif agar selisih rekening bank selalu terlihat jelas.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(
                () =>
                  onUpdateCapitalAccount({
                    borrowed_principal_initial: capInitial,
                    borrowed_principal_active: capActive,
                    rotating_cash_balance: capRotating,
                    bank_reported_balance: capBank,
                  }),
                'Pengaturan modal diperbarui'
              );
            }}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-xs text-silver-muted">
                Modal Pokok / Pinjaman Awal (Rp)
                <input
                  type="number"
                  min="0"
                  value={capInitial}
                  onChange={(e) => setCapInitial(Number(e.target.value) || 0)}
                  className="tabular-money mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white outline-none focus:border-silver/50"
                />
                <span className="mt-1 block text-[11px] text-silver-muted/70">
                  Tidak ikut membengkak saat barang terjual (info pokok pinjaman).
                </span>
              </label>

              <label className="text-xs text-silver-muted">
                Posisi Modal Pokok Aktif Saat Ini (Rp)
                <input
                  type="number"
                  min="0"
                  value={capActive}
                  onChange={(e) => setCapActive(Number(e.target.value) || 0)}
                  className="tabular-money mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white outline-none focus:border-silver/50"
                />
                <span className="mt-1 block text-[11px] text-silver-muted/70">
                  Contoh posisi awal sekarang (~Rp 2.000.000).
                </span>
              </label>

              <label className="text-xs text-silver-muted">
                Saldo Kas Putaran Modal (Catatan Apk)
                <input
                  type="number"
                  value={capRotating}
                  onChange={(e) => setCapRotating(Number(e.target.value) || 0)}
                  className="tabular-money mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white outline-none focus:border-silver/50"
                />
              </label>

              <label className="text-xs text-silver-muted">
                Saldo Aktual di Rekening Bank (Rp)
                <input
                  type="number"
                  value={capBank}
                  onChange={(e) => setCapBank(Number(e.target.value) || 0)}
                  className="tabular-money mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white outline-none focus:border-silver/50"
                />
              </label>
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-void p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs">
                <p className="text-silver-muted">Selisih Bank vs Kas Putaran:</p>
                <p
                  className={cn(
                    'tabular-money mt-0.5 text-sm font-semibold',
                    bankDiffPreview === 0
                      ? 'text-status-ok'
                      : bankDiffPreview > 0
                        ? 'text-silver'
                        : 'text-status-danger'
                  )}
                >
                  {bankDiffPreview === 0
                    ? 'KLOP (Rp 0)'
                    : `${bankDiffPreview > 0 ? '+' : ''}${formatRupiah(bankDiffPreview)}`}
                </p>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="cursor-pointer rounded-xl bg-silver px-4 py-2 text-xs font-semibold text-void transition hover:bg-white disabled:opacity-50"
              >
                Simpan Pengaturan Modal
              </button>
            </div>
          </form>
        </section>
      )}

      {/* 6. PARTNER TITIPAN (TWO-WAY SYNC) & PROFIL */}
      {subTab === 'partners' && (
        <div className="space-y-5">
          {/* Edit Profil Akun Sendiri */}
          <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
            <h3 className="text-sm font-semibold text-white">Profil Akun</h3>
            <p className="text-xs text-silver-muted">
              Nama ini akan tampil di sisi teman saat barang titipan tersinkronisasi.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!profileName.trim()) return;
                void runAction(
                  () => onUpdateDisplayName(profileName, profileHandle),
                  'Profil disimpan'
                );
              }}
              className="mt-4 grid gap-3 sm:grid-cols-3"
            >
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="Nama tampilan"
                className="rounded-xl border border-border-subtle bg-void px-3.5 py-2 text-sm text-white outline-none focus:border-silver/50"
                required
              />
              <input
                type="text"
                value={profileHandle}
                onChange={(e) => setProfileHandle(e.target.value)}
                placeholder="@handle (opsional)"
                className="rounded-xl border border-border-subtle bg-void px-3.5 py-2 text-sm text-white outline-none focus:border-silver/50"
              />
              <button
                type="submit"
                disabled={busy}
                className="cursor-pointer rounded-xl border border-silver/25 bg-teal-card px-4 py-2 text-xs font-semibold text-white transition hover:bg-silver hover:text-void disabled:opacity-50"
              >
                Simpan Profil
              </button>
            </form>
          </section>

          {/* Buat Kode Undangan / Gabung Kode */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
              <h3 className="text-sm font-semibold text-white">Buat Kode Undangan Partner</h3>
              <p className="mt-1 text-xs text-silver-muted">
                Bagikan kode ini ke teman titipan agar barang &amp; status laku tersinkronisasi dua arah.
              </p>

              <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-xs text-silver">
                <input
                  type="checkbox"
                  checked={allowPartnerEdit}
                  onChange={(e) => setAllowPartnerEdit(e.target.checked)}
                  className="h-4 w-4 rounded border-border-subtle bg-void accent-emerald-400"
                />
                Izinkan partner ikut mengedit harga jual barang titipan
              </label>

              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(async () => {
                    const created = await onCreateInvite(allowPartnerEdit);
                    await navigator.clipboard?.writeText(created.invite_code).catch(() => {});
                  }, 'Kode undangan dibuat & disalin')
                }
                className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-silver px-4 py-2 text-xs font-semibold text-void transition hover:bg-white disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat Kode Baru
              </button>
            </section>

            <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
              <h3 className="text-sm font-semibold text-white">Gabung dengan Kode Undangan</h3>
              <p className="mt-1 text-xs text-silver-muted">
                Masukkan kode undangan dari teman (contoh: <span className="font-mono text-silver">SYN-A1B2C3</span>).
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!joinCode.trim()) return;
                  void runAction(
                    async () => {
                      await onJoinByCode(joinCode);
                      setJoinCode('');
                    },
                    'Berhasil terhubung dengan partner',
                    'Sinkronisasi dua arah dan notifikasi real-time aktif.'
                  );
                }}
                className="mt-4 flex gap-2"
              >
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="SYN-XXXXXX"
                  className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-void px-3.5 py-2 font-mono text-sm uppercase text-white outline-none focus:border-silver/50"
                />
                <button
                  type="submit"
                  disabled={busy || !joinCode.trim()}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-status-ok/35 bg-status-ok/15 px-4 py-2 text-xs font-semibold text-status-ok transition hover:bg-status-ok/25 disabled:opacity-40"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Tautkan
                </button>
              </form>
            </section>
          </div>

          {/* Daftar Koneksi / Pending */}
          <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">Daftar Partner &amp; Kode</h3>
            {partnerships.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" />}
                title="Belum ada partner terhubung"
                description="Buat kode undangan di atas atau masukkan kode dari teman titipan kamu."
              />
            ) : (
              <div className="space-y-3">
                {partnerships.map((p) => {
                  const isRequester = p.requester_id === userId;
                  return (
                    <div
                      key={p.id}
                      className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-void p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-silver">
                            {p.invite_code}
                          </span>
                          <span
                            className={cn(
                              'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase',
                              p.status === 'active' &&
                                'border-status-ok/35 bg-status-ok/10 text-status-ok',
                              p.status === 'pending' &&
                                'border-status-warn/35 bg-status-warn/10 text-status-warn',
                              p.status === 'revoked' &&
                                'border-status-danger/35 bg-status-danger/10 text-status-danger'
                            )}
                          >
                            {p.status}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-silver-muted">
                          {p.status === 'active'
                            ? `Terhubung dengan: ${p.partner_profile?.display_name ?? 'Partner'}`
                            : 'Menunggu teman memasukkan kode undangan'}
                          {' • '}
                          {formatDateId(p.created_at)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {p.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(p.invite_code);
                              onNotify('info', 'Kode disalin', p.invite_code);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border-subtle bg-abyss px-2.5 py-1.5 text-xs text-silver hover:bg-teal-card"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Salin
                          </button>
                        )}
                        {p.status === 'active' && isRequester && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                () => onTogglePartnerEditPrice(p.id, !p.allow_partner_edit_price),
                                'Izin edit harga diperbarui'
                              )
                            }
                            className="cursor-pointer rounded-lg border border-border-subtle bg-abyss px-2.5 py-1.5 text-[11px] text-silver hover:bg-teal-card"
                          >
                            Edit Harga Partner: {p.allow_partner_edit_price ? 'YA' : 'TIDAK'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: p.status === 'active' ? 'Putuskan Partner' : 'Hapus Kode',
                              message:
                                p.status === 'active'
                                  ? 'Putuskan sinkronisasi dua arah dengan partner ini? Barang yang sudah tersimpan tidak ikut terhapus.'
                                  : `Hapus kode undangan ${p.invite_code}?`,
                              confirmLabel: p.status === 'active' ? 'Putuskan' : 'Hapus',
                              action: () => onDeletePartnership(p.id),
                            })
                          }
                          className="cursor-pointer rounded-lg p-1.5 text-silver-muted transition hover:bg-abyss hover:text-status-danger"
                          aria-label="Hapus koneksi partner"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* MODAL: KATEGORI / BRAND */}
      <ModalShell
        open={Boolean(nameModal)}
        title={
          nameModal?.kind === 'category'
            ? nameModal.id
              ? 'Edit Kategori'
              : 'Tambah Kategori'
            : nameModal?.id
              ? 'Edit Merek / Brand'
              : 'Tambah Merek / Brand'
        }
        onClose={() => setNameModal(null)}
      >
        {nameModal && (
          <form onSubmit={handleNameSubmit} className="space-y-4">
            <label className="block text-xs text-silver-muted">
              {nameModal.kind === 'category' ? 'Nama Kategori' : 'Nama Merek / Brand'}
              <input
                type="text"
                autoFocus
                value={nameModal.value}
                onChange={(e) => setNameModal({ ...nameModal, value: e.target.value })}
                placeholder={nameModal.kind === 'category' ? 'cth. Cargo Pants' : 'cth. Carhartt WIP'}
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white outline-none focus:border-silver/50"
                required
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNameModal(null)}
                className="cursor-pointer rounded-lg border border-border-subtle bg-void px-4 py-2 text-xs text-silver"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="cursor-pointer rounded-lg bg-silver px-4 py-2 text-xs font-semibold text-void hover:bg-white"
              >
                Simpan
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      {/* MODAL: SHOPEE FEE PRESET */}
      <ModalShell
        open={Boolean(feeModal)}
        title={feeModal?.id ? 'Edit Preset Fee Shopee' : 'Tambah Preset Fee Shopee'}
        subtitle="Rumus anti-tergerus membagi target cair dengan (1 - persen admin)."
        onClose={() => setFeeModal(null)}
      >
        {feeModal && (
          <form onSubmit={handleFeeSubmit} className="space-y-4">
            <label className="block text-xs text-silver-muted">
              Label Preset
              <input
                type="text"
                autoFocus
                value={feeModal.label}
                onChange={(e) => setFeeModal({ ...feeModal, label: e.target.value })}
                placeholder="cth. Shopee Star + Gratis Ongkir Xtra"
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2 text-sm text-white outline-none focus:border-silver/50"
                required
              />
            </label>
            <div className="grid grid-cols-3 gap-3">
              <label className="text-xs text-silver-muted">
                Admin (%)
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="94"
                  value={feeModal.percent_fee}
                  onChange={(e) =>
                    setFeeModal({ ...feeModal, percent_fee: Number(e.target.value) || 0 })
                  }
                  className="tabular-money mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3 py-2 text-sm text-white outline-none focus:border-silver/50"
                  required
                />
              </label>
              <label className="text-xs text-silver-muted">
                Tetap (Rp)
                <input
                  type="number"
                  min="0"
                  value={feeModal.fixed_fee}
                  onChange={(e) =>
                    setFeeModal({ ...feeModal, fixed_fee: Number(e.target.value) || 0 })
                  }
                  className="tabular-money mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3 py-2 text-sm text-white outline-none focus:border-silver/50"
                  required
                />
              </label>
              <label className="text-xs text-silver-muted">
                Pembulatan
                <input
                  type="number"
                  min="1"
                  step="100"
                  value={feeModal.rounding_step}
                  onChange={(e) =>
                    setFeeModal({ ...feeModal, rounding_step: Number(e.target.value) || 1000 })
                  }
                  className="tabular-money mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3 py-2 text-sm text-white outline-none focus:border-silver/50"
                  required
                />
              </label>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-silver">
              <input
                type="checkbox"
                checked={feeModal.is_active}
                onChange={(e) => setFeeModal({ ...feeModal, is_active: e.target.checked })}
                className="h-4 w-4 accent-emerald-400"
              />
              Jadikan preset aktif default
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFeeModal(null)}
                className="cursor-pointer rounded-lg border border-border-subtle bg-void px-4 py-2 text-xs text-silver"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="cursor-pointer rounded-lg bg-silver px-4 py-2 text-xs font-semibold text-void hover:bg-white"
              >
                Simpan Preset
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      {/* MODAL: KANTONG ALOKASI LABA */}
      <ModalShell
        open={Boolean(bucketModal)}
        title={bucketModal?.id ? 'Edit Kantong Alokasi' : 'Tambah Kantong Alokasi'}
        onClose={() => setBucketModal(null)}
      >
        {bucketModal && (
          <form onSubmit={handleBucketSubmit} className="space-y-4">
            <label className="block text-xs text-silver-muted">
              Nama Kantong
              <input
                type="text"
                autoFocus
                value={bucketModal.name}
                onChange={(e) => setBucketModal({ ...bucketModal, name: e.target.value })}
                placeholder="cth. Dana Darurat / Dana Iklan"
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2 text-sm text-white outline-none focus:border-silver/50"
                required
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-silver-muted">
                Tipe Kantong
                <select
                  value={bucketModal.code}
                  onChange={(e) =>
                    setBucketModal({
                      ...bucketModal,
                      code: e.target.value as ProfitBucketRow['code'],
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3 py-2 text-sm text-white outline-none focus:border-silver/50"
                >
                  <option value="emergency">emergency (Darurat)</option>
                  <option value="wedding">wedding (Nikah)</option>
                  <option value="capital">capital (Putaran Modal)</option>
                  <option value="custom">custom (Tambahan)</option>
                </select>
              </label>
              <label className="text-xs text-silver-muted">
                Target Nominal (Opsional)
                <input
                  type="number"
                  min="0"
                  value={bucketModal.target_amount}
                  onChange={(e) => setBucketModal({ ...bucketModal, target_amount: e.target.value })}
                  placeholder="cth. 50000000"
                  className="tabular-money mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3 py-2 text-sm text-white outline-none focus:border-silver/50"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBucketModal(null)}
                className="cursor-pointer rounded-lg border border-border-subtle bg-void px-4 py-2 text-xs text-silver"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="cursor-pointer rounded-lg bg-silver px-4 py-2 text-xs font-semibold text-void hover:bg-white"
              >
                Simpan Kantong
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      {/* CONFIRM DELETE MODAL */}
      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        message={confirmState?.message ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          if (!confirmState) return;
          const target = confirmState;
          void runAction(async () => {
            await target.action();
            setConfirmState(null);
          }, 'Berhasil diperbarui');
        }}
      />
    </div>
  );
}