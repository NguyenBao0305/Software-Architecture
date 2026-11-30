import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import QRCode from 'qrcode';
import './style.css';

const FACTORIES = { BD: 'Bình Dương', LA: 'Long An' };
const LABEL = {
  ONLINE: 'Trực tuyến', LOCAL: 'Ghi cục bộ', HALTED: 'Tạm ngừng nhận lượt mới',
  RECORDED: 'Đã ghi công', REJECTED: 'Từ chối', DUPLICATE_IGNORED: 'Bỏ qua lượt lặp',
  NONE: '—', PENDING: 'Đang chờ', SYNCED: 'Đã đồng bộ', EXECUTED: 'Đã xác nhận mở',
  ACCEPTED: 'Cổng đã nhận lệnh', UNKNOWN: 'Chưa rõ · cần xác minh',
  SUPPORT_REQUIRED: 'Cần bảo vệ hỗ trợ', EXPIRED: 'Cổng xác nhận lệnh hết hạn',
  NEEDS_ASSISTANCE: 'Cần bảo vệ hỗ trợ', EXPIRED_UNSENT: 'Hết hạn trước khi gửi',
  OK: 'Hợp lệ', QR_INVALID: 'QR không hợp lệ hoặc sai nhà máy', QR_EXPIRED_OR_EARLY: 'QR hết hạn hoặc chưa hiệu lực',
  REPLAY_DETECTED: 'QR đã được sử dụng', REPEATED_DIRECTION: 'Quét gần nhau cùng chiều',
  GATE_NEEDS_ASSISTANCE: 'Lệnh trước cần xác minh', STATION_UNAUTHENTICATED: 'Sai danh tính trạm',
  POLICY_UNAVAILABLE: 'Trạm thiếu chính sách hợp lệ', REQUEST_NOT_FOUND: 'Chưa thấy kết quả lượt quét',
};
const label = code => LABEL[code] ?? code ?? '—';
const vnTime = date => new Date(date).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
const monthNow = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' }).format(new Date());

async function api(path, { headers = {}, body, ...options } = {}) {
  const response = await fetch(path, { ...options, cache: 'no-store', headers: {
    ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}),
  }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const messages = { 401: 'Thông tin xác thực chưa đúng', 403: 'Bạn không có quyền', 503: 'Dịch vụ tạm thời gián đoạn' };
    throw new Error(data.error && LABEL[data.error] ? label(data.error) : messages[response.status] ?? data.error ?? `HTTP ${response.status}`);
  }
  return data;
}

