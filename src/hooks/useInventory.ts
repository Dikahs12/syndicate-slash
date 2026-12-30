import { useCallback, useEffect, useMemo, useState } from 'react';
import { updateInventoryItemSafely } from '../lib/conflictGuard';
import { requireSupabase, supabase } from '../lib/supabase';
import type { DpOrderRow, DpStatus, InventoryItemRow, PaymentChannel, SplitMode } from '../types/app';

export class InventoryConflictError extends Error {
  latestItem: InventoryItemRow | null;

  constructor(message: string, latestItem: InventoryItemRow | null = null) {
    super(message);
    this.name = 'InventoryConflictError';
    this.latestItem = latestItem;
  }
}

export interface SaveInventoryItemInput {
  name: string;
  sku: string | null;
  brand_id: string | null;
  brand_label: string | null;
  category_id: string | null;
  category_label: string | null;
  size: string | null;
  condition_note: string | null;
  photo_url: string | null;
  channel: PaymentChannel;
  hpp: number;
  target_net_profit: number;
  selling_price: number;
  shopee_fee_percent: number;
  shopee_fee_fixed: number;
  estimated_shopee_fee: number;
  estimated_payout_after: number;
}

export interface SaveConsignmentItemInput extends SaveInventoryItemInput {
  partnership_id: string;
  consignment_owner_id: string;
  split_mode: SplitMode;
  split_value: number;
}

export interface UpdateConsignmentItemPatch {
  sku?: string | null;
  name?: string;
  brand_id?: string | null;
  brand_label?: string | null;
  category_id?: string | null;
  category_label?: string | null;
  size?: string | null;
  condition_note?: string | null;
  photo_url?: string | null;
  channel?: PaymentChannel;
  hpp?: number;
  target_net_profit?: number;
  selling_price?: number;
  shopee_fee_percent?: number;
  shopee_fee_fixed?: number;
  estimated_shopee_fee?: number;
  estimated_payout_after?: number;
  consignment_owner_id?: string | null;
  split_mode?: SplitMode;
  split_value?: number;
}

function normalizeItem(row: InventoryItemRow): InventoryItemRow {
  return {
    ...row,
    split_value: Number(row.split_value ?? 0),
    hpp: Number(row.hpp ?? 0),
    target_net_profit: Number(row.target_net_profit ?? 0),
    selling_price: Number(row.selling_price ?? 0),
    shopee_fee_percent: Number(row.shopee_fee_percent ?? 0),
    shopee_fee_fixed: Number(row.shopee_fee_fixed ?? 0),
    estimated_shopee_fee: Number(row.estimated_shopee_fee ?? 0),
    estimated_payout_after: Number(row.estimated_payout_after ?? 0),
    sold_price: row.sold_price === null ? null : Number(row.sold_price),
  };
}

function normalizeDp(row: DpOrderRow): DpOrderRow {
  const totalPrice = Number(row.total_price ?? 0);
  const dpPaid = Number(row.dp_paid ?? 0);
  return {
    ...row,
    total_price: totalPrice,
    dp_paid: dpPaid,
    remaining_balance:
      row.remaining_balance === null || row.remaining_balance === undefined
        ? Math.max(0, totalPrice - dpPaid)
        : Number(row.remaining_balance),
  };
}

function buildDueDateIso(baseDate: Date, days: number): string {
  const safeDays = Math.min(7, Math.max(1, Math.round(days)));
  const due = new Date(baseDate.getTime() + safeDays * 24 * 60 * 60 * 1000);
  // Buffer 5 menit jika memilih 7 hari penuh agar aman dari selisih jam / check constraint
  if (safeDays === 7) {
    due.setMinutes(due.getMinutes() - 5);
  }
  return due.toISOString();
}

