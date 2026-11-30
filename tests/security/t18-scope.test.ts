import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { authorizeAttendanceRead } from '../../packages/iam-audit/src/scope.ts';
import { DemoDirectory, DEMO_PASSWORD, DEMO_STATIONS } from '../../packages/iam-audit/src/demo-directory.ts';
import { SessionService } from '../../packages/iam-audit/src/session-service.ts';
import { DeviceCredentialService } from '../../packages/iam-audit/src/device-credential.ts';
import { createQrIssueAuth } from '../../packages/iam-audit/src/qr-issue-auth.ts';
import { OidcAuthenticator } from '../../packages/iam-audit/src/oidc-authenticator.ts';
import { handleAttendanceScope, handleDevLogin, handleDevLogout, handleMe } from '../../packages/iam-audit/src/http-handlers.ts';
import { ForbiddenScopeError } from '../../packages/iam-audit/src/errors.ts';
import type { ActorContext } from '../../packages/core/src/scan-vocabulary.ts';

function services(now = new Date('2026-11-30T12:00:00.000Z')) {
  const directory = new DemoDirectory();
  const sessions = new SessionService(directory, () => now);
  const devices = new DeviceCredentialService();
  return { directory, sessions, devices };
}

function bearerOf(sessions: SessionService, username: string): string {
  const login = sessions.login(username, DEMO_PASSWORD);
  assert.ok(login);
  return `Bearer ${login.access_token}`;
}

