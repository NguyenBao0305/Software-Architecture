import { describe, expect, it } from 'vitest';
import { fallbackMe, parseFactories } from './factories.ts';

describe('A2: Portal khi chưa có GET /api/v1/me', () => {
  it('mặc định BD, LA; quyền thật do 403 FACTORY_ACCESS_DENIED của TV4 quyết định', () => {
    expect(fallbackMe(undefined)).toEqual({
      employee_id: '',
      display_name: '',
      allowed_factories: [
        { factory_id: 'BD', name: 'Nhà máy Bình Dương' },
        { factory_id: 'LA', name: 'Nhà máy Long An' },
      ],
    });
  });

  it('đọc VITE_FACTORIES, bỏ mã không hợp lệ theo mẫu của TV4', () => {
    expect(parseFactories(' BD , X Y, NEW_1 ').map((f) => f.factory_id)).toEqual(['BD', 'NEW_1']);
  });
});
