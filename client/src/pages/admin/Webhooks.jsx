import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import {
  Plus,
  MoreHorizontal,
  Edit2,
  Trash2,
  Webhook,
} from 'lucide-react';
import api from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Spinner, EmptyState } from '@/components/ui/spinner';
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

const WEBHOOK_EVENTS = [
  'conversation.created',
  'conversation.status_changed',
  'conversation.tags_changed',
  'conversation.assigned',
  'conversation.unassigned',
  'message.created',
  'message.updated',
];

const webhookSchema = z.object({
  name: z.string().min(1, 'Name is required').max(200),
  url: z.string().url('Enter a valid URL').max(1000),
  secret: z.string().optional().default(''),
});

export default function Webhooks() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingWebhook, setEditingWebhook] = useState(null);
  const [selectedEvents, setSelectedEvents] = useState([]);

  // Fetch webhooks
  const { data: webhooks = [], isLoading } = useQuery({
    queryKey: ['webhooks'],
    queryFn: async () => {
      const { data } = await api.get('/webhooks');
      return data.data || [];
    },
  });

  // Create
  const createMutation = useMutation({
    mutationFn: (values) =>
      api.post('/webhooks', { ...values, events: selectedEvents }),
    onSuccess: () => {
      toast.success('Webhook created');
      queryClient.invalidateQueries({ queryKey: ['webhooks'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create webhook'),
  });

  // Update
  const updateMutation = useMutation({
    mutationFn: ({ id, ...values }) =>
      api.put(`/webhooks/${id}`, { ...values, events: selectedEvents }),
    onSuccess: () => {
      toast.success('Webhook updated');
      queryClient.invalidateQueries({ queryKey: ['webhooks'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update webhook'),
  });

  // Delete
  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/webhooks/${id}`),
    onSuccess: () => {
      toast.success('Webhook deleted');
      queryClient.invalidateQueries({ queryKey: ['webhooks'] });
    },
    onError: () => toast.error('Failed to delete webhook'),
  });

  // Toggle active
  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }) => api.put(`/webhooks/${id}`, { is_active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['webhooks'] }),
    onError: () => toast.error('Failed to toggle webhook'),
  });

  const form = useForm({
    resolver: zodResolver(webhookSchema),
    defaultValues: { name: '', url: '', secret: '' },
  });

  const openCreate = () => {
    setEditingWebhook(null);
    setSelectedEvents([]);
    form.reset({ name: '', url: '', secret: '' });
    setDialogOpen(true);
  };

  const openEdit = (webhook) => {
    setEditingWebhook(webhook);
    setSelectedEvents(webhook.events || []);
    form.reset({
      name: webhook.name || '',
      url: webhook.url || '',
      secret: '',
    });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingWebhook(null);
    setSelectedEvents([]);
    form.reset();
  };

  const toggleEvent = (event) => {
    setSelectedEvents((prev) =>
      prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]
    );
  };

  const onSubmit = (values) => {
    if (editingWebhook) {
      const payload = { id: editingWebhook.id, name: values.name, url: values.url };
      if (values.secret) payload.secret = values.secret;
      updateMutation.mutate(payload);
    } else {
      createMutation.mutate(values);
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Webhooks</h1>
          <p className="text-sm text-muted-foreground">
            Send real-time event notifications to external services
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Create Webhook
        </Button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        ) : webhooks.length === 0 ? (
          <EmptyState icon={Webhook} title="No webhooks" description="Create a webhook to integrate with external services." />
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-medium text-muted-foreground p-3 pl-6">Name</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">URL</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Events</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Enabled</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Last Triggered</th>
                <th className="w-10 p-3" />
              </tr>
            </thead>
            <tbody>
              {webhooks.map((webhook) => {
                const events = webhook.events || [];
                return (
                  <tr key={webhook.id} className="border-b hover:bg-accent/50 transition-colors">
                    <td className="p-3 pl-6 text-sm font-medium">{webhook.name}</td>
                    <td className="p-3 text-sm text-muted-foreground max-w-xs truncate">
                      {webhook.url}
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        {events.slice(0, 3).map((evt) => (
                          <Badge key={evt} variant="outline" className="text-[10px] px-1.5">
                            {evt}
                          </Badge>
                        ))}
                        {events.length > 3 && (
                          <Badge variant="secondary" className="text-[10px] px-1.5">
                            +{events.length - 3}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="p-3">
                      <Switch
                        checked={webhook.is_active !== false}
                        onCheckedChange={(checked) =>
                          toggleMutation.mutate({ id: webhook.id, is_active: checked })
                        }
                      />
                    </td>
                    <td className="p-3 text-sm text-muted-foreground">
                      {webhook.last_triggered_at ? formatDate(webhook.last_triggered_at) : '—'}
                    </td>
                    <td className="p-3">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => openEdit(webhook)}>
                            <Edit2 className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => deleteMutation.mutate(webhook.id)}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingWebhook ? 'Edit Webhook' : 'Create Webhook'}</DialogTitle>
            <DialogDescription>
              {editingWebhook
                ? 'Update webhook configuration.'
                : 'Configure a new webhook endpoint.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label>Name</Label>
              <Input {...form.register('name')} />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>URL</Label>
              <Input {...form.register('url')} placeholder="https://example.com/webhook" />
              {form.formState.errors.url && (
                <p className="text-xs text-destructive">{form.formState.errors.url.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Secret {editingWebhook && '(leave blank to keep current)'}</Label>
              <Input type="password" {...form.register('secret')} />
            </div>

            <div className="space-y-2">
              <Label>Events</Label>
              <div className="grid grid-cols-1 gap-2 rounded border p-3">
                {WEBHOOK_EVENTS.map((event) => (
                  <label key={event} className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={selectedEvents.includes(event)}
                      onChange={() => toggleEvent(event)}
                    />
                    <span className="font-mono text-xs">{event}</span>
                  </label>
                ))}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending || selectedEvents.length === 0}>
                {isPending && <Spinner size="sm" className="mr-2" />}
                {editingWebhook ? 'Save' : 'Create'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
