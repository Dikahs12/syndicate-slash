import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const formatted = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
  return formatted;
}

export function formatDateId(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function addDaysIso(baseDate: Date, days: number): string {
  const copy = new Date(baseDate.getTime());
  copy.setDate(copy.getDate() + days);
  return copy.toISOString();
}

export function getDpUrgency(dueDateIso: string, status: string): {
  daysLeft: number;
  level: 'safe' | 'soon' | 'urgent' | 'overdue' | 'closed';
  label: string;
} {
  if (status !== 'active') {
    return { daysLeft: 0, level: 'closed', label: status.toUpperCase() };
  }
  const now = new Date();
  const due = new Date(dueDateIso);
  const diffMs = due.getTime() - now.getTime();
  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (daysLeft < 0) {
    return { daysLeft, level: 'overdue', label: `Lewat ${Math.abs(daysLeft)} hari` };
  }
  if (daysLeft <= 1) {
    return { daysLeft, level: 'urgent', label: daysLeft === 0 ? 'Jatuh tempo hari ini' : 'H-1 Pelunasan' };
  }
  if (daysLeft <= 2) {
    return { daysLeft, level: 'soon', label: `H-${daysLeft} Pelunasan` };
  }
  return { daysLeft, level: 'safe', label: `Sisa ${daysLeft} hari` };
}

export function generateInviteCode(prefix = 'SYN'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes, (b) => chars[b % chars.length]).join('');
  return `${prefix}-${suffix}`;
}