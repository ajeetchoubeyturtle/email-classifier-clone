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
  Users as UsersIcon,
  UserPlus,
  UserMinus,
} from 'lucide-react';
import api from '@/lib/api';
import { getInitials } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Spinner, EmptyState } from '@/components/ui/spinner';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const teamSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  description: z.string().max(500).optional().default(''),
});

export default function Teams() {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState(null);
  const [membersTeam, setMembersTeam] = useState(null);
  const [addAgentId, setAddAgentId] = useState('');

  // Fetch teams
  const { data: teams = [], isLoading } = useQuery({
    queryKey: ['teams'],
    queryFn: async () => {
      const { data } = await api.get('/teams');
      return data.data || [];
    },
  });

  // Fetch team detail (members) when managing members
  const { data: teamDetail } = useQuery({
    queryKey: ['team-detail', membersTeam?.id],
    queryFn: async () => {
      const { data } = await api.get(`/teams/${membersTeam.id}`);
      return data.data;
    },
    enabled: !!membersTeam,
  });

  // Fetch all agents for adding members
  const { data: allAgents = [] } = useQuery({
    queryKey: ['all-agents'],
    queryFn: async () => {
      const { data } = await api.get('/agents', { params: { per_page: 200 } });
      return data.data || [];
    },
    enabled: !!membersTeam,
  });

  // CRUD mutations
  const createMutation = useMutation({
    mutationFn: (values) => api.post('/teams', values),
    onSuccess: () => {
      toast.success('Team created');
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      setCreateOpen(false);
      createForm.reset();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create team'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, ...values }) => api.put(`/teams/${id}`, values),
    onSuccess: () => {
      toast.success('Team updated');
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      setEditingTeam(null);
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update team'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/teams/${id}`),
    onSuccess: () => {
      toast.success('Team deleted');
      queryClient.invalidateQueries({ queryKey: ['teams'] });
    },
    onError: () => toast.error('Failed to delete team'),
  });

  const addMemberMutation = useMutation({
    mutationFn: ({ teamId, userId }) =>
      api.post(`/teams/${teamId}/members`, { user_id: parseInt(userId) }),
    onSuccess: () => {
      toast.success('Member added');
      queryClient.invalidateQueries({ queryKey: ['team-detail', membersTeam?.id] });
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      setAddAgentId('');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to add member'),
  });

  const removeMemberMutation = useMutation({
    mutationFn: ({ teamId, userId }) =>
      api.delete(`/teams/${teamId}/members/${userId}`),
    onSuccess: () => {
      toast.success('Member removed');
      queryClient.invalidateQueries({ queryKey: ['team-detail', membersTeam?.id] });
      queryClient.invalidateQueries({ queryKey: ['teams'] });
    },
    onError: () => toast.error('Failed to remove member'),
  });

  // Forms
  const createForm = useForm({
    resolver: zodResolver(teamSchema),
    defaultValues: { name: '', description: '' },
  });

  const editForm = useForm({
    resolver: zodResolver(teamSchema),
    values: editingTeam
      ? { name: editingTeam.name || '', description: editingTeam.description || '' }
      : { name: '', description: '' },
  });

  const existingMemberIds = (teamDetail?.members || []).map((m) => m.id);
  const availableAgents = allAgents.filter((a) => !existingMemberIds.includes(a.id));

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Teams</h1>
          <p className="text-sm text-muted-foreground">
            Organize agents into teams for efficient collaboration
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Create Team
        </Button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        ) : teams.length === 0 ? (
          <EmptyState icon={UsersIcon} title="No teams" description="Create your first team." />
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-medium text-muted-foreground p-3 pl-6">Name</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Description</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Members</th>
                <th className="w-10 p-3" />
              </tr>
            </thead>
            <tbody>
              {teams.map((team) => (
                <tr key={team.id} className="border-b hover:bg-accent/50 transition-colors">
                  <td className="p-3 pl-6 text-sm font-medium">{team.name}</td>
                  <td className="p-3 text-sm text-muted-foreground">
                    {team.description || '—'}
                  </td>
                  <td className="p-3">
                    <Badge variant="secondary">{team.member_count ?? 0} members</Badge>
                  </td>
                  <td className="p-3">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setMembersTeam(team)}>
                          <UsersIcon className="mr-2 h-4 w-4" />
                          Manage Members
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setEditingTeam(team)}>
                          <Edit2 className="mr-2 h-4 w-4" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive"
                          onClick={() => deleteMutation.mutate(team.id)}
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

      {/* Create Team Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Team</DialogTitle>
            <DialogDescription>Add a new team to organize your agents.</DialogDescription>
          </DialogHeader>
          <form onSubmit={createForm.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
            <div className="space-y-2">
              <Label>Name</Label>
              <Input {...createForm.register('name')} />
              {createForm.formState.errors.name && (
                <p className="text-xs text-destructive">{createForm.formState.errors.name.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Input {...createForm.register('description')} />
            </div>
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

      {/* Edit Team Dialog */}
      <Dialog open={!!editingTeam} onOpenChange={(open) => !open && setEditingTeam(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Team</DialogTitle>
            <DialogDescription>Update team information.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={editForm.handleSubmit((v) =>
              updateMutation.mutate({ id: editingTeam.id, ...v })
            )}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label>Name</Label>
              <Input {...editForm.register('name')} />
              {editForm.formState.errors.name && (
                <p className="text-xs text-destructive">{editForm.formState.errors.name.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Input {...editForm.register('description')} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingTeam(null)}>Cancel</Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending && <Spinner size="sm" className="mr-2" />}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manage Members Dialog */}
      <Dialog open={!!membersTeam} onOpenChange={(open) => !open && setMembersTeam(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Manage Members — {membersTeam?.name}</DialogTitle>
            <DialogDescription>Add or remove agents from this team.</DialogDescription>
          </DialogHeader>

          {/* Add member */}
          <div className="flex items-center gap-2">
            <Select value={addAgentId} onValueChange={setAddAgentId}>
              <SelectTrigger className="flex-1">
                <SelectValue placeholder="Select an agent to add" />
              </SelectTrigger>
              <SelectContent>
                {availableAgents.map((a) => (
                  <SelectItem key={a.id} value={String(a.id)}>
                    {a.first_name} {a.last_name} ({a.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              disabled={!addAgentId || addMemberMutation.isPending}
              onClick={() =>
                addMemberMutation.mutate({ teamId: membersTeam.id, userId: addAgentId })
              }
            >
              <UserPlus className="mr-1 h-4 w-4" />
              Add
            </Button>
          </div>

          <Separator />

          {/* Members list */}
          <div className="max-h-60 overflow-auto space-y-2">
            {(teamDetail?.members || []).length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No members yet</p>
            ) : (
              (teamDetail?.members || []).map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between p-2 rounded border"
                >
                  <div className="flex items-center gap-3">
                    <Avatar className="h-8 w-8">
                      <AvatarFallback className="text-xs">
                        {getInitials(member.first_name, member.last_name)}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-sm font-medium">
                        {member.first_name} {member.last_name}
                      </p>
                      <p className="text-xs text-muted-foreground">{member.email}</p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    onClick={() =>
                      removeMemberMutation.mutate({
                        teamId: membersTeam.id,
                        userId: member.id,
                      })
                    }
                  >
                    <UserMinus className="h-4 w-4" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
