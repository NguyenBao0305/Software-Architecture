import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runComponentLoad } from './load-profile.ts';

describe('T21 — đo tải', () => {
  it('profile ngắn đối chiếu số bản ghi và không kết luận ngưỡng kiosk', async () => {
    const report = await runComponentLoad({ profile: 'short', samplesPerFactory: 20, concurrency: 4 });
    assert.deepEqual(report.factoryIds, ['BD', 'LA']);
    assert.equal(report.recorded, 40);
    assert.equal(report.retryDuplicates, 0);
    assert.equal(report.errors, 0);
    assert.equal(report.kioskBoundary, 'NOT RUN');
    assert.equal(report.attendanceLedger, 'NOT RUN');
    assert.equal(report.overTwoSeconds, 0);
    assert.ok(report.maxMs >= report.p99Ms);
  });

  it('profile chuẩn 800 lượt mỗi nhà máy chỉ chạy khi được yêu cầu', async (t) => {
    if (process.env.TMC_LOAD_PROFILE !== 'standard') {
      t.skip('đặt TMC_LOAD_PROFILE=standard để chạy 800 lượt mỗi nhà máy trên harness thành phần');
      return;
    }
    const report = await runComponentLoad({ profile: 'standard', samplesPerFactory: 800, concurrency: 8 });
    assert.equal(report.recorded, 1600);
    assert.equal(report.errors, 0);
    assert.equal(report.kioskBoundary, 'NOT RUN');
  });
});
