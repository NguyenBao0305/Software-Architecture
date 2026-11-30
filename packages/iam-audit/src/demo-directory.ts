import type { ActorContext, ActorRole } from '../../core/src/scan-vocabulary.ts';
import { sha256Hex } from './hash.ts';

/** Mật khẩu giả lập, trùng mock của TV5. Không dùng cho hệ thống thật. */
export const DEMO_PASSWORD = 'demo123';

export const FACTORY_NAMES: Record<string, string> = {
  BD: 'Nhà máy Bình Dương',
  LA: 'Nhà máy Long An',
};

export interface DemoUser {
  username: string;
  employeeId: string;
  displayName: string;
  role: ActorRole;
  allowedFactories: string[];
  allowedDepartments?: string[];
  employmentStatus: 'ACTIVE' | 'INACTIVE';
}

/**
 * Bốn nhân viên đầu lấy từ seed TV5.
 * Các tài khoản vai trò còn lại do TV3 thêm để kiểm tra scope. TV5 chưa có các tài khoản này.
 * Tên hiển thị theo TV5. Seed TV1 đang dùng tên không dấu khác nhau; khóa nối là `employee_id`.
 */
export const DEMO_USERS: readonly DemoUser[] = [
  { username: 'nv.an', employeeId: 'EMP0001', displayName: 'Nguyễn Văn An', role: 'EMPLOYEE', allowedFactories: ['BD'], employmentStatus: 'ACTIVE' },
  { username: 'nv.binh', employeeId: 'EMP0002', displayName: 'Trần Thị Bình', role: 'EMPLOYEE', allowedFactories: ['BD', 'LA'], employmentStatus: 'ACTIVE' },
  { username: 'nv.cuong', employeeId: 'EMP0003', displayName: 'Lê Văn Cường', role: 'EMPLOYEE', allowedFactories: ['LA'], employmentStatus: 'ACTIVE' },
  { username: 'nv.dung', employeeId: 'EMP0004', displayName: 'Phạm Thị Dung', role: 'EMPLOYEE', allowedFactories: ['LA'], employmentStatus: 'INACTIVE' },
  { username: 'gs.binh', employeeId: 'EMP0101', displayName: 'Giám sát Bình Dương', role: 'SUPERVISOR', allowedFactories: ['BD'], allowedDepartments: ['PROD-BD-01'], employmentStatus: 'ACTIVE' },
  { username: 'gs.la', employeeId: 'EMP0102', displayName: 'Giám sát Long An', role: 'SUPERVISOR', allowedFactories: ['LA'], allowedDepartments: ['PROD-LA-01'], employmentStatus: 'ACTIVE' },
  { username: 'hr.bd', employeeId: 'EMP0201', displayName: 'Nhân sự Bình Dương', role: 'HR_OPERATOR', allowedFactories: ['BD'], employmentStatus: 'ACTIVE' },
  { username: 'hr.la', employeeId: 'EMP0202', displayName: 'Nhân sự Long An', role: 'HR_OPERATOR', allowedFactories: ['LA'], employmentStatus: 'ACTIVE' },
  { username: 'hr.duyet', employeeId: 'EMP0203', displayName: 'Nhân sự phê duyệt', role: 'HR_APPROVER', allowedFactories: ['BD'], employmentStatus: 'ACTIVE' },
  { username: 'bv.bd', employeeId: 'EMP0301', displayName: 'Bảo vệ Bình Dương', role: 'SECURITY_GUARD', allowedFactories: ['BD'], employmentStatus: 'ACTIVE' },
  { username: 'admin', employeeId: 'EMP0401', displayName: 'Quản trị hệ thống', role: 'SYSTEM_ADMIN', allowedFactories: ['BD', 'LA'], employmentStatus: 'ACTIVE' },
  { username: 'gd', employeeId: 'EMP0501', displayName: 'Điều hành', role: 'EXECUTIVE', allowedFactories: ['BD', 'LA'], employmentStatus: 'ACTIVE' },
];

export interface StationSecret {
  stationId: string;
  factoryId: 'BD' | 'LA';
  direction: 'IN' | 'OUT';
  enabled: boolean;
  agentId: string;
  /** Khóa giả lập đúng seed TV5. */
  devKey: string;
}

export const DEMO_STATIONS: readonly StationSecret[] = [
  { stationId: 'BD-IN-01', factoryId: 'BD', direction: 'IN', enabled: true, agentId: 'AGENT-BD-01', devKey: 'dev-key-BD-IN-01' },
  { stationId: 'BD-OUT-01', factoryId: 'BD', direction: 'OUT', enabled: true, agentId: 'AGENT-BD-01', devKey: 'dev-key-BD-OUT-01' },
  { stationId: 'LA-IN-01', factoryId: 'LA', direction: 'IN', enabled: true, agentId: 'AGENT-LA-01', devKey: 'dev-key-LA-IN-01' },
  { stationId: 'LA-OUT-01', factoryId: 'LA', direction: 'OUT', enabled: true, agentId: 'AGENT-LA-01', devKey: 'dev-key-LA-OUT-01' },
  { stationId: 'BD-IN-99', factoryId: 'BD', direction: 'IN', enabled: false, agentId: 'AGENT-BD-01', devKey: 'dev-key-BD-IN-99' },
];

/**
 * Khóa Agent do TV3 tạm đặt vì TV2 chưa công bố credential.
 * Không có khóa ký QR. Khóa riêng ký QR chỉ nằm ở Central.
 */
export const DEMO_AGENTS: readonly { agentId: string; factoryId: 'BD' | 'LA'; devKey: string }[] = [
  { agentId: 'AGENT-BD-01', factoryId: 'BD', devKey: 'dev-agent-BD' },
  { agentId: 'AGENT-LA-01', factoryId: 'LA', devKey: 'dev-agent-LA' },
];

export class DemoDirectory {
  private readonly byName = new Map<string, DemoUser>();
  private readonly byEmployee = new Map<string, DemoUser>();
  readonly passwordSha256: string;

  constructor(users: readonly DemoUser[] = DEMO_USERS, password = DEMO_PASSWORD) {
    this.passwordSha256 = sha256Hex(password);
    for (const user of users) {
      this.byName.set(user.username, user);
      this.byEmployee.set(user.employeeId, user);
    }
  }

  findByUsername(username: string): DemoUser | undefined {
    return this.byName.get(username);
  }

  findByEmployeeId(employeeId: string): DemoUser | undefined {
    return this.byEmployee.get(employeeId);
  }

  toActor(user: DemoUser): ActorContext {
    return {
      actorId: user.employeeId,
      employeeId: user.employeeId,
      role: user.role,
      allowedFactories: [...user.allowedFactories],
      ...(user.allowedDepartments ? { allowedDepartments: [...user.allowedDepartments] } : {}),
    };
  }
}
