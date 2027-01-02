import type { useFormatter } from 'next-intl';
import type {
  IPProfileFilters,
  IPProfile,
  IPProfilePage,
} from '@/lib/services/openflare';
import { isAddressOrCIDR } from '@/lib/utils/ip-profile';

export const COMPACT_COUNT_THRESHOLD = 10_000;

export function abbreviateRequestCount(
  count: number,
  fmt: ReturnType<typeof useFormatter>,
) {
  // Promote a unit as soon as rounding to one decimal would display 1,000.
  const options = { maximumFractionDigits: 1 };
  if (count >= 999_950_000)
    return `${fmt.number(count / 1_000_000_000, options)}b`;
  if (count >= 999_950) return `${fmt.number(count / 1_000_000, options)}m`;
  return `${fmt.number(count / 1_000, options)}k`;
}

export function formatCompactCount(
  count: number,
  fmt: ReturnType<typeof useFormatter>,
) {
  const exact = fmt.number(count);
  if (count > COMPACT_COUNT_THRESHOLD) {
    return {
      display: abbreviateRequestCount(count, fmt),
      exact,
      abbreviated: true,
    };
  }
  return { display: exact, exact, abbreviated: false };
}

export type ProfileScope = {
  row: IPProfile;
  hours: number;
  since: string;
  until: string;
  action: IPProfileFilters['waf_action'];
};

export function validProfileSearch(raw: string) {
  return !raw || isAddressOrCIDR(raw);
}
export function requestHref(scope: ProfileScope, id?: string) {
  const params = new URLSearchParams({
    remote_addr: scope.row.remote_addr,
    since: scope.since,
    until: scope.until,
  });
  if (scope.action) params.set('waf_action', scope.action);
  if (id) params.set('request_id', id);
  return '/access-logs?' + params.toString();
}
export function exportProfilePage(
  data: IPProfilePage,
  filters: IPProfileFilters,
) {
  const blob = new Blob([JSON.stringify({ filters, ...data }, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const download = document.createElement('a');
  download.href = url;
  download.download = 'ip-profiles-' + (data.page + 1) + '.json';
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
