import type { Category, Person } from '../types';

export const DEFAULT_SHEETS_HOME_URL = 'https://docs.google.com/spreadsheets/';

export const SHEET_NAMES: Record<Person, { label: string; spendings: string; overall: string }> = {
  gh: {
    label: 'gh',
    spendings: 'Spendings (gh) (60%)',
    overall: 'Overall (gh)',
  },
  yz: {
    label: 'yz',
    spendings: 'Spendings (yz) (60%)',
    overall: 'Overall (yz)',
  },
};

export const CATEGORY_META: Record<
  Category,
  { short: string; badgeBg: string; badgeText: string; barColor: string; dotColor: string }
> = {
  'Food & Beverage': {
    short: 'Food & Bev',
    badgeBg: 'bg-amber-50 border-amber-200/80',
    badgeText: 'text-amber-800',
    barColor: 'bg-amber-500',
    dotColor: 'bg-amber-500',
  },
  Shopping: {
    short: 'Shopping',
    badgeBg: 'bg-violet-50 border-violet-200/80',
    badgeText: 'text-violet-800',
    barColor: 'bg-violet-500',
    dotColor: 'bg-violet-500',
  },
  'Entertainment & Leisure': {
    short: 'Leisure',
    badgeBg: 'bg-sky-50 border-sky-200/80',
    badgeText: 'text-sky-800',
    barColor: 'bg-sky-500',
    dotColor: 'bg-sky-500',
  },
  Transportation: {
    short: 'Transport',
    badgeBg: 'bg-teal-50 border-teal-200/80',
    badgeText: 'text-teal-800',
    barColor: 'bg-teal-500',
    dotColor: 'bg-teal-500',
  },
  Gifts: {
    short: 'Gifts',
    badgeBg: 'bg-rose-50 border-rose-200/80',
    badgeText: 'text-rose-800',
    barColor: 'bg-rose-500',
    dotColor: 'bg-rose-500',
  },
  Health: {
    short: 'Health',
    badgeBg: 'bg-emerald-50 border-emerald-200/80',
    badgeText: 'text-emerald-800',
    barColor: 'bg-emerald-500',
    dotColor: 'bg-emerald-500',
  },
  Others: {
    short: 'Others',
    badgeBg: 'bg-zinc-100 border-zinc-200',
    badgeText: 'text-zinc-700',
    barColor: 'bg-zinc-500',
    dotColor: 'bg-zinc-500',
  },
};

export function getCategoryMeta(cat: string) {
  if (cat in CATEGORY_META) {
    return CATEGORY_META[cat as Category];
  }
  return CATEGORY_META.Others;
}

export function formatMoney(val: number | null | undefined, showZero = false): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  if (!showZero && val === 0) return '—';
  const sign = val < 0 ? '-' : '';
  return `${sign}$${Math.abs(val).toLocaleString('en-SG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatSheetDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function getLocalIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getCurrentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
