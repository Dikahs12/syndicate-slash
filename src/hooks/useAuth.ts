import { useCallback, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { requireSupabase, supabase } from '../lib/supabase';
import type { ProfileRow } from '../types/app';

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Email atau password salah.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email belum dikonfirmasi. Cek inbox atau matikan Confirm Email saat testing di Supabase.';
  }
  if (lower.includes('user already registered')) {
    return 'Email ini sudah terdaftar. Silakan masuk.';
  }
  if (lower.includes('password should be at least')) {
    return 'Password minimal 6 karakter.';
  }
  return message;
}

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchOrEnsureProfile = useCallback(async (currentUser: User) => {
    const client = supabase;
    if (!client) return;

    const { data, error } = await client
      .from('profiles')
      .select('id, display_name, handle, created_at, updated_at')
      .eq('id', currentUser.id)
      .maybeSingle();

    if (!error && data) {
      setProfile(data as ProfileRow);
      return;
    }

    // Fallback aman bila akun dibuat sebelum trigger aktif
    const fallbackName =
      (currentUser.user_metadata?.display_name as string | undefined)?.trim() ||
      currentUser.email?.split('@')[0] ||
      'SYNDICATE User';

    const { data: created } = await client
      .from('profiles')
      .upsert({ id: currentUser.id, display_name: fallbackName }, { onConflict: 'id' })
      .select('id, display_name, handle, created_at, updated_at')
      .maybeSingle();

    if (created) {
      setProfile(created as ProfileRow);
    }
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setLoading(false);
      return;
    }

    let mounted = true;

    async function init() {
      const { data } = await client!.auth.getSession();
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        await fetchOrEnsureProfile(data.session.user);
      }
      if (mounted) setLoading(false);
    }

    void init();

    const { data: subscription } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        void fetchOrEnsureProfile(nextSession.user);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [fetchOrEnsureProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const client = requireSupabase();
    const { error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      throw new Error(translateAuthError(error.message));
    }
  }, []);

  const signUp = useCallback(
    async (displayName: string, email: string, password: string): Promise<{ needsEmailConfirm: boolean }> => {
      const client = requireSupabase();
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { display_name: displayName.trim() },
        },
      });
      if (error) {
        throw new Error(translateAuthError(error.message));
      }
      return { needsEmailConfirm: !data.session };
    },
    []
  );

  const signOut = useCallback(async () => {
    const client = requireSupabase();
    const { error } = await client.auth.signOut();
    if (error) {
      throw new Error(error.message);
    }
    setProfile(null);
    setSession(null);
  }, []);

  const updateDisplayName = useCallback(
    async (displayName: string, handle?: string) => {
      const client = requireSupabase();
      const userId = session?.user.id;
      if (!userId) throw new Error('Belum login.');

      const cleanedName = displayName.trim();
      const cleanedHandle = handle?.trim() ? handle.trim().replace(/^@+/, '').toLowerCase() : null;

      const { data, error } = await client
        .from('profiles')
        .upsert(
          { id: userId, display_name: cleanedName, handle: cleanedHandle },
          { onConflict: 'id' }
        )
        .select('id, display_name, handle, created_at, updated_at')
        .single();

      if (error) {
        if (error.code === '23505') {
          throw new Error('Handle tersebut sudah dipakai akun lain.');
        }
        throw new Error(error.message);
      }
      setProfile(data as ProfileRow);
    },
    [session?.user.id]
  );

  return {
    session,
    user: session?.user ?? null,
    profile,
    loading,
    signIn,
    signUp,
    signOut,
    updateDisplayName,
  };
}