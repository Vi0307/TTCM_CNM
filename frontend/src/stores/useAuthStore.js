import { create } from 'zustand';
import { authApi } from '../api/auth';

export function handleLockedAccount(error) {
  if (error.response?.status !== 403 || error.response.data?.code !== 'account_locked') {
    return false;
  }

  // Phản hồi muộn của phiên cũ không được đăng xuất tài khoản vừa đăng nhập.
  const token = localStorage.getItem('auth_token') || localStorage.getItem('token') || localStorage.getItem('access_token');
  if (!token || error.config?.headers?.Authorization !== `Bearer ${token}`) return true;

  localStorage.removeItem('auth_token');
  localStorage.removeItem('token');
  localStorage.removeItem('access_token');
  useAuthStore.setState({ user: null, token: null, loading: false });
  window.location.replace('/login?error=account_locked');
  return true;
}

const useAuthStore = create((set) => ({
  user: null,
  token: localStorage.getItem('auth_token') || null,
  loading: false,

  setUser: (user) => set({ user }),

  setToken: (token) => {
    if (token) {
      localStorage.setItem('auth_token', token);
    } else {
      localStorage.removeItem('auth_token');
    }
    set({ token });
  },

  fetchMe: async () => {
    const token = localStorage.getItem('auth_token');
    if (!token) {
      set({ user: null, token: null });
      return null;
    }
    set({ loading: true });
    try {
      const { data } = await authApi.me();
      if (localStorage.getItem('auth_token') !== token) return null;
      set({ user: data.user, loading: false });
      return data.user;
    } catch (error) {
      if (handleLockedAccount(error)) return null;
      localStorage.removeItem('auth_token');
      set({ user: null, token: null, loading: false });
      return null;
    }
  },

  login: async (credentials) => {
    const { data } = await authApi.login(credentials);
    localStorage.setItem('auth_token', data.token);
    set({ user: data.user, token: data.token });
    return data;
  },

  register: async (payload) => {
    const { data } = await authApi.register(payload);
    localStorage.setItem('auth_token', data.token);
    set({ user: data.user, token: data.token });
    return data;
  },

  logout: async () => {
    try {
      await authApi.logout();
    } catch {
      // Ignore error if token already expired
    } finally {
      localStorage.removeItem('auth_token');
      set({ user: null, token: null });
    }
  },
}));

export default useAuthStore;

