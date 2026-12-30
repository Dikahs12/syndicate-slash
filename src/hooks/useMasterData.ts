import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPartnershipInvite, joinPartnershipByCode } from '../lib/consignmentSync';
import { requireSupabase, supabase } from '../lib/supabase';
import type {
  BrandRow,
  CapitalAccountRow,
  CategoryRow,
  PartnershipRow,
  PartnershipWithPartner,
  ProfileRow,
  ProfitBucketRow,
  ShopeeFeeConfigRow,
} from '../types/app';

function friendlyDbError(error: { code?: string; message: string }, duplicateMsg: string): Error {
  if (error.code === '23505') return new Error(duplicateMsg);
  return new Error(error.message);
}

function normalizeFee(row: ShopeeFeeConfigRow): ShopeeFeeConfigRow {
  return {
    ...row,
    percent_fee: Number(row.percent_fee ?? 0),
    fixed_fee: Number(row.fixed_fee ?? 0),
    rounding_step: Number(row.rounding_step ?? 1000),
  };
}

function normalizeBucket(row: ProfitBucketRow): ProfitBucketRow {
  return {
    ...row,
    percentage: Number(row.percentage ?? 0),
    target_amount: row.target_amount === null ? null : Number(row.target_amount),
    sort_order: Number(row.sort_order ?? 0),
  };
}

function normalizeCapital(row: CapitalAccountRow): CapitalAccountRow {
  return {
    ...row,
    borrowed_principal_initial: Number(row.borrowed_principal_initial ?? 0),
    borrowed_principal_active: Number(row.borrowed_principal_active ?? 0),
    rotating_cash_balance: Number(row.rotating_cash_balance ?? 0),
    bank_reported_balance: Number(row.bank_reported_balance ?? 0),
    last_restock_hpp: Number(row.last_restock_hpp ?? 0),
    last_cycle_surplus: Number(row.last_cycle_surplus ?? 0),
  };
}

