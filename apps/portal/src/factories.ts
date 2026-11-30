import type { MeResponse } from '@tmc/contracts';

const NAMES: Record<string, string> = { BD: 'Nhà máy Bình Dương', LA: 'Nhà máy Long An' };

export function parseFactories(raw: string | undefined): MeResponse['allowed_factories'] {
  const ids = (raw ?? 'BD,LA')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[A-Za-z0-9_-]{1,80}$/.test(s));
  return ids.map((factory_id) => ({ factory_id, name: NAMES[factory_id] ?? factory_id }));
}

export function fallbackMe(raw: string | undefined = import.meta.env.VITE_FACTORIES): MeResponse {
  return { employee_id: '', display_name: '', allowed_factories: parseFactories(raw) };
}
