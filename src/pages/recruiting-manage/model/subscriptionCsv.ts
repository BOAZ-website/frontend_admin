import type { Subscription } from '@/entities/recruitment/model/types';
import { escapeCsvCell } from '@/shared/lib/csv';

export function buildSubscriptionCsv(subscriptions: readonly Subscription[]): string {
  if (subscriptions.length === 0) return '';
  const rows = [
    ['이메일', '신청 일시'],
    ...subscriptions.map((item) => [item.email, item.created_at.replace('T', ' ')]),
  ];
  return '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(',') + '\n').join('');
}

export function subscriptionCsvFilename(now = new Date()): string {
  const timestamp = new Date(now.getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace(/[-:]/g, '')
    .replace('T', '_');
  return `BOAZ_사전알림명단_${timestamp}.csv`;
}
