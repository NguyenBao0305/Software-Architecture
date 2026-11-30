<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import QRCode from 'qrcode';
import type { FactoryId, MeResponse } from '@tmc/contracts';
import { UiAlert, UiBadge, UiIcon, type Tone } from '@tmc/ui';
import type { PortalApi } from '../api.ts';
import { QrSession, type QrViewState } from '../qr-session.ts';

const props = defineProps<{ api: PortalApi; me: MeResponse; active: boolean }>();
const emit = defineEmits<{ 'session-expired': [] }>();

const factories = computed(() => props.me.allowed_factories);
const factory = ref<FactoryId | null>(factories.value[0]?.factory_id ?? null);
const view = ref<QrViewState | null>(null);
const svg = ref<string>('');
const remaining = ref(0);
const copied = ref(false);
const isDev = import.meta.env.DEV;

const session = new QrSession({
  issue: (f) => props.api.issueQrToken(f),
  now: () => Date.now(),
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (h) => window.clearTimeout(h as number),
  onChange: (s) => (view.value = s),
});

let ticker: number | undefined;

watch(
  () => view.value?.token,
  async (token) => {
    svg.value = token ? await QRCode.toString(token, { type: 'svg', errorCorrectionLevel: 'M', margin: 0, color: { dark: '#09090b', light: '#ffffff' } }) : '';
  },
);

watch(
  () => view.value?.phase,
  (p) => {
    if (p === 'unauthenticated') emit('session-expired');
  },
);

function startIfVisible() {
  if (factory.value && props.active && document.visibilityState === 'visible') void session.start(factory.value);
}

function onVisibility() {
  if (document.visibilityState === 'visible') startIfVisible();
  else session.stop();
}

watch(factory, () => startIfVisible());
watch(
  () => props.active,
  (a) => (a ? startIfVisible() : session.stop()),
);

onMounted(() => {
  startIfVisible();
  document.addEventListener('visibilitychange', onVisibility);
  ticker = window.setInterval(() => (remaining.value = session.view.remainingSeconds), 250);
});
onBeforeUnmount(() => {
  session.stop();
  document.removeEventListener('visibilitychange', onVisibility);
  window.clearInterval(ticker);
});

const progress = computed(() => {
  const ttl = view.value?.ttlSeconds ?? 0;
  return ttl > 0 ? Math.min(1, remaining.value / ttl) : 0;
});

const showQr = computed(() => !!view.value?.token && remaining.value > 0);
const factoryName = computed(() => factories.value.find((f) => f.factory_id === factory.value)?.name ?? factory.value ?? '');

const status = computed<{ tone: Tone; text: string; live?: boolean }>(() => {
  switch (view.value?.phase) {
    case 'active':
      return { tone: 'success', text: 'Đang hiệu lực', live: true };
    case 'offline-valid':
      return { tone: 'warning', text: 'Mất kết nối' };
    case 'expired-offline':
      return { tone: 'destructive', text: 'Hết hạn' };
    case 'forbidden':
      return { tone: 'destructive', text: 'Không có quyền' };
    case 'error':
      return { tone: 'destructive', text: 'Lỗi cấp mã' };
    default:
      return { tone: 'neutral', text: 'Đang lấy mã' };
  }
});

async function copyToken() {
  if (!view.value?.token) return;
  try {
    await navigator.clipboard.writeText(view.value.token);
    copied.value = true;
    window.setTimeout(() => (copied.value = false), 1500);
  } catch {
  }
}
</script>

