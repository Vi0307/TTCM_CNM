import { create } from 'zustand';
import { authApi } from '../api/auth';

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
      set({ user: data.user, loading: false });
      return data.user;
    } catch {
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

