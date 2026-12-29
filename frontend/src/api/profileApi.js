import axiosClient from './axiosClient.js';

export async function updateProfileApi(payload) {
  const response = await axiosClient.put('/profile', payload);
  return response.data;
}

export async function updatePasswordApi(payload) {
  const response = await axiosClient.put('/profile/password', payload);
  return response.data;
}
