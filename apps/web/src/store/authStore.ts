import { create } from 'zustand';
import { UserSummaryDto } from '@oms/shared';

interface AuthState {
  user: UserSummaryDto | null;
  accessToken: string | null;
  isBootstrapped: boolean;
  setSession: (user: UserSummaryDto | null, accessToken: string | null) => void;
  setBootstrapped: (val: boolean) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  isBootstrapped: false,
  setSession: (user, accessToken) => set({ user, accessToken }),
  setBootstrapped: (val) => set({ isBootstrapped: val }),
  clearSession: () => set({ user: null, accessToken: null }),
}));
