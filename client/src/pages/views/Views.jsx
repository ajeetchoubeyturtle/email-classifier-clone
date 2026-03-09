import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import {
  Plus,
  MoreHorizontal,
  Edit2,
  Trash2,
  Eye,
  LayoutList,
  Share2,
  Lock,
} from 'lucide-react';
import api from '@/lib/api';
import { formatDate, truncate } from '@/lib/utils';
import { useAppStore } from '@/stores/appStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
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
import {
  Card,
  CardContent,
} from '@/components/ui/card';

const viewSchema = z.object({
  name: z.string().min(1, 'Name is required').max(200),
});

export default function Views() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { statuses, priorities, teams, agents, tags } = useAppStore();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingView, setEditingView] = useState(null);
  const [isShared, setIsShared] = useState(false);

  // Filter state
  const [filterStatusId, setFilterStatusId] = useState('');
  const [filterPriorityId, setFilterPriorityId] = useState('');
  const [filterAssigneeId, setFilterAssigneeId] = useState('');
  const [filterTeamId, setFilterTeamId] = useState('');
  const [filterTagIds, setFilterTagIds] = useState([]);

  // Conversations for view preview
  const [previewViewId, setPreviewViewId] = useState(null);

  // Fetch personal views
  const { data: personalViews = [] } = useQuery({
    queryKey: ['views-me'],
    queryFn: async () => {
      const { data } = await api.get('/views/me');
      return data.data || [];
    },
  });

  // Fetch shared views
  const { data: sharedViews = [] } = useQuery({
    queryKey: ['views-shared'],
    queryFn: async () => {
      const { data } = await api.get('/views/shared');
      return data.data || [];
    },
  });

  // Fetch conversations for preview
  const { data: previewConversations = [], isLoading: previewLoading } = useQuery({
    queryKey: ['view-conversations', previewViewId],
    queryFn: async () => {
      const { data } = await api.get(`/views/${previewViewId}/conversations`);
      return data.data?.data || data.data || [];
    },
    enabled: !!previewViewId,
  });

  // Create view
  const createMutation = useMutation({
    mutationFn: (values) => {
      const filters = {};
      if (filterStatusId) filters.status_id = parseInt(filterStatusId);
      if (filterPriorityId) filters.priority_id = parseInt(filterPriorityId);
      if (filterAssigneeId) filters.assigned_user_id = parseInt(filterAssigneeId);
      if (filterTeamId) filters.assigned_team_id = parseInt(filterTeamId);
      if (filterTagIds.length > 0) filters.tag_ids = filterTagIds;

      const url = isShared ? '/views/shared' : '/views';
      return api.post(url, { name: values.name, filters });
    },
    onSuccess: () => {
      toast.success('View created');
      queryClient.invalidateQueries({ queryKey: ['views-me'] });
      queryClient.invalidateQueries({ queryKey: ['views-shared'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create view'),
  });

  // Update view
  const updateMutation = useMutation({
    mutationFn: ({ id, ...values }) => {
      const filters = {};
      if (filterStatusId) filters.status_id = parseInt(filterStatusId);
      if (filterPriorityId) filters.priority_id = parseInt(filterPriorityId);
      if (filterAssigneeId) filters.assigned_user_id = parseInt(filterAssigneeId);
      if (filterTeamId) filters.assigned_team_id = parseInt(filterTeamId);
      if (filterTagIds.length > 0) filters.tag_ids = filterTagIds;

      return api.put(`/views/${id}`, { name: values.name, filters });
    },
    onSuccess: () => {
      toast.success('View updated');
      queryClient.invalidateQueries({ queryKey: ['views-me'] });
      queryClient.invalidateQueries({ queryKey: ['views-shared'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update view'),
  });

  // Delete view
  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/views/${id}`),
    onSuccess: () => {
      toast.success('View deleted');
      queryClient.invalidateQueries({ queryKey: ['views-me'] });
      queryClient.invalidateQueries({ queryKey: ['views-shared'] });
      if (previewViewId) setPreviewViewId(null);
    },
    onError: () => toast.error('Failed to delete view'),
  });

  const form = useForm({
    resolver: zodResolver(viewSchema),
    defaultValues: { name: '' },
  });

  const openCreate = () => {
    setEditingView(null);
    setIsShared(false);
    setFilterStatusId('');
    setFilterPriorityId('');
    setFilterAssigneeId('');
    setFilterTeamId('');
    setFilterTagIds([]);
    form.reset({ name: '' });
    setDialogOpen(true);
  };

  const openEdit = (view) => {
    setEditingView(view);
    setIsShared(view.type === 'shared');
    const f = view.filters || {};
    setFilterStatusId(f.status_id ? String(f.status_id) : '');
    setFilterPriorityId(f.priority_id ? String(f.priority_id) : '');
    setFilterAssigneeId(f.assigned_user_id ? String(f.assigned_user_id) : '');
    setFilterTeamId(f.assigned_team_id ? String(f.assigned_team_id) : '');
    setFilterTagIds(f.tag_ids || []);
    form.reset({ name: view.name || '' });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingView(null);
    form.reset();
  };

  const onSubmit = (values) => {
    if (editingView) {
      updateMutation.mutate({ id: editingView.id, ...values });
    } else {
      createMutation.mutate(values);
    }
  };

  const toggleTag = (tagId) => {
    setFilterTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const isPending = createMutation.isPending || updateMutation.isPending;
  const allViews = [
    ...personalViews.map((v) => ({ ...v, _type: 'personal' })),
    ...sharedViews.map((v) => ({ ...v, _type: 'shared' })),
  ];

  const renderFilterSummary = (filters) => {
    if (!filters) return 'No filters';
    const parts = [];
    if (filters.status_id) {
      const s = statuses.find((x) => x.id === filters.status_id);
      if (s) parts.push(`Status: ${s.name}`);
    }
    if (filters.priority_id) {
      const p = priorities.find((x) => x.id === filters.priority_id);
      if (p) parts.push(`Priority: ${p.name}`);
    }
    if (filters.assigned_user_id) {
      const a = agents.find((x) => x.id === filters.assigned_user_id);
      if (a) parts.push(`Assignee: ${a.first_name}`);
    }
    if (filters.assigned_team_id) {
      const t = teams.find((x) => x.id === filters.assigned_team_id);
      if (t) parts.push(`Team: ${t.name}`);
    }
    if (filters.tag_ids?.length) parts.push(`Tags: ${filters.tag_ids.length}`);
    return parts.length ? parts.join(', ') : 'No filters';
  };

  return (
    <div className="flex h-full">
      {/* Views List */}
      <div className="w-80 border-r flex flex-col">
        <div className="flex items-center justify-between p-4 border-b">
          <h1 className="text-lg font-bold">Views</h1>
          <Button size="sm" onClick={openCreate}>
            <Plus className="mr-1 h-4 w-4" />
            New
          </Button>
        </div>

        <div className="flex-1 overflow-auto">
          {allViews.length === 0 ? (
            <div className="p-4">
              <EmptyState icon={LayoutList} title="No views" description="Create custom views to filter conversations." />
            </div>
          ) : (
            <div className="divide-y">
              {allViews.map((view) => (
                <div
                  key={view.id}
                  className={`p-3 cursor-pointer hover:bg-accent/50 transition-colors ${
                    previewViewId === view.id ? 'bg-accent' : ''
                  }`}
                  onClick={() => setPreviewViewId(view.id)}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {view._type === 'shared' ? (
                        <Share2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <Lock className="h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                      <span className="text-sm font-medium truncate">{view.name}</span>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" className="h-7 w-7">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                        <DropdownMenuItem onClick={() => openEdit(view)}>
                          <Edit2 className="mr-2 h-4 w-4" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive"
                          onClick={() => deleteMutation.mutate(view.id)}
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {renderFilterSummary(view.filters)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* View Preview */}
      <div className="flex-1 flex flex-col">
        {!previewViewId ? (
          <div className="flex items-center justify-center h-full">
            <EmptyState
              icon={Eye}
              title="Select a view"
              description="Click on a view to see matching conversations."
            />
          </div>
        ) : (
          <>
            <div className="p-4 border-b">
              <h2 className="text-lg font-semibold">
                {allViews.find((v) => v.id === previewViewId)?.name || 'View'}
              </h2>
              <p className="text-sm text-muted-foreground">
                {previewConversations.length} conversation{previewConversations.length !== 1 ? 's' : ''} found
              </p>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {previewLoading ? (
                <div className="flex items-center justify-center py-20">
                  <Spinner size="lg" />
                </div>
              ) : previewConversations.length === 0 ? (
                <EmptyState
                  title="No conversations"
                  description="No conversations match this view's filters."
                />
              ) : (
                <div className="space-y-2">
                  {previewConversations.map((conv) => (
                    <Card
                      key={conv.uuid || conv.id}
                      className="cursor-pointer hover:bg-accent/50 transition-colors"
                      onClick={() => navigate(`/conversations/${conv.uuid}`)}
                    >
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-medium truncate">
                                {conv.subject || '(No subject)'}
                              </p>
                              {conv.reference_number && (
                                <span className="text-xs text-muted-foreground">
                                  #{conv.reference_number}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {conv.contact_first_name} {conv.contact_last_name}
                              {conv.assignee_first_name && (
                                <> → {conv.assignee_first_name} {conv.assignee_last_name}</>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 ml-4 shrink-0">
                            {conv.status_name && (
                              <Badge variant="outline" className="text-xs capitalize">
                                {conv.status_name}
                              </Badge>
                            )}
                            {conv.priority_name && (
                              <Badge variant="secondary" className="text-xs capitalize">
                                {conv.priority_name}
                              </Badge>
                            )}
                            <span className="text-xs text-muted-foreground">
                              {formatDate(conv.last_message_at || conv.created_at)}
                            </span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Create/Edit View Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingView ? 'Edit View' : 'Create View'}</DialogTitle>
            <DialogDescription>
              {editingView ? 'Update view filters.' : 'Create a custom conversation view.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label>Name</Label>
              <Input {...form.register('name')} placeholder="My custom view" />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              )}
            </div>

            {!editingView && (
              <div className="flex items-center gap-2">
                <Switch checked={isShared} onCheckedChange={setIsShared} />
                <Label>Shared view (visible to all agents)</Label>
              </div>
            )}

            <Separator />
            <Label className="text-base">Filters</Label>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label className="text-xs">Status</Label>
                <Select value={filterStatusId || '__any__'} onValueChange={(value) => setFilterStatusId(value === '__any__' ? '' : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Any status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__any__">Any</SelectItem>
                    {statuses.map((s) => (
                      <SelectItem key={s.id} value={String(s.id)}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Priority</Label>
                <Select value={filterPriorityId || '__any__'} onValueChange={(value) => setFilterPriorityId(value === '__any__' ? '' : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Any priority" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__any__">Any</SelectItem>
                    {priorities.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Assignee</Label>
                <Select value={filterAssigneeId || '__any__'} onValueChange={(value) => setFilterAssigneeId(value === '__any__' ? '' : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Any agent" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__any__">Any</SelectItem>
                    {agents.map((a) => (
                      <SelectItem key={a.id} value={String(a.id)}>
                        {a.first_name} {a.last_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Team</Label>
                <Select value={filterTeamId || '__any__'} onValueChange={(value) => setFilterTeamId(value === '__any__' ? '' : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Any team" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__any__">Any</SelectItem>
                    {teams.map((t) => (
                      <SelectItem key={t.id} value={String(t.id)}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {tags.length > 0 && (
              <div className="space-y-2">
                <Label className="text-xs">Tags</Label>
                <div className="flex flex-wrap gap-2 rounded border p-3">
                  {tags.map((tag) => (
                    <label key={tag.id} className="flex items-center gap-1.5 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        className="rounded"
                        checked={filterTagIds.includes(tag.id)}
                        onChange={() => toggleTag(tag.id)}
                      />
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: tag.color || '#6B7280' }}
                      />
                      <span className="text-xs">{tag.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending && <Spinner size="sm" className="mr-2" />}
                {editingView ? 'Save' : 'Create'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
