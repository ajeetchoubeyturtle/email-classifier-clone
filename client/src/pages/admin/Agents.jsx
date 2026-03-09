import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Edit2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import api from '@/lib/api';
import { formatDate, getInitials } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Spinner, EmptyState } from '@/components/ui/spinner';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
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

const createAgentSchema = z.object({
  first_name: z.string().min(1, 'Required').max(100),
  last_name: z.string().max(100).optional().default(''),
  email: z.string().email('Valid email required'),
  password: z.string().min(8, 'At least 8 characters'),
  role_id: z.string().min(1, 'Role is required'),
});

const editAgentSchema = z.object({
  first_name: z.string().min(1, 'Required').max(100),
  last_name: z.string().max(100).optional().default(''),
  email: z.string().email(),
  role_id: z.string().min(1, 'Role is required'),
});

export default function Agents() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState(null);
  const perPage = 20;

  // Fetch agents
  const { data, isLoading } = useQuery({
    queryKey: ['agents', page],
    queryFn: async () => {
      const { data } = await api.get('/agents', { params: { page, per_page: perPage } });
      return data;
    },
  });

  // Fetch roles
  const { data: rolesData } = useQuery({
    queryKey: ['roles'],
    queryFn: async () => {
      const { data } = await api.get('/roles');
      return data.data || [];
    },
  });

  const agents = data?.data || [];
  const total = data?.meta?.total || 0;
  const totalPages = Math.ceil(total / perPage);
  const roles = rolesData || [];

  // Create agent
  const createMutation = useMutation({
    mutationFn: (values) =>
      api.post('/agents', { ...values, role_id: parseInt(values.role_id) }),
    onSuccess: () => {
      toast.success('Agent created');
      queryClient.invalidateQueries({ queryKey: ['agents'] });
      setCreateOpen(false);
      createForm.reset();
    },
    onError: (err) =>
      toast.error(err.response?.data?.message || 'Failed to create agent'),
  });

  // Update agent
  const updateMutation = useMutation({
    mutationFn: ({ id, ...values }) =>
      api.put(`/agents/${id}`, { ...values, role_id: parseInt(values.role_id) }),
    onSuccess: () => {
      toast.success('Agent updated');
      queryClient.invalidateQueries({ queryKey: ['agents'] });
      setEditingAgent(null);
      editForm.reset();
    },
    onError: (err) =>
      toast.error(err.response?.data?.message || 'Failed to update agent'),
  });

  // Toggle active
  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }) =>
      api.put(`/agents/${id}`, { is_active }),
    onSuccess: (_, { is_active }) => {
      toast.success(is_active ? 'Agent enabled' : 'Agent disabled');
      queryClient.invalidateQueries({ queryKey: ['agents'] });
    },
    onError: () => toast.error('Failed to update agent'),
  });

  // Forms
  const createForm = useForm({
    resolver: zodResolver(createAgentSchema),
    defaultValues: { first_name: '', last_name: '', email: '', password: '', role_id: '' },
  });

  const editForm = useForm({
    resolver: zodResolver(editAgentSchema),
    values: editingAgent
      ? {
          first_name: editingAgent.first_name || '',
          last_name: editingAgent.last_name || '',
          email: editingAgent.email || '',
          role_id: String(editingAgent.roles?.[0]?.id || ''),
        }
      : { first_name: '', last_name: '', email: '', role_id: '' },
  });

  const onCreateSubmit = (values) => createMutation.mutate(values);
  const onEditSubmit = (values) =>
    updateMutation.mutate({ id: editingAgent.id, ...values });

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Agents</h1>
          <p className="text-sm text-muted-foreground">
            Manage support agents and their roles
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Add Agent
        </Button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        ) : agents.length === 0 ? (
          <EmptyState icon={Users} title="No agents" description="Add your first agent to get started." />
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-medium text-muted-foreground p-3 pl-6">Name</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Email</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Role</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Status</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Created</th>
                <th className="w-10 p-3" />
              </tr>
            </thead>
            <tbody>
              {agents.map((agent) => {
                const name = [agent.first_name, agent.last_name].filter(Boolean).join(' ');
                return (
                  <tr key={agent.id} className="border-b hover:bg-accent/50 transition-colors">
                    <td className="p-3 pl-6">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="text-xs">
                            {getInitials(agent.first_name, agent.last_name)}
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-sm font-medium">{name}</span>
                      </div>
                    </td>
                    <td className="p-3 text-sm text-muted-foreground">{agent.email}</td>
                    <td className="p-3">
                      <Badge variant="outline">
                        {agent.roles?.map((r) => r.name).join(', ') || '—'}
                      </Badge>
                    </td>
                    <td className="p-3">
                      {agent.is_active ? (
                        <Badge variant="secondary">Active</Badge>
                      ) : (
                        <Badge variant="destructive">Disabled</Badge>
                      )}
                    </td>
                    <td className="p-3 text-sm text-muted-foreground">
                      {formatDate(agent.created_at)}
                    </td>
                    <td className="p-3">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setEditingAgent(agent)}>
                            <Edit2 className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() =>
                              toggleMutation.mutate({
                                id: agent.id,
                                is_active: !agent.is_active,
                              })
                            }
                          >
                            {agent.is_active ? (
                              <>
                                <UserX className="mr-2 h-4 w-4" />
                                Disable
                              </>
                            ) : (
                              <>
                                <UserCheck className="mr-2 h-4 w-4" />
                                Enable
                              </>
                            )}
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

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t px-6 py-3">
          <p className="text-sm text-muted-foreground">
            Showing {(page - 1) * perPage + 1}–{Math.min(page * perPage, total)} of {total}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-sm">{page} / {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Create Agent Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Agent</DialogTitle>
            <DialogDescription>Create a new support agent account.</DialogDescription>
          </DialogHeader>
          <form onSubmit={createForm.handleSubmit(onCreateSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>First Name</Label>
                <Input {...createForm.register('first_name')} />
                {createForm.formState.errors.first_name && (
                  <p className="text-xs text-destructive">{createForm.formState.errors.first_name.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Last Name</Label>
                <Input {...createForm.register('last_name')} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" {...createForm.register('email')} />
              {createForm.formState.errors.email && (
                <p className="text-xs text-destructive">{createForm.formState.errors.email.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Password</Label>
              <Input type="password" {...createForm.register('password')} />
              {createForm.formState.errors.password && (
                <p className="text-xs text-destructive">{createForm.formState.errors.password.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Select
                value={createForm.watch('role_id')}
                onValueChange={(v) => createForm.setValue('role_id', v, { shouldValidate: true })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r.id} value={String(r.id)}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {createForm.formState.errors.role_id && (
                <p className="text-xs text-destructive">{createForm.formState.errors.role_id.message}</p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending && <Spinner size="sm" className="mr-2" />}
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Agent Dialog */}
      <Dialog open={!!editingAgent} onOpenChange={(open) => !open && setEditingAgent(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Agent</DialogTitle>
            <DialogDescription>Update agent details.</DialogDescription>
          </DialogHeader>
          <form onSubmit={editForm.handleSubmit(onEditSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>First Name</Label>
                <Input {...editForm.register('first_name')} />
                {editForm.formState.errors.first_name && (
                  <p className="text-xs text-destructive">{editForm.formState.errors.first_name.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Last Name</Label>
                <Input {...editForm.register('last_name')} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" disabled {...editForm.register('email')} />
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Select
                value={editForm.watch('role_id')}
                onValueChange={(v) => editForm.setValue('role_id', v, { shouldValidate: true })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r.id} value={String(r.id)}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingAgent(null)}>
                Cancel
              </Button>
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
