import axiosClient from './axiosClient.js';

export async function fetchHomeData(signal) {
  const response = await axiosClient.get('/home', { signal });
  return response.data?.data ?? {
    featured_bikes: [],
    accessories: [],
    reviews: [],
  };
}

export async function fetchNavigationData(signal) {
  const response = await axiosClient.get('/navigation', { signal });
  return response.data?.data ?? {
    bicycle_categories: [],
    accessory_categories: [],
  };
}