export function useInventory(userId: string | null) {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<InventoryItemRow[]>([]);
  const [dpOrders, setDpOrders] = useState<DpOrderRow[]>([]);

  const refresh = useCallback(async () => {
    const client = supabase;
    if (!client || !userId) {
      setItems([]);
      setDpOrders([]);
      return;
    }

    setLoading(true);
    try {
      const [itemsRes, dpRes] = await Promise.all([
        client.from('inventory_items').select('*').order('created_at', { ascending: false }),
        client
          .from('dp_orders')
          .select('*')
          .eq('owner_id', userId)
          .order('due_date', { ascending: true }),
      ]);

      if (!itemsRes.error && itemsRes.data) {
        setItems((itemsRes.data as InventoryItemRow[]).map(normalizeItem));
      }
      if (!dpRes.error && dpRes.data) {
        setDpOrders((dpRes.data as DpOrderRow[]).map(normalizeDp));
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const activeDpByItemId = useMemo(() => {
    const map = new Map<string, DpOrderRow>();
    for (const dp of dpOrders) {
      if (dp.status === 'active' && !map.has(dp.inventory_item_id)) {
        map.set(dp.inventory_item_id, dp);
      }
    }
    return map;
  }, [dpOrders]);

  const createItem = useCallback(
    async (input: SaveInventoryItemInput) => {
      if (!userId) throw new Error('Belum login.');
      const client = requireSupabase();

      const { error } = await client.from('inventory_items').insert({
        owner_id: userId,
        partnership_id: null,
        is_consignment: false,
        consignment_owner_id: null,
        split_mode: 'percent_profit',
        split_value: 0,
        consignment_payout_status: 'not_applicable',
        sku: input.sku,
        name: input.name,
        brand_id: input.brand_id,
        brand_label: input.brand_label,
        category_id: input.category_id,
        category_label: input.category_label,
        size: input.size,
        condition_note: input.condition_note,
        photo_url: input.photo_url,
        channel: input.channel,
        hpp: Math.round(input.hpp),
        target_net_profit: Math.round(input.target_net_profit),
        selling_price: Math.round(input.selling_price),
        shopee_fee_percent: input.shopee_fee_percent,
        shopee_fee_fixed: Math.round(input.shopee_fee_fixed),
        estimated_shopee_fee: Math.round(input.estimated_shopee_fee),
        estimated_payout_after: Math.round(input.estimated_payout_after),
        status: 'ready',
        last_modified_by: userId,
      });

      if (error) throw new Error(error.message);
      await refresh();
    },
    [userId, refresh]
  );

  const applyGuardedUpdate = useCallback(
    async (
      id: string,
      expectedUpdatedAt: string,
      patch: Partial<Omit<InventoryItemRow, 'id' | 'updated_at'>>
    ): Promise<InventoryItemRow> => {
      const result = await updateInventoryItemSafely<InventoryItemRow>(
        id,
        expectedUpdatedAt,
        patch
      );

      if (result.status === 'conflict') {
        const latestNormalized = result.latest ? normalizeItem(result.latest) : null;
        await refresh();
        throw new InventoryConflictError(
          'Data barang baru saja diperbarui oleh partner atau tab lain. Silakan muat ulang data terbaru sebelum menyimpan ulang.',
          latestNormalized
        );
      }

      if (result.status === 'error' || !result.data) {
        throw new Error(result.error ?? 'Gagal memperbarui data barang.');
      }

      return normalizeItem(result.data);
    },
    [refresh]
  );

  const updateItem = useCallback(
    async (id: string, input: SaveInventoryItemInput, expectedUpdatedAt?: string) => {
      if (!userId) throw new Error('Belum login.');
      const payload = {
        sku: input.sku,
        name: input.name,
        brand_id: input.brand_id,
        brand_label: input.brand_label,
        category_id: input.category_id,
        category_label: input.category_label,
        size: input.size,
        condition_note: input.condition_note,
        photo_url: input.photo_url,
        channel: input.channel,
        hpp: Math.round(input.hpp),
        target_net_profit: Math.round(input.target_net_profit),
        selling_price: Math.round(input.selling_price),
        shopee_fee_percent: input.shopee_fee_percent,
        shopee_fee_fixed: Math.round(input.shopee_fee_fixed),
        estimated_shopee_fee: Math.round(input.estimated_shopee_fee),
        estimated_payout_after: Math.round(input.estimated_payout_after),
        last_modified_by: userId,
      };

      if (expectedUpdatedAt) {
        await applyGuardedUpdate(id, expectedUpdatedAt, payload);
        await refresh();
        return;
      }

      const client = requireSupabase();
      const { error } = await client.from('inventory_items').update(payload).eq('id', id);

      if (error) throw new Error(error.message);
      await refresh();
    },
    [userId, applyGuardedUpdate, refresh]
  );

  const deleteItem = useCallback(
    async (id: string) => {
      const client = requireSupabase();
      const { error } = await client.from('inventory_items').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await refresh();
    },
    [refresh]
  );

  const createDpOrder = useCallback(
    async (params: {
      item: InventoryItemRow;
      buyerName: string;
      buyerContact?: string | null;
      notes?: string | null;
      dpPaid: number;
      daysToPay: number;
    }) => {
      if (!userId) throw new Error('Belum login.');
      const { item, buyerName, buyerContact, notes, dpPaid, daysToPay } = params;

      const trimmedBuyer = buyerName.trim();
      if (!trimmedBuyer) throw new Error('Nama pembeli wajib diisi.');
      if (daysToPay < 1 || daysToPay > 7) {
        throw new Error('Tempo DP wajib di antara 1 sampai 7 hari.');
      }

      const totalPrice = Math.round(item.selling_price);
      const safeDp = Math.round(dpPaid);
      if (totalPrice <= 0) throw new Error('Harga jual barang tidak valid.');
      if (safeDp <= 0) throw new Error('Nominal DP harus lebih dari Rp 0.');
      if (safeDp >= totalPrice) {
        throw new Error(
          'Nominal DP harus lebih kecil dari harga jual barang (gunakan Tandai Laku jika langsung lunas).'
        );
      }

      const client = requireSupabase();
      const now = new Date();
      const dpDate = now.toISOString();
      const dueDate = buildDueDateIso(now, daysToPay);

      // remaining_balance tidak dikirim agar aman jika bertipe GENERATED ALWAYS di Postgres
      const { data: insertedDp, error: dpErr } = await client
        .from('dp_orders')
        .insert({
          owner_id: userId,
          inventory_item_id: item.id,
          buyer_name: trimmedBuyer,
          buyer_contact: buyerContact?.trim() || null,
          total_price: totalPrice,
          dp_paid: safeDp,
          dp_date: dpDate,
          due_date: dueDate,
          status: 'active',
          notes: notes?.trim() || null,
        })
        .select('id')
        .single();

      if (dpErr) throw new Error(dpErr.message);

      const { error: itemErr } = await client
        .from('inventory_items')
        .update({
          status: 'dp',
          last_modified_by: userId,
        })
        .eq('id', item.id);

      if (itemErr) {
        // Rollback DP jika update status barang gagal
        if (insertedDp?.id) {
          await client.from('dp_orders').delete().eq('id', insertedDp.id);
        }
        throw new Error(itemErr.message);
      }

      await refresh();
    },
    [userId, refresh]
  );

  const markItemSold = useCallback(
    async (params: {
      item: InventoryItemRow;
      soldPrice: number;
      activeDp?: DpOrderRow | null;
      expectedUpdatedAt?: string;
    }) => {
      if (!userId) throw new Error('Belum login.');
      const safeSoldPrice = Math.round(params.soldPrice);
      if (safeSoldPrice <= 0) throw new Error('Harga terjual / cair aktual harus lebih dari Rp 0.');

      const payload = {
        status: 'sold' as const,
        sold_price: safeSoldPrice,
        sold_at: new Date().toISOString(),
        last_modified_by: userId,
      };

      await applyGuardedUpdate(
        params.item.id,
        params.expectedUpdatedAt ?? params.item.updated_at,
        payload
      );

      if (params.activeDp) {
        const client = requireSupabase();
        const { error: dpErr } = await client
          .from('dp_orders')
          .update({ status: 'paid' })
          .eq('id', params.activeDp.id);

        if (dpErr) {
          await refresh();
          throw new Error(`Barang terjual, tapi gagal update status DP: ${dpErr.message}`);
        }
      }

      await refresh();
    },
    [userId, applyGuardedUpdate, refresh]
  );

  const closeDpOrder = useCallback(
    async (params: {
      dpOrder: DpOrderRow;
      dpStatus: Extract<DpStatus, 'cancelled' | 'expired'>;
      nextItemStatus: 'ready' | 'cancelled';
    }) => {
      if (!userId) throw new Error('Belum login.');
      const client = requireSupabase();

      const { error: dpErr } = await client
        .from('dp_orders')
        .update({ status: params.dpStatus })
        .eq('id', params.dpOrder.id);

      if (dpErr) throw new Error(dpErr.message);

      const { error: itemErr } = await client
        .from('inventory_items')
        .update({
          status: params.nextItemStatus,
          last_modified_by: userId,
        })
        .eq('id', params.dpOrder.inventory_item_id);

      if (itemErr) throw new Error(itemErr.message);
      await refresh();
    },
    [userId, refresh]
  );

  const setItemStatus = useCallback(
    async (itemId: string, status: 'ready' | 'cancelled', expectedUpdatedAt?: string) => {
      if (!userId) throw new Error('Belum login.');

      const payload =
        status === 'ready'
          ? {
              status: 'ready' as const,
              sold_price: null,
              sold_at: null,
              last_modified_by: userId,
            }
          : { status: 'cancelled' as const, last_modified_by: userId };

      if (expectedUpdatedAt) {
        await applyGuardedUpdate(itemId, expectedUpdatedAt, payload);
        await refresh();
        return;
      }

      const client = requireSupabase();
      const { error } = await client.from('inventory_items').update(payload).eq('id', itemId);
      if (error) throw new Error(error.message);
      await refresh();
    },
    [userId, applyGuardedUpdate, refresh]
  );

  const createConsignmentItem = useCallback(
    async (input: SaveConsignmentItemInput) => {
      if (!userId) throw new Error('Belum login.');
      const client = requireSupabase();

      const { error } = await client.from('inventory_items').insert({
        owner_id: userId,
        partnership_id: input.partnership_id,
        is_consignment: true,
        consignment_owner_id: input.consignment_owner_id,
        split_mode: input.split_mode,
        split_value:
          input.split_mode === 'percent_profit'
            ? Math.min(100, Math.max(0, Number(input.split_value)))
            : Math.max(0, Math.round(input.split_value)),
        consignment_payout_status: 'unpaid',
        sku: input.sku,
        name: input.name,
        brand_id: input.brand_id,
        brand_label: input.brand_label,
        category_id: input.category_id,
        category_label: input.category_label,
        size: input.size,
        condition_note: input.condition_note,
        photo_url: input.photo_url,
        channel: input.channel,
        hpp: Math.round(input.hpp),
        target_net_profit: Math.round(input.target_net_profit),
        selling_price: Math.round(input.selling_price),
        shopee_fee_percent: input.shopee_fee_percent,
        shopee_fee_fixed: Math.round(input.shopee_fee_fixed),
        estimated_shopee_fee: Math.round(input.estimated_shopee_fee),
        estimated_payout_after: Math.round(input.estimated_payout_after),
        status: 'ready',
        last_modified_by: userId,
      });

      if (error) throw new Error(error.message);
      await refresh();
    },
    [userId, refresh]
  );

  const linkItemToPartnership = useCallback(
    async (params: {
      item: InventoryItemRow;
      partnershipId: string;
      consignmentOwnerId: string;
      splitMode: SplitMode;
      splitValue: number;
    }) => {
      if (!userId) throw new Error('Belum login.');
      await applyGuardedUpdate(params.item.id, params.item.updated_at, {
        partnership_id: params.partnershipId,
        is_consignment: true,
        consignment_owner_id: params.consignmentOwnerId,
        split_mode: params.splitMode,
        split_value:
          params.splitMode === 'percent_profit'
            ? Math.min(100, Math.max(0, Number(params.splitValue)))
            : Math.max(0, Math.round(params.splitValue)),
        consignment_payout_status: 'unpaid',
        last_modified_by: userId,
      });
      await refresh();
    },
    [userId, applyGuardedUpdate, refresh]
  );

  const updateConsignmentItem = useCallback(
    async (params: {
      id: string;
      expectedUpdatedAt: string;
      patch: UpdateConsignmentItemPatch;
    }) => {
      if (!userId) throw new Error('Belum login.');
      const nextPatch: Partial<Omit<InventoryItemRow, 'id' | 'updated_at'>> = {
        ...params.patch,
        last_modified_by: userId,
      };
      if (typeof nextPatch.hpp === 'number') nextPatch.hpp = Math.round(nextPatch.hpp);
      if (typeof nextPatch.target_net_profit === 'number') {
        nextPatch.target_net_profit = Math.round(nextPatch.target_net_profit);
      }
      if (typeof nextPatch.selling_price === 'number') {
        nextPatch.selling_price = Math.round(nextPatch.selling_price);
      }
      if (typeof nextPatch.shopee_fee_fixed === 'number') {
        nextPatch.shopee_fee_fixed = Math.round(nextPatch.shopee_fee_fixed);
      }
      if (typeof nextPatch.estimated_shopee_fee === 'number') {
        nextPatch.estimated_shopee_fee = Math.round(nextPatch.estimated_shopee_fee);
      }
      if (typeof nextPatch.estimated_payout_after === 'number') {
        nextPatch.estimated_payout_after = Math.round(nextPatch.estimated_payout_after);
      }
      if (typeof nextPatch.split_value === 'number' && nextPatch.split_mode) {
        nextPatch.split_value =
          nextPatch.split_mode === 'percent_profit'
            ? Math.min(100, Math.max(0, Number(nextPatch.split_value)))
            : Math.max(0, Math.round(nextPatch.split_value));
      }

      await applyGuardedUpdate(params.id, params.expectedUpdatedAt, nextPatch);
      await refresh();
    },
    [userId, applyGuardedUpdate, refresh]
  );

  const updateConsignmentPayoutStatus = useCallback(
    async (params: { item: InventoryItemRow; status: 'unpaid' | 'paid' }) => {
      if (!userId) throw new Error('Belum login.');
      await applyGuardedUpdate(params.item.id, params.item.updated_at, {
        consignment_payout_status: params.status,
        last_modified_by: userId,
      });
      await refresh();
    },
    [userId, applyGuardedUpdate, refresh]
  );

  const unlinkConsignmentItem = useCallback(
    async (item: InventoryItemRow) => {
      if (!userId) throw new Error('Belum login.');
      await applyGuardedUpdate(item.id, item.updated_at, {
        partnership_id: null,
        is_consignment: false,
        consignment_owner_id: null,
        split_value: 0,
        consignment_payout_status: 'not_applicable',
        last_modified_by: userId,
      });
      await refresh();
    },
    [userId, applyGuardedUpdate, refresh]
  );

  return {
    loading,
    items,
    dpOrders,
    activeDpByItemId,
    refresh,
    createItem,
    updateItem,
    deleteItem,
    createDpOrder,
    markItemSold,
    closeDpOrder,
    setItemStatus,
    createConsignmentItem,
    linkItemToPartnership,
    updateConsignmentItem,
    updateConsignmentPayoutStatus,
    unlinkConsignmentItem,
  };
}