function Portal() {
  const [account, setAccount] = useState(null);
  const [auth, setAuth] = useState('');
  const [username, setUsername] = useState('employee1');
  const [password, setPassword] = useState('');
  const [factory, setFactory] = useState('BD');
  const [token, setToken] = useState(null);
  const [qr, setQr] = useState('');
  const [now, setNow] = useState(Date.now());
  const [month, setMonth] = useState(monthNow());
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copy, setCopy] = useState('');
  const remaining = token ? Math.max(0, Math.ceil((Date.parse(token.expires_at) - now) / 1000)) : 0;

  useEffect(() => {
    if (!token) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [token]);

  useEffect(() => {
    if (!auth || !month || account?.role !== 'EMPLOYEE') return undefined;
    const controller = new AbortController();
    const refresh = () => api(`/api/v1/me/attendance?month=${month}`, { signal: controller.signal,
      headers: { Authorization: auth } }).then(setHistory).catch(error => {
      if (error.name !== 'AbortError') setError(error.message);
    });
    setHistory([]);
    refresh();
    const timer = setInterval(refresh, 3500);
    return () => { controller.abort(); clearInterval(timer); };
  }, [auth, month, account]);

  async function login(event) {
    event.preventDefault();
    setError(''); setBusy(true);
    try {
      const session = await api('/api/v1/dev/login', { method: 'POST', body: { username, password } });
      const credential = `Bearer ${session.access_token}`;
      const person = await api('/api/v1/me', { headers: { Authorization: credential } });
      setAccount(person); setFactory(person.factories[0] ?? ''); setAuth(credential); setPassword('');
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }

  async function logout() {
    try { await api('/api/v1/dev/logout', { method: 'POST', headers: { Authorization: auth } }); }
    catch { /* Clear the local session when the network is unavailable. */ }
    setAccount(null); setAuth(''); setToken(null); setQr(''); setError('');
  }

  async function generate() {
    setError(''); setCopy(''); setBusy(true);
    try {
      const next = await api('/api/v1/me/qr-tokens', { method: 'POST', headers: { Authorization: auth }, body: { factory_id: factory } });
      setQr(await QRCode.toDataURL(next.token, { width: 288, margin: 2 }));
      setNow(Date.now()); setToken(next);
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }

  return <>
    <div className="heading"><h1>{account && account.role !== 'EMPLOYEE' ? 'Vận hành và báo cáo' : 'Chấm công cá nhân'}</h1></div>
    {error && <p className="error" role="alert">{error}</p>}
    {!account ? <form className="panel login" onSubmit={login}>
      <h2>Đăng nhập</h2>
      <label>Tài khoản<input autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} required /></label>
      <label>Mật khẩu<input autoComplete="current-password" type="password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
      <button disabled={busy}>Đăng nhập</button>
    </form> : account.role !== 'EMPLOYEE' ? <Operations account={account} auth={auth} logout={logout} /> : <div className="grid">
      <section className="panel"><div className="panel-title"><h2>Mã QR vào/ra</h2>
        <button className="subtle" onClick={logout}>Đăng xuất</button>
      </div><p className="muted">{account.name} · {account.id}</p>
        <label>Nhà máy<select value={factory} onChange={event => { setFactory(event.target.value); setToken(null); }}>
          {account.factories.map(option => <option key={option} value={option}>{FACTORIES[option]}</option>)}
        </select></label>
        {remaining > 0 ? <div className="qr"><img src={qr} alt="Mã QR vào ra dùng một lần" /><p>Còn hiệu lực {remaining} giây</p>
          <button className="subtle" onClick={async () => {
            try { await navigator.clipboard.writeText(token.token); setCopy('Đã sao chép'); }
            catch { setCopy('Không sao chép được'); }
          }}>Sao chép nội dung QR cho trạm mô phỏng</button><small aria-live="polite">{copy}</small></div>
          : <p className="empty">{token ? 'Mã đã hết hạn. Bấm cấp mã mới để tiếp tục.' : 'Cấp mã khi bạn sẵn sàng quét.'}</p>}
        <button onClick={generate} disabled={!factory || busy}>{token ? 'Cấp mã mới' : 'Cấp mã QR'}</button>
      </section>
      <section className="panel">
        <h2>Lịch sử tại trung tâm</h2>
        <label>Tháng theo giờ Việt Nam<input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label>
        {history.length ? <div className="table-wrap"><table><thead><tr><th>Giờ quét</th><th>Nhà máy</th><th>Chiều</th><th>Cổng</th></tr></thead>
          <tbody>{history.map(row => <tr key={row.event_id}><td>{vnTime(row.occurred_at)}</td><td>{FACTORIES[row.factory_id]}</td>
            <td>{row.direction === 'IN' ? 'Vào' : 'Ra'}</td><td>{label(row.gate_status)}</td></tr>)}</tbody></table></div>
          : <p className="empty">Trung tâm chưa nhận lượt chấm công nào trong tháng này.</p>}
      </section>
    </div>}
  </>;
}

const STAFF_VIEWS = {
  HR: ['/api/v1/reports/attendance', 'Chi tiết chấm công', { occurred_at: 'Giờ quét', employee_ref: 'Nhân viên', direction: 'Chiều', gate_status: 'Cổng' }],
  SUPERVISOR: ['/api/v1/reports/attendance', 'Chi tiết chấm công', { occurred_at: 'Giờ quét', employee_ref: 'Nhân viên', direction: 'Chiều', gate_status: 'Cổng' }],
  EXECUTIVE: ['/api/v1/reports/summary', 'Tổng hợp theo chiều', { direction: 'Chiều', total: 'Số lượt', gate_exceptions: 'Ngoại lệ cổng' }],
  SECURITY_GUARD: ['/api/v1/audit', 'Nhật ký nhà máy', { created_at: 'Thời điểm', actor: 'Tác nhân', action: 'Thao tác', outcome: 'Kết quả', correlation_id: 'Mã đối chiếu' }],
  ADMIN: ['/api/v1/admin/agents', 'Đồng bộ nhà máy', { agent_id: 'Agent', factory_id: 'Nhà máy', epoch: 'Epoch', last_seq: 'Checkpoint' }],
};
STAFF_VIEWS.SYSTEM_ADMIN = STAFF_VIEWS.ADMIN;

function Operations({ account, auth, logout }) {
  const [path, title, columns] = STAFF_VIEWS[account.role];
  const admin = path.includes('/admin/');
  const [view, setView] = useState(path);
  const [factory, setFactory] = useState(account.factories[0] ?? 'BD');
  const [month, setMonth] = useState(monthNow());
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const viewingAudit = view === '/api/v1/audit';
  const report = view.startsWith('/api/v1/reports/');
  const detailed = view === '/api/v1/reports/attendance';
  const fields = viewingAudit ? STAFF_VIEWS.SECURITY_GUARD[2] : columns;

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (report || viewingAudit) params.set('factory_id', factory);
    if (report && month) params.set('month', month);
    if (detailed) params.set('page', String(page));
    setRows(null); setError('');
    api(`${view}?${params}`, { signal: controller.signal, headers: { Authorization: auth } })
      .then(setRows).catch(error => { if (error.name !== 'AbortError') setError(error.message); });
    return () => controller.abort();
  }, [auth, factory, month, page, report, detailed, view, viewingAudit]);

  function value(row, field) {
    const item = row[field];
    if (field.endsWith('_at')) return vnTime(item);
    if (field === 'factory_id') return FACTORIES[item];
    if (field === 'direction') return item === 'IN' ? 'Vào' : 'Ra';
    return label(item);
  }

  return <section className="panel">
    <div className="panel-title"><h2>{viewingAudit ? 'Nhật ký nhà máy' : title}</h2><button className="subtle" onClick={logout}>Đăng xuất</button></div>
    <p className="muted">{account.name}</p>
    {admin && <label>Màn hình<select value={view} onChange={event => setView(event.target.value)}>
      <option value={path}>Đồng bộ</option><option value="/api/v1/audit">Nhật ký</option>
    </select></label>}
    {(report || viewingAudit) && <label>Nhà máy<select value={factory} onChange={event => { setFactory(event.target.value); setPage(0); }}>
      {(admin ? Object.keys(FACTORIES) : account.factories).map(id => <option value={id} key={id}>{FACTORIES[id]}</option>)}
    </select></label>}
    {report && <label>Tháng theo giờ Việt Nam<input type="month" value={month} onChange={event => { setMonth(event.target.value); setPage(0); }} /></label>}
    {error && <p className="error" role="alert">{error}</p>}
    {rows?.length > 0 && <div className="table-wrap"><table><thead><tr>
      {Object.values(fields).map(name => <th key={name}>{name}</th>)}
    </tr></thead><tbody>{rows.map(row => <tr key={row.id ?? row.event_id ?? row.agent_id ?? row.direction}>
      {Object.keys(fields).map(field => <td key={field}>{value(row, field)}</td>)}
    </tr>)}</tbody></table></div>}
    {rows?.length === 0 && <p className="empty">Chưa có dữ liệu trong bộ lọc này.</p>}
    {detailed && <div className="actions"><button className="subtle" disabled={!page} onClick={() => setPage(page - 1)}>Trang trước</button>
      <button className="subtle" disabled={rows?.length !== 200} onClick={() => setPage(page + 1)}>Trang sau</button></div>}
  </section>;
}

