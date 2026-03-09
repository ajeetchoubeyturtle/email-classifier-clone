import React, { useState } from 'react';
import {
  Mail,
  Download,
  FileText,
  Image as ImageIcon,
  Paperclip,
  RotateCcw,
  Check,
  AlertCircle,
  Clock,
  Lock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatFullDate, getInitials } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import api from '@/lib/api';

const STATUS_ICONS = {
  sent: <Check className="h-3 w-3 text-green-500" />,
  delivered: <Check className="h-3 w-3 text-blue-500" />,
  pending: <Clock className="h-3 w-3 text-yellow-500" />,
  failed: <AlertCircle className="h-3 w-3 text-red-500" />,
};

function AttachmentItem({ attachment }) {
  const isImage = attachment.content_type?.startsWith('image/');
  const fileName = attachment.filename || attachment.name || 'Attachment';
  const fileSize = attachment.size
    ? attachment.size > 1048576
      ? `${(attachment.size / 1048576).toFixed(1)} MB`
      : `${(attachment.size / 1024).toFixed(0)} KB`
    : '';
  const downloadUrl = attachment.url || `/uploads/${attachment.uuid || attachment.id}`;

  return (
    <a
      href={downloadUrl}
      target="_blank"
      rel="noopener noreferrer"
      download
      className={cn(
        'flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs',
        'hover:bg-accent transition-colors max-w-[240px]'
      )}
    >
      {isImage ? (
        <ImageIcon className="h-4 w-4 text-muted-foreground shrink-0" />
      ) : (
        <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{fileName}</p>
        {fileSize && <p className="text-muted-foreground">{fileSize}</p>}
      </div>
      <Download className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
    </a>
  );
}

export default function MessageBubble({ message, currentUser }) {
  const [retrying, setRetrying] = useState(false);

  // Parse attachments
  const attachments = React.useMemo(() => {
    if (!message.attachments) return [];
    if (Array.isArray(message.attachments)) return message.attachments;
    try {
      return JSON.parse(message.attachments);
    } catch {
      return [];
    }
  }, [message.attachments]);

  // Determine message direction
  const isActivity = message.type === 'activity';
  const isOutgoing = message.sender_type === 'agent';
  const isPrivate = message.is_private;

  const senderName = message.sender_first_name
    ? `${message.sender_first_name} ${message.sender_last_name || ''}`.trim()
    : message.sender_email || 'System';

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await api.post(`/messages/${message.uuid}/retry`);
    } catch {
      // ignore
    } finally {
      setRetrying(false);
    }
  };

  // Activity messages — centered, gray, small
  if (isActivity) {
    return (
      <div className="flex justify-center py-2">
        <div className="flex items-center gap-2 rounded-full bg-muted px-3 py-1">
          <span className="text-[11px] text-muted-foreground">{message.content}</span>
          <span className="text-[10px] text-muted-foreground/60">
            {formatFullDate(message.created_at)}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex gap-2.5 py-3',
        isOutgoing ? 'flex-row-reverse' : 'flex-row'
      )}
    >
      {/* Avatar */}
      <TooltipProvider>
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <Avatar className="h-7 w-7 shrink-0 mt-0.5">
              {message.sender_avatar_url ? (
                <AvatarImage src={message.sender_avatar_url} alt={senderName} />
              ) : null}
              <AvatarFallback className="text-[10px]">
                {getInitials(message.sender_first_name, message.sender_last_name)}
              </AvatarFallback>
            </Avatar>
          </TooltipTrigger>
          <TooltipContent side={isOutgoing ? 'left' : 'right'} className="text-xs">
            {senderName}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      {/* Bubble */}
      <div
        className={cn(
          'max-w-[75%] min-w-[120px]',
          isOutgoing ? 'items-end' : 'items-start'
        )}
      >
        {/* Sender name + timestamp header */}
        <div
          className={cn(
            'flex items-center gap-2 mb-1',
            isOutgoing ? 'flex-row-reverse' : 'flex-row'
          )}
        >
          <span className="text-xs font-medium">{senderName}</span>
          {isPrivate && (
            <Badge variant="outline" className="text-[9px] px-1 py-0 h-3.5 gap-0.5">
              <Lock className="h-2.5 w-2.5" />
              Private
            </Badge>
          )}
          {/* Email reply indicator */}
          {message.meta && (typeof message.meta === 'object' ? message.meta : (() => { try { return JSON.parse(message.meta); } catch { return {}; } })())?.channel === 'email' && (
            <Mail className="h-3 w-3 text-muted-foreground" />
          )}
        </div>

        {/* Content bubble */}
        <div
          className={cn(
            'rounded-lg px-3.5 py-2.5 text-sm',
            isOutgoing
              ? isPrivate
                ? 'bg-yellow-500/10 border border-yellow-500/30'
                : 'bg-primary/10 border border-primary/20'
              : 'bg-muted border border-border',
          )}
        >
          {/* Render HTML content */}
          <div
            className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1 prose-headings:my-2 prose-ul:my-1 prose-ol:my-1 prose-li:my-0"
            dangerouslySetInnerHTML={{ __html: message.content }}
          />

          {/* Attachments */}
          {attachments.length > 0 && (
            <div className="mt-2.5 space-y-1.5">
              <div className="flex items-center gap-1 text-xs text-muted-foreground mb-1">
                <Paperclip className="h-3 w-3" />
                {attachments.length} attachment{attachments.length > 1 ? 's' : ''}
              </div>
              <div className="flex flex-wrap gap-2">
                {attachments.map((attachment, idx) => (
                  <AttachmentItem
                    key={attachment.uuid || attachment.id || idx}
                    attachment={attachment}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer: timestamp + status */}
        <div
          className={cn(
            'flex items-center gap-1.5 mt-1',
            isOutgoing ? 'flex-row-reverse' : 'flex-row'
          )}
        >
          <span className="text-[10px] text-muted-foreground">
            {formatFullDate(message.created_at)}
          </span>

          {/* Delivery status for outgoing messages */}
          {isOutgoing && message.status && (
            <TooltipProvider>
              <Tooltip delayDuration={0}>
                <TooltipTrigger asChild>
                  <span className="flex items-center">
                    {STATUS_ICONS[message.status] || STATUS_ICONS.sent}
                  </span>
                </TooltipTrigger>
                <TooltipContent className="text-xs capitalize">
                  {message.status}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}

          {/* Retry button for failed messages */}
          {isOutgoing && message.status === 'failed' && (
            <Button
              variant="ghost"
              size="sm"
              className="h-5 text-[10px] text-red-500 hover:text-red-600 px-1"
              onClick={handleRetry}
              disabled={retrying}
            >
              <RotateCcw className={cn('h-3 w-3 mr-0.5', retrying && 'animate-spin')} />
              Retry
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
