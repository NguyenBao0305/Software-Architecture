export function renderStatusPage(controlEnabled: boolean): string {
  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TMC · Turnstile simulator</title>
<style>
  :root{color-scheme:light dark;--fg:#1b1f24;--muted:#5b6470;--bg:#f6f7f9;--card:#fff;--line:#d9dde3;--ok:#1f7a4d;--warn:#9a6200;--bad:#b42318}
  @media (prefers-color-scheme:dark){:root{--fg:#e6e8eb;--muted:#9aa3ad;--bg:#14171a;--card:#1c2024;--line:#2e343a;--ok:#5cc394;--warn:#e0a84a;--bad:#f0837a}}
  body{margin:0;font:14px/1.45 system-ui,sans-serif;background:var(--bg);color:var(--fg)}
  main{max-width:1000px;margin:0 auto;padding:24px}
  h1{font-size:20px;margin:0 0 4px}.sub{color:var(--muted);margin:0 0 20px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px;margin-bottom:16px}
  .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  button{font:inherit;padding:6px 10px;border-radius:6px;border:1px solid var(--line);background:var(--card);color:var(--fg);cursor:pointer}
  button[aria-pressed=true]{border-color:var(--fg);font-weight:600}
  table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
  th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);white-space:nowrap}
  th{color:var(--muted);font-weight:500}
  .EXECUTED{color:var(--ok)}.RECEIVED{color:var(--warn)}.REJECTED,.EXPIRED{color:var(--bad)}
  .kpi{font-size:28px;font-weight:600}
</style></head>
<body><main>
<h1>Turnstile simulator</h1>
<p class="sub">Controller cổng mô phỏng của TMC — không phải thiết bị/API của nhà cung cấp thật.</p>
<div class="card row" id="kpis"></div>
${controlEnabled ? '<div class="card"><div class="row" id="modes"></div><div class="row" style="margin-top:8px"><label><input type="checkbox" id="q"> Bật API tra cứu trạng thái (capability query_status)</label><button id="reset">Xoá log</button></div></div>' : '<div class="card">/control đang tắt (không ở profile kiểm thử).</div>'}
<div class="card"><table><thead><tr><th>command_id</th><th>Trạm</th><th>Chiều</th><th>Trạng thái</th><th>Số lần mở</th><th>Số lần nhận</th><th>Chế độ lúc nhận</th><th>Nhận lúc</th></tr></thead><tbody id="rows"></tbody></table></div>
</main>
<script>
const MODES=['executed','accepted-only','rejected','delayed','timeout','response-lost'];
const ctl=${controlEnabled};
async function put(p){await fetch('/control/config',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(p)});load()}
async function load(){
  if(!ctl){return}
  const [cfg,log]=await Promise.all([fetch('/control/config').then(r=>r.json()),fetch('/control/log').then(r=>r.json())]);
  document.getElementById('kpis').innerHTML='<div><div class="sub" style="margin:0">Chế độ</div><div class="kpi">'+cfg.mode+'</div></div><div style="margin-left:32px"><div class="sub" style="margin:0">Lệnh đã nhận</div><div class="kpi">'+log.total_commands+'</div></div><div style="margin-left:32px"><div class="sub" style="margin:0">Số lần cổng mở</div><div class="kpi">'+log.total_opens+'</div></div>';
  document.getElementById('modes').innerHTML=MODES.map(m=>'<button aria-pressed="'+(m===cfg.mode)+'" data-m="'+m+'">'+m+'</button>').join('');
  document.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>put({mode:b.dataset.m}));
  const q=document.getElementById('q');q.checked=cfg.queryEnabled;q.onchange=()=>put({queryEnabled:q.checked});
  document.getElementById('rows').innerHTML=log.commands.slice(0,50).map(c=>'<tr><td>'+c.command_id.slice(0,13)+'…</td><td>'+c.station_id+'</td><td>'+c.direction+'</td><td class="'+c.state+'">'+c.state+(c.reason?' ('+c.reason+')':'')+'</td><td>'+c.open_count+'</td><td>'+c.delivery_count+'</td><td>'+c.mode_at_receipt+'</td><td>'+new Date(c.received_at).toLocaleTimeString('vi-VN')+'</td></tr>').join('');
}
if(ctl){document.getElementById('reset').onclick=()=>fetch('/control/reset',{method:'POST'}).then(load);load();setInterval(load,1000)}
</script></body></html>`;
}
