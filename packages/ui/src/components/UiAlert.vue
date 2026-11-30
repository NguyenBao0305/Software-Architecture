<script setup lang="ts">
import { computed } from 'vue';
import type { Tone } from '../tone.ts';
import type { IconName } from '../icons.ts';
import UiIcon from './UiIcon.vue';

const props = defineProps<{ tone?: Exclude<Tone, 'neutral'>; title: string; icon?: IconName }>();
const DEFAULT_ICON: Record<string, IconName> = {
  success: 'circle-check',
  warning: 'triangle-alert',
  destructive: 'circle-x',
  info: 'info',
};
const iconName = computed<IconName>(() => props.icon ?? DEFAULT_ICON[props.tone ?? 'info'] ?? 'info');
</script>

<template>
  <div class="ui-alert" :class="tone ?? 'info'" :role="tone === 'destructive' ? 'alert' : 'status'">
    <UiIcon :name="iconName" />
    <p class="ui-alert-title">{{ title }}</p>
    <p class="ui-alert-description"><slot /></p>
  </div>
</template>
