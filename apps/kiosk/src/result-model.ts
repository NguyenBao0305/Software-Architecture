import type { ScanResult } from '@tmc/contracts';
import type { IconName, Tone as UiTone } from '@tmc/ui';
import type { Presentation, Tone } from './present.ts';

export interface ResultStatus {
  key: 'attendance' | 'gate' | 'sync';
  label: string;
  icon: IconName;
  tone: UiTone | 'busy';
  text: string;
}

export interface ResultModel {
  tone: 'success' | 'warning' | 'destructive' | 'busy' | 'neutral';
  headline: string;
  identity: string | null;
  reason: string | null;
  action: string | null;
  statuses: ResultStatus[];
  meta: string | null;
}

const TONE: Record<Tone, ResultModel['tone']> = { ok: 'success', warn: 'warning', bad: 'destructive', neutral: 'neutral', busy: 'busy' };

function statuses(a: [ResultStatus['tone'], string], g: [ResultStatus['tone'], string], s: [ResultStatus['tone'], string]): ResultStatus[] {
  return [
    { key: 'attendance', label: 'Chấm công', icon: 'user-check', tone: a[0], text: a[1] },
    { key: 'gate', label: 'Cổng', icon: 'door-open', tone: g[0], text: g[1] },
    { key: 'sync', label: 'Đồng bộ', icon: 'cloud-upload', tone: s[0], text: s[1] },
  ];
}

export function fromScan(r: ScanResult, p: Presentation, opts: { time: string; latencyMs: number | null }): ResultModel {
  const recorded = r.attendance === 'RECORDED' || r.attendance === 'DUPLICATE_IGNORED';
  const identity = r.employee_id
    ? [r.employee_id, r.direction === 'OUT' ? 'Ra' : r.direction === 'IN' ? 'Vào' : '', opts.time].filter(Boolean).join('  ·  ')
    : null;
  const reason = recorded && r.attendance === 'RECORDED' ? null : p.attendance.detail || p.attendance.title;
  return {
    tone: TONE[p.headlineTone],
    headline: p.headline,
    identity,
    reason,
    action: p.action,
    statuses: statuses(
      [TONE[p.attendance.tone], p.attendance.title],
      [TONE[p.gate.tone], p.gate.title],
      [TONE[p.sync.tone], p.sync.title],
    ),
    meta: [identity ? null : opts.time, opts.latencyMs !== null ? `${opts.latencyMs} ms` : null].filter(Boolean).join('  ·  ') || null,
  };
}

export function uncertain(): ResultModel {
  return {
    tone: 'warning',
    headline: 'Chưa xác nhận được',
    identity: null,
    reason: 'Mất kết nối với Gate Agent trong khi xử lý lượt quét.',
    action: 'Liên hệ bảo vệ. Kiosk sẽ tự tra cứu lại khi có kết nối.',
    statuses: statuses(['warning', 'Chưa rõ'], ['neutral', 'Không mở tự động'], ['neutral', 'Chưa có dữ liệu']),
    meta: null,
  };
}

export function failure(message: string): ResultModel {
  return {
    tone: 'destructive',
    headline: 'Không thể xử lý',
    identity: null,
    reason: message,
    action: null,
    statuses: statuses(['destructive', 'Không ghi công'], ['neutral', 'Không mở'], ['neutral', 'Không có dữ liệu']),
    meta: null,
  };
}
