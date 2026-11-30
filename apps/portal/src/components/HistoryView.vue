<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { AttendanceHistoryPage, GateStatus } from '@tmc/contracts';
import { UiAlert, UiBadge, UiIcon, type Tone } from '@tmc/ui';
import { PortalApiError, type PortalApi } from '../api.ts';
import { dayKey, formatDay, formatTime } from '../format.ts';

const props = defineProps<{ api: PortalApi }>();
const emit = defineEmits<{ 'session-expired': [] }>();

const page = ref(1);
const data = ref<AttendanceHistoryPage | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);
const PAGE_SIZE = 20;

async function load(p = page.value) {
  loading.value = true;
  error.value = null;
  try {
    data.value = await props.api.history(p, PAGE_SIZE);
    page.value = p;
  } catch (e) {
    if (e instanceof PortalApiError && e.kind === 'unauthenticated') emit('session-expired');
    else error.value = e instanceof PortalApiError && e.kind === 'network' ? 'Mất kết nối, chưa tải được lịch sử.' : 'Máy chủ lỗi khi tải lịch sử.';
  } finally {
    loading.value = false;
  }
}

onMounted(() => load(1));

const groups = computed(() => {
  const out: { key: string; label: string; items: AttendanceHistoryPage['items'] }[] = [];
  for (const it of data.value?.items ?? []) {
    const k = dayKey(it.occurred_at);
    let g = out.find((x) => x.key === k);
    if (!g) out.push((g = { key: k, label: formatDay(it.occurred_at), items: [] }));
    g.items.push(it);
  }
  return out;
});

const pages = computed(() => (data.value ? Math.max(1, Math.ceil(data.value.pagination.total / data.value.pagination.limit)) : 1));

const GATE: Partial<Record<GateStatus, { tone: Tone; text: string }>> = {
  ACCEPTED: { tone: 'warning', text: 'Cổng chưa xác nhận' },
  UNKNOWN: { tone: 'warning', text: 'Cổng chưa rõ' },
  REJECTED: { tone: 'destructive', text: 'Cổng không mở' },
  FAILED: { tone: 'destructive', text: 'Cổng không mở' },
  PENDING: { tone: 'info', text: 'Đang mở cổng' },
  DISPATCHING: { tone: 'info', text: 'Đang mở cổng' },
};
</script>

<template>
  <section class="history">
    <article class="ui-card">
      <header class="ui-card-header row">
        <div style="display: grid; gap: 2px">
          <h2 class="ui-card-title">Lịch sử chấm công</h2>
          <p class="ui-card-description">
            Giờ Việt Nam, theo thời điểm quét.
            <template v-if="data"> {{ data.pagination.total }} lượt.</template>
          </p>
        </div>
        <button type="button" class="ui-button outline sm" :disabled="loading" @click="load()">
          <UiIcon name="refresh" :spin="loading" />Tải lại
        </button>
      </header>
      <div class="ui-card-content note">
        <UiIcon name="info" />
        <span>Lượt vừa quét có thể chưa hiện nếu nhà máy chưa đồng bộ về trung tâm.</span>
      </div>
    </article>

    <UiAlert v-if="error" tone="destructive" title="Không tải được lịch sử">{{ error }}</UiAlert>

    <article v-if="loading && !data" class="ui-card">
      <div class="ui-card-content" style="display: grid; gap: 10px">
        <div v-for="n in 4" :key="n" class="ui-skeleton" style="height: 40px" />
      </div>
    </article>

    <article v-else-if="data && data.items.length === 0" class="ui-card empty">
      <div class="ui-card-content empty-body">
        <span class="empty-icon"><UiIcon name="calendar-days" /></span>
        <p class="ui-card-title">Chưa có lượt chấm công</p>
        <p class="ui-card-description">Các lượt đã đồng bộ về trung tâm sẽ hiện ở đây.</p>
      </div>
    </article>

    <article v-for="g in groups" :key="g.key" class="ui-card">
      <header class="day-head">
        <span class="ui-label day-label">{{ g.label }}</span>
        <span class="ui-muted ui-tabular" style="font-size: 0.75rem">{{ g.items.length }} lượt</span>
      </header>
      <ul class="rows">
        <li v-for="it in g.items" :key="it.event_id">
          <span class="dir" :class="it.direction === 'IN' ? 'in' : 'out'">
            <UiIcon :name="it.direction === 'IN' ? 'arrow-in' : 'arrow-out'" />
          </span>
          <span class="main">
            <span class="time ui-tabular">{{ formatTime(it.occurred_at) }}</span>
            <span class="ui-muted sub">{{ it.direction === 'IN' ? 'Vào' : 'Ra' }} · {{ it.station_id }}</span>
          </span>
          <span class="tags">
            <UiBadge v-if="GATE[it.gate_status]" :tone="GATE[it.gate_status]!.tone" dot>{{ GATE[it.gate_status]!.text }}</UiBadge>
            <UiBadge v-if="it.mode === 'OFFLINE'" tone="neutral" icon="wifi-off">Mất WAN</UiBadge>
          </span>
        </li>
      </ul>
    </article>

    <div v-if="data && pages > 1" class="pager">
      <button type="button" class="ui-button outline sm icon" :disabled="page <= 1 || loading" aria-label="Trang trước" @click="load(page - 1)">
        <UiIcon name="chevron-left" />
      </button>
      <span class="ui-muted ui-tabular">Trang {{ page }} / {{ pages }}</span>
      <button type="button" class="ui-button outline sm icon" :disabled="page >= pages || loading" aria-label="Trang sau" @click="load(page + 1)">
        <UiIcon name="chevron-right" />
      </button>
    </div>
  </section>
</template>

<style scoped>
.history {
  display: grid;
  gap: 12px;
}
.note {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding-top: 12px;
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
}
.note .ui-icon {
  width: 0.875rem;
  height: 0.875rem;
  margin-top: 2px;
}
.day-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid hsl(var(--border));
}
.day-label {
  text-transform: none;
  letter-spacing: 0;
  font-size: 0.8125rem;
  color: hsl(var(--foreground));
}
.day-label::first-letter {
  text-transform: uppercase;
}
.rows {
  list-style: none;
  margin: 0;
  padding: 0;
}
.rows li {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
}
.rows li + li {
  border-top: 1px solid hsl(var(--border));
}
.dir {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: var(--radius);
}
.dir.in {
  background: hsl(var(--success-soft));
  color: hsl(var(--success));
}
.dir.out {
  background: hsl(var(--muted));
  color: hsl(var(--muted-foreground));
}
.main {
  display: grid;
  min-width: 0;
}
.time {
  font-weight: 600;
  font-size: 0.9375rem;
}
.sub {
  font-size: 0.75rem;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px;
}
.empty-body {
  display: grid;
  justify-items: center;
  gap: 4px;
  padding-block: 32px;
  text-align: center;
}
.empty-icon {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  margin-bottom: 8px;
  border-radius: 999px;
  background: hsl(var(--muted));
  color: hsl(var(--muted-foreground));
}
.empty-icon .ui-icon {
  width: 1.25rem;
  height: 1.25rem;
}
.pager {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 12px;
  font-size: 0.8125rem;
}
</style>
