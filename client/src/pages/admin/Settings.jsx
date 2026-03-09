import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Save, Settings2, Brain, Bell } from 'lucide-react';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner, PageLoader } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

const generalSchema = z.object({
  site_name: z.string().min(1, 'Site name is required').max(200),
  site_logo_url: z.string().url().optional().or(z.literal('')),
  language: z.string().default('en'),
});

const aiSchema = z.object({
  ai_model_endpoint: z.string().url('Enter a valid URL').optional().or(z.literal('')),
  ai_api_key: z.string().optional().default(''),
  ai_timeout: z.string().optional().default('30'),
  ai_response_format: z.string().optional().default('json'),
});

const notificationSchema = z.object({
  email_notifications_enabled: z.boolean().default(true),
  notification_from_email: z.string().email().optional().or(z.literal('')),
  notification_from_name: z.string().optional().default(''),
});

export default function Settings() {
  const queryClient = useQueryClient();

  // Fetch settings
  const { data: settings, isLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      const { data } = await api.get('/settings');
      return data.data || {};
    },
  });

  // Save mutation
  const saveMutation = useMutation({
    mutationFn: (values) => api.put('/settings', values),
    onSuccess: () => {
      toast.success('Settings saved');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to save settings'),
  });

  // General form
  const generalForm = useForm({
    resolver: zodResolver(generalSchema),
    values: {
      site_name: settings?.site_name || '',
      site_logo_url: settings?.site_logo_url || '',
      language: settings?.language || 'en',
    },
  });

  // AI form
  const aiForm = useForm({
    resolver: zodResolver(aiSchema),
    values: {
      ai_model_endpoint: settings?.ai_model_endpoint || '',
      ai_api_key: settings?.ai_api_key || '',
      ai_timeout: String(settings?.ai_timeout || '30'),
      ai_response_format: settings?.ai_response_format || 'json',
    },
  });

  // Notification form
  const notifForm = useForm({
    resolver: zodResolver(notificationSchema),
    values: {
      email_notifications_enabled: settings?.email_notifications_enabled !== false,
      notification_from_email: settings?.notification_from_email || '',
      notification_from_name: settings?.notification_from_name || '',
    },
  });

  if (isLoading) return <PageLoader />;

  return (
    <div className="flex flex-col h-full overflow-auto">
      <div className="p-6 border-b">
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure your application settings
        </p>
      </div>

      <Tabs defaultValue="general" className="flex-1">
        <div className="border-b px-6">
          <TabsList className="bg-transparent h-auto p-0 gap-4">
            <TabsTrigger
              value="general"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 pb-3"
            >
              <Settings2 className="mr-2 h-4 w-4" />
              General
            </TabsTrigger>
            <TabsTrigger
              value="ai"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 pb-3"
            >
              <Brain className="mr-2 h-4 w-4" />
              AI
            </TabsTrigger>
            <TabsTrigger
              value="notifications"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 pb-3"
            >
              <Bell className="mr-2 h-4 w-4" />
              Notifications
            </TabsTrigger>
          </TabsList>
        </div>

        {/* General Tab */}
        <TabsContent value="general" className="p-6">
          <Card className="max-w-2xl">
            <CardHeader>
              <CardTitle>General Settings</CardTitle>
              <CardDescription>Basic application configuration.</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={generalForm.handleSubmit((v) => saveMutation.mutate(v))}
                className="space-y-4"
              >
                <div className="space-y-2">
                  <Label>Site Name</Label>
                  <Input {...generalForm.register('site_name')} />
                  {generalForm.formState.errors.site_name && (
                    <p className="text-xs text-destructive">
                      {generalForm.formState.errors.site_name.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Logo URL</Label>
                  <Input
                    {...generalForm.register('site_logo_url')}
                    placeholder="https://example.com/logo.png"
                  />
                  {generalForm.formState.errors.site_logo_url && (
                    <p className="text-xs text-destructive">
                      {generalForm.formState.errors.site_logo_url.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Language</Label>
                  <Input {...generalForm.register('language')} placeholder="en" />
                </div>
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? (
                    <Spinner size="sm" className="mr-2" />
                  ) : (
                    <Save className="mr-2 h-4 w-4" />
                  )}
                  Save
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* AI Tab */}
        <TabsContent value="ai" className="p-6">
          <Card className="max-w-2xl">
            <CardHeader>
              <CardTitle>AI Configuration</CardTitle>
              <CardDescription>
                Configure AI model endpoint and settings.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={aiForm.handleSubmit((v) =>
                  saveMutation.mutate({
                    ai_model_endpoint: v.ai_model_endpoint,
                    ai_api_key: v.ai_api_key,
                    ai_timeout: parseInt(v.ai_timeout) || 30,
                    ai_response_format: v.ai_response_format,
                  })
                )}
                className="space-y-4"
              >
                <div className="space-y-2">
                  <Label>Model Endpoint URL</Label>
                  <Input
                    {...aiForm.register('ai_model_endpoint')}
                    placeholder="https://api.openai.com/v1/chat/completions"
                  />
                  {aiForm.formState.errors.ai_model_endpoint && (
                    <p className="text-xs text-destructive">
                      {aiForm.formState.errors.ai_model_endpoint.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>API Key</Label>
                  <Input
                    type="password"
                    {...aiForm.register('ai_api_key')}
                    placeholder="sk-..."
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Timeout (seconds)</Label>
                    <Input {...aiForm.register('ai_timeout')} placeholder="30" />
                  </div>
                  <div className="space-y-2">
                    <Label>Response Format</Label>
                    <Input
                      {...aiForm.register('ai_response_format')}
                      placeholder="json"
                    />
                  </div>
                </div>
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? (
                    <Spinner size="sm" className="mr-2" />
                  ) : (
                    <Save className="mr-2 h-4 w-4" />
                  )}
                  Save
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Notifications Tab */}
        <TabsContent value="notifications" className="p-6">
          <Card className="max-w-2xl">
            <CardHeader>
              <CardTitle>Notification Settings</CardTitle>
              <CardDescription>
                Configure email notification preferences.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={notifForm.handleSubmit((v) => saveMutation.mutate(v))}
                className="space-y-4"
              >
                <div className="flex items-center gap-3">
                  <Switch
                    checked={notifForm.watch('email_notifications_enabled')}
                    onCheckedChange={(val) =>
                      notifForm.setValue('email_notifications_enabled', val)
                    }
                  />
                  <Label>Enable email notifications</Label>
                </div>
                <div className="space-y-2">
                  <Label>From Email</Label>
                  <Input
                    type="email"
                    {...notifForm.register('notification_from_email')}
                    placeholder="noreply@example.com"
                  />
                  {notifForm.formState.errors.notification_from_email && (
                    <p className="text-xs text-destructive">
                      {notifForm.formState.errors.notification_from_email.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>From Name</Label>
                  <Input
                    {...notifForm.register('notification_from_name')}
                    placeholder="Support Desk"
                  />
                </div>
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? (
                    <Spinner size="sm" className="mr-2" />
                  ) : (
                    <Save className="mr-2 h-4 w-4" />
                  )}
                  Save
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