export function useMasterData(userId: string | null) {
  const [loading, setLoading] = useState(false);
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [shopeeFees, setShopeeFees] = useState<ShopeeFeeConfigRow[]>([]);
  const [buckets, setBuckets] = useState<ProfitBucketRow[]>([]);
  const [capital, setCapital] = useState<CapitalAccountRow | null>(null);
  const [partnerships, setPartnerships] = useState<PartnershipWithPartner[]>([]);
  const [inventoryCount, setInventoryCount] = useState<number>(0);

  const refresh = useCallback(async () => {
    const client = supabase;
    if (!client || !userId) {
      setBrands([]);
      setCategories([]);
      setShopeeFees([]);
      setBuckets([]);
      setCapital(null);
      setPartnerships([]);
      setInventoryCount(0);
      return;
    }

    setLoading(true);
    try {
      const [brandRes, catRes, feeRes, bucketRes, capRes, partnerRes, invRes] = await Promise.all([
        client.from('brands').select('*').eq('owner_id', userId).order('name', { ascending: true }),
        client.from('categories').select('*').eq('owner_id', userId).order('name', { ascending: true }),
        client
          .from('shopee_fee_configs')
          .select('*')
          .eq('owner_id', userId)
          .order('is_active', { ascending: false })
          .order('created_at', { ascending: true }),
        client
          .from('profit_buckets')
          .select('*')
          .eq('owner_id', userId)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        client.from('capital_accounts').select('*').eq('owner_id', userId).maybeSingle(),
        client
          .from('partnerships')
          .select('*')
          .or(`requester_id.eq.${userId},partner_id.eq.${userId}`)
          .order('created_at', { ascending: false }),
        client.from('inventory_items').select('id', { count: 'exact', head: true }),
      ]);

      if (!brandRes.error && brandRes.data) setBrands(brandRes.data as BrandRow[]);
      if (!catRes.error && catRes.data) setCategories(catRes.data as CategoryRow[]);
      if (!feeRes.error && feeRes.data) {
        setShopeeFees((feeRes.data as ShopeeFeeConfigRow[]).map(normalizeFee));
      }
      if (!bucketRes.error && bucketRes.data) {
        setBuckets((bucketRes.data as ProfitBucketRow[]).map(normalizeBucket));
      }
      if (!capRes.error) {
        setCapital(capRes.data ? normalizeCapital(capRes.data as CapitalAccountRow) : null);
      }
      if (!invRes.error && typeof invRes.count === 'number') {
        setInventoryCount(invRes.count);
      }

      if (!partnerRes.error && partnerRes.data) {
        const raw = partnerRes.data as PartnershipRow[];
        const otherIds = Array.from(
          new Set(
            raw
              .map((p) => (p.requester_id === userId ? p.partner_id : p.requester_id))
              .filter((id): id is string => Boolean(id))
          )
        );

        const profileMap = new Map<string, ProfileRow>();
        if (otherIds.length > 0) {
          const { data: profilesData } = await client
            .from('profiles')
            .select('id, display_name, handle')
            .in('id', otherIds);

          if (profilesData) {
            for (const row of profilesData as ProfileRow[]) {
              profileMap.set(row.id, row);
            }
          }
        }

        const merged: PartnershipWithPartner[] = raw.map((p) => {
          const otherId = p.requester_id === userId ? p.partner_id : p.requester_id;
          return {
            ...p,
            partner_profile: otherId ? profileMap.get(otherId) ?? null : null,
          };
        });
        setPartnerships(merged);
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Realtime sync status partnership (saat teman menerima kode undangan, langsung aktif)
  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;

    const channel = client
      .channel(`partnerships:${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'partnerships' },
        () => {
          void refresh();
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [userId, refresh]);

  const activeShopeeFee = useMemo(
    () => shopeeFees.find((f) => f.is_active) ?? shopeeFees[0] ?? null,
    [shopeeFees]
  );

  const activePartnership = useMemo(
    () => partnerships.find((p) => p.status === 'active') ?? null,
    [partnerships]
  );

  // ---------------- BRANDS CRUD ----------------
  const createBrand = useCallback(
    async (name: string) => {
      if (!userId) throw new Error('Belum login.');
      const client = requireSupabase();
      const { error } = await client.from('brands').insert({ owner_id: userId, name: name.trim() });
      if (error) throw friendlyDbError(error, 'Merek / Brand tersebut sudah ada.');
      await refresh();
    },
    [userId, refresh]
  );

  const updateBrand = useCallback(
    async (id: string, name: string) => {
      const client = requireSupabase();
      const { error } = await client.from('brands').update({ name: name.trim() }).eq('id', id);
      if (error) throw friendlyDbError(error, 'Merek / Brand tersebut sudah ada.');
      await refresh();
    },
    [refresh]
  );

  const deleteBrand = useCallback(
    async (id: string) => {
      const client = requireSupabase();
      const { error } = await client.from('brands').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await refresh();
    },
    [refresh]
  );

  // ---------------- CATEGORIES CRUD ----------------
  const createCategory = useCallback(
    async (name: string) => {
      if (!userId) throw new Error('Belum login.');
      const client = requireSupabase();
      const { error } = await client
        .from('categories')
        .insert({ owner_id: userId, name: name.trim() });
      if (error) throw friendlyDbError(error, 'Kategori tersebut sudah ada.');
      await refresh();
    },
    [userId, refresh]
  );

  const updateCategory = useCallback(
    async (id: string, name: string) => {
      const client = requireSupabase();
      const { error } = await client.from('categories').update({ name: name.trim() }).eq('id', id);
      if (error) throw friendlyDbError(error, 'Kategori tersebut sudah ada.');
      await refresh();
    },
    [refresh]
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      const client = requireSupabase();
      const { error } = await client.from('categories').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await refresh();
    },
    [refresh]
  );

  // ---------------- SHOPEE FEE PRESETS CRUD ----------------
  const createShopeeFee = useCallback(
    async (input: {
      label: string;
      percent_fee: number;
      fixed_fee: number;
      rounding_step: number;
      is_active: boolean;
    }) => {
      if (!userId) throw new Error('Belum login.');
      const client = requireSupabase();

      if (input.is_active) {
        await client.from('shopee_fee_configs').update({ is_active: false }).eq('owner_id', userId);
      }

      const { error } = await client.from('shopee_fee_configs').insert({
        owner_id: userId,
        label: input.label.trim(),
        percent_fee: input.percent_fee,
        fixed_fee: Math.round(input.fixed_fee),
        rounding_step: Math.max(1, Math.round(input.rounding_step)),
        is_active: input.is_active,
      });
      if (error) throw new Error(error.message);
      await refresh();
    },
    [userId, refresh]
  );

  const updateShopeeFee = useCallback(
    async (
      id: string,
      input: {
        label: string;
        percent_fee: number;
        fixed_fee: number;
        rounding_step: number;
        is_active: boolean;
      }
    ) => {
      if (!userId) throw new Error('Belum login.');
      const client = requireSupabase();

      if (input.is_active) {
        await client
          .from('shopee_fee_configs')
          .update({ is_active: false })
          .eq('owner_id', userId)
          .neq('id', id);
      }

      const { error } = await client
        .from('shopee_fee_configs')
        .update({
          label: input.label.trim(),
          percent_fee: input.percent_fee,
          fixed_fee: Math.round(input.fixed_fee),
          rounding_step: Math.max(1, Math.round(input.rounding_step)),
          is_active: input.is_active,
        })
        .eq('id', id);
      if (error) throw new Error(error.message);
      await refresh();
    },
    [userId, refresh]
  );

  const setActiveShopeeFee = useCallback(
    async (id: string) => {
      if (!userId) throw new Error('Belum login.');
      const client = requireSupabase();
      const { error: offErr } = await client
        .from('shopee_fee_configs')
        .update({ is_active: false })
        .eq('owner_id', userId);
      if (offErr) throw new Error(offErr.message);

      const { error: onErr } = await client
        .from('shopee_fee_configs')
        .update({ is_active: true })
        .eq('id', id);
      if (onErr) throw new Error(onErr.message);
      await refresh();
    },
    [userId, refresh]
  );

  const deleteShopeeFee = useCallback(
    async (id: string) => {
      const client = requireSupabase();
      const { error } = await client.from('shopee_fee_configs').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await refresh();
    },
    [refresh]
  );

  // ---------------- PROFIT BUCKETS CRUD ----------------
  const createBucket = useCallback(
    async (input: {
      name: string;
      code: ProfitBucketRow['code'];
      target_amount: number | null;
    }) => {
      if (!userId) throw new Error('Belum login.');
      const client = requireSupabase();
      const nextSort =
        buckets.length > 0 ? Math.max(...buckets.map((b) => b.sort_order)) + 1 : 1;

      const { error } = await client.from('profit_buckets').insert({
        owner_id: userId,
        code: input.code,
        name: input.name.trim(),
        percentage: 0, // default 0% agar total 100% eksisting tidak rusak sebelum direbalance
        target_amount: input.target_amount === null ? null : Math.round(input.target_amount),
        sort_order: nextSort,
      });
      if (error) throw friendlyDbError(error, 'Nama kantong dana tersebut sudah ada.');
      await refresh();
    },
    [userId, buckets, refresh]
  );

  const updateBucket = useCallback(
    async (
      id: string,
      input: {
        name: string;
        code: ProfitBucketRow['code'];
        target_amount: number | null;
      }
    ) => {
      const client = requireSupabase();
      const { error } = await client
        .from('profit_buckets')
        .update({
          name: input.name.trim(),
          code: input.code,
          target_amount: input.target_amount === null ? null : Math.round(input.target_amount),
        })
        .eq('id', id);
      if (error) throw friendlyDbError(error, 'Nama kantong dana tersebut sudah ada.');
      await refresh();
    },
    [refresh]
  );

  const saveBucketPercentages = useCallback(
    async (percentageMap: Record<string, number>) => {
      const client = requireSupabase();
      const total = buckets.reduce((sum, b) => sum + Number(percentageMap[b.id] ?? 0), 0);
      if (Math.abs(total - 100) >= 0.001) {
        throw new Error(`Total persentase wajib tepat 100% (saat ini ${total.toFixed(2)}%).`);
      }

      const updates = buckets.map((b) =>
        client
          .from('profit_buckets')
          .update({ percentage: Number(percentageMap[b.id] ?? 0) })
          .eq('id', b.id)
      );

      const results = await Promise.all(updates);
      const firstError = results.find((r) => r.error)?.error;
      if (firstError) throw new Error(firstError.message);
      await refresh();
    },
    [buckets, refresh]
  );

  const deleteBucket = useCallback(
    async (id: string) => {
      const client = requireSupabase();
      const { error } = await client.from('profit_buckets').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await refresh();
    },
    [refresh]
  );

  // ---------------- CAPITAL ACCOUNT ----------------
  const updateCapitalAccount = useCallback(
    async (input: {
      borrowed_principal_initial: number;
      borrowed_principal_active: number;
      rotating_cash_balance: number;
      bank_reported_balance: number;
    }) => {
      if (!userId) throw new Error('Belum login.');
      const client = requireSupabase();
      const { error } = await client.from('capital_accounts').upsert(
        {
          owner_id: userId,
          borrowed_principal_initial: Math.max(0, Math.round(input.borrowed_principal_initial)),
          borrowed_principal_active: Math.max(0, Math.round(input.borrowed_principal_active)),
          rotating_cash_balance: Math.round(input.rotating_cash_balance),
          bank_reported_balance: Math.round(input.bank_reported_balance),
        },
        { onConflict: 'owner_id' }
      );
      if (error) throw new Error(error.message);
      await refresh();
    },
    [userId, refresh]
  );

  // ---------------- PARTNERSHIPS ----------------
  const createInvite = useCallback(
    async (allowPartnerEditPrice: boolean) => {
      if (!userId) throw new Error('Belum login.');
      const row = await createPartnershipInvite(userId, allowPartnerEditPrice);
      await refresh();
      return row;
    },
    [userId, refresh]
  );

  const joinByCode = useCallback(
    async (code: string) => {
      const row = await joinPartnershipByCode(code);
      await refresh();
      return row;
    },
    [refresh]
  );

  const togglePartnerEditPrice = useCallback(
    async (partnershipId: string, allow: boolean) => {
      const client = requireSupabase();
      const { error } = await client
        .from('partnerships')
        .update({ allow_partner_edit_price: allow })
        .eq('id', partnershipId);
      if (error) throw new Error(error.message);
      await refresh();
    },
    [refresh]
  );

  const deletePartnership = useCallback(
    async (partnershipId: string) => {
      const client = requireSupabase();
      const { error } = await client.from('partnerships').delete().eq('id', partnershipId);
      if (error) throw new Error(error.message);
      await refresh();
    },
    [refresh]
  );

  return {
    loading,
    brands,
    categories,
    shopeeFees,
    activeShopeeFee,
    buckets,
    capital,
    partnerships,
    activePartnership,
    inventoryCount,
    refresh,
    createBrand,
    updateBrand,
    deleteBrand,
    createCategory,
    updateCategory,
    deleteCategory,
    createShopeeFee,
    updateShopeeFee,
    setActiveShopeeFee,
    deleteShopeeFee,
    createBucket,
    updateBucket,
    saveBucketPercentages,
    deleteBucket,
    updateCapitalAccount,
    createInvite,
    joinByCode,
    togglePartnerEditPrice,
    deletePartnership,
  };
}