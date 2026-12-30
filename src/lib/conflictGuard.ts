import { requireSupabase } from './supabase';
import type { ConflictGuardResult } from '../types/sync';

export async function updateInventoryItemSafely<T extends { id: string; updated_at: string }>(
  itemId: string,
  expectedUpdatedAt: string,
  patch: Partial<Omit<T, 'id' | 'updated_at'>>
): Promise<ConflictGuardResult<T>> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('inventory_items')
    .update(patch as Record<string, unknown>)
    .eq('id', itemId)
    .eq('updated_at', expectedUpdatedAt)
    .select('*')
    .maybeSingle();

  if (error) {
    return { status: 'error', error: error.message };
  }

  if (data) {
    return { status: 'updated', data: data as T };
  }

  // Tidak ada baris ter-update → kemungkinan updated_at sudah berubah oleh partner atau tab lain
  const { data: latest, error: fetchErr } = await client
    .from('inventory_items')
    .select('*')
    .eq('id', itemId)
    .maybeSingle();

  if (fetchErr) {
    return { status: 'error', error: fetchErr.message };
  }

  return {
    status: 'conflict',
    latest: latest ? (latest as T) : undefined,
    error: 'Data barang baru saja diperbarui oleh partner atau tab lain. Muat ulang data terbaru sebelum menyimpan ulang.',
  };
}

/**
 * Buat notifikasi pengingat jatuh tempo DP 7 hari secara idempotent (via dedup_key jika tersedia).
 * Catatan: menggunakan skema tabel notifications aktif (`recipient_id`, `category`, `related_item_id`).
 */
export async function syncDpDueReminders(
  recipientId: string,
  dpItems: Array<{ id: string; name: string; dp_due_date: string; status: string }>
) {
  const client = requireSupabase();
  const now = Date.now();
  const twoDaysMs = 2 * 24 * 60 * 60 * 1000;

  for (const item of dpItems) {
    if (item.status.toLowerCase() === 'sold') continue;
    const dueMs = new Date(item.dp_due_date).getTime();
    if (Number.isNaN(dueMs)) continue;

    const remainingMs = dueMs - now;
    if (remainingMs > twoDaysMs) continue;

    const isOverdue = remainingMs < 0;
    const dayBucket = new Date(dueMs).toISOString().slice(0, 10);
    const dedupKey = `dp-${item.id}-${isOverdue ? 'overdue' : 'soon'}-${dayBucket}`;

    await client.from('notifications').upsert(
      {
        recipient_id: recipientId,
        category: 'dp_reminder',
        title: isOverdue ? 'DP lewat jatuh tempo' : 'DP segera jatuh tempo',
        message: isOverdue
          ? `Masa DP 7 hari untuk "${item.name}" sudah lewat.`
          : `Masa DP 7 hari untuk "${item.name}" tersisa ≤ 2 hari.`,
        related_item_id: item.id,
        dedup_key: dedupKey,
      },
      { onConflict: 'recipient_id,dedup_key', ignoreDuplicates: true }
    );
  }
}