<script setup lang="ts">
import { ref } from 'vue';
import { UiAlert, UiIcon } from '@tmc/ui';
import { PortalApiError, type PortalApi } from '../api.ts';

const props = defineProps<{ api: PortalApi }>();
const emit = defineEmits<{ 'logged-in': [token: string] }>();

const username = ref('');
const password = ref('');
const busy = ref(false);
const error = ref<string | null>(null);

async function submit() {
  busy.value = true;
  error.value = null;
  try {
    const s = await props.api.login(username.value.trim(), password.value);
    password.value = '';
    emit('logged-in', s.access_token);
  } catch (e) {
    error.value =
      e instanceof PortalApiError && e.kind === 'network'
        ? 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.'
        : 'Sai tên đăng nhập hoặc mật khẩu.';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <form class="ui-card login" @submit.prevent="submit">
    <div class="login-head">
      <span class="ui-brand-mark login-mark"><UiIcon name="qr-code" /></span>
      <h1 class="ui-card-title login-title">Đăng nhập</h1>
      <p class="ui-card-description">Lấy mã QR để chấm công tại cổng nhà máy.</p>
    </div>
    <div class="ui-separator" />
    <div class="ui-card-content login-body">
      <UiAlert v-if="error" tone="destructive" title="Đăng nhập không thành công">{{ error }}</UiAlert>
      <div class="ui-field">
        <label for="login-username">Tên đăng nhập</label>
        <input id="login-username" v-model="username" class="ui-input" autocomplete="username" required autocapitalize="none" placeholder="nv.an" />
      </div>
      <div class="ui-field">
        <label for="login-password">Mật khẩu</label>
        <input id="login-password" v-model="password" class="ui-input" type="password" autocomplete="current-password" required />
      </div>
      <button type="submit" class="ui-button default block" :disabled="busy">
        <UiIcon v-if="busy" name="loader" spin />
        {{ busy ? 'Đang đăng nhập…' : 'Đăng nhập' }}
      </button>
    </div>
    <div class="ui-card-footer">
      <UiIcon name="lock" />
      <span>Môi trường demo dùng tài khoản giả lập. Bản triển khai đăng nhập qua SSO (OIDC).</span>
    </div>
  </form>
</template>

<style scoped>
.login {
  width: 100%;
  max-width: 400px;
  justify-self: center;
}
.login-head {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: 28px 24px 22px;
  text-align: center;
}
.login-mark {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.625rem;
  margin-bottom: 6px;
}
.login-title {
  font-size: 1.375rem;
}
.login-body {
  display: grid;
  gap: 14px;
  padding: 22px 24px 24px;
}
.ui-card-footer {
  padding-inline: 24px;
  font-size: 0.75rem;
}
</style>