describe('T18 — phạm vi và danh tính thiết bị', () => {
  it('đăng nhập đúng hợp đồng TV5 và từ chối mật khẩu sai', () => {
    const { sessions } = services();
    const ok = handleDevLogin(sessions, { username: 'nv.an', password: DEMO_PASSWORD });
    assert.equal(ok.status, 200);
    const body = ok.body as { access_token: string; expires_at: string };
    assert.equal(typeof body.access_token, 'string');
    assert.equal(body.expires_at, '2026-11-30T20:00:00.000Z');

    const bad = handleDevLogin(sessions, { username: 'nv.an', password: 'sai' });
    assert.equal(bad.status, 401);
    assert.deepEqual(bad.body, { error: 'INVALID_CREDENTIALS', message: 'Sai tên đăng nhập hoặc mật khẩu' });

    const unknown = handleDevLogin(sessions, { username: 'khong-co', password: DEMO_PASSWORD });
    assert.equal(unknown.status, 401);
  });

  it('GET /api/v1/me không trả vai trò và chỉ liệt kê nhà máy được cấp', () => {
    const { sessions } = services();
    const header = bearerOf(sessions, 'nv.binh');
    const me = handleMe(sessions, header);
    assert.equal(me.status, 200);
    assert.deepEqual(me.body, {
      employee_id: 'EMP0002',
      display_name: 'Trần Thị Bình',
      allowed_factories: [
        { factory_id: 'BD', name: 'Nhà máy Bình Dương' },
        { factory_id: 'LA', name: 'Nhà máy Long An' },
      ],
    });
    assert.equal('role' in (me.body as object), false);
    assert.equal(handleMe(sessions, undefined).status, 401);
  });

  it('nhân viên không xem công của người khác và không vượt nhà máy', () => {
    const { sessions } = services();
    const header = bearerOf(sessions, 'nv.an');
    const other = handleAttendanceScope(sessions, header, { employeeId: 'EMP0002' }, 'me');
    assert.equal(other.status, 403);
    assert.equal((other.body as { message: string }).message, 'Nhân viên chỉ xem dữ liệu của mình');

    const otherFactory = handleAttendanceScope(sessions, header, { factoryId: 'LA' }, 'me');
    assert.equal(otherFactory.status, 403);

    const own = handleAttendanceScope(sessions, header, { factoryId: 'BD' }, 'scope');
    assert.equal(own.status, 200);
    assert.deepEqual(own.body, { employeeId: 'EMP0001', factoryIds: ['BD'] });
  });

  it('HR bị chặn khi hỏi nhà máy ngoài phạm vi; giám sát thiếu bộ phận bị chặn', () => {
    const { sessions, directory } = services();
    const hr = bearerOf(sessions, 'hr.bd');
    assert.equal(handleAttendanceScope(sessions, hr, { factoryId: 'LA' }, 'scope').status, 403);
    const allowed = handleAttendanceScope(sessions, hr, { factoryId: 'BD', employeeId: 'EMP0001' }, 'scope');
    assert.deepEqual(allowed.body, { employeeId: 'EMP0001', factoryIds: ['BD'] });

    const supervisor = directory.toActor(directory.findByUsername('gs.binh')!);
    const broken: ActorContext = { ...supervisor, allowedDepartments: [] };
    assert.throws(() => authorizeAttendanceRead(broken, {}, 'scope'), ForbiddenScopeError);
    const ok = authorizeAttendanceRead(supervisor, {}, 'scope');
    assert.deepEqual(ok.departmentIds, ['PROD-BD-01']);
    assert.deepEqual(ok.factoryIds, ['BD']);
  });

  it('quản trị, bảo vệ và điều hành không xem công chi tiết', () => {
    const { sessions } = services();
    for (const username of ['admin', 'bv.bd', 'gd']) {
      const header = bearerOf(sessions, username);
      const response = handleAttendanceScope(sessions, header, {}, 'scope');
      assert.equal(response.status, 403, username);
    }
  });

  it('phiên hết hạn và đăng xuất không dùng lại được', () => {
    let now = new Date('2026-11-30T12:00:00.000Z');
    const directory = new DemoDirectory();
    const sessions = new SessionService(directory, () => now);
    const login = sessions.login('nv.an', DEMO_PASSWORD);
    assert.ok(login);
    const header = `Bearer ${login.access_token}`;
    assert.equal(handleMe(sessions, header).status, 200);
    assert.equal(handleDevLogout(sessions, header).status, 200);
    assert.equal(handleMe(sessions, header).status, 401);

    const again = sessions.login('nv.an', DEMO_PASSWORD);
    assert.ok(again);
    now = new Date('2026-11-30T20:00:00.000Z');
    assert.equal(sessions.actorFromAuthorization(`Bearer ${again.access_token}`), null);
  });

  it('cấp QR chỉ theo phiên và nhà máy được phép; nhân viên ngừng việc bị từ chối', async () => {
    const { directory, sessions } = services();
    const seen: string[] = [];
    const auth = createQrIssueAuth({
      sessions,
      directory,
      audit: async (event) => {
        seen.push(`${event.outcome}:${event.actorRef}:${event.factoryId}`);
      },
    });
    const header = bearerOf(sessions, 'nv.an');
    const employee = await auth.authenticatedEmployee({
      header(name) {
        return name === 'authorization' ? header : undefined;
      },
    });
    assert.deepEqual(employee, { employeeRef: 'EMP0001' });
    assert.equal(await auth.authenticatedEmployee({ header: () => undefined }), null);
    assert.equal(await auth.mayIssue('EMP0001', 'BD'), true);
    assert.equal(await auth.mayIssue('EMP0001', 'LA'), false);
    assert.equal(await auth.mayIssue('EMP0002', 'LA'), true);
    assert.equal(await auth.mayIssue('EMP0004', 'LA'), false);
    assert.equal(await auth.mayIssue('EMP0001', 'BINH_DUONG'), false);
    assert.deepEqual(seen, []);
  });

  it('khóa trạm đúng thì vào, khóa trạm khác hoặc Agent khác nhà máy thì bị từ chối', () => {
    const { devices } = services();
    const bd = DEMO_STATIONS[0]!;
    const la = DEMO_STATIONS[2]!;
    const ok = devices.authenticateStation({ stationId: bd.stationId, stationKey: bd.devKey, agentFactoryId: 'BD' });
    assert.equal(ok.ok, true);
    if (ok.ok) assert.equal(ok.station.direction, 'IN');

    const swapped = devices.authenticateStation({ stationId: la.stationId, stationKey: bd.devKey });
    assert.deepEqual(swapped, { ok: false, error: 'DEVICE_UNAUTHENTICATED', message: 'Trạm không xác thực được' });

    const wrongAgent = devices.authenticateStation({ stationId: bd.stationId, stationKey: bd.devKey, agentFactoryId: 'LA' });
    assert.equal(wrongAgent.ok, false);

    const missing = devices.authenticateStation({ stationId: bd.stationId });
    assert.equal(missing.ok, false);

    const disabled = devices.authenticateStation({ stationId: 'BD-IN-99', stationKey: 'dev-key-BD-IN-99', agentFactoryId: 'BD' });
    assert.equal(disabled.ok, true);
    if (disabled.ok) assert.equal(disabled.station.enabled, false);
  });

  it('danh tính Agent không chứa khóa ký QR', () => {
    const { devices } = services();
    const agent = devices.authenticateAgent({ agentId: 'AGENT-BD-01', agentKey: 'dev-agent-BD' });
    assert.equal(agent.ok, true);
    if (agent.ok) {
      assert.equal(agent.agent.factoryId, 'BD');
      assert.equal(Object.hasOwn(agent.agent, 'privateKey'), false);
      assert.equal(JSON.stringify(agent.agent).includes('dev-agent'), false);
    }
    assert.equal(devices.authenticateAgent({ agentId: 'AGENT-BD-01', agentKey: 'dev-agent-LA' }).ok, false);
  });

  it('OIDC chưa cấu hình thì từ chối, không tạo người dùng demo', async () => {
    const authenticator = new OidcAuthenticator(false);
    assert.equal(await authenticator.authenticate(), null);
    await assert.rejects(() => new OidcAuthenticator(true).authenticate(), /OIDC_NOT_IMPLEMENTED/);
  });
});

