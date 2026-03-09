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
  Wand2,
  PlusCircle,
  MinusCircle,
} from 'lucide-react';
import api from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Spinner, EmptyState } from '@/components/ui/spinner';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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

const ACTION_TYPES = [
  'assign_team',
  'assign_user',
  'set_status',
  'set_priority',
  'add_tags',
  'remove_tags',
  'send_reply',
  'send_private_note',
];

const macroSchema = z.object({
  name: z.string().min(1, 'Name is required').max(200),
  description: z.string().optional().default(''),
  visibility: z.string().default('all'),
});

const EMPTY_ACTION = { type: 'set_status', value: '' };

export default function Macros() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingMacro, setEditingMacro] = useState(null);
  const [actions, setActions] = useState([{ ...EMPTY_ACTION }]);

  // Fetch macros
  const { data: macros = [], isLoading } = useQuery({
    queryKey: ['macros'],
    queryFn: async () => {
      const { data } = await api.get('/macros');
      return data.data || [];
    },
  });

  // Create
  const createMutation = useMutation({
    mutationFn: (values) =>
      api.post('/macros', { ...values, actions }),
    onSuccess: () => {
      toast.success('Macro created');
      queryClient.invalidateQueries({ queryKey: ['macros'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create macro'),
  });

  // Update
  const updateMutation = useMutation({
    mutationFn: ({ id, ...values }) =>
      api.put(`/macros/${id}`, { ...values, actions }),
    onSuccess: () => {
      toast.success('Macro updated');
      queryClient.invalidateQueries({ queryKey: ['macros'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update macro'),
  });

  // Delete
  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/macros/${id}`),
    onSuccess: () => {
      toast.success('Macro deleted');
      queryClient.invalidateQueries({ queryKey: ['macros'] });
    },
    onError: () => toast.error('Failed to delete macro'),
  });

  const form = useForm({
    resolver: zodResolver(macroSchema),
    defaultValues: { name: '', description: '', visibility: 'all' },
  });

  const openCreate = () => {
    setEditingMacro(null);
    setActions([{ ...EMPTY_ACTION }]);
    form.reset({ name: '', description: '', visibility: 'all' });
    setDialogOpen(true);
  };

  const openEdit = (macro) => {
    setEditingMacro(macro);
    const parsed = Array.isArray(macro.actions) ? macro.actions : JSON.parse(macro.actions || '[]');
    setActions(parsed.length ? parsed : [{ ...EMPTY_ACTION }]);
    form.reset({
      name: macro.name || '',
      description: macro.description || '',
      visibility: macro.visibility || 'all',
    });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingMacro(null);
    form.reset();
  };

  // Actions helpers
  const addAction = () => setActions((a) => [...a, { ...EMPTY_ACTION }]);
  const removeAction = (i) => setActions((a) => a.filter((_, idx) => idx !== i));
  const updateAction = (i, field, value) =>
    setActions((a) => a.map((item, idx) => (idx === i ? { ...item, [field]: value } : item)));

  const onSubmit = (values) => {
    if (editingMacro) {
      updateMutation.mutate({ id: editingMacro.id, ...values });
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
          <h1 className="text-2xl font-bold tracking-tight">Macros</h1>
          <p className="text-sm text-muted-foreground">
            Create reusable action sequences for conversations
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Create Macro
        </Button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        ) : macros.length === 0 ? (
          <EmptyState icon={Wand2} title="No macros" description="Create a macro to speed up repetitive tasks." />
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-medium text-muted-foreground p-3 pl-6">Name</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Visibility</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Actions</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Created</th>
                <th className="w-10 p-3" />
              </tr>
            </thead>
            <tbody>
              {macros.map((macro) => {
                const parsedActions = Array.isArray(macro.actions)
                  ? macro.actions
                  : JSON.parse(macro.actions || '[]');
                return (
                  <tr key={macro.id} className="border-b hover:bg-accent/50 transition-colors">
                    <td className="p-3 pl-6">
                      <div>
                        <p className="text-sm font-medium">{macro.name}</p>
                        {macro.description && (
                          <p className="text-xs text-muted-foreground">{macro.description}</p>
                        )}
                      </div>
                    </td>
                    <td className="p-3">
                      <Badge variant="outline" className="capitalize">
                        {macro.visibility || 'all'}
                      </Badge>
                    </td>
                    <td className="p-3 text-sm text-muted-foreground">
                      {parsedActions.length} action{parsedActions.length !== 1 ? 's' : ''}
                    </td>
                    <td className="p-3 text-sm text-muted-foreground">
                      {formatDate(macro.created_at)}
                    </td>
                    <td className="p-3">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => openEdit(macro)}>
                            <Edit2 className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => deleteMutation.mutate(macro.id)}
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
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>{editingMacro ? 'Edit Macro' : 'Create Macro'}</DialogTitle>
            <DialogDescription>
              Define a set of actions that can be applied to conversations.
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
              <Label>Description</Label>
              <Input {...form.register('description')} />
            </div>
            <div className="space-y-2">
              <Label>Visibility</Label>
              <Select
                value={form.watch('visibility')}
                onValueChange={(v) => form.setValue('visibility', v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All agents</SelectItem>
                  <SelectItem value="team">Team only</SelectItem>
                  <SelectItem value="user">Only me</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Actions Builder */}
            <Separator />
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-base">Actions</Label>
                <Button type="button" variant="outline" size="sm" onClick={addAction}>
                  <PlusCircle className="mr-1 h-3.5 w-3.5" />
                  Add Action
                </Button>
              </div>
              {actions.map((action, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Select value={action.type} onValueChange={(v) => updateAction(i, 'type', v)}>
                    <SelectTrigger className="w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ACTION_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {t.replace(/_/g, ' ')}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    className="flex-1"
                    placeholder="Value"
                    value={action.value}
                    onChange={(e) => updateAction(i, 'value', e.target.value)}
                  />
                  {actions.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      onClick={() => removeAction(i)}
                    >
                      <MinusCircle className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending && <Spinner size="sm" className="mr-2" />}
                {editingMacro ? 'Save' : 'Create'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
