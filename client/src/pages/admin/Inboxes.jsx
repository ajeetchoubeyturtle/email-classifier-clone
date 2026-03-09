import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import {
  Plus,
  MoreHorizontal,
  Edit2,
  Inbox as InboxIcon,
  Mail,
  RefreshCw,
  Plug,
  ShieldCheck,
  Link as LinkIcon,
} from 'lucide-react';
import api, {
  connectGraphInbox,
  getOAuthAuthorizeUrl,
  oauthCallback,
  refreshOAuthToken,
} from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Spinner, EmptyState } from '@/components/ui/spinner';
import { Separator } from '@/components/ui/separator';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const inboxSchema = z.object({
  name: z.string().min(1, 'Name is required').max(200),
  from_email: z.string().email('Valid email required'),
  from_name: z.string().max(200).optional().default(''),
  auth_type: z.enum(['password', 'oauth2', 'microsoft_graph']).default('password'),
  // Password / IMAP+SMTP fields
  imap_host: z.string().optional().default(''),
  imap_port: z.string().optional().default('993'),
  imap_user: z.string().optional().default(''),
  imap_password: z.string().optional().default(''),
  smtp_host: z.string().optional().default(''),
  smtp_port: z.string().optional().default('587'),
  smtp_user: z.string().optional().default(''),
  smtp_password: z.string().optional().default(''),
  oauth_provider: z.enum(['microsoft', 'google']).optional().default('microsoft'),
  oauth_client_id: z.string().optional().default(''),
  oauth_client_secret: z.string().optional().default(''),
  oauth_tenant_id: z.string().optional().default(''),
  // Microsoft Graph fields
  graph_client_id: z.string().optional().default(''),
  graph_client_secret: z.string().optional().default(''),
  graph_tenant_id: z.string().optional().default(''),
  graph_mailbox_email: z.string().optional().default(''),
});

const OAUTH_PENDING_STORAGE_KEY = 'libredesk.pendingInboxOAuth';