<template>
  <section class="qr-view">
    <div v-if="factories.length > 1" class="ui-tabs" role="group" aria-label="Chọn nhà máy">
      <button
        v-for="f in factories"
        :key="f.factory_id"
        type="button"
        :aria-pressed="factory === f.factory_id"
        @click="factory = f.factory_id"
      >
        {{ f.name }}
      </button>
    </div>

    <UiAlert v-if="view?.phase === 'offline-valid'" tone="warning" icon="wifi-off" title="Mất kết nối — chưa đổi được mã mới">
      Mã hiện tại vẫn dùng được trong {{ remaining }} giây. Sau đó cần có mạng để lấy mã mới.
    </UiAlert>
    <UiAlert v-if="view?.phase === 'expired-offline'" tone="destructive" title="Mã đã hết hạn và không lấy được mã mới">
      Kiểm tra Wi-Fi/4G rồi bấm “Lấy mã mới”. Nếu vẫn không được, liên hệ bảo vệ hoặc bộ phận hỗ trợ tại cổng. Ảnh chụp mã cũ không còn dùng được.
    </UiAlert>
    <UiAlert v-if="view?.phase === 'forbidden'" tone="destructive" title="Không có quyền tại nhà máy này">{{ view.lastError }}</UiAlert>
    <UiAlert v-if="view?.phase === 'error'" tone="destructive" title="Máy chủ chưa cấp được mã">{{ view.lastError }}</UiAlert>

    <article class="ui-card">
      <header class="ui-card-header row">
        <div style="display: grid; gap: 2px; min-width: 0">
          <h2 class="ui-card-title">Mã chấm công</h2>
          <p class="ui-card-description"><UiIcon name="factory" class="inline-icon" />{{ factoryName }}</p>
        </div>
        <UiBadge :tone="status.tone" :live="status.live" :dot="!status.live">{{ status.text }}</UiBadge>
      </header>

      <div class="ui-card-content qr-body">
        <div class="qr-frame" :class="{ empty: !showQr }" aria-live="polite">
          <div v-if="showQr" class="qr" role="img" :aria-label="`Mã QR chấm công, còn ${remaining} giây`" v-html="svg" />
          <div v-else-if="view?.phase === 'loading' || view?.phase === 'idle' || !view" class="qr-empty">
            <UiIcon name="loader" spin />
            <span>Đang lấy mã…</span>
          </div>
          <div v-else class="qr-empty">
            <UiIcon name="qr-code" />
            <span>Không có mã hợp lệ</span>
          </div>
        </div>

        <div v-if="showQr" class="countdown">
          <div class="countdown-row">
            <span class="countdown-value ui-tabular">{{ remaining }}<small>giây</small></span>
            <span class="ui-muted countdown-note">Tự đổi mã trước khi hết hạn</span>
          </div>
          <div class="ui-progress" :class="{ warning: remaining <= 5 }">
            <span :style="{ transform: `scaleX(${progress})` }" />
          </div>
        </div>

        <div v-if="view && ['expired-offline', 'offline-valid', 'error'].includes(view.phase)" class="actions">
          <button type="button" class="ui-button default block" @click="session.retryNow()"><UiIcon name="refresh" />Lấy mã mới</button>
        </div>
      </div>

      <footer class="ui-card-footer rules">
        <span><UiIcon name="shield-check" />Dùng một lần</span>
        <span><UiIcon name="factory" />Đúng nhà máy</span>
        <span><UiIcon name="clock" />{{ view?.ttlSeconds || 30 }} giây</span>
        <button v-if="isDev && showQr" type="button" class="ui-button ghost sm dev-copy" @click="copyToken">
          <UiIcon name="copy" />{{ copied ? 'Đã chép' : 'Chép mã' }}
        </button>
      </footer>
    </article>

    <p class="ui-muted hint">Đưa mã vào đầu đọc tại kiosk. Không chụp ảnh mã để dùng sau — mã hết hạn và bị từ chối khi dùng lại.</p>
  </section>
</template>

<style scoped>
.qr-view {
  display: grid;
  gap: 12px;
}
.inline-icon {
  width: 0.875rem;
  height: 0.875rem;
  vertical-align: -2px;
  margin-right: 4px;
}
.qr-body {
  display: grid;
  justify-items: center;
  gap: 18px;
  padding-top: 18px;
}
.qr-frame {
  width: min(100%, 288px);
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  padding: 16px;
  border-radius: calc(var(--radius) + 4px);
  background: #ffffff;
  border: 1px solid hsl(var(--border));
  box-shadow: var(--shadow);
}
.qr-frame.empty {
  background: hsl(var(--muted));
  box-shadow: none;
}
.qr {
  width: 100%;
  height: 100%;
}
.qr :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}
.qr-empty {
  display: grid;
  justify-items: center;
  gap: 8px;
  color: hsl(var(--muted-foreground));
  font-size: 0.8125rem;
}
.qr-empty .ui-icon {
  width: 1.5rem;
  height: 1.5rem;
}
.countdown {
  width: min(100%, 288px);
  display: grid;
  gap: 8px;
}
.countdown-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.countdown-value {
  font-size: 1.75rem;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1;
}
.countdown-value small {
  font-size: 0.8125rem;
  font-weight: 500;
  margin-left: 4px;
  color: hsl(var(--muted-foreground));
}
.countdown-note {
  font-size: 0.75rem;
  text-align: right;
}
.actions {
  width: min(100%, 288px);
}
.rules {
  flex-wrap: wrap;
  gap: 6px 14px;
  font-size: 0.75rem;
}
.rules > span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.rules .ui-icon {
  width: 0.875rem;
  height: 0.875rem;
}
.dev-copy {
  margin-left: auto;
}
.hint {
  margin: 0;
  font-size: 0.75rem;
  text-align: center;
  padding-inline: 8px;
}
</style>
