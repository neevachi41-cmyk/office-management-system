import { create } from 'zustand';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant?: 'info' | 'success' | 'warning' | 'error';
}

interface UiState {
  theme: 'light' | 'dark';
  sidebarOpen: boolean;
  toasts: ToastItem[];
  toggleTheme: () => void;
  setSidebarOpen: (open: boolean) => void;
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const initialTheme =
  typeof window !== 'undefined' && localStorage.getItem('oms-theme') === 'dark' ? 'dark' : 'light';

if (typeof document !== 'undefined' && initialTheme === 'dark') {
  document.documentElement.classList.add('dark');
}

export const useUiStore = create<UiState>((set) => ({
  theme: initialTheme,
  sidebarOpen: false,
  toasts: [],
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('oms-theme', next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      return { theme: next };
    }),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  addToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, 5000);
  },
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));
