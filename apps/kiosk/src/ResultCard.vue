<script setup lang="ts">
import { computed } from 'vue';
import { UiIcon, type IconName } from '@tmc/ui';
import type { ResultModel, ResultStatus } from './result-model.ts';

const props = defineProps<{ model: ResultModel; dismissMs: number | null }>();

const HERO_ICON: Record<ResultModel['tone'], IconName> = {
  success: 'circle-check',
  warning: 'triangle-alert',
  destructive: 'circle-x',
  busy: 'loader',
  neutral: 'circle-minus',
};
const icon = computed(() => HERO_ICON[props.model.tone]);
const dotClass = (s: ResultStatus) => (s.tone === 'busy' ? 'info' : s.tone);
</script>

<template>
  <section class="result" :class="model.tone" role="status">
    <div class="result-main">
      <span class="result-icon"><UiIcon :name="icon" :spin="model.tone === 'busy'" /></span>
      <h2 class="result-title">{{ model.headline }}</h2>
      <p v-if="model.identity" class="result-identity ui-tabular">{{ model.identity }}</p>
      <p v-if="model.reason" class="result-reason">{{ model.reason }}</p>
      <p v-if="model.action" class="result-action"><UiIcon name="info" />{{ model.action }}</p>
      <slot />
    </div>

    <footer class="result-footer">
      <ul class="result-statuses">
        <li v-for="s in model.statuses" :key="s.key" :class="dotClass(s)">
          <span class="dot" aria-hidden="true" />
          <span class="label">{{ s.label }}</span>
          <span class="text">{{ s.text }}</span>
        </li>
      </ul>
      <span v-if="model.meta" class="result-meta ui-tabular">{{ model.meta }}</span>
    </footer>

    <div v-if="dismissMs" class="result-timer" aria-hidden="true">
      <span :style="{ animationDuration: `${dismissMs}ms` }" />
    </div>
  </section>
</template>

<style scoped>
.result {
  --accent: var(--muted-foreground);
  position: relative;
  display: grid;
  grid-template-rows: 1fr auto;
  width: 100%;
  height: 100%;
  min-height: 440px;
  border-radius: inherit;
  background: hsl(var(--accent) / 0.1);
  overflow: hidden;
}
.result.success { --accent: var(--success); }
.result.warning { --accent: var(--warning); }
.result.destructive { --accent: var(--destructive); }
.result.busy { --accent: var(--info); }

.result-main {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 12px;
  padding: 40px 32px 32px;
  text-align: center;
}

.result-icon {
  display: grid;
  place-items: center;
  width: 7.5rem;
  height: 7.5rem;
  margin-bottom: 8px;
  border-radius: 999px;
  background: hsl(var(--accent));
  color: hsl(var(--background));
  box-shadow: 0 0 0 12px hsl(var(--accent) / 0.15);
}
.result-icon .ui-icon {
  width: 3.75rem;
  height: 3.75rem;
  stroke-width: 2.25;
}
.result.neutral .result-icon {
  background: hsl(var(--muted));
  color: hsl(var(--muted-foreground));
}

.result-title {
  margin: 0;
  font-size: 3rem;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.03em;
  color: hsl(var(--accent));
}
.result.neutral .result-title {
  color: hsl(var(--foreground));
}

.result-identity {
  margin: 0;
  font-size: 1.375rem;
  font-weight: 600;
  color: hsl(var(--foreground));
}

.result-reason {
  margin: 0;
  max-width: 680px;
  font-size: 1.25rem;
  color: hsl(var(--foreground));
}

.result-action {
  display: inline-flex;
  align-items: flex-start;
  gap: 8px;
  max-width: 680px;
  margin: 4px 0 0;
  font-size: 1rem;
  color: hsl(var(--muted-foreground));
  text-align: left;
}
.result-action .ui-icon {
  margin-top: 3px;
  color: hsl(var(--accent));
}

.result-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 24px;
  padding: 14px 24px;
  border-top: 1px solid hsl(var(--accent) / 0.25);
  background: hsl(var(--card) / 0.6);
}

.result-statuses {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 28px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.875rem;
}
.result-statuses li {
  --dot: var(--muted-foreground);
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.result-statuses li.success { --dot: var(--success); }
.result-statuses li.warning { --dot: var(--warning); }
.result-statuses li.destructive { --dot: var(--destructive); }
.result-statuses li.info { --dot: var(--info); }
.result-statuses .dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: hsl(var(--dot));
  box-shadow: 0 0 0 3px hsl(var(--dot) / 0.18);
}
.result-statuses .label {
  color: hsl(var(--muted-foreground));
}
.result-statuses .text {
  font-weight: 500;
}

.result-meta {
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
}

.result-timer {
  position: absolute;
  inset: auto 0 0 0;
  height: 3px;
  background: hsl(var(--accent) / 0.15);
}
.result-timer span {
  display: block;
  height: 100%;
  background: hsl(var(--accent));
  transform-origin: left;
  animation: result-countdown linear forwards;
}
@keyframes result-countdown {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}
@media (prefers-reduced-motion: reduce) {
  .result-timer {
    display: none;
  }
}

@media (max-width: 720px) {
  .result-title { font-size: 2.25rem; }
  .result-icon { width: 5.5rem; height: 5.5rem; }
  .result-icon .ui-icon { width: 2.75rem; height: 2.75rem; }
}
</style>
