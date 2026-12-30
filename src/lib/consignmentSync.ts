import { requireSupabase } from './supabase';
import type { PartnershipRow } from '../types/app';

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes, (b) => chars[b % chars.length]).join('');
  return `SYN-${suffix}`;
}

export async function createPartnershipInvite(
  userId: string,
  allowPartnerEditPrice: boolean
): Promise<PartnershipRow> {
  const client = requireSupabase();
  const inviteCode = generateInviteCode();

  const { data, error } = await client
    .from('partnerships')
    .insert({
      requester_id: userId,
      invite_code: inviteCode,
      status: 'pending',
      allow_partner_edit_price: allowPartnerEditPrice,
    })
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }
  return data as PartnershipRow;
}

export async function joinPartnershipByCode(code: string): Promise<PartnershipRow> {
  const client = requireSupabase();
  const normalized = code.trim().toUpperCase();

  const { data, error } = await client.rpc('join_partnership_by_code', {
    p_code: normalized,
  });

  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error('Gagal menerima respon saat menautkan kode undangan.');
  }
  return data as PartnershipRow;
}