function rememberedScan(station, requestId) {
  try {
    const storageKey = `tmc:last-scan:${station}`;
    if (requestId) sessionStorage.setItem(storageKey, requestId);
    return sessionStorage.getItem(storageKey);
  } catch { return requestId ?? null; }
}

function Kiosk() {
  const [station, setStation] = useState('BD-IN-01');
  const [key, setKey] = useState('');
  const [token, setToken] = useState('');
  const [status, setStatus] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState(() => rememberedScan('BD-IN-01'));
  const [opsKey, setOpsKey] = useState('');
  const last = useRef(null);
  const current = () => ({ path: `/${station.slice(0, 2).toLowerCase()}/agent/v1`,
    headers: { 'X-TMC-Station': station, 'X-TMC-Station-Key': key } });

  async function run(action) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); }
    catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }

  async function submit(event) {
    event.preventDefault();
    if (!token.trim() || busy) return;
    last.current = { ...current(), body: { request_id: crypto.randomUUID(), qr_token: token.trim() } };
    setRequestId(rememberedScan(station, last.current.body.request_id));
    setToken('');
    await sendLast();
  }

  function sendLast() {
    const attempt = last.current;
    setResult(null);
    return run(async () => {
      setResult(await api(`${attempt.path}/scans`, { headers: attempt.headers, method: 'POST', body: attempt.body }));
      setNotice('Đã nhận kết quả từ Agent.');
    });
  }

  function lookup() {
    const endpoint = current();
    return run(async () => setResult(await api(`${endpoint.path}/scans/${requestId}`, { headers: endpoint.headers })));
  }

  function resetStation() { last.current = null; setResult(null); setStatus(null); setError(''); setNotice(''); setOpsKey(''); }

  function reconcile() {
    const endpoint = current();
    return run(async () => {
      await api(`${endpoint.path}/gate-commands/${result.command_id}/reconcile`,
        { method: 'POST', headers: { 'X-TMC-Ops-Key': opsKey } });
      setResult(await api(`${endpoint.path}/scans/${requestId}`, { headers: endpoint.headers }));
    });
  }

  return <>
    <div className="heading"><h1>Trạm kiểm soát</h1><p>Nhập mã từ đầu đọc hoặc dán nội dung QR trong bản demo.</p></div>
    <div className="grid">
      <form className="panel" onSubmit={submit}><h2>Nhận lượt quét</h2>
        <label htmlFor="kiosk-station">Trạm</label><select id="kiosk-station" value={station} disabled={busy} onChange={event => {
          const next = event.target.value; setStation(next); setRequestId(rememberedScan(next)); setKey(''); setToken(''); resetStation();
        }}>
          {Object.entries(FACTORIES).flatMap(([id, name]) => ['IN', 'OUT'].map(direction =>
            <option key={`${id}-${direction}`} value={`${id}-${direction}-01`}>{name} · {direction === 'IN' ? 'Vào' : 'Ra'}</option>))}
        </select>
        <label>Khóa của trạm<input type="password" value={key} disabled={busy} onChange={event => { setKey(event.target.value); resetStation(); }} required /></label>
        <label>Nội dung QR<input value={token} onChange={event => setToken(event.target.value)} autoComplete="off" spellCheck="false" required /></label>
        <div className="actions"><button disabled={busy || !key}>Gửi lượt quét</button>
          <button type="button" className="subtle" disabled={busy || !key} onClick={() => run(async () => {
            const endpoint = current(); setStatus(await api(`${endpoint.path}/status`, { headers: endpoint.headers }));
          })}>Kiểm tra trạm</button></div>
      </form>
      <section className="panel" aria-live="polite"><h2>Trạng thái lượt quét</h2>
        {status && <p className="band">{label(status.mode)} · {status.backlog} bản tin chờ đồng bộ</p>}
        {error && <p className="error" role="alert">{error}. {requestId ? 'Hãy tra cứu lượt này trước khi quét mới.' : ''}</p>}
        {notice && <p className="muted">{notice}</p>}
        {result ? <dl className="result"><div><dt>Chấm công</dt><dd>{label(result.attendance)}</dd></div>
          <div><dt>{result.attendance === 'SUPPORT_REQUIRED' ? 'Lệnh cổng trước' : 'Cổng'}</dt><dd>{label(result.gate)}</dd></div>
          <div><dt>Đồng bộ</dt><dd>{label(result.sync)}</dd></div>
          <div><dt>Chi tiết</dt><dd>{label(result.reason_code)}</dd></div></dl> : !error && <p className="empty">Kết quả sẽ xuất hiện sau khi trạm gửi một lượt quét.</p>}
        {requestId && <div className="actions"><button className="subtle" disabled={busy || !key} onClick={lookup}>Tra cứu lượt vừa gửi</button>
          {last.current && <button className="subtle" disabled={busy || !key} onClick={sendLast}>Gửi lại cùng lượt</button>}</div>}
        {result?.command_id && ['UNKNOWN', 'ACCEPTED'].includes(result.gate) && <div className="actions">
          <label>Khóa vận hành<input type="password" value={opsKey} onChange={event => setOpsKey(event.target.value)} /></label>
          <button className="subtle" disabled={busy || !opsKey} onClick={reconcile}>Xác minh lệnh cổng</button>
        </div>}
      </section>
    </div>
  </>;
}

function App() {
  const [view, setView] = useState(location.hash === '#kiosk' ? 'kiosk' : 'portal');
  useEffect(() => {
    const follow = () => setView(location.hash === '#kiosk' ? 'kiosk' : 'portal');
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, []);
  return <><header><div className="top"><a className="brand" href="#portal">TMC <span>Chấm công</span></a>
    <nav aria-label="Màn hình"><a href="#portal" aria-current={view === 'portal' ? 'page' : undefined}>Nhân viên</a>
      <a href="#kiosk" aria-current={view === 'kiosk' ? 'page' : undefined}>Trạm cổng</a></nav></div></header>
    <main><div hidden={view !== 'portal'}><Portal /></div><div hidden={view !== 'kiosk'}><Kiosk /></div></main></>;
}

createRoot(document.getElementById('root')).render(<App />);
