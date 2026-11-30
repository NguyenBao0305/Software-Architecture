<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { ScanResult, StationStatus } from '@tmc/contracts';
import { UiBadge, UiIcon, type Tone } from '@tmc/ui';
import { HidScannerBuffer } from './hid-scanner.ts';
import { localStoragePendingStore, ScanClient, type KioskOutcome } from './scan-client.ts';
import { present } from './present.ts';
import { failure, fromScan, uncertain, type ResultModel } from './result-model.ts';
import DevPanel from './DevPanel.vue';
import ResultCard from './ResultCard.vue';

const params = new URLSearchParams(location.search);
const stationId = params.get('station') ?? 'BD-IN-01';
const stationKey = params.get('key') ?? `dev-key-${stationId}`;
const showDev = import.meta.env.DEV || params.get('dev') === '1';

const store = localStoragePendingStore(localStorage, stationId);
type Phase = 'idle' | 'working' | 'result' | 'uncertain' | 'error';
const phase = ref<Phase>('idle');
const progressText = ref('');
const result = ref<ScanResult | null>(null);
const message = ref('');
const station = ref<StationStatus | null>(null);
const stationError = ref(false);
const stationUnsupported = ref(false);
const lastHttp = ref<number | undefined>(undefined);
const manual = ref('');
const pendingCount = ref(store.list().length);
const latencyMs = ref<number | null>(null);
const now = ref(new Date());

const client = new ScanClient({
  credential: { station_id: stationId, key: stationKey },
  store,
  onProgress: (p) => {
    progressText.value =
      p.phase === 'sending' ? 'Đang xử lý…' : p.phase === 'retrying' ? `Mất kết nối, đang gửi lại (lần ${p.attempt})…` : 'Đang tra cứu kết quả lượt trước…';
  },
});

let resetTimer: number | undefined;
let stationTimer: number | undefined;
let clockTimer: number | undefined;
let busy = false;

const dismissMs = ref<number | null>(null);
const resultKey = ref(0);

function scheduleIdle(ms: number) {
  dismissMs.value = ms;
  resultKey.value++;
  window.clearTimeout(resetTimer);
  resetTimer = window.setTimeout(() => {
    phase.value = 'idle';
    result.value = null;
  }, ms);
}

async function handle(outcome: KioskOutcome, startedAt: number) {
  latencyMs.value = Math.round(performance.now() - startedAt);
  pendingCount.value = store.list().length;
  switch (outcome.kind) {
    case 'result':
      result.value = outcome.result;
      phase.value = 'result';
      scheduleIdle(8000);
      lastHttp.value = outcome.http;
      if (station.value?.gate_capabilities.query_status !== false) {
        void client.followGate(outcome.result, {
          onUpdate: (r) => {
            if (result.value?.request_id === r.request_id) result.value = r;
          },
        });
      }
      break;
    case 'uncertain':
      dismissMs.value = null;
      resultKey.value++;
      phase.value = 'uncertain';
      message.value = outcome.request.request_id;
      break;
    case 'conflict':
    case 'bad-request':
    case 'device-error':
      phase.value = 'error';
      message.value = outcome.message;
      scheduleIdle(6000);
      break;
  }
}

async function scan(code: string) {
  if (busy || !code.trim()) return;
  busy = true;
  window.clearTimeout(resetTimer);
  phase.value = 'working';
  progressText.value = 'Đang xử lý…';
  const t0 = performance.now();
  try {
    await handle(await client.submit(code), t0);
  } finally {
    busy = false;
  }
}

async function resumePending() {
  const list = store.list();
  if (busy || list.length === 0) return;
  busy = true;
  phase.value = 'working';
  progressText.value = 'Đang xác nhận lượt quét chưa rõ kết quả…';
  const t0 = performance.now();
  try {
    let last: KioskOutcome | null = null;
    for (const req of list) last = await client.deliver(req);
    if (last) await handle(last, t0);
  } finally {
    busy = false;
  }
}

function submitManual() {
  const v = manual.value;
  manual.value = '';
  void scan(v);
}

const hid = new HidScannerBuffer({ onScan: (c) => void scan(c) });
function onKey(e: KeyboardEvent) {
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.tagName === 'SELECT')) return;
  if (hid.feed(e.key, e.timeStamp)) e.preventDefault();
}

async function refreshStation() {
  try {
    const s = await client.station();
    stationUnsupported.value = s === null;
    station.value = s;
    stationError.value = false;
    if (store.list().length && phase.value === 'idle') void resumePending();
  } catch {
    stationError.value = true;
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey);
  void refreshStation();
  stationTimer = window.setInterval(refreshStation, 3000);
  clockTimer = window.setInterval(() => (now.value = new Date()), 1000);
  if (store.list().length) void resumePending();
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  window.clearInterval(stationTimer);
  window.clearInterval(clockTimer);
  window.clearTimeout(resetTimer);
});

