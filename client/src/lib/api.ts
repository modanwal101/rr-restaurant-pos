import axios from 'axios';

export const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api',
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('rr_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: 'super_admin' | 'owner' | 'cashier' | 'kitchen';
}

export interface StoredRestaurant {
  id: string;
  name: string;
  slug: string;
  planTier: string;
  subscriptionStatus: string;
}

export const saveAuthSession = (
  token: string,
  user: StoredUser,
  restaurant: (StoredRestaurant & { _id?: string }) | null
) => {
  localStorage.setItem('rr_token', token);
  localStorage.setItem('rr_user', JSON.stringify(user));

  if (restaurant) {
    const normalized: StoredRestaurant = {
      id: restaurant.id || restaurant._id || '',
      name: restaurant.name,
      slug: restaurant.slug,
      planTier: restaurant.planTier,
      subscriptionStatus: restaurant.subscriptionStatus,
    };
    localStorage.setItem('rr_restaurant', JSON.stringify(normalized));
  }
};

export const clearAuthSession = () => {
  localStorage.removeItem('rr_token');
  localStorage.removeItem('rr_user');
  localStorage.removeItem('rr_restaurant');
};