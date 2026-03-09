import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Plus, Edit2, Trash2, Tag as TagIcon } from 'lucide-react';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner, EmptyState } from '@/components/ui/spinner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

const tagSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  color: z.string().max(20).optional().default('#6B7280'),
});

export default function Tags() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTag, setEditingTag] = useState(null);

  // Fetch tags
  const { data: tags = [], isLoading } = useQuery({
    queryKey: ['tags'],
    queryFn: async () => {
      const { data } = await api.get('/tags');
      return data.data || [];
    },
  });

  // Create
  const createMutation = useMutation({
    mutationFn: (values) => api.post('/tags', values),
    onSuccess: () => {
      toast.success('Tag created');
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      setDialogOpen(false);
      form.reset();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create tag'),
  });

  // Update
  const updateMutation = useMutation({
    mutationFn: ({ id, ...values }) => api.put(`/tags/${id}`, values),
    onSuccess: () => {
      toast.success('Tag updated');
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      setEditingTag(null);
      setDialogOpen(false);
      form.reset();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update tag'),
  });

  // Delete
  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/tags/${id}`),
    onSuccess: () => {
      toast.success('Tag deleted');
      queryClient.invalidateQueries({ queryKey: ['tags'] });
    },
    onError: () => toast.error('Failed to delete tag'),
  });

  const form = useForm({
    resolver: zodResolver(tagSchema),
    defaultValues: { name: '', color: '#6B7280' },
  });

  const handleOpenCreate = () => {
    setEditingTag(null);
    form.reset({ name: '', color: '#6B7280' });
    setDialogOpen(true);
  };

  const handleOpenEdit = (tag) => {
    setEditingTag(tag);
    form.reset({ name: tag.name, color: tag.color || '#6B7280' });
    setDialogOpen(true);
  };

  const onSubmit = (values) => {
    if (editingTag) {
      updateMutation.mutate({ id: editingTag.id, ...values });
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
          <h1 className="text-2xl font-bold tracking-tight">Tags</h1>
          <p className="text-sm text-muted-foreground">
            Manage tags for organizing conversations
          </p>
        </div>
        <Button onClick={handleOpenCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Add Tag
        </Button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        ) : tags.length === 0 ? (
          <EmptyState icon={TagIcon} title="No tags" description="Create tags to categorize conversations." />
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-medium text-muted-foreground p-3 pl-6">Color</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Name</th>
                <th className="w-24 p-3" />
              </tr>
            </thead>
            <tbody>
              {tags.map((tag) => (
                <tr key={tag.id} className="border-b hover:bg-accent/50 transition-colors">
                  <td className="p-3 pl-6">
                    <div
                      className="h-6 w-6 rounded-full border"
                      style={{ backgroundColor: tag.color || '#6B7280' }}
                    />
                  </td>
                  <td className="p-3 text-sm font-medium">{tag.name}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => handleOpenEdit(tag)}
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive"
                        onClick={() => deleteMutation.mutate(tag.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingTag ? 'Edit Tag' : 'Create Tag'}</DialogTitle>
            <DialogDescription>
              {editingTag ? 'Update the tag details.' : 'Add a new tag for categorizing conversations.'}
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
              <Label>Color</Label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  className="h-10 w-14 cursor-pointer rounded border p-1"
                  {...form.register('color')}
                />
                <Input {...form.register('color')} className="flex-1" />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending && <Spinner size="sm" className="mr-2" />}
                {editingTag ? 'Save' : 'Create'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