describe('T18 — đối chiếu AttendanceQueryService của TV1', () => {
  const tv1Root = process.env.TMC_TV1_ROOT ?? '/tmp/tv-src/Software-Architecture-TV1';
  const serviceFile = join(tv1Root, 'packages/attendance/src/attendance-query.service.ts');

  it('cùng quyết định với service TV1 khi mã nguồn TV1 có mặt', async (t) => {
    if (!existsSync(serviceFile)) {
      t.skip(`không thấy mã TV1 tại ${serviceFile}`);
      return;
    }
    const imported = await import(pathToFileURL(serviceFile).href);
    const { AttendanceQueryService, ForbiddenScopeError: Tv1Forbidden } = imported as {
      AttendanceQueryService: new (reader: {
        queryHistory(filter: Record<string, unknown>): Promise<{ items: []; total: number }>;
      }) => {
        getMyAttendance(actor: ActorContext, query: Record<string, unknown>): Promise<unknown>;
        queryByScope(actor: ActorContext, query: Record<string, unknown>): Promise<unknown>;
      };
      ForbiddenScopeError: new (message: string) => Error;
    };
    const seen: Record<string, unknown>[] = [];
    const service = new AttendanceQueryService({
      async queryHistory(filter) {
        seen.push(filter);
        return { items: [], total: 0 };
      },
    });
    const directory = new DemoDirectory();
    const employee = directory.toActor(directory.findByUsername('nv.an')!);
    const hr = directory.toActor(directory.findByUsername('hr.bd')!);
    const admin = directory.toActor(directory.findByUsername('admin')!);

    await assert.rejects(() => service.getMyAttendance(employee, { employeeId: 'EMP0002' }), Tv1Forbidden);
    await assert.rejects(() => service.queryByScope(hr, { factoryId: 'LA' }), Tv1Forbidden);
    await assert.rejects(() => service.queryByScope(admin, {}), Tv1Forbidden);
    await service.getMyAttendance(employee, { factoryId: 'BD' });
    assert.equal(seen.at(-1)?.employeeId, 'EMP0001');
    assert.deepEqual(seen.at(-1)?.factoryIds, ['BD']);

    assert.throws(() => authorizeAttendanceRead(employee, { employeeId: 'EMP0002' }, 'me'), ForbiddenScopeError);
    assert.throws(() => authorizeAttendanceRead(hr, { factoryId: 'LA' }, 'scope'), ForbiddenScopeError);
    assert.throws(() => authorizeAttendanceRead(admin, {}, 'scope'), ForbiddenScopeError);
  });
});
