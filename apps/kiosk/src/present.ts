import type { AgentMode, GateStatus, ProposedReasonCode, ReasonCode, ScanResult, SyncStatus } from '@tmc/contracts';

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral' | 'busy';

export interface Panel {
  tone: Tone;
  title: string;
  detail: string;
}

export interface Presentation {
  headline: string;
  headlineTone: Tone;
  attendance: Panel;
  gate: Panel;
  sync: Panel;
  action: string | null;
}

const REASON_TEXT: Record<ReasonCode | ProposedReasonCode, string> = {
  OK: '',
  REPLAY_DETECTED: 'Mã QR này đã được sử dụng. Mỗi mã chỉ dùng một lần.',
  QR_EXPIRED: 'Mã QR đã hết hạn. Mở ứng dụng để hiển thị mã mới.',
  QR_INVALID: 'Mã QR không hợp lệ (không đọc được, sai chữ ký hoặc không do TMC cấp).',
  WRONG_FACTORY: 'Mã QR được cấp cho nhà máy khác.',
  DUPLICATE_WITHIN_10S: 'Bạn vừa quét cùng chiều trong 10 giây — lượt này được bỏ qua.',
  PREVIOUS_COMMAND_UNKNOWN: 'Lượt trước chưa xác nhận được trạng thái cổng.',
  STATION_DISABLED: 'Trạm đang tạm ngưng.',
  STATION_NOT_FOUND: 'Trạm chưa được đăng ký.',
  EMPLOYEE_INACTIVE: 'Nhân viên không còn hiệu lực ra vào.',
  CLOCK_UNTRUSTED: 'Đồng hồ trạm chưa tin cậy, trạm tạm ngừng nhận quét.',
  DB_UNAVAILABLE: 'Dữ liệu trạm đang lỗi, trạm tạm ngừng nhận quét.',
  REQUEST_CONFLICT: 'Yêu cầu bị trùng mã nhưng khác nội dung.',
  POLICY_UNAVAILABLE: 'Dữ liệu quyền tại trạm đã hết hạn, trạm tạm ngừng nhận quét.',
};

export function reasonText(r: ScanResult['reason_code']): string {
  return REASON_TEXT[r] ?? r;
}

const HALTED_REASONS = new Set<ScanResult['reason_code']>(['CLOCK_UNTRUSTED', 'DB_UNAVAILABLE', 'POLICY_UNAVAILABLE']);

export function isHalted(r: ScanResult, httpStatus?: number): boolean {
  return r.attendance === 'REJECTED' && (httpStatus === 503 || HALTED_REASONS.has(r.reason_code));
}

function attendancePanel(r: ScanResult, httpStatus?: number): Panel {
  const who = r.employee_id ? `Mã NV ${r.employee_id}` : '';
  switch (r.attendance) {
    case 'RECORDED':
      return { tone: 'ok', title: `Đã ghi công ${r.direction === 'OUT' ? 'RA' : 'VÀO'}`, detail: who };
    case 'DUPLICATE_IGNORED':
      return { tone: 'neutral', title: 'Không ghi thêm công', detail: reasonText(r.reason_code) };
    case 'SUPPORT_REQUIRED':
      return { tone: 'warn', title: 'Cần bảo vệ hỗ trợ', detail: reasonText(r.reason_code) || who };
    case 'REJECTED':
      return isHalted(r, httpStatus)
        ? { tone: 'bad', title: 'Chưa xử lý lượt quét', detail: reasonText(r.reason_code) }
        : { tone: 'bad', title: 'Không ghi công', detail: reasonText(r.reason_code) };
  }
}

export function gatePanel(status: GateStatus): Panel {
  switch (status) {
    case 'NOT_APPLICABLE':
      return { tone: 'neutral', title: 'Không mở cổng', detail: 'Không có lệnh mở cho lượt này.' };
    case 'PENDING':
    case 'DISPATCHING':
      return { tone: 'busy', title: 'Đang gửi lệnh mở cổng…', detail: '' };
    case 'EXECUTED':
      return { tone: 'ok', title: 'Cổng đã mở', detail: 'Bộ điều khiển xác nhận đã thực thi.' };
    case 'ACCEPTED':
      return { tone: 'warn', title: 'Chưa xác nhận cổng đã mở', detail: 'Bộ điều khiển mới tiếp nhận lệnh.' };
    case 'UNKNOWN':
      return { tone: 'warn', title: 'Không rõ cổng đã mở chưa', detail: 'Mất phản hồi hoặc quá thời gian chờ bộ điều khiển.' };
    case 'REJECTED':
      return { tone: 'bad', title: 'Cổng không mở', detail: 'Bộ điều khiển từ chối lệnh.' };
    case 'FAILED':
      return { tone: 'bad', title: 'Cổng không mở', detail: 'Lệnh không tới được bộ điều khiển.' };
  }
}

export function syncPanel(status: SyncStatus, mode: AgentMode | undefined): Panel {
  switch (status) {
    case 'SYNCED':
      return { tone: 'ok', title: 'Đã gửi về trung tâm', detail: '' };
    case 'PENDING':
      return {
        tone: mode === 'LOCAL' ? 'warn' : 'busy',
        title: 'Đã lưu tại nhà máy, chờ gửi trung tâm',
        detail: mode === 'LOCAL' ? 'Mất kết nối trung tâm — sẽ tự gửi khi có lại, công không bị mất.' : 'Sẽ đồng bộ trong giây lát.',
      };
    case 'NOT_APPLICABLE':
      return { tone: 'neutral', title: 'Không có dữ liệu cần đồng bộ', detail: '' };
  }
}

export function present(r: ScanResult, mode?: AgentMode, httpStatus?: number): Presentation {
  const attendance = attendancePanel(r, httpStatus);
  const gate = gatePanel(r.gate);
  const sync = syncPanel(r.sync, mode);

  let headline: string;
  let headlineTone: Tone;
  let action: string | null = null;
  if (r.attendance === 'RECORDED') {
    if (r.gate === 'EXECUTED') {
      headline = 'Mời qua cổng';
      headlineTone = 'ok';
    } else if (r.gate === 'DISPATCHING' || r.gate === 'PENDING') {
      headline = 'Đã ghi công — đang mở cổng';
      headlineTone = 'busy';
    } else {
      headline = 'Đã ghi công — cổng cần bảo vệ kiểm tra';
      headlineTone = 'warn';
      action = 'Không quét lại bằng mã mới. Bảo vệ xác minh cổng và mở thủ công nếu cần; công đã được ghi.';
    }
  } else if (r.attendance === 'DUPLICATE_IGNORED') {
    headline = 'Đã ghi trước đó';
    headlineTone = 'neutral';
  } else if (r.attendance === 'SUPPORT_REQUIRED') {
    headline = 'Cần bảo vệ hỗ trợ';
    headlineTone = 'warn';
    action = 'Bảo vệ kiểm tra trạng thái cổng của lượt trước rồi hỗ trợ nhân viên qua cổng.';
  } else if (isHalted(r, httpStatus)) {
    headline = 'Trạm tạm ngừng';
    headlineTone = 'bad';
    action = 'Liên hệ bảo vệ/bộ phận hỗ trợ. Lượt này CHƯA được ghi công.';
  } else {
    headline = 'Không hợp lệ';
    headlineTone = 'bad';
    if (r.reason_code === 'QR_EXPIRED' || r.reason_code === 'REPLAY_DETECTED') {
      action = 'Mở Portal để hiển thị mã mới. Nếu điện thoại mất mạng, liên hệ bảo vệ.';
    }
  }
  return { headline, headlineTone, attendance, gate, sync, action };
}
