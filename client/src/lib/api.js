import axios from 'axios';
import { useAuthStore } from '@/stores/authStore';

const api = axios.create({
  baseURL: '/api/v1',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

// Attach CSRF token to mutating requests
api.interceptors.request.use((config) => {
  const csrfToken = useAuthStore.getState().csrfToken;
  if (csrfToken && ['post', 'put', 'patch', 'delete'].includes(config.method)) {
    config.headers['X-CSRFTOKEN'] = csrfToken;
  }
  return config;
});

// Handle 401 responses
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      useAuthStore.getState().logout();
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

// ---- Classifier / Classification ----
export const classifyConversation = (uuid) =>
  api.post(`/classifier/classify/${uuid}`);

export const getClassification = (uuid) =>
  api.get(`/classifier/classify/${uuid}`);

export const submitClassificationAction = (uuid, data) =>
  api.put(`/classifier/classify/${uuid}/action`, data);

export const generateReply = (data) =>
  api.post('/classifier/generate-reply', data);

export const getClassificationAssignments = (uuid) =>
  api.get(`/classifier/assignments/${uuid}`);

// ---- Routing Rules ----
export const getRoutingRules = () => api.get('/routing-rules');
export const createRoutingRule = (data) => api.post('/routing-rules', data);
export const updateRoutingRule = (id, data) => api.put(`/routing-rules/${id}`, data);
export const deleteRoutingRule = (id) => api.delete(`/routing-rules/${id}`);

// ---- OAuth ----
export const getOAuthAuthorizeUrl = ({ provider, clientId, redirectUri, tenantId }) =>
  api.get('/oauth/authorize', {
    params: {
      provider,
      client_id: clientId,
      redirect_uri: redirectUri,
      tenant_id: tenantId,
    },
  });

export const oauthCallback = (data) =>
  api.post('/oauth/callback', data);

export const refreshOAuthToken = (inboxId) =>
  api.post(`/oauth/refresh/${inboxId}`);

export const connectGraphInbox = ({ clientId, clientSecret, tenantId }) =>
  api.post('/oauth/graph/connect', {
    client_id: clientId,
    client_secret: clientSecret,
    tenant_id: tenantId,
  });

export default api;
