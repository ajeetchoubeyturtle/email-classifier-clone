import { create } from 'zustand';
import api from '@/lib/api';

export const useAppStore = create((set) => ({
  // App config loaded from server
  config: null,
  statuses: [],
  priorities: [],
  tags: [],
  teams: [],
  agents: [],
  inboxes: [],

  fetchConfig: async () => {
    try {
      const { data } = await api.get('/config');
      set({ config: data.data });
    } catch {
      // ignore
    }
  },

  fetchStatuses: async () => {
    try {
      const { data } = await api.get('/statuses');
      set({ statuses: data.data || [] });
    } catch {
      // ignore
    }
  },

  fetchPriorities: async () => {
    try {
      const { data } = await api.get('/priorities');
      set({ priorities: data.data || [] });
    } catch {
      // ignore
    }
  },

  fetchTags: async () => {
    try {
      const { data } = await api.get('/tags');
      set({ tags: data.data || [] });
    } catch {
      // ignore
    }
  },

  fetchTeams: async () => {
    try {
      const { data } = await api.get('/teams');
      set({ teams: data.data || [] });
    } catch {
      // ignore
    }
  },

  fetchAgents: async () => {
    try {
      const { data } = await api.get('/agents');
      set({ agents: data.data || [] });
    } catch {
      // ignore
    }
  },

  fetchInboxes: async () => {
    try {
      const { data } = await api.get('/inboxes');
      set({ inboxes: data.data || [] });
    } catch {
      // ignore
    }
  },

  fetchAll: async () => {
    const store = useAppStore.getState();
    await Promise.all([
      store.fetchStatuses(),
      store.fetchPriorities(),
      store.fetchTags(),
      store.fetchTeams(),
      store.fetchAgents(),
      store.fetchInboxes(),
    ]);
  },
}));
