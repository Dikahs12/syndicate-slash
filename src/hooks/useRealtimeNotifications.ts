import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { AppNotification } from '../types/sync';

interface UseRealtimeNotificationsOptions {
  userId?: string | null;
  onInventoryChange?: () => void;
}

export function useRealtimeNotifications({
  userId,
  onInventoryChange,
}: UseRealtimeNotificationsOptions) {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<string>('CONNECTING');

  const fetchNotifications = useCallback(async () => {
    const client = supabase;
    if (!userId || !client) return;
    setLoading(true);
    const { data } = await client
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(40);
    if (data) setNotifications(data as AppNotification[]);
    setLoading(false);
  }, [userId]);

  const markAsRead = useCallback(async (id: string) => {
    const client = supabase;
    if (!client) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    await client.from('notifications').update({ is_read: true }).eq('id', id);
  }, []);

  const markAllAsRead = useCallback(async () => {
    const client = supabase;
    if (!userId || !client) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await client
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);
  }, [userId]);

  const requestBrowserPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return await Notification.requestPermission();
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!userId || !client) return;
    fetchNotifications();

    const channel = client
      .channel(`syndicate-sync-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const incoming = payload.new as AppNotification;
          setNotifications((prev) => [incoming, ...prev]);

          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted' &&
            document.hidden
          ) {
            new Notification(incoming.title, { body: incoming.message });
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'inventory_items',
        },
        () => {
          // Jangan andalkan payload.old (hanya PK saat RLS aktif); panggil refresh aman
          onInventoryChange?.();
        }
      )
      .subscribe((status) => {
        setRealtimeStatus(status);
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [userId, fetchNotifications, onInventoryChange]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return {
    notifications,
    unreadCount,
    loading,
    realtimeStatus,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    requestBrowserPermission,
  };
}