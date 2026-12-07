import Constants from 'expo-constants';
import { OmsApiClient } from '@oms/shared';
import { useMobileAuthStore } from '../store/mobileAuthStore';

export const MOBILE_API_URL =
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ??
  process.env.EXPO_PUBLIC_API_URL ??
  'http://localhost:4000/api/v1';

export const mobileApi = new OmsApiClient({
  baseUrl: MOBILE_API_URL,
  useCredentials: false,
  getAccessToken: () => useMobileAuthStore.getState().accessToken,
  onRefreshToken: async () => {
    const state = useMobileAuthStore.getState();
    if (!state.refreshToken) return null;
    try {
      const res = await fetch(`${MOBILE_API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: state.refreshToken, deviceInfo: 'expo-mobile' }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      if (json?.success && json.data?.accessToken && json.data?.user) {
        await state.setSession(json.data.user, json.data.accessToken, json.data.refreshToken);
        return json.data.accessToken as string;
      }
      return null;
    } catch {
      return null;
    }
  },
  onUnauthorized: () => {
    void useMobileAuthStore.getState().clearSession();
  },
});

export const mobileApiClient = mobileApi;
