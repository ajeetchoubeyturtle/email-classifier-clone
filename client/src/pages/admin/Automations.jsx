import React, { useState } from 'react';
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
  Zap,
  PlusCircle,
  MinusCircle,
} from 'lucide-react';
import api from '@/lib/api';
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

const CONDITION_FIELDS = [
  'status', 'priority', 'inbox', 'assignee', 'team', 'subject', 'from_email',
];
const CONDITION_OPERATORS = ['equals', 'not_equals', 'contains', 'not_contains', 'is_set', 'is_not_set'];
const ACTION_TYPES = [
  'assign_team', 'assign_user', 'set_status', 'set_priority', 'add_tags', 'remove_tags', 'send_reply',
];

const ruleSchema = z.object({
  name: z.string().min(1, 'Name is required').max(200),
  description: z.string().optional().default(''),
  is_active: z.boolean().default(true),
  execution_mode: z.string().default('all'),
});

const EMPTY_CONDITION = { field: 'status', operator: 'equals', value: '' };
const EMPTY_ACTION = { type: 'set_status', value: '' };

export default function Automations() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [conditions, setConditions] = useState([{ ...EMPTY_CONDITION }]);
  const [actions, setActions] = useState([{ ...EMPTY_ACTION }]);

  // Fetch rules
  const { data: rules = [], isLoading } = useQuery({
    queryKey: ['automation-rules'],
    queryFn: async () => {
      const { data } = await api.get('/automations/rules');
      return data.data || [];
    },
  });

  // Create
  const createMutation = useMutation({
    mutationFn: (values) =>
      api.post('/automations/rules', {
        ...values,
        rules: [{ conditions, condition_operator: 'and', actions }],
      }),
    onSuccess: () => {
      toast.success('Automation rule created');
      queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create rule'),
  });

  // Update
  const updateMutation = useMutation({
    mutationFn: ({ id, ...values }) =>
      api.put(`/automations/rules/${id}`, {
        ...values,
        rules: [{ conditions, condition_operator: 'and', actions }],
      }),
    onSuccess: () => {
      toast.success('Automation rule updated');
      queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
      closeDialog();
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update rule'),
  });

  // Delete
  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/automations/rules/${id}`),
    onSuccess: () => {
      toast.success('Rule deleted');
      queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
    },
    onError: () => toast.error('Failed to delete rule'),
  });

  // Toggle active
  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }) => api.put(`/automations/rules/${id}`, { is_active }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
    },
    onError: () => toast.error('Failed to toggle rule'),
  });

  const form = useForm({
    resolver: zodResolver(ruleSchema),
    defaultValues: { name: '', description: '', is_active: true, execution_mode: 'all' },
  });

  const openCreate = () => {
    setEditingRule(null);
    setConditions([{ ...EMPTY_CONDITION }]);
    setActions([{ ...EMPTY_ACTION }]);
    form.reset({ name: '', description: '', is_active: true, execution_mode: 'all' });
    setDialogOpen(true);
  };

  const openEdit = (rule) => {
    setEditingRule(rule);
    const parsed = Array.isArray(rule.rules) ? rule.rules : JSON.parse(rule.rules || '[]');
    const firstRule = parsed[0] || {};
    setConditions(firstRule.conditions?.length ? firstRule.conditions : [{ ...EMPTY_CONDITION }]);
    setActions(firstRule.actions?.length ? firstRule.actions : [{ ...EMPTY_ACTION }]);
    form.reset({
      name: rule.name || '',
      description: rule.description || '',
      is_active: rule.is_active !== false,
      execution_mode: rule.execution_mode || 'all',
    });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingRule(null);
    form.reset();
  };

  // Conditions helpers
  const addCondition = () => setConditions((c) => [...c, { ...EMPTY_CONDITION }]);
  const removeCondition = (i) => setConditions((c) => c.filter((_, idx) => idx !== i));
  const updateCondition = (i, field, value) =>
    setConditions((c) => c.map((item, idx) => (idx === i ? { ...item, [field]: value } : item)));

  // Actions helpers
  const addAction = () => setActions((a) => [...a, { ...EMPTY_ACTION }]);
  const removeAction = (i) => setActions((a) => a.filter((_, idx) => idx !== i));
  const updateAction = (i, field, value) =>
    setActions((a) => a.map((item, idx) => (idx === i ? { ...item, [field]: value } : item)));

  const onSubmit = (values) => {
    if (editingRule) {
      updateMutation.mutate({ id: editingRule.id, ...values });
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
          <h1 className="text-2xl font-bold tracking-tight">Automations</h1>
          <p className="text-sm text-muted-foreground">
            Automate workflows with conditional rules
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Create Rule
        </Button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        ) : rules.length === 0 ? (
          <EmptyState icon={Zap} title="No automation rules" description="Create rules to automate your workflow." />
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-medium text-muted-foreground p-3 pl-6">Name</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Mode</th>
                <th className="text-left text-xs font-medium text-muted-foreground p-3">Enabled</th>
                <th className="w-10 p-3" />
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id} className="border-b hover:bg-accent/50 transition-colors">
                  <td className="p-3 pl-6">
                    <div>
                      <p className="text-sm font-medium">{rule.name}</p>
                      {rule.description && (
                        <p className="text-xs text-muted-foreground">{rule.description}</p>
                      )}
                    </div>
                  </td>
                  <td className="p-3">
                    <Badge variant="outline" className="capitalize">
                      {rule.execution_mode || 'all'}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <Switch
                      checked={rule.is_active !== false}
                      onCheckedChange={(checked) =>
                        toggleMutation.mutate({ id: rule.id, is_active: checked })
                      }
                    />
                  </td>
                  <td className="p-3">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openEdit(rule)}>
                          <Edit2 className="mr-2 h-4 w-4" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive"
                          onClick={() => deleteMutation.mutate(rule.id)}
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
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>{editingRule ? 'Edit Automation Rule' : 'Create Automation Rule'}</DialogTitle>
            <DialogDescription>
              Define conditions and actions for automatic processing.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Name</Label>
                <Input {...form.register('name')} />
                {form.formState.errors.name && (
                  <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Execution Mode</Label>
                <Controller
                  name="execution_mode"
                  control={form.control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All matching</SelectItem>
                        <SelectItem value="first_match">First match only</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Input {...form.register('description')} />
            </div>
            <div className="flex items-center gap-2">
              <Controller
                name="is_active"
                control={form.control}
                render={({ field }) => (
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                )}
              />
              <Label>Enabled</Label>
            </div>

            {/* Conditions Builder */}
            <Separator />
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-base">Conditions</Label>
                <Button type="button" variant="outline" size="sm" onClick={addCondition}>
                  <PlusCircle className="mr-1 h-3.5 w-3.5" />
                  Add
                </Button>
              </div>
              {conditions.map((cond, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Select value={cond.field} onValueChange={(v) => updateCondition(i, 'field', v)}>
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CONDITION_FIELDS.map((f) => (
                        <SelectItem key={f} value={f}>
                          {f.replace('_', ' ')}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={cond.operator} onValueChange={(v) => updateCondition(i, 'operator', v)}>
                    <SelectTrigger className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CONDITION_OPERATORS.map((op) => (
                        <SelectItem key={op} value={op}>
                          {op.replace(/_/g, ' ')}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    className="flex-1"
                    placeholder="Value"
                    value={cond.value}
                    onChange={(e) => updateCondition(i, 'value', e.target.value)}
                  />
                  {conditions.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      onClick={() => removeCondition(i)}
                    >
                      <MinusCircle className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              ))}
            </div>

            {/* Actions Builder */}
            <Separator />
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-base">Actions</Label>
                <Button type="button" variant="outline" size="sm" onClick={addAction}>
                  <PlusCircle className="mr-1 h-3.5 w-3.5" />
                  Add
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
                {editingRule ? 'Save' : 'Create'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
