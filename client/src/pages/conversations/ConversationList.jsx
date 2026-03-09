import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Mail,
  Circle,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  Minus,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatDate, truncate, getInitials } from '@/lib/utils';
import { getSocket } from '@/lib/socket';
import { useConversationStore } from '@/stores/conversationStore';
import { useAppStore } from '@/stores/appStore';
import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Spinner, EmptyState } from '@/components/ui/spinner';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import ConversationDetail from '@/pages/conversations/ConversationDetail';

const PRIORITY_ICONS = {
  urgent: <ArrowUp className="h-3 w-3 text-red-500" />,
  high: <ArrowUp className="h-3 w-3 text-orange-500" />,
  medium: <Minus className="h-3 w-3 text-yellow-500" />,
  low: <ArrowDown className="h-3 w-3 text-blue-500" />,
  none: null,
};

const STATUS_COLORS = {
  open: 'bg-green-500',
  pending: 'bg-yellow-500',
  resolved: 'bg-blue-500',
  closed: 'bg-gray-400',
  snoozed: 'bg-purple-500',
};

const SELECT_ALL = '__all__';

function PriorityIndicator({ priority }) {
  if (!priority) return null;
  const key = (priority.name || '').toLowerCase();
  const icon = PRIORITY_ICONS[key];
  if (!icon) return null;
  return (
    <TooltipProvider>
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <span className="flex items-center">{icon}</span>
        </TooltipTrigger>
        <TooltipContent side="top" className="text-xs">
          {priority.name} priority
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function StatusDot({ status }) {
  const key = (status?.name || '').toLowerCase();
  const color = STATUS_COLORS[key] || 'bg-gray-400';
  return (
    <TooltipProvider>
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <span className={cn('inline-block h-2 w-2 rounded-full shrink-0', color)} />
        </TooltipTrigger>
        <TooltipContent side="top" className="text-xs capitalize">
          {status?.name || 'Unknown'}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function ConversationListItem({ conversation, isSelected, onClick }) {
  const contactName = conversation.contact_first_name
    ? `${conversation.contact_first_name} ${conversation.contact_last_name || ''}`.trim()
    : conversation.contact_email || 'Unknown';

  const assigneeName = conversation.assigned_first_name
    ? `${conversation.assigned_first_name} ${conversation.assigned_last_name || ''}`.trim()
    : null;

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'w-full text-left px-4 py-3 border-b border-border transition-colors hover:bg-accent/50',
        isSelected && 'bg-accent'
      )}
    >
      <div className="flex items-start gap-3">
        {/* Status dot */}
        <div className="pt-1.5">
          <StatusDot status={conversation.status} />
        </div>

        {/* Main content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <span className="text-sm font-medium truncate flex-1">
              {conversation.subject || '(No subject)'}
            </span>
            <span className="text-xs text-muted-foreground shrink-0">
              {formatDate(conversation.last_message_at)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 mb-1">
            <span className="text-xs text-muted-foreground truncate">
              {contactName}
            </span>
            {conversation.reference_number && (
              <span className="text-xs text-muted-foreground">
                #{conversation.reference_number}
              </span>
            )}
          </div>

          <p className="text-xs text-muted-foreground truncate">
            {truncate(conversation.last_message_preview, 90)}
          </p>

          {/* Bottom row: priority + assignee */}
          <div className="flex items-center justify-between mt-1.5">
            <div className="flex items-center gap-2">
              <PriorityIndicator priority={conversation.priority} />
              {conversation.inbox_name && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
                  {conversation.inbox_name}
                </Badge>
              )}
            </div>

            {assigneeName && (
              <TooltipProvider>
                <Tooltip delayDuration={0}>
                  <TooltipTrigger asChild>
                    <Avatar className="h-5 w-5">
                      {conversation.assigned_avatar_url ? (
                        <AvatarImage src={conversation.assigned_avatar_url} alt={assigneeName} />
                      ) : null}
                      <AvatarFallback className="text-[9px]">
                        {getInitials(conversation.assigned_first_name, conversation.assigned_last_name)}
                      </AvatarFallback>
                    </Avatar>
                  </TooltipTrigger>
                  <TooltipContent side="left" className="text-xs">
                    {assigneeName}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>
        </div>
      </div>
    </button>
  );
}

export default function ConversationList() {
  const { uuid } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const {
    conversations,
    totalCount,
    loading,
    page,
    filters,
    fetchConversations,
    fetchConversation,
    fetchMessages,
    setFilters,
    resetFilters,
    setPage,
    updateConversation,
    addMessage,
    clearCurrent,
  } = useConversationStore();

  const { statuses, priorities, teams, agents, fetchAll } = useAppStore();
  const user = useAuthStore((s) => s.user);

  const perPage = 25;
  const totalPages = Math.ceil(totalCount / perPage);

  // Load app data
  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Fetch conversations when tab / filters / page change
  useEffect(() => {
    const typeMap = { all: 'all', mine: 'assigned', unassigned: 'unassigned', mentions: 'mentions' };
    fetchConversations(typeMap[activeTab] || 'all');
  }, [activeTab, filters, page, fetchConversations]);

  // Load selected conversation
  useEffect(() => {
    if (uuid) {
      fetchConversation(uuid);
      fetchMessages(uuid);
    } else {
      clearCurrent();
    }
  }, [uuid, fetchConversation, fetchMessages, clearCurrent]);

  // Socket real-time updates
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const handleNewMessage = (data) => {
      if (data.conversation_uuid === uuid) {
        addMessage(data.message);
      }
      // Update list preview
      if (data.conversation_uuid) {
        updateConversation(data.conversation_uuid, {
          last_message_preview: data.message?.content_text?.substring(0, 200),
          last_message_at: data.message?.created_at || new Date().toISOString(),
        });
      }
    };

    const handleConversationUpdated = (data) => {
      if (data.conversation_uuid) {
        // Refresh the conversation if it's currently selected
        if (data.conversation_uuid === uuid) {
          fetchConversation(data.conversation_uuid);
        }
        // Refresh the list
        const typeMap = { all: 'all', mine: 'assigned', unassigned: 'unassigned', mentions: 'mentions' };
        fetchConversations(typeMap[activeTab] || 'all');
      }
    };

    const handleConversationCreated = () => {
      const typeMap = { all: 'all', mine: 'assigned', unassigned: 'unassigned', mentions: 'mentions' };
      fetchConversations(typeMap[activeTab] || 'all');
    };

    socket.on('message:created', handleNewMessage);
    socket.on('conversation:updated', handleConversationUpdated);
    socket.on('conversation:created', handleConversationCreated);

    return () => {
      socket.off('message:created', handleNewMessage);
      socket.off('conversation:updated', handleConversationUpdated);
      socket.off('conversation:created', handleConversationCreated);
    };
  }, [uuid, activeTab, addMessage, updateConversation, fetchConversation, fetchConversations]);

  const handleSelectConversation = useCallback(
    (convUuid) => {
      navigate(`/conversations/${convUuid}`);
    },
    [navigate]
  );

  const handleTabChange = useCallback(
    (value) => {
      setActiveTab(value);
      setPage(1);
    },
    [setPage]
  );

  const handleClearFilters = useCallback(() => {
    resetFilters();
    setSearchQuery('');
  }, [resetFilters]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.status) count++;
    if (filters.assignee) count++;
    if (filters.team) count++;
    return count;
  }, [filters]);

  return (
    <div className="flex h-full">
      {/* Left panel: Conversation list */}
      <div
        className={cn(
          'flex flex-col border-r border-border bg-background shrink-0',
          uuid ? 'w-[380px]' : 'w-full max-w-[480px]'
        )}
      >
        {/* Header */}
        <div className="px-4 pt-4 pb-2 space-y-3">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-semibold">Conversations</h1>
            <Button
              variant="ghost"
              size="sm"
              className={cn('relative', showFilters && 'bg-accent')}
              onClick={() => setShowFilters(!showFilters)}
            >
              <Filter className="h-4 w-4" />
              {activeFilterCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground">
                  {activeFilterCount}
                </span>
              )}
            </Button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search conversations..."
              className="pl-9 h-9"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {/* Tabs */}
          <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
            <TabsList className="w-full grid grid-cols-4 h-9">
              <TabsTrigger value="all" className="text-xs">All</TabsTrigger>
              <TabsTrigger value="mine" className="text-xs">Mine</TabsTrigger>
              <TabsTrigger value="unassigned" className="text-xs">Unassigned</TabsTrigger>
              <TabsTrigger value="mentions" className="text-xs">Mentions</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* Filters panel */}
        {showFilters && (
          <div className="px-4 py-3 border-b border-border space-y-3 bg-muted/30">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Filters
              </span>
              {activeFilterCount > 0 && (
                <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={handleClearFilters}>
                  <X className="h-3 w-3 mr-1" />
                  Clear
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2">
              {/* Status filter */}
              <Select
                value={filters.status || SELECT_ALL}
                onValueChange={(value) => setFilters({ status: value === SELECT_ALL ? null : value })}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SELECT_ALL}>All statuses</SelectItem>
                  {statuses.map((s) => (
                    <SelectItem key={s.id} value={String(s.id)}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Assignee filter */}
              <Select
                value={filters.assignee || SELECT_ALL}
                onValueChange={(value) => setFilters({ assignee: value === SELECT_ALL ? null : value })}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Assignee" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SELECT_ALL}>All agents</SelectItem>
                  {agents.map((a) => (
                    <SelectItem key={a.id} value={String(a.id)}>
                      {a.first_name} {a.last_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Team filter */}
              <Select
                value={filters.team || SELECT_ALL}
                onValueChange={(value) => setFilters({ team: value === SELECT_ALL ? null : value })}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Team" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SELECT_ALL}>All teams</SelectItem>
                  {teams.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        <Separator />

        {/* Conversation list */}
        <ScrollArea className="flex-1">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Spinner />
            </div>
          ) : conversations.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="No conversations"
              description={
                activeTab === 'mine'
                  ? 'No conversations assigned to you'
                  : activeTab === 'unassigned'
                  ? 'All conversations are assigned'
                  : activeTab === 'mentions'
                  ? 'No mentions yet'
                  : 'No conversations found'
              }
            />
          ) : (
            <div>
              {conversations
                .filter((c) => {
                  if (!searchQuery) return true;
                  const q = searchQuery.toLowerCase();
                  return (
                    (c.subject || '').toLowerCase().includes(q) ||
                    (c.contact_email || '').toLowerCase().includes(q) ||
                    (c.contact_first_name || '').toLowerCase().includes(q) ||
                    (c.last_message_preview || '').toLowerCase().includes(q) ||
                    String(c.reference_number).includes(q)
                  );
                })
                .map((conversation) => (
                  <ConversationListItem
                    key={conversation.uuid}
                    conversation={conversation}
                    isSelected={conversation.uuid === uuid}
                    onClick={() => handleSelectConversation(conversation.uuid)}
                  />
                ))}
            </div>
          )}
        </ScrollArea>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-2 border-t border-border">
            <span className="text-xs text-muted-foreground">
              {(page - 1) * perPage + 1}–{Math.min(page * perPage, totalCount)} of {totalCount}
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-xs text-muted-foreground min-w-[3rem] text-center">
                {page} / {totalPages}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Right panel: Conversation detail */}
      <div className="flex-1 min-w-0">
        {uuid ? (
          <ConversationDetail uuid={uuid} />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-center px-8">
            <MessageSquare className="h-16 w-16 text-muted-foreground/30 mb-4" />
            <h2 className="text-lg font-medium text-muted-foreground">
              Select a conversation
            </h2>
            <p className="text-sm text-muted-foreground/70 mt-1 max-w-sm">
              Choose a conversation from the list to view its messages and details.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
