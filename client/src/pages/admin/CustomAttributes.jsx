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
  Columns3,
} from 'lucide-react';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Spinner, EmptyState } from '@/components/ui/spinner';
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

const DATA_TYPES = ['text', 'number', 'date', 'checkbox', 'list', 'link'];
const APPLIES_TO = ['conversation', 'contact'];

const attrSchema = z.object({
  key: z
    .string()
    .min(1, 'Key is required')
    .max(200)
    .regex(/^[a-z][a-z0-9_]*$/, 'Key must start with a letter and only contain lowercase letters, numbers, and underscores'),
  name: z.string().min(1, 'Label is required').max(200),
  data_type: z.string().min(1, 'Type is required'),
  applies_to: z.string().min(1, 'Applied to is required'),
  description: z.string().optional().default(''),
  regex_pattern: z.string().optional().default(''),
  regex_hint: z.string().optional().default(''),
});

export default function CustomAttributes() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingAttr, setEditingAttr] = useState(null);

  // Fetch attributes
  const { data: attrs = [], isLoading } = useQuery({
    queryKey: ['custom-attributes'],
    queryFn: async () => {
      const { data } = await api.get('/custom-attributes');
      return data.data || [];
    },
  });

  // Create
  const createMutation = useMutation({
    mutationFn: (values) => api.post('/custom-attributes', values),
    onSuccess: () => {
      toast.success('Attribute created');
      queryClient.invalidateQueries({ queryKey: ['custom-attributes'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create attribute'),
  });

  // Update
  const updateMutation = useMutation({
    mutationFn: ({ id, ...values }) => api.put(`/custom-attributes/${id}`, values),
    onSuccess: () => {
      toast.success('Attribute updated');
      queryClient.invalidateQueries({ queryKey: ['custom-attributes'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update attribute'),
  });

  // Delete
  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/custom-attributes/${id}`),
    onSuccess: () => {
      toast.success('Attribute deleted');
      queryClient.invalidateQueries({ queryKey: ['custom-attributes'] });
    },
    onError: () => toast.error('Failed to delete attribute'),
  });

  const form = useForm({
    resolver: zodResolver(attrSchema),
    defaultValues: {
      key: '',
      name: '',
      data_type: 'text',
      applies_to: 'conversation',
      description: '',
      regex_pattern: '',
      regex_hint: '',
    },
  });

  const openCreate = () => {
    setEditingAttr(null);
    form.reset({
      key: '',
      name: '',
      data_type: 'text',
      applies_to: 'conversation',
      description: '',
      regex_pattern: '',
      regex_hint: '',
    });
    setDialogOpen(true);
  };

  const openEdit = (attr) => {
    setEditingAttr(attr);
    form.reset({
      key: attr.key || '',
      name: attr.name || '',
      data_type: attr.data_type || 'text',
      applies_to: attr.applies_to || 'conversation',
      description: attr.description || '',
      regex_pattern: attr.regex_pattern || '',
      regex_hint: attr.regex_hint || '',
    });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingAttr(null);
    form.reset();
  };

  const onSubmit = (values) => {
    if (editingAttr) {
      // Key and applies_to cannot be changed after creation
      const { key, applies_to, ...editable } = values;
      updateMutation.mutate({ id: editingAttr.id, ...editable });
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
          <h1 className="text-2xl font-bold tracking-tight">Custom Attributes</h1>
          <p className="text-sm text-muted-foreground">
            Define custom fields for conversations and contacts
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Add Attribute
        </Button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        ) : attrs.length === 0 ? (
          <EmptyState icon={Columns3} title="No custom attributes" description="Define custom fields to track additional data." />
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-medium text-muted-foreground p-3 pl-6">Key</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Label</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Type</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Applied To</th>
                <th className="w-10 p-3" />
              </tr>
            </thead>
            <tbody>
              {attrs.map((attr) => (
                <tr key={attr.id} className="border-b hover:bg-accent/50 transition-colors">
                  <td className="p-3 pl-6 text-sm font-mono">{attr.key}</td>
                  <td className="p-3 text-sm font-medium">{attr.name}</td>
                  <td className="p-3">
                    <Badge variant="outline" className="capitalize">
                      {attr.data_type}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <Badge variant="secondary" className="capitalize">
                      {attr.applies_to}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openEdit(attr)}>
                          <Edit2 className="mr-2 h-4 w-4" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive"
                          onClick={() => deleteMutation.mutate(attr.id)}
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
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

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingAttr ? 'Edit Attribute' : 'Create Attribute'}</DialogTitle>
            <DialogDescription>
              {editingAttr
                ? 'Update the attribute definition.'
                : 'Define a new custom attribute.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Key</Label>
                <Input
                  {...form.register('key')}
                  disabled={!!editingAttr}
                  placeholder="e.g. company_size"
                  className="font-mono"
                />
                {form.formState.errors.key && (
                  <p className="text-xs text-destructive">{form.formState.errors.key.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Label</Label>
                <Input {...form.register('name')} placeholder="Company Size" />
                {form.formState.errors.name && (
                  <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Type</Label>
                <Select
                  value={form.watch('data_type')}
                  onValueChange={(v) => form.setValue('data_type', v, { shouldValidate: true })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DATA_TYPES.map((t) => (
                      <SelectItem key={t} value={t} className="capitalize">
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Applied To</Label>
                <Select
                  value={form.watch('applies_to')}
                  onValueChange={(v) => form.setValue('applies_to', v, { shouldValidate: true })}
                  disabled={!!editingAttr}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {APPLIES_TO.map((t) => (
                      <SelectItem key={t} value={t} className="capitalize">
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Description</Label>
              <Input {...form.register('description')} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Regex Pattern (optional)</Label>
                <Input
                  {...form.register('regex_pattern')}
                  placeholder="^[0-9]+$"
                  className="font-mono text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label>Regex Hint (optional)</Label>
                <Input {...form.register('regex_hint')} placeholder="Must be numeric" />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending && <Spinner size="sm" className="mr-2" />}
                {editingAttr ? 'Save' : 'Create'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
