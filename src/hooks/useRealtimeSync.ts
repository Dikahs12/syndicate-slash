import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { NotificationRecord, SyncConnectionStatus } from '../types/app';

function normalizeNotification(raw: NotificationRecord & { type?: string }): NotificationRecord {
  const rawCategory = (raw.category ?? raw.type ?? 'system') as string;
  let category: NotificationRecord['category'] = 'system';

  if (
    rawCategory === 'consignment' ||
    rawCategory === 'consignment_created' ||
    rawCategory === 'consignment_updated' ||
    rawCategory === 'consignment_sold'
  ) {
    category = 'consignment';
  } else if (rawCategory === 'dp_reminder' || rawCategory === 'dp_due_reminder') {
    category = 'dp_reminder';
  } else if (rawCategory === 'cash_alert') {
    category = 'cash_alert';
  }

  return {
    ...raw,
    category,
  };
}

export function useRealtimeSync(params: {
  userId: string | null;
  partnershipId: string | null;
  onInventoryChange: () => void;
  onNotification?: (notification: NotificationRecord) => void;
}) {
  const { userId, partnershipId, onInventoryChange, onNotification } = params;
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [syncStatus, setSyncStatus] = useState<SyncConnectionStatus>('offline');

  const onInventoryChangeRef = useRef(onInventoryChange);
  useEffect(() => {
    onInventoryChangeRef.current = onInventoryChange;
  }, [onInventoryChange]);

  const onNotificationRef = useRef(onNotification);
  useEffect(() => {
    onNotificationRef.current = onNotification;
  }, [onNotification]);

  const recomputeUnread = useCallback((rows: NotificationRecord[]) => {
    setUnreadCount(rows.filter((n) => !n.is_read).length);
  }, []);

  const refreshNotifications = useCallback(async () => {
    const client = supabase;
    if (!client || !userId) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    const { data, error } = await client
      .from('notifications')
      .select('*')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error || !data) return;
    const rows = (data as Array<NotificationRecord & { type?: string }>).map(normalizeNotification);
    setNotifications(rows);
    recomputeUnread(rows);
  }, [userId, recomputeUnread]);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId) {
      setSyncStatus('offline');
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    let isMounted = true;
    setSyncStatus('connecting');

    void refreshNotifications();

    const notifChannel = client
      .channel(`notif:${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${userId}`,
        },
        (payload) => {
          const incoming = normalizeNotification(
            payload.new as NotificationRecord & { type?: string }
          );
          let isNew = false;
          setNotifications((prev) => {
            if (prev.some((n) => n.id === incoming.id)) return prev;
            isNew = true;
            const next = [incoming, ...prev];
            recomputeUnread(next);
            return next;
          });

          if (isNew) {
            onNotificationRef.current?.(incoming);
            if (incoming.category === 'consignment') {
              onInventoryChangeRef.current();
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${userId}`,
        },
        (payload) => {
          const updated = normalizeNotification(
            payload.new as NotificationRecord & { type?: string }
          );
          setNotifications((prev) => {
            if (!prev.some((n) => n.id === updated.id)) return prev;
            const next = prev.map((n) => (n.id === updated.id ? updated : n));
            recomputeUnread(next);
            return next;
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${userId}`,
        },
        (payload) => {
          const deletedId = (payload.old as { id?: string } | null)?.id;
          if (!deletedId) return;
          setNotifications((prev) => {
            const next = prev.filter((n) => n.id !== deletedId);
            recomputeUnread(next);
            return next;
          });
        }
      )
      .subscribe((status) => {
        if (!isMounted) return;
        if (status === 'SUBSCRIBED') setSyncStatus('live');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setSyncStatus('error');
        else if (status === 'CLOSED') setSyncStatus('offline');
      });

    const inventoryChannel = partnershipId
      ? client
          .channel(`consignment:${partnershipId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'inventory_items',
              filter: `partnership_id=eq.${partnershipId}`,
            },
            () => {
              // Hindari bergantung pada payload.old karena dibatasi RLS; refetch state segar
              onInventoryChangeRef.current();
            }
          )
          .subscribe()
      : null;

    return () => {
      isMounted = false;
      void client.removeChannel(notifChannel);
      if (inventoryChannel) {
        void client.removeChannel(inventoryChannel);
      }
    };
  }, [userId, partnershipId, refreshNotifications, recomputeUnread]);

  const markAsRead = useCallback(
    async (notificationId: string) => {
      if (!supabase) return;
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notificationId);

      if (error) return;
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n));
        recomputeUnread(next);
        return next;
      });
    },
    [recomputeUnread]
  );

  const markAllAsRead = useCallback(async () => {
    if (!supabase || !userId) return;
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_id', userId)
      .eq('is_read', false);

    if (error) return;
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, is_read: true }));
      recomputeUnread(next);
      return next;
    });
  }, [userId, recomputeUnread]);

  const deleteNotification = useCallback(
    async (notificationId: string) => {
      if (!supabase) return;
      const { error } = await supabase.from('notifications').delete().eq('id', notificationId);
      if (error) return;
      setNotifications((prev) => {
        const next = prev.filter((n) => n.id !== notificationId);
        recomputeUnread(next);
        return next;
      });
    },
    [recomputeUnread]
  );

  return {
    notifications,
    unreadCount,
    syncStatus,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  };
}