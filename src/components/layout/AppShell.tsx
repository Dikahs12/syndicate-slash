import { useState, type ReactNode } from 'react';
import {
  Bell,
  CheckCheck,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { cn, formatDateId } from '../../lib/utils';
import type { AppTab, NotificationRecord, SyncConnectionStatus } from '../../types/app';

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'inventory', label: 'Inventaris', shortLabel: 'Stok', icon: Package },
  { id: 'consignment', label: 'Titipan', shortLabel: 'Titipan', icon: Users },
  { id: 'finance', label: 'Keuangan', shortLabel: 'Keuangan', icon: Wallet },
  { id: 'settings', label: 'Master & Pengaturan', shortLabel: 'Master', icon: Settings },
];

export function AppShell({
  activeTab,
  onTabChange,
  displayName,
  email,
  syncStatus,
  notifications,
  unreadCount,
  onMarkAsRead,
  onMarkAllAsRead,
  onDeleteNotification,
  onSignOut,
  children,
}: {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  displayName: string;
  email: string;
  syncStatus: SyncConnectionStatus;
  notifications: NotificationRecord[];
  unreadCount: number;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onDeleteNotification: (id: string) => void;
  onSignOut: () => void;
  children: ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'consignment' | 'system'>('all');

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const filteredNotifications = notifications.filter((n) => {
    if (notifFilter === 'all') return true;
    return n.category === notifFilter;
  });

  const syncBadgeLabel: Record<SyncConnectionStatus, string> = {
    live: 'Live Sync',
    connecting: 'Menghubungkan...',
    error: 'Sync Error',
    offline: 'Offline',
  };

  return (
    <div className="min-h-screen bg-void text-white">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border-subtle bg-abyss/80 backdrop-blur md:flex">
        <div className="flex h-16 items-center border-b border-border-subtle px-5">
          <div>
            <p className="text-sm font-bold tracking-wider text-white">SYNDICATE SLASH</p>
            <p className="font-mono text-[10px] tracking-[0.18em] text-silver-muted uppercase">
              Control Center
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition',
                  active
                    ? 'border border-silver/20 bg-teal-card text-white'
                    : 'border border-transparent text-silver-muted hover:bg-void/60 hover:text-silver'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-border-subtle p-4">
          <div className="mb-3 rounded-xl border border-border-subtle bg-void px-3.5 py-2.5">
            <p className="truncate text-xs font-semibold text-white">{displayName}</p>
            <p className="truncate text-[11px] text-silver-muted">{email}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border-subtle bg-void px-3 py-2 text-xs font-medium text-silver-muted transition hover:border-status-danger/40 hover:text-status-danger"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-col md:pl-64">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border-subtle bg-void/90 px-4 backdrop-blur sm:px-6">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-white sm:text-lg">
              {activeNav.label}
            </h2>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Realtime status pill */}
            <span
              className={cn(
                'hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium sm:inline-flex',
                syncStatus === 'live' && 'border-status-ok/30 bg-status-ok/10 text-status-ok',
                syncStatus === 'connecting' &&
                  'border-status-warn/30 bg-status-warn/10 text-status-warn',
                (syncStatus === 'error' || syncStatus === 'offline') &&
                  'border-border-subtle bg-abyss text-silver-muted'
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  syncStatus === 'live' && 'bg-status-ok',
                  syncStatus === 'connecting' && 'animate-pulse bg-status-warn',
                  (syncStatus === 'error' || syncStatus === 'offline') && 'bg-silver-muted'
                )}
              />
              {syncBadgeLabel[syncStatus]}
            </span>

            {/* Notification Bell */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="relative inline-flex cursor-pointer items-center justify-center rounded-xl border border-border-subtle bg-abyss p-2 text-silver transition hover:bg-teal-card"
              aria-label="Buka notifikasi"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="tabular-money absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-status-danger px-1 text-[10px] font-bold text-void">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {/* Mobile Logout */}
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-border-subtle bg-abyss p-2 text-silver-muted transition hover:text-status-danger md:hidden"
              aria-label="Keluar"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 pb-24 sm:px-6 md:pb-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-border-subtle bg-abyss/95 px-2 backdrop-blur md:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={cn(
                'flex flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-medium transition',
                active ? 'text-white' : 'text-silver-muted'
              )}
            >
              <Icon className={cn('h-4 w-4', active && 'text-status-ok')} />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Slide-over Notification Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-md flex-col border-l border-border-subtle bg-abyss shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-white">Notifikasi</h3>
                <p className="text-xs text-silver-muted">{unreadCount} belum dibaca</p>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllAsRead}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border-subtle bg-void px-2.5 py-1.5 text-[11px] font-medium text-silver transition hover:bg-teal-card"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Tandai Semua
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="cursor-pointer rounded-lg border border-border-subtle bg-void p-1.5 text-silver-muted hover:text-white"
                  aria-label="Tutup panel notifikasi"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex gap-1.5 border-b border-border-subtle px-5 py-2.5">
              {(
                [
                  ['all', 'Semua'],
                  ['consignment', 'Titipan'],
                  ['system', 'Sistem'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setNotifFilter(id)}
                  className={cn(
                    'cursor-pointer rounded-lg px-3 py-1 text-xs font-medium transition',
                    notifFilter === id
                      ? 'bg-teal-card text-white'
                      : 'text-silver-muted hover:bg-void hover:text-silver'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-4">
              {filteredNotifications.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border-subtle bg-void/50 px-4 py-10 text-center text-xs text-silver-muted">
                  Belum ada notifikasi pada kategori ini.
                </div>
              ) : (
                filteredNotifications.map((n) => (
                  <div
                    key={n.id}
                    className={cn(
                      'rounded-xl border p-3.5 transition',
                      n.is_read
                        ? 'border-border-subtle bg-void/60'
                        : 'border-silver/25 bg-teal-card/50'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!n.is_read) onMarkAsRead(n.id);
                        }}
                        className="min-w-0 flex-1 cursor-pointer text-left"
                      >
                        <div className="flex items-center gap-2">
                          {!n.is_read && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-status-ok" />
                          )}
                          <p className="truncate text-xs font-semibold text-white">{n.title}</p>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-silver-muted">
                          {n.message}
                        </p>
                        <p className="mt-1.5 text-[10px] text-silver-muted/70">
                          {formatDateId(n.created_at)}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteNotification(n.id)}
                        className="cursor-pointer rounded-md p-1 text-silver-muted transition hover:text-status-danger"
                        aria-label="Hapus notifikasi"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}