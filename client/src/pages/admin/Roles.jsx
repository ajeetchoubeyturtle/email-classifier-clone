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
  Shield,
} from 'lucide-react';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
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

const BUILT_IN_ROLES = ['Admin', 'Agent'];

const PERMISSION_GROUPS = {
  Conversations: [
    'conversations:read',
    'conversations:write',
    'conversations:delete',
    'conversations:assign',
  ],
  Contacts: ['contacts:read', 'contacts:write', 'contacts:delete', 'contacts:block'],
  Teams: ['teams:read', 'teams:write', 'teams:delete'],
  Agents: ['agents:read', 'agents:write', 'agents:delete'],
  Inboxes: ['inboxes:read', 'inboxes:write', 'inboxes:delete'],
  Tags: ['tags:read', 'tags:write', 'tags:delete'],
  Roles: ['roles:read', 'roles:write', 'roles:delete'],
  Templates: ['templates:read', 'templates:write', 'templates:delete'],
  Automations: ['automations:read', 'automations:write', 'automations:delete'],
  Macros: ['macros:read', 'macros:write', 'macros:delete'],
  Views: ['views:read', 'views:write', 'views:write_shared'],
  Settings: ['settings:read', 'settings:write'],
  Webhooks: ['webhooks:read', 'webhooks:write', 'webhooks:delete'],
  'Custom Attributes': [
    'custom_attributes:read',
    'custom_attributes:write',
    'custom_attributes:delete',
  ],
};

const roleSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  description: z.string().max(500).optional().default(''),
});

export default function Roles() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [selectedPermissions, setSelectedPermissions] = useState([]);

  // Fetch roles
  const { data: roles = [], isLoading } = useQuery({
    queryKey: ['roles'],
    queryFn: async () => {
      const { data } = await api.get('/roles');
      return data.data || [];
    },
  });

  // Create
  const createMutation = useMutation({
    mutationFn: (values) =>
      api.post('/roles', { ...values, permissions: selectedPermissions }),
    onSuccess: () => {
      toast.success('Role created');
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create role'),
  });

  // Update
  const updateMutation = useMutation({
    mutationFn: ({ id, ...values }) =>
      api.put(`/roles/${id}`, { ...values, permissions: selectedPermissions }),
    onSuccess: () => {
      toast.success('Role updated');
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update role'),
  });

  // Delete
  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/roles/${id}`),
    onSuccess: () => {
      toast.success('Role deleted');
      queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (err) =>
      toast.error(err.response?.data?.message || 'Failed to delete role'),
  });

  const form = useForm({
    resolver: zodResolver(roleSchema),
    defaultValues: { name: '', description: '' },
  });

  const isBuiltIn = (role) => BUILT_IN_ROLES.includes(role?.name);

  const openCreate = () => {
    setEditingRole(null);
    setSelectedPermissions([]);
    form.reset({ name: '', description: '' });
    setDialogOpen(true);
  };

  const openEdit = (role) => {
    setEditingRole(role);
    setSelectedPermissions(role.permissions || []);
    form.reset({ name: role.name, description: role.description || '' });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingRole(null);
    setSelectedPermissions([]);
    form.reset();
  };

  const togglePermission = (perm) => {
    setSelectedPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const toggleGroupAll = (perms) => {
    const allSelected = perms.every((p) => selectedPermissions.includes(p));
    if (allSelected) {
      setSelectedPermissions((prev) => prev.filter((p) => !perms.includes(p)));
    } else {
      setSelectedPermissions((prev) => [...new Set([...prev, ...perms])]);
    }
  };

  const onSubmit = (values) => {
    if (editingRole) {
      updateMutation.mutate({ id: editingRole.id, ...values });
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
          <h1 className="text-2xl font-bold tracking-tight">Roles</h1>
          <p className="text-sm text-muted-foreground">
            Manage roles and their permissions
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Create Role
        </Button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        ) : roles.length === 0 ? (
          <EmptyState icon={Shield} title="No roles" description="Create roles to manage permissions." />
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-medium text-muted-foreground p-3 pl-6">Name</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Description</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Type</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Permissions</th>
                <th className="w-10 p-3" />
              </tr>
            </thead>
            <tbody>
              {roles.map((role) => (
                <tr key={role.id} className="border-b hover:bg-accent/50 transition-colors">
                  <td className="p-3 pl-6 text-sm font-medium">{role.name}</td>
                  <td className="p-3 text-sm text-muted-foreground">{role.description || '—'}</td>
                  <td className="p-3">
                    {isBuiltIn(role) ? (
                      <Badge>Built-in</Badge>
                    ) : (
                      <Badge variant="secondary">Custom</Badge>
                    )}
                  </td>
                  <td className="p-3 text-sm text-muted-foreground">
                    {role.permissions?.length || 0} permissions
                  </td>
                  <td className="p-3">
                    {!isBuiltIn(role) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => openEdit(role)}>
                            <Edit2 className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => deleteMutation.mutate(role.id)}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>{editingRole ? 'Edit Role' : 'Create Role'}</DialogTitle>
            <DialogDescription>
              {editingRole ? 'Update role details and permissions.' : 'Define a new role with specific permissions.'}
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

            <div className="space-y-4">
              <Label>Permissions</Label>
              {Object.entries(PERMISSION_GROUPS).map(([group, perms]) => {
                const allSelected = perms.every((p) => selectedPermissions.includes(p));
                return (
                  <div key={group} className="rounded border p-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium">{group}</span>
                      <button
                        type="button"
                        className="text-xs text-primary hover:underline"
                        onClick={() => toggleGroupAll(perms)}
                      >
                        {allSelected ? 'Deselect all' : 'Select all'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {perms.map((perm) => (
                        <label
                          key={perm}
                          className="flex items-center gap-1.5 text-sm cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            className="rounded"
                            checked={selectedPermissions.includes(perm)}
                            onChange={() => togglePermission(perm)}
                          />
                          <span className="text-xs">{perm.split(':')[1]}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending && <Spinner size="sm" className="mr-2" />}
                {editingRole ? 'Save' : 'Create'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
