import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import api from '@/lib/api';

export const useAuthStore = create(
  persist(
    (set, get) => ({
      user: null,
      csrfToken: null,
      permissions: [],
      isAuthenticated: false,

      login: async (email, password) => {
        const { data } = await api.post('/auth/login', { email, password });
        const d = data.data;
        set({
          user: d.user,
          csrfToken: d.csrf_token,
          permissions: d.permissions || [],
          isAuthenticated: true,
        });
        return d;
      },

      logout: async () => {
        try {
          await api.post('/auth/logout');
        } catch {
          // ignore
        }
        set({ user: null, csrfToken: null, permissions: [], isAuthenticated: false });
      },

      updateProfile: (updates) => {
        set((s) => ({ user: { ...s.user, ...updates } }));
      },

      hasPermission: (perm) => {
        return get().permissions.includes(perm);
      },

      hasAnyPermission: (...perms) => {
        const current = get().permissions;
        return perms.some((p) => current.includes(p));
      },
    }),
    {
      name: 'libredesk-auth',
      partialize: (state) => ({
        user: state.user,
        csrfToken: state.csrfToken,
        permissions: state.permissions,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