const model = computed<ResultModel | null>(() => {
  if (phase.value === 'uncertain') return uncertain();
  if (phase.value === 'error') return failure(message.value);
  if (phase.value === 'result' && result.value) {
    return fromScan(result.value, present(result.value, station.value?.agent_mode, lastHttp.value), {
      time: fmtTime(result.value.occurred_at),
      latencyMs: latencyMs.value,
    });
  }
  return null;
});

const mode = computed<{ text: string; tone: Tone; live?: boolean }>(() => {
  if (stationError.value) return { text: 'Mất kết nối Agent', tone: 'destructive' };
  if (stationUnsupported.value) return { text: 'Chưa có trạng thái Agent', tone: 'neutral' };
  switch (station.value?.agent_mode) {
    case 'ONLINE':
      return { text: 'Trực tuyến', tone: 'success', live: true };
    case 'LOCAL':
      return { text: 'Cục bộ — mất WAN', tone: 'warning', live: true };
    case 'HALTED':
      return { text: 'Tạm ngừng nhận quét', tone: 'destructive' };
    default:
      return { text: 'Đang kết nối', tone: 'neutral' };
  }
});

const fmtTime = (d: Date | string) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(d));
const fmtDate = (d: Date) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
</script>

<template>
  <div class="kiosk" :class="{ 'with-dev': showDev }">
    <div class="screen">
      <header class="ui-card topbar">
        <div class="station">
          <span class="ui-brand-mark station-mark"><UiIcon name="scan" /></span>
          <div class="station-text">
            <h1>Trạm {{ stationId }}</h1>
            <p class="ui-muted"><template v-if="station">{{ station.factory_name }}</template><template v-else>TMC · kiểm soát ra vào</template></p>
          </div>
          <UiBadge v-if="station" :tone="station.direction === 'IN' ? 'success' : 'info'" :icon="station.direction === 'IN' ? 'arrow-in' : 'arrow-out'" :meta="station.factory_id">
            {{ station.direction === 'IN' ? 'Cổng VÀO' : 'Cổng RA' }}
          </UiBadge>
        </div>

        <div class="stats">
          <div class="ui-stat">
            <span class="ui-label">Agent</span>
            <UiBadge :tone="mode.tone" :live="mode.live" :dot="!mode.live">{{ mode.text }}</UiBadge>
          </div>
          <div v-if="station" class="ui-stat">
            <span class="ui-label">Policy tới</span>
            <span class="value">{{ fmtTime(station.policy_expires_at) }}</span>
          </div>
          <div v-if="station" class="ui-stat">
            <span class="ui-label">Chờ đồng bộ</span>
            <span class="value">{{ station.outbox_pending }}</span>
          </div>
          <div v-if="pendingCount" class="ui-stat">
            <span class="ui-label">Chưa xác nhận</span>
            <span class="value warn-text">{{ pendingCount }}</span>
          </div>
          <div class="ui-stat clock">
            <span class="value ui-tabular">{{ fmtTime(now) }}</span>
            <span class="ui-muted date">{{ fmtDate(now) }}</span>
          </div>
        </div>
      </header>

      <main class="ui-card stage" :class="{ 'has-result': phase !== 'idle' && phase !== 'working' && !!model }" aria-live="assertive">
        <div v-if="phase === 'idle'" class="idle">
          <div class="scan-visual" aria-hidden="true">
            <UiIcon name="qr-code" />
            <span class="sweep" />
          </div>
          <h2>Đưa mã QR vào đầu đọc</h2>
          <p class="ui-muted">Mở ứng dụng TMC trên điện thoại để hiển thị mã. Mỗi mã chỉ dùng một lần.</p>
        </div>

        <div v-else-if="phase === 'working'" class="idle">
          <div class="scan-visual busy" aria-hidden="true"><UiIcon name="loader" spin /></div>
          <h2>{{ progressText }}</h2>
          <p class="ui-muted">Vui lòng giữ nguyên, không quét mã khác.</p>
        </div>

        <ResultCard v-else-if="model" :key="resultKey" :model="model" :dismiss-ms="dismissMs">
          <button v-if="phase === 'uncertain'" type="button" class="ui-button outline lg retry" @click="resumePending"><UiIcon name="refresh" />Tra cứu lại ngay</button>
        </ResultCard>
      </main>

      <form class="ui-card manual" @submit.prevent="submitManual">
        <label for="manual" class="ui-label"><UiIcon name="keyboard" />Mô phỏng đầu đọc</label>
        <input id="manual" v-model="manual" class="ui-input lg ui-mono" autocomplete="off" spellcheck="false" placeholder="Dán chuỗi QR rồi nhấn Enter" />
        <button type="submit" class="ui-button default lg" :disabled="!manual.trim() || phase === 'working'"><UiIcon name="scan" />Quét</button>
      </form>
    </div>

    <DevPanel v-if="showDev" :factory="stationId.slice(0, 2)" />
  </div>
</template>
