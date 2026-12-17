export type UserRole = 'pemilik' | 'sopir';
export type PaymentMethod = 'Tunai' | 'Transfer' | 'Campuran';
export type VisitStatus = 'SESUAI' | 'SELISIH_KURANG' | 'SELISIH_LEBIH';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  activeViewRole: UserRole;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoreItem {
  id: string;
  name: string;
  area: string;
  ownerName: string;
  stock10kg: number;
  stock5kg: number;
  price10kg: number;
  price5kg: number;
  monthlySacks: number;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VisitRecord {
  id: string;
  storeId: string;
  storeName: string;
  driverUid: string;
  driverName: string;
  visitDate: string;
  initialStock10kg: number;
  remainingStock10kg: number;
  newStock10kg: number;
  sold10kg: number;
  price10kg: number;
  initialStock5kg: number;
  remainingStock5kg: number;
  newStock5kg: number;
  sold5kg: number;
  price5kg: number;
  totalSacksSold: number;
  expectedAmount: number;
  receivedAmount: number;
  cashAmount?: number;
  transferAmount?: number;
  discrepancyAmount: number;
  status: VisitStatus;
  paymentMethod: PaymentMethod;
  note: string;
  reconciled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VisitDraft {
  storeId: string;
  storeName: string;
  initialStock10kg: number;
  remainingStock10kg: number;
  newStock10kg: number;
  sold10kg: number;
  price10kg: number;
  initialStock5kg: number;
  remainingStock5kg: number;
  newStock5kg: number;
  sold5kg: number;
  price5kg: number;
  totalSacksSold: number;
  expectedAmount: number;
}

export const OWNER_BOOTSTRAP_EMAIL = 'myramawijaya@gmail.com';
export const SAFE_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export function sanitizeId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_\-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

export interface PaymentBreakdown {
  cash: number;
  transfer: number;
}

export function getPaymentBreakdown(
  visit: Pick<VisitRecord, 'paymentMethod' | 'receivedAmount' | 'cashAmount' | 'transferAmount'>,
): PaymentBreakdown {
  const hasCash = typeof visit.cashAmount === 'number' && Number.isFinite(visit.cashAmount);
  const hasTransfer =
    typeof visit.transferAmount === 'number' && Number.isFinite(visit.transferAmount);
  if (hasCash || hasTransfer) {
    return {
      cash: hasCash ? Math.max(0, visit.cashAmount as number) : 0,
      transfer: hasTransfer ? Math.max(0, visit.transferAmount as number) : 0,
    };
  }
  return visit.paymentMethod === 'Transfer'
    ? { cash: 0, transfer: visit.receivedAmount }
    : { cash: visit.receivedAmount, transfer: 0 };
}

export function formatPaymentBreakdown(
  visit: Pick<VisitRecord, 'paymentMethod' | 'receivedAmount' | 'cashAmount' | 'transferAmount'>,
): string {
  const { cash, transfer } = getPaymentBreakdown(visit);
  if (visit.paymentMethod === 'Campuran' || (cash > 0 && transfer > 0)) {
    return `Campuran (Tunai ${formatRupiah(cash)} · Transfer ${formatRupiah(transfer)})`;
  }
  return visit.paymentMethod;
}

export function formatRupiah(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return amount < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

export function formatShortRupiah(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const prefix = amount < 0 ? '-Rp ' : amount > 0 ? '+Rp ' : 'Rp ';
  if (abs >= 1000000) {
    const jt = (abs / 1000000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${prefix}${jt}jt`;
  }
  if (abs >= 1000) {
    const rb = Math.round(abs / 1000);
    return `${prefix}${rb}rb`;
  }
  return `${prefix}${abs}`;
}

export function parseRupiahInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  return clampInt(parseInt(digits, 10), 0, 1000000000);
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIndonesianDate(isoDate?: string): string {
  const target = isoDate ? new Date(`${isoDate}T00:00:00`) : new Date();
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];
  return `${days[target.getDay()]}, ${target.getDate()} ${months[target.getMonth()]} ${target.getFullYear()}`;
}
