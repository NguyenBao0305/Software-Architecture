<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { MeResponse } from '@tmc/contracts';
import { UiAlert, UiIcon } from '@tmc/ui';
import { createPortalApi, PortalApiError } from './api.ts';
import { fallbackMe } from './factories.ts';
import LoginView from './components/LoginView.vue';
import QrView from './components/QrView.vue';
import HistoryView from './components/HistoryView.vue';

const SESSION_KEY = 'tmc.portal.session';
const accessToken = ref<string | null>(sessionStorage.getItem(SESSION_KEY));
const me = ref<MeResponse | null>(null);
const tab = ref<'qr' | 'history'>('qr');
const online = ref(navigator.onLine);
const bootError = ref<string | null>(null);

const api = createPortalApi({ getAccessToken: () => accessToken.value });

function setToken(t: string | null) {
  accessToken.value = t;
  if (t) sessionStorage.setItem(SESSION_KEY, t);
  else sessionStorage.removeItem(SESSION_KEY);
}

async function loadMe() {
  bootError.value = null;
  try {
    me.value = await api.me();
  } catch (e) {
    if (e instanceof PortalApiError && (e.status === 404 || e.status === 501)) me.value = fallbackMe();
    else if (e instanceof PortalApiError && e.kind === 'unauthenticated') setToken(null);
    else bootError.value = 'Chưa tải được thông tin tài khoản. Kiểm tra kết nối mạng rồi thử lại.';
  }
}

async function onLoggedIn(token: string) {
  setToken(token);
  await loadMe();
}

async function logout() {
  try {
    await api.logout();
  } catch {
  }
  setToken(null);
  me.value = null;
}

function onSessionExpired() {
  setToken(null);
  me.value = null;
}

const updateOnline = () => (online.value = navigator.onLine);
onMounted(() => {
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);
  if (accessToken.value) void loadMe();
});
onBeforeUnmount(() => {
  window.removeEventListener('online', updateOnline);
  window.removeEventListener('offline', updateOnline);
});

const signedIn = computed(() => !!accessToken.value && !!me.value);
const subtitle = computed(() =>
  me.value?.employee_id ? `${me.value.display_name} · ${me.value.employee_id}` : 'Cổng nhân viên',
);
</script>

<template>
  <div class="app-shell">
    <header class="app-header">
      <div class="app-header-inner">
        <div class="brand">
          <span class="ui-brand-mark"><UiIcon name="qr-code" /></span>
          <span class="brand-text">
            <strong>TMC Chấm công</strong>
            <span>{{ subtitle }}</span>
          </span>
        </div>
        <button v-if="signedIn" type="button" class="ui-button ghost icon" aria-label="Đăng xuất" title="Đăng xuất" @click="logout">
          <UiIcon name="log-out" />
        </button>
      </div>
    </header>

    <main class="app-main" :class="{ centered: !accessToken }">
      <UiAlert v-if="!online" tone="warning" icon="wifi-off" title="Thiết bị đang mất mạng">
        Không xin được mã mới. Mã đang hiển thị (nếu còn) chỉ dùng được tới khi hết giờ.
      </UiAlert>

      <LoginView v-if="!accessToken" :api="api" @logged-in="onLoggedIn" />

      <div v-else-if="!me" class="ui-card">
        <div class="ui-card-content" style="display: grid; gap: 12px">
          <template v-if="bootError">
            <UiAlert tone="destructive" title="Không tải được tài khoản">{{ bootError }}</UiAlert>
            <button type="button" class="ui-button outline" @click="loadMe"><UiIcon name="refresh" />Thử lại</button>
          </template>
          <template v-else>
            <div class="ui-skeleton" style="height: 20px; width: 60%" />
            <div class="ui-skeleton" style="height: 260px" />
          </template>
        </div>
      </div>

      <template v-else>
        <QrView v-show="tab === 'qr'" :api="api" :me="me" :active="tab === 'qr'" @session-expired="onSessionExpired" />
        <HistoryView v-if="tab === 'history'" :api="api" @session-expired="onSessionExpired" />
      </template>
    </main>

    <nav v-if="signedIn" class="tabbar" aria-label="Điều hướng">
      <div class="tabbar-inner">
        <button type="button" :aria-current="tab === 'qr' ? 'page' : undefined" @click="tab = 'qr'">
          <UiIcon name="qr-code" />Mã QR
        </button>
        <button type="button" :aria-current="tab === 'history' ? 'page' : undefined" @click="tab = 'history'">
          <UiIcon name="history" />Lịch sử công
        </button>
      </div>
    </nav>
  </div>
</template>
