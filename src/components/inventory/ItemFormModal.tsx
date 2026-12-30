import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Calculator, Info, TriangleAlert } from 'lucide-react';
import { ModalShell } from '../ui/Feedback';
import { calculateShopeeAntiTergerus } from '../../lib/financeEngine';
import { cn, formatRupiah } from '../../lib/utils';
import type { SaveInventoryItemInput } from '../../hooks/useInventory';
import type {
  BrandRow,
  CategoryRow,
  InventoryItemRow,
  PaymentChannel,
  ShopeeFeeConfigRow,
} from '../../types/app';

export interface ItemFormPrefill {
  channel: PaymentChannel;
  hpp: number;
  targetNetProfit: number;
  presetId: string;
}

function parseDigits(raw: string): number {
  const cleaned = raw.replace(/[^0-9]/g, '');
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export function ItemFormModal({
  open,
  editingItem,
  prefill,
  brands,
  categories,
  shopeeFees,
  activeShopeeFee,
  onClose,
  onSave,
}: {
  open: boolean;
  editingItem: InventoryItemRow | null;
  prefill?: ItemFormPrefill | null;
  brands: BrandRow[];
  categories: CategoryRow[];
  shopeeFees: ShopeeFeeConfigRow[];
  activeShopeeFee: ShopeeFeeConfigRow | null;
  onClose: () => void;
  onSave: (
    input: SaveInventoryItemInput,
    editingId: string | null,
    expectedUpdatedAt?: string
  ) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [brandId, setBrandId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [size, setSize] = useState('');
  const [conditionNote, setConditionNote] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [channel, setChannel] = useState<PaymentChannel>('shopee');
  const [presetId, setPresetId] = useState('');
  const [hppText, setHppText] = useState('');
  const [profitText, setProfitText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);

    if (editingItem) {
      setName(editingItem.name);
      setSku(editingItem.sku ?? '');
      setBrandId(editingItem.brand_id ?? '');
      setCategoryId(editingItem.category_id ?? '');
      setSize(editingItem.size ?? '');
      setConditionNote(editingItem.condition_note ?? '');
      setPhotoUrl(editingItem.photo_url ?? '');
      setChannel(editingItem.channel);
      setHppText(editingItem.hpp > 0 ? String(editingItem.hpp) : '');
      setProfitText(
        editingItem.target_net_profit > 0 ? String(editingItem.target_net_profit) : ''
      );

      const matchedPreset = shopeeFees.find(
        (f) =>
          f.percent_fee === editingItem.shopee_fee_percent &&
          f.fixed_fee === editingItem.shopee_fee_fixed
      );
      setPresetId(matchedPreset?.id ?? activeShopeeFee?.id ?? shopeeFees[0]?.id ?? '');
      return;
    }

    setName('');
    setSku('');
    setBrandId('');
    setCategoryId('');
    setSize('');
    setConditionNote('');
    setPhotoUrl('');
    setChannel(prefill?.channel ?? 'shopee');
    setHppText(prefill && prefill.hpp > 0 ? String(prefill.hpp) : '');
    setProfitText(
      prefill && prefill.targetNetProfit > 0 ? String(prefill.targetNetProfit) : ''
    );
    setPresetId(prefill?.presetId || activeShopeeFee?.id || shopeeFees[0]?.id || '');
  }, [open, editingItem, prefill, shopeeFees, activeShopeeFee]);

  const selectedPreset = useMemo(
    () => shopeeFees.find((f) => f.id === presetId) ?? activeShopeeFee ?? null,
    [shopeeFees, presetId, activeShopeeFee]
  );

  const hpp = parseDigits(hppText);
  const targetProfit = parseDigits(profitText);

  const pricing = useMemo(() => {
    if (channel === 'shopee') {
      const percentFee = selectedPreset?.percent_fee ?? 0;
      const fixedFee = selectedPreset?.fixed_fee ?? 0;
      const roundingStep = selectedPreset?.rounding_step ?? 1000;
      const calc = calculateShopeeAntiTergerus(hpp, targetProfit, {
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

    const directPrice = hpp + targetProfit;
    return {
      sellingPrice: directPrice,
      shopeeFeePercent: 0,
      shopeeFeeFixed: 0,
      estimatedShopeeFee: 0,
      estimatedPayoutAfter: directPrice,
      preservedNetProfit: targetProfit,
    };
  }, [channel, hpp, targetProfit, selectedPreset]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Nama barang wajib diisi.');
      return;
    }
    if (pricing.sellingPrice <= 0) {
      setErrorMsg('Masukkan HPP atau Target Laba Bersih agar harga jual lebih dari Rp 0.');
      return;
    }

    const brandRow = brands.find((b) => b.id === brandId) ?? null;
    const categoryRow = categories.find((c) => c.id === categoryId) ?? null;

    setSubmitting(true);
    try {
      await onSave(
        {
          name: trimmedName,
          sku: sku.trim() || null,
          brand_id: brandRow?.id ?? null,
          brand_label: brandRow?.name ?? editingItem?.brand_label ?? null,
          category_id: categoryRow?.id ?? null,
          category_label: categoryRow?.name ?? editingItem?.category_label ?? null,
          size: size.trim() || null,
          condition_note: conditionNote.trim() || null,
          photo_url: photoUrl.trim() || null,
          channel,
          hpp,
          target_net_profit: targetProfit,
          selling_price: pricing.sellingPrice,
          shopee_fee_percent: pricing.shopeeFeePercent,
          shopee_fee_fixed: pricing.shopeeFeeFixed,
          estimated_shopee_fee: pricing.estimatedShopeeFee,
          estimated_payout_after: pricing.estimatedPayoutAfter,
        },
        editingItem?.id ?? null,
        editingItem?.updated_at
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan barang.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      open={open}
      title={editingItem ? 'Edit Barang Inventaris' : 'Tambah Barang Baru'}
      subtitle="Harga jual dihitung otomatis dari HPP + Target Laba Bersih (tanpa input harga manual)."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-status-danger/35 bg-status-danger/10 px-3.5 py-2.5 text-xs text-status-danger">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs text-silver-muted">Nama Barang *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Jaket Vintage Nike Windbreaker"
              className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-silver-muted">SKU (opsional)</label>
            <input
              type="text"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="SYN-001"
              className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-silver-muted">Merek / Brand</label>
            <select
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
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
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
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
              value={size}
              onChange={(e) => setSize(e.target.value)}
              placeholder="L / 42 / Fit XL"
              className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-silver-muted">Catatan Kondisi</label>
            <input
              type="text"
              value={conditionNote}
              onChange={(e) => setConditionNote(e.target.value)}
              placeholder="9/10 mulus, minus tipis..."
              className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs text-silver-muted">URL Foto (opsional)</label>
          <input
            type="url"
            value={photoUrl}
            onChange={(e) => setPhotoUrl(e.target.value)}
            placeholder="https://..."
            className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
          />
        </div>

        {/* Channel Selector */}
        <div>
          <label className="mb-1.5 block text-xs text-silver-muted">Channel Penjualan</label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'shopee', label: 'Shopee' },
                { id: 'transfer', label: 'Transfer' },
                { id: 'cod', label: 'COD' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setChannel(opt.id)}
                className={cn(
                  'cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition',
                  channel === opt.id
                    ? 'border-silver/60 bg-teal-card text-white'
                    : 'border-border-subtle bg-void text-silver-muted hover:text-white'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {channel === 'shopee' && (
          <div>
            <label className="mb-1 block text-xs text-silver-muted">Preset Fee Shopee</label>
            {shopeeFees.length > 0 ? (
              <select
                value={presetId}
                onChange={(e) => setPresetId(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white focus:border-silver/50 focus:outline-none"
              >
                {shopeeFees.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label} ({f.percent_fee}% + {formatRupiah(f.fixed_fee)})
                    {f.is_active ? ' — Aktif' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex items-start gap-2 rounded-xl border border-status-warn/35 bg-status-warn/10 px-3 py-2 text-[11px] text-status-warn">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Belum ada preset Fee Shopee. Perhitungan sementara memakai 0% + Rp 0 — atur dulu di
                  Master &amp; Pengaturan → Fee Shopee.
                </span>
              </div>
            )}
          </div>
        )}

        {/* HPP & Target Laba Bersih */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-silver-muted">HPP / Harga Modal (Rp) *</label>
            <input
              type="text"
              inputMode="numeric"
              value={hppText}
              onChange={(e) => setHppText(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="150000"
              className="tabular-money w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-silver-muted">
              Target Laba Bersih (Rp) *
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={profitText}
              onChange={(e) => setProfitText(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="100000"
              className="tabular-money w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
            />
          </div>
        </div>

        {/* Live Kalkulator Preview */}
        <div className="rounded-2xl border border-silver/20 bg-void p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-silver">
            <Calculator className="h-4 w-4" />
            <span>
              {channel === 'shopee'
                ? 'Kalkulator Shopee Anti-Tergerus (Otomatis)'
                : `Harga Jual ${channel === 'cod' ? 'COD' : 'Transfer'} (Tanpa Potongan)`}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-border-subtle bg-abyss p-3">
              <p className="text-[11px] text-silver-muted">
                {channel === 'shopee' ? 'Harga Tayang (Before)' : 'Harga Jual'}
              </p>
              <p className="tabular-money mt-1 text-base font-bold text-white">
                {formatRupiah(pricing.sellingPrice)}
              </p>
            </div>
            <div className="rounded-xl border border-border-subtle bg-abyss p-3">
              <p className="text-[11px] text-silver-muted">
                {channel === 'shopee' ? 'Estimasi Cair (After)' : 'Diterima Bersih'}
              </p>
              <p className="tabular-money mt-1 text-base font-bold text-silver">
                {formatRupiah(pricing.estimatedPayoutAfter)}
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-[11px]">
            <span className="tabular-money text-silver-muted">
              Potongan:{' '}
              <span className={pricing.estimatedShopeeFee > 0 ? 'text-status-warn' : 'text-silver'}>
                {pricing.estimatedShopeeFee > 0
                  ? `-${formatRupiah(pricing.estimatedShopeeFee)} (${pricing.shopeeFeePercent}% + ${formatRupiah(pricing.shopeeFeeFixed)})`
                  : 'Rp 0'}
              </span>
            </span>
            <span className="tabular-money font-semibold text-status-ok">
              Laba Utuh: {formatRupiah(pricing.preservedNetProfit)}
            </span>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="cursor-pointer rounded-xl border border-border-subtle bg-void px-4 py-2 text-xs font-medium text-silver transition hover:bg-teal-card disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="cursor-pointer rounded-xl bg-silver px-4 py-2 text-xs font-semibold text-void transition hover:bg-white disabled:opacity-50"
          >
            {submitting ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : 'Simpan Barang'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}