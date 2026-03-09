import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Pencil, Trash2, Check, X, ToggleLeft, ToggleRight } from 'lucide-react';
import api from '../../lib/api';

/**
 * RoutingRulesPage - Admin page for managing email routing rules.
 *
 * Maps classifier event labels to teams. When the A100 classifier
 * returns a label, the matching rule's team is auto-assigned.
 */
export default function RoutingRulesPage() {
  const [rules, setRules] = useState([]);
  const [teams, setTeams] = useState([]);
  const [priorities, setPriorities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingRule, setEditingRule] = useState(null);
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    event_label: '',
    display_name: '',
    team_id: '',
    priority_id: '',
    is_active: true,
    notes: '',
  });

  const fetchRules = useCallback(async () => {
    try {
      const resp = await api.get('/routing-rules');
      setRules(resp.data.data || []);
    } catch (err) {
      console.error('Failed to fetch routing rules:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchTeamsAndPriorities = useCallback(async () => {
    try {
      const [teamsResp, prioritiesResp] = await Promise.all([
        api.get('/teams'),
        api.get('/priorities'),
      ]);
      setTeams(teamsResp.data.data || []);
      setPriorities(prioritiesResp.data.data || []);
    } catch (err) {
      console.error('Failed to fetch teams/priorities:', err);
    }
  }, []);

  useEffect(() => {
    fetchRules();
    fetchTeamsAndPriorities();
  }, [fetchRules, fetchTeamsAndPriorities]);

  const resetForm = () => {
    setForm({
      event_label: '',
      display_name: '',
      team_id: '',
      priority_id: '',
      is_active: true,
      notes: '',
    });
    setEditingRule(null);
    setShowForm(false);
  };

  const handleEdit = (rule) => {
    setForm({
      event_label: rule.event_label,
      display_name: rule.display_name || '',
      team_id: rule.team_id || '',
      priority_id: rule.priority_id || '',
      is_active: rule.is_active,
      notes: rule.notes || '',
    });
    setEditingRule(rule);
    setShowForm(true);
  };

  const handleSave = async () => {
    try {
      const payload = {
        event_label: form.event_label,
        display_name: form.display_name || null,
        team_id: form.team_id ? parseInt(form.team_id) : null,
        priority_id: form.priority_id ? parseInt(form.priority_id) : null,
        is_active: form.is_active,
        notes: form.notes || '',
      };

      if (editingRule) {
        await api.put(`/routing-rules/${editingRule.id}`, payload);
      } else {
        await api.post('/routing-rules', payload);
      }
      resetForm();
      fetchRules();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save rule');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this routing rule?')) return;
    try {
      await api.delete(`/routing-rules/${id}`);
      fetchRules();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete rule');
    }
  };

  const handleToggle = async (rule) => {
    try {
      await api.put(`/routing-rules/${rule.id}`, { is_active: !rule.is_active });
      fetchRules();
    } catch (err) {
      alert('Failed to toggle rule');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Routing Rules</h2>
          <p className="text-muted-foreground text-sm mt-1">
            Map classifier event labels to teams for automatic conversation routing.
          </p>
        </div>
        <button
          onClick={() => { resetForm(); setShowForm(true); }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 text-sm font-medium"
        >
          <Plus className="w-4 h-4" /> Add Rule
        </button>
      </div>

      {/* Form */}
      {showForm && (
        <div className="rounded-lg border bg-card p-6 space-y-4">
          <h3 className="font-semibold text-lg">
            {editingRule ? 'Edit Routing Rule' : 'New Routing Rule'}
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Event Label *</label>
              <input
                type="text"
                value={form.event_label}
                onChange={e => setForm({ ...form, event_label: e.target.value })}
                placeholder='e.g. "(-112)Renewal Payment"'
                className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                disabled={!!editingRule}
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Display Name</label>
              <input
                type="text"
                value={form.display_name}
                onChange={e => setForm({ ...form, display_name: e.target.value })}
                placeholder="Human-readable name"
                className="w-full h-9 rounded-md border bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Team</label>
              <select
                value={form.team_id}
                onChange={e => setForm({ ...form, team_id: e.target.value })}
                className="w-full h-9 rounded-md border bg-background px-3 text-sm"
              >
                <option value="">No team</option>
                {teams.map(t => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Priority</label>
              <select
                value={form.priority_id}
                onChange={e => setForm({ ...form, priority_id: e.target.value })}
                className="w-full h-9 rounded-md border bg-background px-3 text-sm"
              >
                <option value="">No priority</option>
                {priorities.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Notes</label>
            <textarea
              value={form.notes}
              onChange={e => setForm({ ...form, notes: e.target.value })}
              placeholder="Notes / rationale for this rule..."
              rows={2}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm resize-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="rule-active"
              checked={form.is_active}
              onChange={e => setForm({ ...form, is_active: e.target.checked })}
              className="rounded border"
            />
            <label htmlFor="rule-active" className="text-sm">Active</label>
          </div>

          <div className="flex gap-2 pt-2">
            <button
              onClick={handleSave}
              disabled={!form.event_label}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 text-sm font-medium disabled:opacity-50"
            >
              <Check className="w-4 h-4" /> Save
            </button>
            <button
              onClick={resetForm}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-md border hover:bg-accent text-sm"
            >
              <X className="w-4 h-4" /> Cancel
            </button>
          </div>
        </div>
      )}

      {/* Rules table */}
      <div className="rounded-lg border">
        <table className="w-full">
          <thead className="bg-muted/50">
            <tr>
              <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">Event Label</th>
              <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">Display Name</th>
              <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">Team</th>
              <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">Priority</th>
              <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">Status</th>
              <th className="text-right text-xs font-medium text-muted-foreground px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rules.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center text-sm text-muted-foreground py-8">
                  No routing rules configured yet.
                </td>
              </tr>
            ) : (
              rules.map(rule => (
                <tr key={rule.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 text-sm font-mono">{rule.event_label}</td>
                  <td className="px-4 py-3 text-sm">{rule.display_name || '—'}</td>
                  <td className="px-4 py-3 text-sm">{rule.team_name || '—'}</td>
                  <td className="px-4 py-3 text-sm">{rule.priority_name || '—'}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => handleToggle(rule)} className="flex items-center">
                      {rule.is_active ? (
                        <ToggleRight className="w-5 h-5 text-green-600" />
                      ) : (
                        <ToggleLeft className="w-5 h-5 text-muted-foreground" />
                      )}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => handleEdit(rule)}
                        className="p-1.5 rounded-md hover:bg-accent"
                        title="Edit"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(rule.id)}
                        className="p-1.5 rounded-md hover:bg-destructive/10 text-destructive"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
