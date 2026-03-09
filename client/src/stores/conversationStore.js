import { create } from 'zustand';
import api from '@/lib/api';

export const useConversationStore = create((set, get) => ({
  conversations: [],
  currentConversation: null,
  messages: [],
  filters: {
    status: null,
    assignee: null,
    team: null,
    inbox: null,
    tag: null,
    sort: 'newest',
  },
  page: 1,
  totalCount: 0,
  loading: false,

  setFilters: (filters) => {
    set((s) => ({ filters: { ...s.filters, ...filters }, page: 1 }));
  },

  resetFilters: () => {
    set({
      filters: { status: null, assignee: null, team: null, inbox: null, tag: null, sort: 'newest' },
      page: 1,
    });
  },

  setPage: (page) => set({ page }),

  fetchConversations: async (type = 'all') => {
    set({ loading: true });
    try {
      const { filters, page } = get();
      const params = { page, per_page: 25 };
      if (filters.status) params.status = filters.status;
      if (filters.sort) params.sort = filters.sort;

      let url = '/conversations';
      if (type === 'assigned') url = '/conversations/assigned';
      else if (type === 'unassigned') url = '/conversations/unassigned';
      else if (type === 'mentions') url = '/conversations/mentions';

      const { data } = await api.get(url, { params });
      set({
        conversations: data.data || [],
        totalCount: data.meta?.total || 0,
        loading: false,
      });
    } catch {
      set({ loading: false });
    }
  },

  fetchConversation: async (uuid) => {
    try {
      const { data } = await api.get(`/conversations/${uuid}`);
      set({ currentConversation: data.data });
      return data.data;
    } catch {
      return null;
    }
  },

  fetchMessages: async (uuid) => {
    try {
      const { data } = await api.get(`/messages/${uuid}`);
      set({ messages: data.data || [] });
    } catch {
      // ignore
    }
  },

  addMessage: (message) => {
    set((s) => ({
      messages: [...s.messages, message],
    }));
  },

  updateConversation: (uuid, updates) => {
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.uuid === uuid ? { ...c, ...updates } : c
      ),
      currentConversation:
        s.currentConversation?.uuid === uuid
          ? { ...s.currentConversation, ...updates }
          : s.currentConversation,
    }));
  },

  clearCurrent: () => set({ currentConversation: null, messages: [] }),
}));