export default function Inboxes() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [createOpen, setCreateOpen] = useState(false);
  const [editingInbox, setEditingInbox] = useState(null);
  const [testingId, setTestingId] = useState(null);
  const [oauthBusyId, setOauthBusyId] = useState(null);
  const [graphBusy, setGraphBusy] = useState(false);

  // Fetch inboxes
  const { data: inboxes = [], isLoading } = useQuery({
    queryKey: ['inboxes'],
    queryFn: async () => {
      const { data } = await api.get('/inboxes');
      return data.data || [];
    },
  });

  // Create inbox
  const createMutation = useMutation({
    mutationFn: (values) => {
      const { name, from_email, from_name, auth_type, ...configFields } = values;
      const payload = {
        name,
        from_email,
        from_name: from_name || name,
        channel: 'email',
        auth_type: auth_type || 'password',
      };

      if (auth_type === 'microsoft_graph') {
        payload.config = {
          graph_client_id: configFields.graph_client_id,
          graph_client_secret: configFields.graph_client_secret,
          graph_tenant_id: configFields.graph_tenant_id,
          graph_mailbox_email: configFields.graph_mailbox_email || from_email,
        };
      } else if (auth_type === 'oauth2') {
        payload.config = {
          imap_host: configFields.imap_host,
          imap_port: parseInt(configFields.imap_port) || 993,
          imap_user: configFields.imap_user,
          imap_password: configFields.imap_password,
          imap_tls: true,
          smtp_host: configFields.smtp_host,
          smtp_port: parseInt(configFields.smtp_port) || 587,
          smtp_user: configFields.smtp_user,
          smtp_password: configFields.smtp_password,
          smtp_tls: true,
          oauth_provider: configFields.oauth_provider,
          oauth_client_id: configFields.oauth_client_id,
          oauth_client_secret: configFields.oauth_client_secret,
          oauth_tenant_id: configFields.oauth_tenant_id,
        };
      } else {
        payload.config = {
          imap_host: configFields.imap_host,
          imap_port: parseInt(configFields.imap_port) || 993,
          imap_user: configFields.imap_user,
          imap_password: configFields.imap_password,
          imap_tls: true,
          smtp_host: configFields.smtp_host,
          smtp_port: parseInt(configFields.smtp_port) || 587,
          smtp_user: configFields.smtp_user,
          smtp_password: configFields.smtp_password,
          smtp_tls: true,
        };
      }
      return api.post('/inboxes', payload);
    },
    onSuccess: () => {
      toast.success('Inbox created');
      queryClient.invalidateQueries({ queryKey: ['inboxes'] });
      setCreateOpen(false);
      createForm.reset();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create inbox'),
  });

  // Update inbox
  const updateMutation = useMutation({
    mutationFn: ({ id, values }) => {
      const { name, from_email, from_name, auth_type, ...configFields } = values;
      const payload = { name, from_email, from_name };
      if (auth_type) payload.auth_type = auth_type;

      if (auth_type === 'microsoft_graph') {
        payload.config = {
          graph_client_id: configFields.graph_client_id,
          graph_client_secret: configFields.graph_client_secret,
          graph_tenant_id: configFields.graph_tenant_id,
          graph_mailbox_email: configFields.graph_mailbox_email || from_email,
        };
      } else if (auth_type === 'oauth2') {
        payload.config = {
          imap_host: configFields.imap_host,
          imap_port: parseInt(configFields.imap_port) || 993,
          imap_user: configFields.imap_user,
          imap_password: configFields.imap_password,
          smtp_host: configFields.smtp_host,
          smtp_port: parseInt(configFields.smtp_port) || 587,
          smtp_user: configFields.smtp_user,
          smtp_password: configFields.smtp_password,
          oauth_provider: configFields.oauth_provider,
          oauth_client_id: configFields.oauth_client_id,
          oauth_client_secret: configFields.oauth_client_secret,
          oauth_tenant_id: configFields.oauth_tenant_id,
        };
      } else {
        const hasConfig = Object.entries(configFields)
          .filter(([k]) => k.startsWith('imap_') || k.startsWith('smtp_'))
          .some(([, v]) => v);
        if (hasConfig) {
          payload.config = {
            imap_host: configFields.imap_host,
            imap_port: parseInt(configFields.imap_port) || 993,
            imap_user: configFields.imap_user,
            imap_password: configFields.imap_password,
            smtp_host: configFields.smtp_host,
            smtp_port: parseInt(configFields.smtp_port) || 587,
            smtp_user: configFields.smtp_user,
            smtp_password: configFields.smtp_password,
          };
        }
      }
      return api.put(`/inboxes/${id}`, payload);
    },
    onSuccess: () => {
      toast.success('Inbox updated');
      queryClient.invalidateQueries({ queryKey: ['inboxes'] });
      setEditingInbox(null);
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update inbox'),
  });

  // Toggle active
  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }) => api.put(`/inboxes/${id}`, { is_active }),
    onSuccess: (_, { is_active }) => {
      toast.success(is_active ? 'Inbox enabled' : 'Inbox disabled');
      queryClient.invalidateQueries({ queryKey: ['inboxes'] });
    },
    onError: () => toast.error('Failed to toggle inbox'),
  });

  // Test connection
  const handleTestConnection = async (inboxId) => {
    setTestingId(inboxId);
    try {
      await api.post(`/inboxes/${inboxId}/test`);
      toast.success('Connection successful!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Connection test failed');
    } finally {
      setTestingId(null);
    }
  };

  useEffect(() => {
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const errorParam = searchParams.get('error');
    const pendingRaw = window.sessionStorage.getItem(OAUTH_PENDING_STORAGE_KEY);

    if (!code && !errorParam) return;

    if (errorParam) {
      toast.error(searchParams.get('error_description') || `OAuth failed: ${errorParam}`);
      window.sessionStorage.removeItem(OAUTH_PENDING_STORAGE_KEY);
      setSearchParams({}, { replace: true });
      return;
    }

    if (!pendingRaw) {
      toast.error('Missing saved OAuth context. Start the connection again.');
      setSearchParams({}, { replace: true });
      return;
    }

    const pending = JSON.parse(pendingRaw);
    setOauthBusyId(pending.inboxId);

    oauthCallback({
      provider: pending.provider,
      code,
      redirect_uri: pending.redirectUri,
      client_id: pending.clientId,
      client_secret: pending.clientSecret,
      tenant_id: pending.tenantId,
      state,
      inbox_id: pending.inboxId,
    })
      .then(() => {
        toast.success(`${pending.provider === 'microsoft' ? 'Microsoft' : 'Google'} OAuth connected`);
        queryClient.invalidateQueries({ queryKey: ['inboxes'] });
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'OAuth callback failed');
      })
      .finally(() => {
        setOauthBusyId(null);
        window.sessionStorage.removeItem(OAUTH_PENDING_STORAGE_KEY);
        setSearchParams({}, { replace: true });
      });
  }, [queryClient, searchParams, setSearchParams]);

  // Forms
  const createForm = useForm({
    resolver: zodResolver(inboxSchema),
    defaultValues: {
      name: '', from_email: '', from_name: '', auth_type: 'password',
      imap_host: '', imap_port: '993', imap_user: '', imap_password: '',
      smtp_host: '', smtp_port: '587', smtp_user: '', smtp_password: '',
      oauth_provider: 'microsoft', oauth_client_id: '', oauth_client_secret: '', oauth_tenant_id: '',
      graph_client_id: '', graph_client_secret: '', graph_tenant_id: '', graph_mailbox_email: '',
    },
  });

  const editForm = useForm({
    resolver: zodResolver(inboxSchema),
    values: editingInbox
      ? {
          name: editingInbox.name || '',
          from_email: editingInbox.from_email || '',
          from_name: editingInbox.from_name || '',
          auth_type: editingInbox.auth_type || 'password',
          imap_host: editingInbox.config?.imap_host || '',
          imap_port: String(editingInbox.config?.imap_port || 993),
          imap_user: editingInbox.config?.imap_user || '',
          imap_password: '',
          smtp_host: editingInbox.config?.smtp_host || '',
          smtp_port: String(editingInbox.config?.smtp_port || 587),
          smtp_user: editingInbox.config?.smtp_user || '',
          smtp_password: '',
          oauth_provider: editingInbox.config?.oauth_provider || editingInbox.config?.oauth?.provider || 'microsoft',
          oauth_client_id: editingInbox.config?.oauth_client_id || editingInbox.config?.oauth?.client_id || '',
          oauth_client_secret: '',
          oauth_tenant_id: editingInbox.config?.oauth_tenant_id || editingInbox.config?.oauth?.tenant_id || '',
          graph_client_id: editingInbox.config?.graph_client_id || '',
          graph_client_secret: '',
          graph_tenant_id: editingInbox.config?.graph_tenant_id || '',
          graph_mailbox_email: editingInbox.config?.graph_mailbox_email || '',
        }
      : {
          name: '', from_email: '', from_name: '', auth_type: 'password',
          imap_host: '', imap_port: '993', imap_user: '', imap_password: '',
          smtp_host: '', smtp_port: '587', smtp_user: '', smtp_password: '',
          oauth_provider: 'microsoft', oauth_client_id: '', oauth_client_secret: '', oauth_tenant_id: '',
          graph_client_id: '', graph_client_secret: '', graph_tenant_id: '', graph_mailbox_email: '',
        },
  });

  const handleStartOAuth = async (form) => {
    if (!editingInbox?.id) {
      toast.error('Create the inbox first, then reconnect it to OAuth from Edit.');
      return;
    }

    const values = form.getValues();
    if (!values.oauth_provider || !values.oauth_client_id || !values.oauth_client_secret) {
      toast.error('OAuth provider, client ID, and client secret are required');
      return;
    }

    const redirectUri = `${window.location.origin}/admin/inboxes`;

    try {
      setOauthBusyId(editingInbox.id);
      window.sessionStorage.setItem(
        OAUTH_PENDING_STORAGE_KEY,
        JSON.stringify({
          inboxId: editingInbox.id,
          provider: values.oauth_provider,
          clientId: values.oauth_client_id,
          clientSecret: values.oauth_client_secret,
          tenantId: values.oauth_tenant_id,
          redirectUri,
        })
      );

      const response = await getOAuthAuthorizeUrl({
        provider: values.oauth_provider,
        clientId: values.oauth_client_id,
        redirectUri,
        tenantId: values.oauth_tenant_id,
      });

      const url = response.data?.data?.url;
      if (!url) throw new Error('Missing authorization URL');
      window.location.assign(url);
    } catch (err) {
      setOauthBusyId(null);
      window.sessionStorage.removeItem(OAUTH_PENDING_STORAGE_KEY);
      toast.error(err.response?.data?.message || err.message || 'Failed to start OAuth flow');
    }
  };

  const handleRefreshOAuth = async (inboxId) => {
    try {
      setOauthBusyId(inboxId);
      await refreshOAuthToken(inboxId);
      toast.success('OAuth token refreshed');
      queryClient.invalidateQueries({ queryKey: ['inboxes'] });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to refresh OAuth token');
    } finally {
      setOauthBusyId(null);
    }
  };

  const handleValidateGraph = async (form) => {
    const values = form.getValues();
    if (!values.graph_client_id || !values.graph_client_secret || !values.graph_tenant_id) {
      toast.error('Graph tenant ID, client ID, and client secret are required');
      return;
    }

    try {
      setGraphBusy(true);
      await connectGraphInbox({
        clientId: values.graph_client_id,
        clientSecret: values.graph_client_secret,
        tenantId: values.graph_tenant_id,
      });
      toast.success('Microsoft Graph credentials verified');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to validate Graph credentials');
    } finally {
      setGraphBusy(false);
    }
  };

  const InboxFormFields = ({ form }) => {
    const authType = form.watch('auth_type');
    return (
      <>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Inbox Name</Label>
            <Input {...form.register('name')} />
            {form.formState.errors.name && (
              <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label>From Name</Label>
            <Input {...form.register('from_name')} placeholder="Display name" />
          </div>
        </div>
        <div className="space-y-2">
          <Label>From Email</Label>
          <Input type="email" {...form.register('from_email')} />
          {form.formState.errors.from_email && (
            <p className="text-xs text-destructive">{form.formState.errors.from_email.message}</p>
          )}
        </div>

        <Separator />
        <div className="space-y-2">
          <Label>Authentication Type</Label>
          <select
            {...form.register('auth_type')}
            className="w-full h-9 rounded-md border bg-background px-3 text-sm"
          >
            <option value="password">Password (IMAP/SMTP)</option>
            <option value="oauth2">OAuth2 (IMAP/SMTP)</option>
            <option value="microsoft_graph">Microsoft Graph API</option>
          </select>
          <p className="text-xs text-muted-foreground">
            {authType === 'microsoft_graph'
              ? 'Uses Microsoft Graph API to read and send emails. No IMAP/SMTP required.'
              : authType === 'oauth2'
              ? 'Uses OAuth2 tokens for IMAP/SMTP authentication.'
              : 'Standard username/password authentication for IMAP/SMTP.'}
          </p>
        </div>

        {authType === 'microsoft_graph' ? (
          <>
            <Separator />
            <p className="text-sm font-medium">Microsoft Graph API Settings</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Tenant ID</Label>
                <Input {...form.register('graph_tenant_id')} placeholder="Azure AD Tenant ID" />
              </div>
              <div className="space-y-2">
                <Label>Client ID</Label>
                <Input {...form.register('graph_client_id')} placeholder="App Registration Client ID" />
              </div>
              <div className="space-y-2">
                <Label>Client Secret</Label>
                <Input type="password" {...form.register('graph_client_secret')} placeholder="App Registration Client Secret" />
              </div>
              <div className="space-y-2">
                <Label>Mailbox Email</Label>
                <Input {...form.register('graph_mailbox_email')} placeholder="shared-mailbox@company.com" />
                <p className="text-xs text-muted-foreground">Leave empty to use the From Email address.</p>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border bg-muted/40 p-3 text-sm">
              <div>
                <p className="font-medium">Validate Graph credentials</p>
                <p className="text-muted-foreground">
                  Confirms the Azure app can request tokens before you save or test the inbox.
                </p>
              </div>
              <Button type="button" variant="outline" onClick={() => handleValidateGraph(form)} disabled={graphBusy}>
                {graphBusy ? <Spinner size="sm" className="mr-2" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                Validate
              </Button>
            </div>
          </>
        ) : (
          <>
            <Separator />
            <p className="text-sm font-medium">IMAP Settings</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Host</Label>
                <Input {...form.register('imap_host')} placeholder="imap.example.com" />
              </div>
              <div className="space-y-2">
                <Label>Port</Label>
                <Input {...form.register('imap_port')} placeholder="993" />
              </div>
              <div className="space-y-2">
                <Label>Username</Label>
                <Input {...form.register('imap_user')} />
              </div>
              <div className="space-y-2">
                <Label>Password</Label>
                <Input type="password" {...form.register('imap_password')} />
              </div>
            </div>

            <Separator />
            <p className="text-sm font-medium">SMTP Settings</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Host</Label>
                <Input {...form.register('smtp_host')} placeholder="smtp.example.com" />
              </div>
              <div className="space-y-2">
                <Label>Port</Label>
                <Input {...form.register('smtp_port')} placeholder="587" />
              </div>
              <div className="space-y-2">
                <Label>Username</Label>
                <Input {...form.register('smtp_user')} />
              </div>
              <div className="space-y-2">
                <Label>Password</Label>
                <Input type="password" {...form.register('smtp_password')} />
              </div>
            </div>

            {authType === 'oauth2' && (
              <>
                <Separator />
                <p className="text-sm font-medium">OAuth Settings</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Provider</Label>
                    <select
                      {...form.register('oauth_provider')}
                      className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                    >
                      <option value="microsoft">Microsoft</option>
                      <option value="google">Google</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label>Tenant ID</Label>
                    <Input {...form.register('oauth_tenant_id')} placeholder="Required for Microsoft; leave blank for Google" />
                  </div>
                  <div className="space-y-2">
                    <Label>Client ID</Label>
                    <Input {...form.register('oauth_client_id')} placeholder="OAuth app client ID" />
                  </div>
                  <div className="space-y-2">
                    <Label>Client Secret</Label>
                    <Input type="password" {...form.register('oauth_client_secret')} placeholder="OAuth app client secret" />
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {authType === 'oauth2' && (
          <>
            <Separator />
            <div className="space-y-3 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
              <p>
                Save the inbox with IMAP/SMTP host settings, then connect Microsoft or Google OAuth.
                Tokens are stored after the redirect returns to this page.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleStartOAuth(form)}
                  disabled={!editingInbox || oauthBusyId === editingInbox?.id}
                >
                  {oauthBusyId === editingInbox?.id ? (
                    <Spinner size="sm" className="mr-2" />
                  ) : (
                    <LinkIcon className="mr-2 h-4 w-4" />
                  )}
                  Connect OAuth
                </Button>
                {editingInbox?.config?.oauth?.refresh_token && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => handleRefreshOAuth(editingInbox.id)}
                    disabled={oauthBusyId === editingInbox.id}
                  >
                    {oauthBusyId === editingInbox.id ? (
                      <Spinner size="sm" className="mr-2" />
                    ) : (
                      <RefreshCw className="mr-2 h-4 w-4" />
                    )}
                    Refresh Token
                  </Button>
                )}
                {!editingInbox && (
                  <span className="text-xs">Create the inbox first to complete OAuth authorization.</span>
                )}
              </div>
              {editingInbox?.config?.oauth?.expires_at && (
                <p className="text-xs">
                  Connected token expires at {new Date(editingInbox.config.oauth.expires_at).toLocaleString()}.
                </p>
              )}
            </div>
          </>
        )}
      </>
    );
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inboxes</h1>
          <p className="text-sm text-muted-foreground">
            Configure email inboxes for receiving and sending messages
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Create Inbox
        </Button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        ) : inboxes.length === 0 ? (
          <EmptyState icon={InboxIcon} title="No inboxes" description="Create an inbox to start receiving emails." />
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-medium text-muted-foreground p-3 pl-6">Name</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Channel</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Auth</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">From</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Status</th>
                <th className="w-10 p-3" />
              </tr>
            </thead>
            <tbody>
              {inboxes.map((inbox) => (
                <tr key={inbox.id} className="border-b hover:bg-accent/50 transition-colors">
                  <td className="p-3 pl-6 text-sm font-medium">{inbox.name}</td>
                  <td className="p-3">
                    <Badge variant="outline">
                      <Mail className="mr-1 h-3 w-3" />
                      {inbox.channel || 'email'}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <Badge variant="secondary" className="text-xs">
                      {inbox.auth_type === 'microsoft_graph'
                        ? 'Graph API'
                        : inbox.auth_type === 'oauth2'
                        ? 'OAuth2'
                        : 'Password'}
                    </Badge>
                  </td>
                  <td className="p-3 text-sm text-muted-foreground">{inbox.from_email}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={inbox.is_active !== false}
                        onCheckedChange={(checked) =>
                          toggleMutation.mutate({ id: inbox.id, is_active: checked })
                        }
                      />
                      <span className="text-xs text-muted-foreground">
                        {inbox.is_active !== false ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>
                  </td>
                  <td className="p-3">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEditingInbox(inbox)}>
                          <Edit2 className="mr-2 h-4 w-4" />
                          Edit
                        </DropdownMenuItem>
                        {inbox.auth_type === 'oauth2' && (
                          <DropdownMenuItem onClick={() => handleRefreshOAuth(inbox.id)}>
                            <RefreshCw className="mr-2 h-4 w-4" />
                            Refresh OAuth Token
                            {oauthBusyId === inbox.id && <Spinner size="sm" className="ml-2" />}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => handleTestConnection(inbox.id)}>
                          <Plug className="mr-2 h-4 w-4" />
                          Test Connection
                          {testingId === inbox.id && <Spinner size="sm" className="ml-2" />}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>Create Inbox</DialogTitle>
            <DialogDescription>Set up a new email inbox with IMAP/SMTP or Microsoft Graph API.</DialogDescription>
          </DialogHeader>
          <form onSubmit={createForm.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
            <InboxFormFields form={createForm} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending && <Spinner size="sm" className="mr-2" />}
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editingInbox} onOpenChange={(open) => !open && setEditingInbox(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>Edit Inbox</DialogTitle>
            <DialogDescription>Update inbox configuration and complete OAuth or Graph setup.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={editForm.handleSubmit((v) =>
              updateMutation.mutate({ id: editingInbox.id, values: v })
            )}
            className="space-y-4"
          >
            <InboxFormFields form={editForm} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingInbox(null)}>Cancel</Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending && <Spinner size="sm" className="mr-2" />}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
