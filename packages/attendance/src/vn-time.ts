const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Computes the Vietnam attendance period (`YYYY-MM`) in `Asia/Ho_Chi_Minh` (UTC+07:00)
 * from a UTC timestamp.
 *
 * Example:
 * - `2026-11-30T16:59:59.999Z` -> `2026-11-30 23:59:59.999+07:00` -> `2026-11`
 * - `2026-11-30T17:00:00.000Z` -> `2026-12-01 00:00:00.000+07:00` -> `2026-12`
 */
export function toVnPeriod(utcDate: Date | string): string {
  const date = typeof utcDate === 'string' ? new Date(utcDate) : utcDate;
  const vnTime = new Date(date.getTime() + VN_OFFSET_MS);
  const year = vnTime.getUTCFullYear();
  const month = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Formats a UTC date into an ISO-8601 string with explicit `+07:00` offset.
 */
export function toVnIsoString(utcDate: Date | string): string {
  const date = typeof utcDate === 'string' ? new Date(utcDate) : utcDate;
  const vnTime = new Date(date.getTime() + VN_OFFSET_MS);
  const year = vnTime.getUTCFullYear();
  const month = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vnTime.getUTCDate()).padStart(2, '0');
  const hour = String(vnTime.getUTCHours()).padStart(2, '0');
  const minute = String(vnTime.getUTCMinutes()).padStart(2, '0');
  const second = String(vnTime.getUTCSeconds()).padStart(2, '0');
  const ms = String(vnTime.getUTCMilliseconds()).padStart(3, '0');
  return `${year}-${month}-${day}T${hour}:${minute}:${second}.${ms}+07:00`;
}
