import { createServer } from 'node:http';
import { DemoDirectory, SessionService, handleAttendanceScope, handleDevLogin, handleDevLogout, handleMe } from '@tmc/iam-audit';

const sessions = new SessionService(new DemoDirectory());
const port = Number(process.env.PORT ?? 4303);

async function handle(req) {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  const authorization = req.headers.authorization;
  if (req.method === 'POST' && pathname === '/api/v1/dev/login') {
    const chunks = [];
    let size = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > 8192) {
        req.resume();
        return { status: 413, body: { error: 'PAYLOAD_TOO_LARGE' } };
      }
      chunks.push(chunk);
    }
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { status: 400, body: { error: 'BAD_JSON' } };
    return handleDevLogin(sessions, input);
  }
  if (req.method === 'POST' && pathname === '/api/v1/dev/logout') return handleDevLogout(sessions, authorization);
  if (req.method === 'GET' && pathname === '/api/v1/me') return handleMe(sessions, authorization);
  if (req.method === 'GET' && pathname === '/api/v1/dev/attendance-scope') {
    return handleAttendanceScope(sessions, authorization, {
      employeeId: searchParams.get('employee_id') ?? undefined,
      factoryId: searchParams.get('factory_id') ?? undefined,
    }, 'scope');
  }
  return { status: 404, body: { error: 'NOT_FOUND' } };
}

createServer(async (req, res) => {
  let result;
  try { result = await handle(req); }
  catch (error) {
    result = error instanceof SyntaxError ? { status: 400, body: { error: 'BAD_JSON' } }
      : { status: 500, body: { error: 'INTERNAL' } };
  }
  res.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(result.body));
}).listen(port, '127.0.0.1', () => console.log(`TV3 Demo IAM http://127.0.0.1:${port}`));
