import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, Info, TriangleAlert } from 'lucide-react';
import { ModalShell } from '../ui/Feedback';
import { addDaysIso, cn, formatDateId, formatRupiah } from '../../lib/utils';
import type { InventoryItemRow } from '../../types/app';

const QUICK_DAYS = [1, 2, 3, 5, 7] as const;

export function DpOrderModal({
  open,
  item,
  onClose,
  onSubmit,
}: {
  open: boolean;
  item: InventoryItemRow | null;
  onClose: () => void;
  onSubmit: (params: {
    item: InventoryItemRow;
    buyerName: string;
    buyerContact?: string | null;
    notes?: string | null;
    dpPaid: number;
    daysToPay: number;
  }) => Promise<void>;
}) {
  const [buyerName, setBuyerName] = useState('');
  const [buyerContact, setBuyerContact] = useState('');
  const [dpText, setDpText] = useState('');
  const [days, setDays] = useState(7);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setBuyerName('');
    setBuyerContact('');
    setDpText('');
    setDays(7);
    setNotes('');
    setErrorMsg(null);
  }, [open, item]);

  if (!item) return null;

  const dpPaid = Number(dpText.replace(/[^0-9]/g, '') || 0);
  const remaining = Math.max(0, item.selling_price - dpPaid);
  const previewDueIso = addDaysIso(new Date(), days);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    setErrorMsg(null);

    if (!buyerName.trim()) {
      setErrorMsg('Nama pembeli wajib diisi.');
      return;
    }
    if (dpPaid <= 0) {
      setErrorMsg('Nominal DP harus lebih dari Rp 0.');
      return;
    }
    if (dpPaid >= item.selling_price) {
      setErrorMsg('Nominal DP melebihi / sama dengan harga jual. Gunakan tombol Tandai Laku.');
      return;
    }
    if (days < 1 || days > 7) {
      setErrorMsg('Tempo DP maksimal 7 hari.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        item,
        buyerName,
        buyerContact: buyerContact.trim() || null,
        notes: notes.trim() || null,
        dpPaid,
        daysToPay: days,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mencatat DP.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      open={open}
      title="Catat Uang Muka (DP)"
      subtitle="Tempo pelunasan dikunci maksimal 7 hari sejak pencatatan."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-status-danger/35 bg-status-danger/10 px-3.5 py-2.5 text-xs text-status-danger">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="rounded-xl border border-border-subtle bg-void p-3.5 text-xs">
          <p className="font-semibold text-white">{item.name}</p>
          <p className="mt-0.5 text-silver-muted">
            {[item.sku, item.brand_label, item.size ? `Size ${item.size}` : null]
              .filter(Boolean)
              .join(' • ') || 'Stok Mandiri'}
          </p>
          <p className="tabular-money mt-2 text-silver">
            Total Harga (Jual):{' '}
            <strong className="text-white">{formatRupiah(item.selling_price)}</strong>
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-silver-muted">Nama Pembeli *</label>
            <input
              type="text"
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              placeholder="Contoh: Raka Pratama"
              className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-silver-muted">
              Kontak (WA / IG, opsional)
            </label>
            <input
              type="text"
              value={buyerContact}
              onChange={(e) => setBuyerContact(e.target.value)}
              placeholder="08xx / @username"
              className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs text-silver-muted">Nominal DP Dibayar (Rp) *</label>
          <input
            type="text"
            inputMode="numeric"
            value={dpText}
            onChange={(e) => setDpText(e.target.value.replace(/[^0-9]/g, ''))}
            placeholder="50000"
            className="tabular-money w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs text-silver-muted">
            Batas Tempo Pelunasan (1–7 Hari)
          </label>
          <div className="flex flex-wrap gap-2">
            {QUICK_DAYS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={cn(
                  'cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition',
                  days === d
                    ? 'border-silver/60 bg-teal-card text-white'
                    : 'border-border-subtle bg-void text-silver-muted hover:text-white'
                )}
              >
                {d} hari
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={7}
              value={days}
              onChange={(e) => {
                const raw = Number(e.target.value);
                if (!Number.isFinite(raw)) return;
                setDays(Math.min(7, Math.max(1, Math.round(raw))));
              }}
              className="tabular-money w-20 rounded-xl border border-border-subtle bg-void px-3 py-1.5 text-center text-xs text-white focus:border-silver/50 focus:outline-none"
              aria-label="Jumlah hari tempo DP"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs text-silver-muted">Catatan DP (opsional)</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Contoh: Transfer BCA, pelunasan COD Jumat"
            className="w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white placeholder:text-silver-muted/60 focus:border-silver/50 focus:outline-none"
          />
        </div>

        <div className="space-y-2 rounded-xl border border-border-subtle bg-void p-3.5 text-xs">
          <div className="flex justify-between">
            <span className="text-silver-muted">DP Masuk</span>
            <span className="tabular-money font-semibold text-status-ok">
              {formatRupiah(dpPaid)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-silver-muted">Sisa Pelunasan</span>
            <span className="tabular-money font-semibold text-white">
              {formatRupiah(remaining)}
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-border-subtle pt-2">
            <span className="inline-flex items-center gap-1.5 text-silver-muted">
              <Calendar className="h-3.5 w-3.5" /> Jatuh Tempo
            </span>
            <span className="font-semibold text-status-warn">{formatDateId(previewDueIso)}</span>
          </div>
        </div>

        {item.channel === 'shopee' && (
          <div className="flex items-start gap-2 rounded-xl border border-silver/20 bg-void/70 px-3 py-2 text-[11px] text-silver-muted">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-silver" />
            <span>
              Barang ini berchannel Shopee. Sisa pelunasan mengacu ke Harga Tayang (
              {formatRupiah(item.selling_price)}). Saat pelunasan nanti, masukkan nominal cair
              bersih aktual.
            </span>
          </div>
        )}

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
            {submitting ? 'Menyimpan...' : 'Kunci DP'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}