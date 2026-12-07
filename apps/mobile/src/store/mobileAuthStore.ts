import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { UserSummaryDto } from '@oms/shared';

const ACCESS_TOKEN_KEY = 'oms_access_token';
const REFRESH_TOKEN_KEY = 'oms_refresh_token';
const USER_KEY = 'oms_user_json';

interface MobileAuthState {
  user: UserSummaryDto | null;
  accessToken: string | null;
  refreshToken: string | null;
  biometricEnabled: boolean;
  darkMode: boolean;
  isReady: boolean;
  bootstrap: () => Promise<void>;
  setSession: (user: UserSummaryDto, accessToken: string, refreshToken?: string) => Promise<void>;
  clearSession: () => Promise<void>;
  setBiometricEnabled: (val: boolean) => void;
  toggleDarkMode: () => void;
}

export const useMobileAuthStore = create<MobileAuthState>((set) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  biometricEnabled: false,
  darkMode: false,
  isReady: false,

  bootstrap: async () => {
    try {
      const [accessToken, refreshToken, userJson] = await Promise.all([
        SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
        SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
        SecureStore.getItemAsync(USER_KEY),
      ]);
      set({
        accessToken,
        refreshToken,
        user: userJson ? (JSON.parse(userJson) as UserSummaryDto) : null,
        isReady: true,
      });
    } catch {
      set({ isReady: true });
    }
  },

  setSession: async (user, accessToken, refreshToken) => {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
    await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
    if (refreshToken) {
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
    }
    set((s) => ({
      user,
      accessToken,
      refreshToken: refreshToken ?? s.refreshToken,
    }));
  },

  clearSession: async () => {
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
      SecureStore.deleteItemAsync(USER_KEY),
    ]);
    set({ user: null, accessToken: null, refreshToken: null });
  },

  setBiometricEnabled: (biometricEnabled) => set({ biometricEnabled }),
  toggleDarkMode: () => set((s) => ({ darkMode: !s.darkMode })),
}));
