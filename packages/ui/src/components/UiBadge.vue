<script setup lang="ts">
import type { Tone } from '../tone.ts';
import type { IconName } from '../icons.ts';
import UiIcon from './UiIcon.vue';

defineProps<{ tone?: Tone; dot?: boolean; live?: boolean; icon?: IconName; meta?: string; size?: 'lg' }>();
</script>

<template>
  <span class="ui-badge" :class="[tone ?? 'neutral', size, { live }]">
    <span class="main">
      <span v-if="dot || live" class="dot" aria-hidden="true" />
      <UiIcon v-else-if="icon" :name="icon" />
      <slot />
    </span>
    <span v-if="meta || $slots.meta" class="meta"><slot name="meta">{{ meta }}</slot></span>
  </span>
</template>
