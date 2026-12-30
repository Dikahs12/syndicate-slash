import { useCallback, useState } from 'react';
import {
  ArrowRight,
  Layers,
  Percent,
  PieChart,
  RefreshCw,
  Tag,
  TriangleAlert,
} from 'lucide-react';
import { AuthScreen } from './components/auth/AuthScreen';
import { ConsignmentView } from './components/consignment/ConsignmentView';
import { FinanceView } from './components/finance/FinanceView';
import { InventoryView } from './components/inventory/InventoryView';
import { AppShell } from './components/layout/AppShell';
import { MasterSettingsView } from './components/settings/MasterSettingsView';
import { ToastContainer } from './components/ui/Feedback';
import { useAuth } from './hooks/useAuth';
import { useInventory } from './hooks/useInventory';
import { useMasterData } from './hooks/useMasterData';
import { useRealtimeSync } from './hooks/useRealtimeSync';
import { isSupabaseConfigured } from './lib/supabase';
import { cn, formatRupiah } from './lib/utils';
import type { AppTab, NotificationRecord, ToastMessage } from './types/app';

export default function App() {
  const auth = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev, { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const master = useMasterData(auth.user?.id ?? null);
  const inventory = useInventory(auth.user?.id ?? null);

  const handleInventoryChange = useCallback(() => {
    void master.refresh();
    void inventory.refresh();
  }, [master.refresh, inventory.refresh]);

  const handleIncomingNotification = useCallback(
    (notif: NotificationRecord) => {
      if (notif.category === 'consignment') {
        pushToast('info', notif.title, notif.message);
      }
    },
    [pushToast]
  );

  const realtime = useRealtimeSync({
    userId: auth.user?.id ?? null,
    partnershipId: master.activePartnership?.id ?? null,
    onInventoryChange: handleInventoryChange,
    onNotification: handleIncomingNotification,
  });

  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-void p-6 text-white">
        <div className="max-w-md rounded-2xl border border-status-warn/35 bg-abyss p-6 text-center">
          <TriangleAlert className="mx-auto mb-3 h-8 w-8 text-status-warn" />
          <h1 className="text-lg font-semibold">Konfigurasi Supabase Belum Terdeteksi</h1>
          <p className="mt-2 text-xs leading-relaxed text-silver-muted">
            Pastikan <code className="font-mono text-silver">.env.local</code> berisi{' '}
            <code className="font-mono text-silver">VITE_SUPABASE_URL</code> dan{' '}
            <code className="font-mono text-silver">VITE_SUPABASE_PUBLISHABLE_KEY</code>, lalu
            restart server <code className="font-mono text-silver">npm run dev</code>.
          </p>
        </div>
      </div>
    );
  }

  if (auth.loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-void text-silver-muted">
        <RefreshCw className="h-5 w-5 animate-spin text-silver" />
        <p className="text-xs">Memuat sesi SYNDICATE SLASH...</p>
      </div>
    );
  }

  if (!auth.user) {
    return <AuthScreen onSignIn={auth.signIn} onSignUp={auth.signUp} />;
  }

  const displayName =
    auth.profile?.display_name ||
    (auth.user.user_metadata?.display_name as string | undefined) ||
    auth.user.email?.split('@')[0] ||
    'User';

  const bankDiff =
    (master.capital?.bank_reported_balance ?? 0) - (master.capital?.rotating_cash_balance ?? 0);

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onTabChange={setActiveTab}
        displayName={displayName}
        email={auth.user.email ?? ''}
        syncStatus={realtime.syncStatus}
        notifications={realtime.notifications}
        unreadCount={realtime.unreadCount}
        onMarkAsRead={(id) => void realtime.markAsRead(id)}
        onMarkAllAsRead={() => void realtime.markAllAsRead()}
        onDeleteNotification={(id) => void realtime.deleteNotification(id)}
        onSignOut={() => void auth.signOut()}
      >
        {/* TAB 1: DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-border-subtle bg-abyss p-5">
                <p className="text-xs text-silver-muted">Modal Pokok Awal (Pinjaman)</p>
                <p className="tabular-money mt-2 text-xl font-bold text-white">
                  {formatRupiah(master.capital?.borrowed_principal_initial ?? 14000000)}
                </p>
                <p className="tabular-money mt-1 text-[11px] text-silver-muted">
                  Aktif sekarang:{' '}
                  <span className="text-silver">
                    {formatRupiah(master.capital?.borrowed_principal_active ?? 2000000)}
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-border-subtle bg-abyss p-5">
                <p className="text-xs text-silver-muted">Kas Putaran Modal</p>
                <p className="tabular-money mt-2 text-xl font-bold text-silver">
                  {formatRupiah(master.capital?.rotating_cash_balance ?? 0)}
                </p>
                <p className="tabular-money mt-1 text-[11px] text-silver-muted">
                  Selisih Bank:{' '}
                  <span className={bankDiff === 0 ? 'text-status-ok' : 'text-status-warn'}>
                    {bankDiff === 0 ? 'KLOP (Rp 0)' : formatRupiah(bankDiff)}
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-border-subtle bg-abyss p-5">
                <p className="text-xs text-silver-muted">Preset Fee Shopee Aktif</p>
                <p className="tabular-money mt-2 text-xl font-bold text-white">
                  {master.activeShopeeFee ? `${master.activeShopeeFee.percent_fee}%` : '-'}
                </p>
                <p className="tabular-money mt-1 truncate text-[11px] text-silver-muted">
                  {master.activeShopeeFee
                    ? `+ ${formatRupiah(master.activeShopeeFee.fixed_fee)} • ${master.activeShopeeFee.label}`
                    : 'Belum diatur'}
                </p>
              </div>

              <div className="rounded-2xl border border-border-subtle bg-abyss p-5">
                <p className="text-xs text-silver-muted">Partner Titipan (Two-Way Sync)</p>
                <p
                  className={cn(
                    'mt-2 text-xl font-bold',
                    master.activePartnership ? 'text-status-ok' : 'text-silver-muted'
                  )}
                >
                  {master.activePartnership ? 'Terhubung' : 'Belum Aktif'}
                </p>
                <p className="mt-1 truncate text-[11px] text-silver-muted">
                  {master.activePartnership
                    ? master.activePartnership.partner_profile?.display_name ?? 'Partner'
                    : 'Atur kode undangan di Master'}
                </p>
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Alokasi Laba Bersih Aktif</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('settings')}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs text-silver hover:text-white"
                  >
                    Kelola <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="space-y-3">
                  {master.buckets.map((bucket) => (
                    <div key={bucket.id} className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-white">{bucket.name}</span>
                        <span className="tabular-money font-semibold text-silver">
                          {bucket.percentage}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-void">
                        <div
                          className="h-full rounded-full bg-silver transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, bucket.percentage))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-border-subtle bg-abyss p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Status Fondasi Fase 2</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('settings')}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs text-silver hover:text-white"
                  >
                    Buka Master <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-border-subtle bg-void p-3.5">
                    <Layers className="mb-1.5 h-4 w-4 text-silver-muted" />
                    <p className="text-silver-muted">Kategori</p>
                    <p className="tabular-money mt-0.5 text-lg font-bold text-white">
                      {master.categories.length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border-subtle bg-void p-3.5">
                    <Tag className="mb-1.5 h-4 w-4 text-silver-muted" />
                    <p className="text-silver-muted">Merek / Brand</p>
                    <p className="tabular-money mt-0.5 text-lg font-bold text-white">
                      {master.brands.length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border-subtle bg-void p-3.5">
                    <Percent className="mb-1.5 h-4 w-4 text-silver-muted" />
                    <p className="text-silver-muted">Preset Shopee</p>
                    <p className="tabular-money mt-0.5 text-lg font-bold text-white">
                      {master.shopeeFees.length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border-subtle bg-void p-3.5">
                    <PieChart className="mb-1.5 h-4 w-4 text-silver-muted" />
                    <p className="text-silver-muted">Kantong Laba</p>
                    <p className="tabular-money mt-0.5 text-lg font-bold text-white">
                      {master.buckets.length}
                    </p>
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: INVENTARIS (FASE 3 LENGKAP) */}
        {activeTab === 'inventory' && (
          <InventoryView
            items={inventory.items}
            activeDpByItemId={inventory.activeDpByItemId}
            loading={inventory.loading}
            brands={master.brands}
            categories={master.categories}
            shopeeFees={master.shopeeFees}
            activeShopeeFee={master.activeShopeeFee}
            onNotify={pushToast}
            onCreateItem={inventory.createItem}
            onUpdateItem={inventory.updateItem}
            onDeleteItem={inventory.deleteItem}
            onCreateDpOrder={inventory.createDpOrder}
            onMarkItemSold={inventory.markItemSold}
            onCloseDpOrder={inventory.closeDpOrder}
            onSetItemStatus={inventory.setItemStatus}
            onInventoryMutated={() => void master.refresh()}
          />
        )}

        {/* TAB 3: TITIPAN (FASE 5 - TWO-WAY SYNC & CONFLICT GUARD) */}
        {activeTab === 'consignment' && (
          <ConsignmentView
            userId={auth.user.id}
            activePartnership={master.activePartnership}
            syncStatus={realtime.syncStatus}
            items={inventory.items}
            activeDpByItemId={inventory.activeDpByItemId}
            loading={inventory.loading}
            brands={master.brands}
            categories={master.categories}
            shopeeFees={master.shopeeFees}
            activeShopeeFee={master.activeShopeeFee}
            onOpenSettings={() => setActiveTab('settings')}
            onRefresh={() => {
              void master.refresh();
              void inventory.refresh();
              void realtime.refreshNotifications();
            }}
            onNotify={pushToast}
            onCreateConsignmentItem={inventory.createConsignmentItem}
            onLinkItemToPartnership={inventory.linkItemToPartnership}
            onUpdateConsignmentItem={inventory.updateConsignmentItem}
            onMarkItemSold={inventory.markItemSold}
            onUpdatePayoutStatus={inventory.updateConsignmentPayoutStatus}
            onSetItemStatus={inventory.setItemStatus}
            onUnlinkItem={inventory.unlinkConsignmentItem}
          />
        )}

        {/* TAB 4: KEUANGAN */}
        {activeTab === 'finance' && <FinanceView />}

        {/* TAB 5: MASTER & PENGATURAN */}
        {activeTab === 'settings' && (
          <MasterSettingsView
            userId={auth.user.id}
            profile={auth.profile}
            brands={master.brands}
            categories={master.categories}
            shopeeFees={master.shopeeFees}
            buckets={master.buckets}
            capital={master.capital}
            partnerships={master.partnerships}
            onNotify={pushToast}
            onUpdateDisplayName={auth.updateDisplayName}
            onCreateBrand={master.createBrand}
            onUpdateBrand={master.updateBrand}
            onDeleteBrand={master.deleteBrand}
            onCreateCategory={master.createCategory}
            onUpdateCategory={master.updateCategory}
            onDeleteCategory={master.deleteCategory}
            onCreateShopeeFee={master.createShopeeFee}
            onUpdateShopeeFee={master.updateShopeeFee}
            onSetActiveShopeeFee={master.setActiveShopeeFee}
            onDeleteShopeeFee={master.deleteShopeeFee}
            onCreateBucket={master.createBucket}
            onUpdateBucket={master.updateBucket}
            onSaveBucketPercentages={master.saveBucketPercentages}
            onDeleteBucket={master.deleteBucket}
            onUpdateCapitalAccount={master.updateCapitalAccount}
            onCreateInvite={master.createInvite}
            onJoinByCode={master.joinByCode}
            onTogglePartnerEditPrice={master.togglePartnerEditPrice}
            onDeletePartnership={master.deletePartnership}
          />
        )}
      </AppShell>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}