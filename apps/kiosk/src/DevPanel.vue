<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { SIMULATOR_MODES, type SimulatorConfig } from '@tmc/contracts';
import { UiAlert, UiBadge, UiIcon } from '@tmc/ui';

const props = defineProps<{ factory: string }>();

const sim = ref<SimulatorConfig | null>(null);
const simLog = ref<{ total_commands: number; total_opens: number } | null>(null);
const state = ref<any>(null);
const err = ref<string | null>(null);
let t: number | undefined;

async function j(url: string, init?: RequestInit) {
  const r = await fetch(url, { ...init, headers: { 'content-type': 'application/json' } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

async function load() {
  try {
    const [c, l, s] = await Promise.all([j('/sim/control/config'), j('/sim/control/log'), j('/dev/state')]);
    sim.value = c;
    simLog.value = l;
    state.value = s;
    err.value = null;
  } catch (e) {
    err.value = String(e);
  }
}

const setSim = (p: Partial<SimulatorConfig>) => j('/sim/control/config', { method: 'PUT', body: JSON.stringify(p) }).then(load);
const agent = (action: string, body: unknown = {}) =>
  j(`/dev/agents/${props.factory}/${action}`, { method: 'POST', body: JSON.stringify(body) }).then(load);
const central = (unreachable: boolean) => j('/dev/central', { method: 'POST', body: JSON.stringify({ unreachable }) }).then(load);

onMounted(() => {
  void load();
  t = window.setInterval(load, 1500);
});
onBeforeUnmount(() => window.clearInterval(t));
</script>

<template>
  <aside class="dev" aria-label="Bảng gây lỗi (demo)">
    <header class="dev-head">
      <span class="dev-title"><UiIcon name="wrench" />Gây lỗi có kiểm soát</span>
      <UiBadge tone="warning">Demo</UiBadge>
    </header>
    <p class="ui-muted dev-hint">Chỉ có trong profile demo/test, không phải chức năng vận hành.</p>
    <UiAlert v-if="err" tone="destructive" title="Không đọc được trạng thái">{{ err }}</UiAlert>

    <section class="ui-card dev-card">
      <div class="ui-card-header">
        <h3 class="ui-card-title">Cổng · turnstile simulator</h3>
        <p class="ui-card-description">Chế độ phản hồi của bộ điều khiển.</p>
      </div>
      <div class="ui-card-content dev-body">
        <div class="mode-grid">
          <button
            v-for="m in SIMULATOR_MODES"
            :key="m"
            type="button"
            class="ui-button sm ui-mono"
            :class="sim?.mode === m ? 'default' : 'outline'"
            :aria-pressed="sim?.mode === m"
            @click="setSim({ mode: m })"
          >
            {{ m }}
          </button>
        </div>
        <dl v-if="simLog" class="kv">
          <div><dt>Lệnh nhận</dt><dd>{{ simLog.total_commands }}</dd></div>
          <div><dt>Số lần cổng mở</dt><dd>{{ simLog.total_opens }}</dd></div>
          <div><dt>API tra cứu</dt><dd>{{ sim?.queryEnabled ? 'Bật' : 'Tắt' }}</dd></div>
        </dl>
      </div>
    </section>

    <section class="ui-card dev-card">
      <div class="ui-card-header">
        <h3 class="ui-card-title">Gate Agent {{ factory }}</h3>
        <p class="ui-card-description">Mạng WAN, phản hồi và policy.</p>
      </div>
      <div class="ui-card-content dev-body">
        <div class="stack">
          <button
            type="button"
            class="ui-button sm"
            :class="state?.agents?.[factory]?.wan_up === false ? 'default' : 'outline'"
            @click="agent('wan', { up: !(state?.agents?.[factory]?.wan_up ?? true) })"
          >
            <UiIcon name="wifi-off" />{{ state?.agents?.[factory]?.wan_up === false ? 'Nối lại WAN' : 'Ngắt WAN' }}
          </button>
          <button type="button" class="ui-button outline sm" @click="agent('drop-next-response')">Mất phản hồi lượt kế tiếp</button>
          <div class="row2">
            <button type="button" class="ui-button outline sm" @click="agent('policy', { expires_in_seconds: 20 })">Policy hết hạn 20s</button>
            <button type="button" class="ui-button ghost sm" @click="agent('policy', { expires_in_seconds: null })">Khôi phục</button>
          </div>
        </div>
        <dl v-if="state" class="kv">
          <div><dt>Chế độ</dt><dd>{{ state.agents[factory].mode }}</dd></div>
          <div><dt>Công tại Agent</dt><dd>{{ state.agents[factory].events }}</dd></div>
          <div><dt>Outbox chờ</dt><dd>{{ state.agents[factory].outbox_pending }}</dd></div>
          <div><dt>Token đã dùng</dt><dd>{{ state.agents[factory].used_tokens }}</dd></div>
        </dl>
      </div>
    </section>

    <section class="ui-card dev-card">
      <div class="ui-card-header">
        <h3 class="ui-card-title">Central</h3>
        <p class="ui-card-description">Đường từ điện thoại tới trung tâm.</p>
      </div>
      <div class="ui-card-content dev-body">
        <button
          type="button"
          class="ui-button sm"
          :class="state?.central?.unreachable ? 'default' : 'outline'"
          @click="central(!state?.central?.unreachable)"
        >
          {{ state?.central?.unreachable ? 'Cho điện thoại tới Central lại' : 'Điện thoại mất đường tới Central' }}
        </button>
        <dl v-if="state" class="kv">
          <div><dt>Công đã nhận</dt><dd>{{ state.central.inbox_events }}</dd></div>
        </dl>
      </div>
    </section>
  </aside>
</template>
