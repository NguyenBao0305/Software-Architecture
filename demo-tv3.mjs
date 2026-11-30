import http from 'node:http';
import * as iamAudit from '../packages/iam-audit/dist/index.js';

const port = Number(process.env.PORT || 4303);

// Tự động nhận diện factory handler đã export trong packages/iam-audit/src/http-handlers.ts
const handlerFactory =
  iamAudit.createIamAuditHandler ||
  iamAudit.createHttpHandler ||
  iamAudit.createDemoHttpHandler;

if (typeof handlerFactory !== 'function') {
  console.error(
    'Hay kiem tra ten ham export trong packages/iam-audit/src/http-handlers.ts va cap nhat scripts/demo-tv3.mjs'
  );
  process.exit(1);
}

const handler = handlerFactory();
const server = http.createServer((req, res) => handler(req, res));

server.listen(port, '127.0.0.1', () => {
  console.log(`TV3 Standalone IAM & Audit Server dang chay tai http://127.0.0.1:${port}`);
  console.log('Nhan Ctrl+C de dung server.');
});