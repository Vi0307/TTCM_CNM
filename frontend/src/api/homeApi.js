import axiosClient from './axiosClient.js';

let cachedHomeData = null;
let cachedNavData = null;

export function getCachedHomeData() {
  return cachedHomeData;
}

export async function fetchHomeData(signal) {
  const response = await axiosClient.get('/home', { signal });
  const data = response.data?.data ?? {
    featured_bikes: [],
    accessories: [],
    reviews: [],
  };
  cachedHomeData = data;
  return data;
}

export async function fetchNavigationData(signal) {
  if (cachedNavData) return cachedNavData;
  const response = await axiosClient.get('/navigation', { signal });
  const data = response.data?.data ?? {
    bicycle_categories: [],
    accessory_categories: [],
  };
  cachedNavData = data;
  return data;
}
