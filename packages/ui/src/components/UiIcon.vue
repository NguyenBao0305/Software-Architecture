<script setup lang="ts">
import { computed } from 'vue';
import { ICONS, type IconName } from '../icons.ts';

const props = defineProps<{ name: IconName; spin?: boolean; label?: string }>();
const body = computed(() => ICONS[props.name]);
</script>

<template>
  <svg
    class="ui-icon"
    :class="{ 'ui-spin': spin }"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
    v-html="body"
  />
</template>
