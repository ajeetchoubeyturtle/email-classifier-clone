import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Hash,
  Tag,
  User,
  Users,
  Clock,
  Mail,
  ChevronRight,
  MoreHorizontal,
  X,
  Inbox,
  CalendarDays,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatDate, formatFullDate, getInitials } from '@/lib/utils';
import api from '@/lib/api';
import { useConversationStore } from '@/stores/conversationStore';
import { useAppStore } from '@/stores/appStore';
import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Spinner } from '@/components/ui/spinner';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import MessageBubble from '@/components/conversations/MessageBubble';
import ReplyEditor from '@/components/conversations/ReplyEditor';
import ClassificationPanel from '@/components/conversation/ClassificationPanel';

const STATUS_COLORS = {
  open: 'bg-green-500',
  pending: 'bg-yellow-500',
  resolved: 'bg-blue-500',
  closed: 'bg-gray-400',
  snoozed: 'bg-purple-500',
};

const SELECT_NONE = '__none__';

export default function ConversationDetail({ uuid }) {
  const messagesEndRef = useRef(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [updatingField, setUpdatingField] = useState(null);

  const {
    currentConversation: conversation,
    messages,
    fetchConversation,
    fetchMessages,
    updateConversation,
    addMessage,
  } = useConversationStore();

  const { statuses, priorities, teams, agents, tags: allTags } = useAppStore();
  const user = useAuthStore((s) => s.user);

  // Scroll to bottom when messages change
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  // Update field helpers
  const handleUpdateStatus = useCallback(
    async (statusId) => {
      setUpdatingField('status');
      try {
        await api.put(`/conversations/${uuid}/status`, { status_id: parseInt(statusId) });
        const statusObj = statuses.find((s) => s.id === parseInt(statusId));
        updateConversation(uuid, { status_id: parseInt(statusId), status: statusObj });
        fetchMessages(uuid);
      } catch {
        // ignore
      } finally {
        setUpdatingField(null);
      }
    },
    [uuid, statuses, updateConversation, fetchMessages]
  );

  const handleUpdatePriority = useCallback(
    async (priorityId) => {
      setUpdatingField('priority');
      try {
        const normalizedPriorityId = priorityId === SELECT_NONE ? null : parseInt(priorityId);
        await api.put(`/conversations/${uuid}/priority`, {
          priority_id: normalizedPriorityId,
        });
        const priorityObj = priorities.find((p) => p.id === normalizedPriorityId);
        updateConversation(uuid, { priority_id: normalizedPriorityId, priority: priorityObj || null });
        fetchMessages(uuid);
      } catch {
        // ignore
      } finally {
        setUpdatingField(null);
      }
    },
    [uuid, priorities, updateConversation, fetchMessages]
  );

  const handleUpdateAssignee = useCallback(
    async (agentId) => {
      setUpdatingField('assignee');
      try {
        const normalizedAgentId = agentId === SELECT_NONE ? null : parseInt(agentId);
        await api.put(`/conversations/${uuid}/assignee`, {
          assigned_user_id: normalizedAgentId,
        });
        if (normalizedAgentId) {
          const agent = agents.find((a) => a.id === normalizedAgentId);
          updateConversation(uuid, {
            assigned_user_id: normalizedAgentId,
            assigned_first_name: agent?.first_name,
            assigned_last_name: agent?.last_name,
            assigned_avatar_url: agent?.avatar_url,
          });
        } else {
          updateConversation(uuid, {
            assigned_user_id: null,
            assigned_first_name: null,
            assigned_last_name: null,
            assigned_avatar_url: null,
          });
        }
        fetchMessages(uuid);
      } catch {
        // ignore
      } finally {
        setUpdatingField(null);
      }
    },
    [uuid, agents, updateConversation, fetchMessages]
  );

  const handleUpdateTeam = useCallback(
    async (teamId) => {
      setUpdatingField('team');
      try {
        const normalizedTeamId = teamId === SELECT_NONE ? null : parseInt(teamId);
        await api.put(`/conversations/${uuid}/assignee`, {
          assigned_team_id: normalizedTeamId,
        });
        const teamObj = teams.find((t) => t.id === normalizedTeamId);
        updateConversation(uuid, {
          assigned_team_id: normalizedTeamId,
          team: teamObj || null,
        });
        fetchMessages(uuid);
      } catch {
        // ignore
      } finally {
        setUpdatingField(null);
      }
    },
    [uuid, teams, updateConversation, fetchMessages]
  );

  const handleUpdateTags = useCallback(
    async (tagIds) => {
      try {
        await api.put(`/conversations/${uuid}/tags`, { tag_ids: tagIds });
        const tagObjs = allTags.filter((t) => tagIds.includes(t.id));
        updateConversation(uuid, { tags: tagObjs });
      } catch {
        // ignore
      }
    },
    [uuid, allTags, updateConversation]
  );

  const handleToggleTag = useCallback(
    (tagId) => {
      const currentTags = conversation?.tags || [];
      const currentIds = currentTags.map((t) => t.id);
      const newIds = currentIds.includes(tagId)
        ? currentIds.filter((id) => id !== tagId)
        : [...currentIds, tagId];
      handleUpdateTags(newIds);
    },
    [conversation?.tags, handleUpdateTags]
  );

  const handleMessageSent = useCallback(
    (message) => {
      addMessage(message);
      fetchConversation(uuid);
    },
    [addMessage, fetchConversation, uuid]
  );

  if (!conversation) {
    return (
      <div className="flex items-center justify-center h-full">
        <Spinner size="lg" />
      </div>
    );
  }

  const contactName = conversation.contact_first_name
    ? `${conversation.contact_first_name} ${conversation.contact_last_name || ''}`.trim()
    : conversation.contact_email || 'Unknown';

  const statusKey = (conversation.status?.name || '').toLowerCase();

  return (
    <div className="flex h-full">
      {/* Main content area */}
      <div className="flex flex-col flex-1 min-w-0">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-background">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold truncate">
                  {conversation.subject || '(No subject)'}
                </h2>
                <span className="text-xs text-muted-foreground shrink-0">
                  #{conversation.reference_number}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', STATUS_COLORS[statusKey] || 'bg-gray-400')} />
                <span className="text-xs text-muted-foreground capitalize">
                  {conversation.status?.name || 'Unknown'}
                </span>
                <span className="text-xs text-muted-foreground">·</span>
                <span className="text-xs text-muted-foreground">
                  {contactName}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Status dropdown */}
            <Select
              value={String(conversation.status_id || '')}
              onValueChange={handleUpdateStatus}
              disabled={updatingField === 'status'}
            >
              <SelectTrigger className="h-8 w-[120px] text-xs">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                {statuses.map((s) => (
                  <SelectItem key={s.id} value={String(s.id)}>
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full',
                          STATUS_COLORS[(s.name || '').toLowerCase()] || 'bg-gray-400'
                        )}
                      />
                      {s.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Priority dropdown */}
            <Select
              value={conversation.priority_id ? String(conversation.priority_id) : SELECT_NONE}
              onValueChange={handleUpdatePriority}
              disabled={updatingField === 'priority'}
            >
              <SelectTrigger className="h-8 w-[110px] text-xs">
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_NONE}>None</SelectItem>
                {priorities.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Assignee dropdown */}
            <Select
              value={conversation.assigned_user_id ? String(conversation.assigned_user_id) : SELECT_NONE}
              onValueChange={handleUpdateAssignee}
              disabled={updatingField === 'assignee'}
            >
              <SelectTrigger className="h-8 w-[140px] text-xs">
                <SelectValue placeholder="Assignee" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_NONE}>Unassigned</SelectItem>
                {agents.map((a) => (
                  <SelectItem key={a.id} value={String(a.id)}>
                    <div className="flex items-center gap-2">
                      <Avatar className="h-4 w-4">
                        {a.avatar_url ? <AvatarImage src={a.avatar_url} /> : null}
                        <AvatarFallback className="text-[8px]">
                          {getInitials(a.first_name, a.last_name)}
                        </AvatarFallback>
                      </Avatar>
                      {a.first_name} {a.last_name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Team dropdown */}
            <Select
              value={conversation.assigned_team_id ? String(conversation.assigned_team_id) : SELECT_NONE}
              onValueChange={handleUpdateTeam}
              disabled={updatingField === 'team'}
            >
              <SelectTrigger className="h-8 w-[120px] text-xs">
                <SelectValue placeholder="Team" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_NONE}>No team</SelectItem>
                {teams.map((t) => (
                  <SelectItem key={t.id} value={String(t.id)}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Toggle sidebar */}
            <TooltipProvider>
              <Tooltip delayDuration={0}>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setSidebarOpen(!sidebarOpen)}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {sidebarOpen ? 'Hide details' : 'Show details'}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </div>

        {/* Messages area */}
        <ScrollArea className="flex-1 px-4">
          <div className="max-w-3xl mx-auto py-4 space-y-1">
            {messages.map((message) => (
              <MessageBubble
                key={message.uuid || message.id}
                message={message}
                currentUser={user}
              />
            ))}
            <div ref={messagesEndRef} />
          </div>
        </ScrollArea>

        {/* Reply editor */}
        <div className="border-t border-border bg-background">
          <ReplyEditor
            conversationUuid={uuid}
            onMessageSent={handleMessageSent}
          />
        </div>
      </div>

      {/* Right sidebar: Contact & Details */}
      {sidebarOpen && (
        <div className="w-[280px] border-l border-border bg-background shrink-0 overflow-y-auto">
          <div className="p-4 space-y-5">
            {/* Contact info */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Contact
                </h3>
              </div>
              <div className="flex items-center gap-3">
                <Avatar className="h-9 w-9">
                  {conversation.contact_avatar_url ? (
                    <AvatarImage src={conversation.contact_avatar_url} alt={contactName} />
                  ) : null}
                  <AvatarFallback className="text-xs">
                    {getInitials(conversation.contact_first_name, conversation.contact_last_name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{contactName}</p>
                  {conversation.contact_email && (
                    <p className="text-xs text-muted-foreground truncate">
                      {conversation.contact_email}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <Separator />

            {/* Conversation details */}
            <div>
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                Details
              </h3>
              <div className="space-y-3">
                <DetailRow
                  icon={Hash}
                  label="Reference"
                  value={`#${conversation.reference_number}`}
                />
                <DetailRow
                  icon={Inbox}
                  label="Inbox"
                  value={conversation.inbox_name || 'Unknown'}
                />
                <DetailRow
                  icon={CalendarDays}
                  label="Created"
                  value={formatFullDate(conversation.created_at)}
                />
                <DetailRow
                  icon={Clock}
                  label="Last activity"
                  value={formatDate(conversation.last_message_at)}
                />
                <DetailRow
                  icon={Mail}
                  label="Messages"
                  value={String(conversation.message_count || 0)}
                />
                {conversation.assigned_first_name && (
                  <DetailRow
                    icon={User}
                    label="Assignee"
                    value={`${conversation.assigned_first_name} ${conversation.assigned_last_name || ''}`.trim()}
                  />
                )}
                {conversation.team && (
                  <DetailRow
                    icon={Users}
                    label="Team"
                    value={conversation.team.name}
                  />
                )}
              </div>
            </div>

            <Separator />

            {/* Tags */}
            <div>
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                Tags
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {(conversation.tags || []).map((tag) => (
                  <Badge
                    key={tag.id}
                    variant="secondary"
                    className="text-xs gap-1 pr-1 cursor-pointer hover:bg-destructive/20"
                    style={tag.color ? { backgroundColor: `${tag.color}20`, color: tag.color, borderColor: `${tag.color}40` } : {}}
                    onClick={() => handleToggleTag(tag.id)}
                  >
                    {tag.name}
                    <X className="h-3 w-3" />
                  </Badge>
                ))}
              </div>
              {/* Add tag dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="mt-2 h-7 text-xs w-full justify-start">
                    <Tag className="h-3 w-3 mr-1" />
                    Add tag
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-48">
                  {allTags
                    .filter((tag) => !(conversation.tags || []).some((t) => t.id === tag.id))
                    .map((tag) => (
                      <DropdownMenuItem
                        key={tag.id}
                        onClick={() => handleToggleTag(tag.id)}
                      >
                        <span
                          className="h-2 w-2 rounded-full mr-2 shrink-0"
                          style={{ backgroundColor: tag.color || '#6b7280' }}
                        />
                        {tag.name}
                      </DropdownMenuItem>
                    ))}
                  {allTags.filter((tag) => !(conversation.tags || []).some((t) => t.id === tag.id))
                    .length === 0 && (
                    <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                      All tags applied
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* Classification */}
            <Separator />
            <ClassificationPanel
              conversationUuid={uuid}
              conversationSubject={conversation.subject}
              lastMessage={messages[messages.length - 1]?.content || ''}
              contactEmail={conversation.contact_email}
              teams={teams}
            />

            {/* Custom attributes */}
            {conversation.custom_attributes && Object.keys(conversation.custom_attributes).length > 0 && (
              <>
                <Separator />
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                    Custom Attributes
                  </h3>
                  <div className="space-y-2">
                    {Object.entries(conversation.custom_attributes).map(([key, value]) => (
                      <div key={key} className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground capitalize">
                          {key.replace(/_/g, ' ')}
                        </span>
                        <span className="font-medium truncate ml-2">{String(value)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* Participants */}
            {conversation.participants && conversation.participants.length > 0 && (
              <>
                <Separator />
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                    Participants
                  </h3>
                  <div className="flex flex-wrap gap-1">
                    {conversation.participants.map((p) => (
                      <TooltipProvider key={p.id}>
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <Avatar className="h-6 w-6">
                              {p.avatar_url ? <AvatarImage src={p.avatar_url} /> : null}
                              <AvatarFallback className="text-[9px]">
                                {getInitials(p.first_name, p.last_name)}
                              </AvatarFallback>
                            </Avatar>
                          </TooltipTrigger>
                          <TooltipContent className="text-xs">
                            {p.first_name} {p.last_name}
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DetailRow({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      <span className="text-muted-foreground w-20 shrink-0">{label}</span>
      <span className="font-medium truncate">{value}</span>
    </div>
  );
}
