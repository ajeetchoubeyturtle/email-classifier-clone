import React, { useState, useEffect, useCallback } from 'react';
import {
  Loader2,
  Check,
  X,
  Pencil,
  RefreshCw,
  CheckCircle2,
  XCircle,
  GitBranch,
} from 'lucide-react';
import api from '../../lib/api';

/**
 * ClassificationPanel - AI email classification with human-in-the-loop
 *
 * Shows the AI classifier's suggestion for a conversation and allows agents
 * to accept, reject, or override the team assignment.
 */
export default function ClassificationPanel({ conversationUuid, subject, lastMessage, contactEmail, teams = [] }) {
  const [state, setState] = useState('idle'); // idle | loading | result | error | unavailable
  const [result, setResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [acting, setActing] = useState(false);
  const [showOverride, setShowOverride] = useState(false);
  const [overrideTeamId, setOverrideTeamId] = useState('');

  const classify = useCallback(async (uuid) => {
    if (!subject && !lastMessage) {
      setState('unavailable');
      return;
    }

    setState('loading');
    setErrorMessage('');
    try {
      const resp = await api.post(`/classifier/classify/${uuid}`, {
        subject: subject || '',
        body: lastMessage || '',
        from_email: contactEmail || '',
      });
      setResult(resp.data.data);
      setState('result');
    } catch (err) {
      setErrorMessage(err.response?.data?.message || err.message || 'Classification failed');
      setState('error');
    }
  }, [subject, lastMessage, contactEmail]);

  useEffect(() => {
    if (conversationUuid) {
      setShowOverride(false);
      setOverrideTeamId('');
      classify(conversationUuid);
    }
  }, [conversationUuid, classify]);

  const reclassify = () => {
    setResult(null);
    if (conversationUuid) classify(conversationUuid);
  };

  const sendAction = async (action, overrideTeam = null) => {
    setActing(true);
    try {
      const payload = { action };
      if (overrideTeam !== null) payload.override_team_id = overrideTeam;

      const resp = await api.put(`/classifier/classify/${conversationUuid}/action`, payload);
      setResult(resp.data.data);
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Action failed');
    } finally {
      setActing(false);
      setShowOverride(false);
    }
  };

  const accept = () => {
    // Find team ID by name for the accept action
    const team = teams.find(
      t => t.name.toLowerCase() === result?.suggested_team_name?.toLowerCase()
    );
    sendAction('accepted', team ? team.id : null);
  };

  const reject = () => sendAction('rejected');

  const override = () => {
    if (!overrideTeamId) return;
    sendAction('overridden', parseInt(overrideTeamId));
  };

  // Confidence badge color
  const getConfidenceBadgeClass = (confidence) => {
    if (confidence >= 0.8) return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400';
    if (confidence >= 0.5) return 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400';
    return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400';
  };

  // Action display helpers
  const getActionIcon = (action) => {
    if (action === 'accepted') return <CheckCircle2 className="w-4 h-4 text-green-600 flex-shrink-0" />;
    if (action === 'rejected') return <XCircle className="w-4 h-4 text-muted-foreground flex-shrink-0" />;
    return <GitBranch className="w-4 h-4 text-blue-600 flex-shrink-0" />;
  };

  const getActionLabel = () => {
    if (result?.action === 'accepted') return `Accepted → ${result.suggested_team_name}`;
    if (result?.action === 'rejected') return 'Classification rejected';
    const team = teams.find(t => t.id === result?.override_team_id);
    return `Overridden → ${team?.name || 'selected team'}`;
  };

  // ─── Render ───
  return (
    <div className="space-y-3">
      {/* Loading */}
      {state === 'loading' && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Classifying email…</span>
        </div>
      )}

      {/* Error */}
      {state === 'error' && (
        <div className="text-sm text-destructive">{errorMessage}</div>
      )}

      {/* Unavailable */}
      {state === 'unavailable' && (
        <div className="text-sm text-muted-foreground text-center py-2">
          No classification available.
        </div>
      )}

      {/* Result */}
      {state === 'result' && result && (
        <>
          {/* Already acted upon */}
          {result.action ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                {getActionIcon(result.action)}
                <span className="text-sm font-medium">{getActionLabel()}</span>
              </div>
              <div className="text-xs text-muted-foreground space-y-1 pl-6">
                <p><span className="font-medium">Event:</span> {result.event_label}</p>
                <p><span className="font-medium">Suggested team:</span> {result.suggested_team_name}</p>
                <p><span className="font-medium">Confidence:</span> {(result.confidence * 100).toFixed(0)}%</p>
              </div>
              <button
                onClick={reclassify}
                className="flex items-center gap-1 text-xs h-7 px-2 rounded-md hover:bg-accent text-muted-foreground mt-1"
              >
                <RefreshCw className="w-3 h-3" /> Re-classify
              </button>
            </div>
          ) : (
            /* Pending decision */
            <div className="space-y-3">
              {/* Suggestion card */}
              <div className="rounded-md border bg-muted/40 p-3 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground">Suggested team</p>
                    <p className="text-sm font-semibold">{result.suggested_team_name}</p>
                  </div>
                  <span
                    className={`text-xs font-medium px-1.5 py-0.5 rounded-full flex-shrink-0 ${getConfidenceBadgeClass(result.confidence)}`}
                  >
                    {(result.confidence * 100).toFixed(0)}%
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium">Event:</span> {result.event_label}
                </p>
                {result.reasoning && (
                  <p className="text-xs text-muted-foreground italic line-clamp-2">
                    {result.reasoning}
                  </p>
                )}
              </div>

              {/* Action buttons */}
              <div className="flex gap-2">
                <button
                  onClick={accept}
                  disabled={acting}
                  className="flex-1 h-8 text-xs rounded-md bg-green-600 hover:bg-green-700 text-white font-medium flex items-center justify-center gap-1 disabled:opacity-50"
                >
                  <Check className="w-3 h-3" /> Accept
                </button>
                <button
                  onClick={reject}
                  disabled={acting}
                  className="flex-1 h-8 text-xs rounded-md border hover:bg-accent font-medium flex items-center justify-center gap-1 disabled:opacity-50"
                >
                  <X className="w-3 h-3" /> Reject
                </button>
                <button
                  onClick={() => setShowOverride(!showOverride)}
                  disabled={acting}
                  className="flex-1 h-8 text-xs rounded-md border hover:bg-accent font-medium flex items-center justify-center gap-1 disabled:opacity-50"
                >
                  <Pencil className="w-3 h-3" /> Override
                </button>
              </div>

              {/* Override team picker */}
              {showOverride && (
                <div className="space-y-2">
                  <select
                    value={overrideTeamId}
                    onChange={(e) => setOverrideTeamId(e.target.value)}
                    className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                  >
                    <option value="">Select a team…</option>
                    {teams.map(t => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                  <button
                    onClick={override}
                    disabled={!overrideTeamId || acting}
                    className="w-full h-8 text-xs rounded-md bg-primary text-primary-foreground hover:bg-primary/90 font-medium flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    <Check className="w-3 h-3" /> Assign to selected team
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
