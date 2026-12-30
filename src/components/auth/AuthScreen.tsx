import { useState, type FormEvent } from 'react';
import { CircleCheck, Eye, EyeOff, RefreshCw, ShieldCheck, TriangleAlert } from 'lucide-react';
import { cn } from '../../lib/utils';

export function AuthScreen({
  onSignIn,
  onSignUp,
}: {
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (
    displayName: string,
    email: string,
    password: string
  ) => Promise<{ needsEmailConfirm: boolean }>;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (mode === 'register' && displayName.trim().length < 2) {
      setErrorMsg('Nama tampilan minimal 2 karakter.');
      return;
    }
    if (!email.trim() || password.length < 6) {
      setErrorMsg('Masukkan email valid dan password minimal 6 karakter.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await onSignIn(email, password);
      } else {
        const res = await onSignUp(displayName, email, password);
        if (res.needsEmailConfirm) {
          setSuccessMsg(
            'Akun berhasil dibuat. Cek email kamu untuk konfirmasi sebelum masuk (atau matikan Confirm Email di Supabase Dashboard untuk testing lokal).'
          );
          setMode('login');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan autentikasi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-void px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-abyss p-6 shadow-2xl sm:p-8">
        <div className="mb-6 text-center">
          <p className="font-mono text-[11px] tracking-[0.26em] text-silver-muted uppercase">
            Inventory &amp; Cashflow System
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white">SYNDICATE SLASH</h1>
          <p className="mt-1.5 text-xs text-silver-muted">
            Masuk untuk mengelola stok, modal berputar, dan sinkronisasi titipan dua arah.
          </p>
        </div>

        {/* Toggle Masuk / Daftar */}
        <div className="mb-6 grid grid-cols-2 rounded-xl border border-border-subtle bg-void p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
            className={cn(
              'cursor-pointer rounded-lg py-2 text-xs font-semibold transition',
              mode === 'login' ? 'bg-teal-card text-white' : 'text-silver-muted hover:text-silver'
            )}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
            }}
            className={cn(
              'cursor-pointer rounded-lg py-2 text-xs font-semibold transition',
              mode === 'register'
                ? 'bg-teal-card text-white'
                : 'text-silver-muted hover:text-silver'
            )}
          >
            Daftar Akun
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-status-danger/35 bg-status-danger/10 px-3.5 py-2.5 text-xs text-status-danger">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-status-ok/35 bg-status-ok/10 px-3.5 py-2.5 text-xs text-status-ok">
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <label className="block text-xs text-silver-muted">
              Nama Tampilan / Nama Toko
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="cth. SYNDICATE SLASH atau Nama Teman"
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-silver-muted/50 focus:border-silver/50"
                required
              />
            </label>
          )}

          <label className="block text-xs text-silver-muted">
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              className="mt-1.5 w-full rounded-xl border border-border-subtle bg-void px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-silver-muted/50 focus:border-silver/50"
              required
            />
          </label>

          <label className="block text-xs text-silver-muted">
            Password
            <div className="relative mt-1.5">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full rounded-xl border border-border-subtle bg-void py-2.5 pr-10 pl-3.5 text-sm text-white outline-none placeholder:text-silver-muted/50 focus:border-silver/50"
                required
                minLength={6}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-silver-muted transition hover:text-white"
                aria-label="Tampilkan atau sembunyikan password"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          <button
            type="submit"
            disabled={busy}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-silver px-4 py-2.5 text-sm font-semibold text-void transition hover:bg-white disabled:opacity-60"
          >
            {busy && <RefreshCw className="h-4 w-4 animate-spin" />}
            {mode === 'login' ? 'Masuk ke Dashboard' : 'Buat Akun Baru'}
          </button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-2 border-t border-border-subtle pt-4 text-[11px] text-silver-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-status-ok" />
          <span>Data terisolasi dengan Supabase Auth &amp; Row Level Security</span>
        </div>
      </div>
    </div>
  );
}