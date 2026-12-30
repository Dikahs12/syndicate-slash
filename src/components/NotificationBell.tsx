import { useState } from 'react';
import { Bell, CheckCheck, BellRing, RefreshCw } from 'lucide-react';
import type { AppNotification } from '../types/sync';

interface NotificationBellProps {
  notifications: AppNotification[];
  unreadCount: number;
  realtimeStatus: string;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onRequestBrowserPermission: () => Promise<string>;
}

export function NotificationBell({
  notifications,
  unreadCount,
  realtimeStatus,
  onMarkAsRead,
  onMarkAllAsRead,
  onRequestBrowserPermission,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);

  const isLive = realtimeStatus === 'SUBSCRIBED';
  const showPermissionBtn =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'default';

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
        aria-label="Notifikasi"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex min-w-[18px] items-center justify-center rounded-full bg-yellow-400 px-1 text-[10px] font-bold text-zinc-950">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl">
          <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-white">Notifikasi</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  isLive
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                <RefreshCw className="h-2.5 w-2.5" />
                {isLive ? 'Live' : realtimeStatus}
              </span>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllAsRead}
                className="flex items-center gap-1 text-[11px] font-medium text-yellow-400 hover:text-yellow-300"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Tandai dibaca
              </button>
            )}
          </div>

          {showPermissionBtn && (
            <button
              type="button"
              onClick={onRequestBrowserPermission}
              className="flex w-full items-center gap-2 border-b border-zinc-800 bg-zinc-900/70 px-4 py-2 text-left text-xs text-zinc-300 hover:bg-zinc-900"
            >
              <BellRing className="h-3.5 w-3.5 text-yellow-400" />
              Aktifkan notifikasi browser saat tab di belakang
            </button>
          )}

          <div className="max-h-80 overflow-y-auto divide-y divide-zinc-800/80">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-zinc-500">
                Belum ada aktivitas sinkronisasi atau pengingat DP.
              </p>
            ) : (
              notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onMarkAsRead(item.id)}
                  className={`block w-full px-4 py-3 text-left transition hover:bg-zinc-900 ${
                    item.is_read ? 'opacity-65' : 'bg-zinc-900/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-white">{item.title}</p>
                    {!item.is_read && (
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-yellow-400" />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                    {item.message}
                  </p>
                  <p className="mt-1 text-[10px] text-zinc-500">
                    {new Date(item.created_at).toLocaleString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}