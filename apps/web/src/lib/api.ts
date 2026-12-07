import { OmsApiClient } from '@oms/shared';
import { useAuthStore } from '../store/authStore';

export const API_BASE_URL = import.meta.env.VITE_API_URL ?? '/api/v1';

export const apiClient = new OmsApiClient({
  baseUrl: API_BASE_URL,
  useCredentials: true,
  getAccessToken: () => useAuthStore.getState().accessToken,
  onRefreshToken: async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) return null;
      const json = await res.json();
      if (json?.success && json.data?.accessToken) {
        useAuthStore.getState().setSession(json.data.user ?? null, json.data.accessToken);
        return json.data.accessToken as string;
      }
      return null;
    } catch {
      return null;
    }
  },
  onUnauthorized: () => {
    useAuthStore.getState().clearSession();
  },
});
