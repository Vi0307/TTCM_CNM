import api from './axios';

export const authApi = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  verifyResetToken: (token, email) => api.get('/auth/verify-reset-token', { params: { token, email } }),
  resetPassword: (data) => api.post('/auth/reset-password', data),
  getSocialRedirectUrl: (provider) => api.get(`/auth/social/${provider}/redirect`),
};

