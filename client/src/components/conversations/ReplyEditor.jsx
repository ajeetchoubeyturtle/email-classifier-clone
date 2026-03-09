import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import ImageExt from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import Mention from '@tiptap/extension-mention';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  List,
  ListOrdered,
  Link as LinkIcon,
  Image as ImageIcon,
  Paperclip,
  Send,
  X,
  Sparkles,
  ChevronDown,
  MessageSquare,
  StickyNote,
  FileText,
  Loader2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { debounce } from '@/lib/utils';
import api from '@/lib/api';
import { useAppStore } from '@/stores/appStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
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

const AI_ACTIONS = [
  { key: 'rephrase', label: 'Rephrase', description: 'Rewrite for clarity' },
  { key: 'summarize', label: 'Summarize', description: 'Make it concise' },
  { key: 'expand', label: 'Expand', description: 'Add more detail' },
  { key: 'fix_grammar', label: 'Fix Grammar', description: 'Correct errors' },
  { key: 'formal_tone', label: 'Formal Tone', description: 'Professional tone' },
  { key: 'friendly_tone', label: 'Friendly Tone', description: 'Casual & warm' },
];

function ToolbarButton({ icon: Icon, label, active, disabled, onClick }) {
  return (
    <TooltipProvider>
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className={cn(
              'inline-flex items-center justify-center rounded p-1.5 text-muted-foreground transition-colors',
              'hover:bg-accent hover:text-accent-foreground',
              'disabled:opacity-50 disabled:pointer-events-none',
              active && 'bg-accent text-accent-foreground'
            )}
          >
            <Icon className="h-4 w-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="text-xs">
          {label}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// Mention suggestion component for TipTap
function createMentionSuggestion(agents) {
  return {
    items: ({ query }) => {
      return agents
        .filter((agent) => {
          const name = `${agent.first_name} ${agent.last_name}`.toLowerCase();
          return name.includes(query.toLowerCase());
        })
        .slice(0, 5);
    },
    render: () => {
      let component;
      let popup;

      return {
        onStart: (props) => {
          const container = document.createElement('div');
          container.className =
            'z-50 min-w-[180px] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md';

          const renderItems = () => {
            container.innerHTML = '';
            props.items.forEach((item, index) => {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className =
                'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent cursor-default';
              btn.textContent = `${item.first_name} ${item.last_name}`;
              btn.addEventListener('click', () => {
                props.command({ id: item.id, label: `${item.first_name} ${item.last_name}` });
              });
              container.appendChild(btn);
            });
            if (props.items.length === 0) {
              const empty = document.createElement('div');
              empty.className = 'px-2 py-1.5 text-xs text-muted-foreground';
              empty.textContent = 'No results';
              container.appendChild(empty);
            }
          };

          renderItems();
          document.body.appendChild(container);

          // Position near the cursor
          const rect = props.clientRect?.();
          if (rect) {
            container.style.position = 'fixed';
            container.style.left = `${rect.left}px`;
            container.style.top = `${rect.bottom + 4}px`;
          }

          component = container;
          popup = { update: renderItems };
        },
        onUpdate: (props) => {
          if (component) {
            component.innerHTML = '';
            props.items.forEach((item) => {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className =
                'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent cursor-default';
              btn.textContent = `${item.first_name} ${item.last_name}`;
              btn.addEventListener('click', () => {
                props.command({ id: item.id, label: `${item.first_name} ${item.last_name}` });
              });
              component.appendChild(btn);
            });
            if (props.items.length === 0) {
              const empty = document.createElement('div');
              empty.className = 'px-2 py-1.5 text-xs text-muted-foreground';
              empty.textContent = 'No results';
              component.appendChild(empty);
            }
            const rect = props.clientRect?.();
            if (rect && component) {
              component.style.left = `${rect.left}px`;
              component.style.top = `${rect.bottom + 4}px`;
            }
          }
        },
        onKeyDown: (props) => {
          if (props.event.key === 'Escape') {
            component?.remove();
            return true;
          }
          return false;
        },
        onExit: () => {
          component?.remove();
        },
      };
    },
  };
}

export default function ReplyEditor({ conversationUuid, onMessageSent }) {
  const fileInputRef = useRef(null);
  const [isPrivate, setIsPrivate] = useState(false);
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [sending, setSending] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  const agents = useAppStore((s) => s.agents);

  const mentionSuggestion = useMemo(() => createMentionSuggestion(agents), [agents]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'text-primary underline cursor-pointer',
        },
      }),
      ImageExt.configure({
        inline: true,
        allowBase64: true,
      }),
      Placeholder.configure({
        placeholder: isPrivate
          ? 'Write an internal note...'
          : 'Type your reply...',
      }),
      Mention.configure({
        HTMLAttributes: {
          class: 'bg-primary/10 text-primary rounded px-1 py-0.5 font-medium',
          'data-mention-id': '',
        },
        renderLabel: ({ node }) => `@${node.attrs.label}`,
        suggestion: mentionSuggestion,
      }),
    ],
    editorProps: {
      attributes: {
        class: 'prose prose-sm max-w-none dark:prose-invert focus:outline-none min-h-[80px] max-h-[200px] overflow-y-auto px-3 py-2',
      },
      handleDrop: (view, event) => {
        const files = event.dataTransfer?.files;
        if (files && files.length > 0) {
          event.preventDefault();
          handleFiles(Array.from(files));
          return true;
        }
        return false;
      },
    },
  });

  // Auto-save draft (debounced)
  const saveDraft = useMemo(
    () =>
      debounce(async (content) => {
        if (!conversationUuid || !content) return;
        try {
          await api.put(`/conversations/${conversationUuid}/drafts`, {
            content,
            content_type: 'richtext',
          });
        } catch {
          // ignore draft save failures
        }
      }, 2000),
    [conversationUuid]
  );

  // Listen for editor changes to auto-save
  useEffect(() => {
    if (!editor) return;

    const handleUpdate = () => {
      const html = editor.getHTML();
      if (html && html !== '<p></p>') {
        saveDraft(html);
      }
    };

    editor.on('update', handleUpdate);
    return () => editor.off('update', handleUpdate);
  }, [editor, saveDraft]);

  // Load existing draft
  useEffect(() => {
    if (!conversationUuid || !editor) return;

    const loadDraft = async () => {
      try {
        const { data } = await api.get(`/conversations/${conversationUuid}/drafts`);
        if (data.data?.content && data.data.content !== '<p></p>') {
          editor.commands.setContent(data.data.content);
        }
      } catch {
        // ignore
      }
    };

    loadDraft();
  }, [conversationUuid, editor]);

  const handleFiles = useCallback(
    async (files) => {
      setUploading(true);
      try {
        for (const file of files) {
          const formData = new FormData();
          formData.append('file', file);
          const { data } = await api.post('/media', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          if (data.data) {
            setAttachments((prev) => [...prev, data.data]);
          }
        }
      } catch {
        // ignore upload errors
      } finally {
        setUploading(false);
      }
    },
    []
  );

  const handleAttachClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length > 0) {
        handleFiles(files);
      }
      // Reset input so same file can be selected again
      e.target.value = '';
    },
    [handleFiles]
  );

  const removeAttachment = useCallback((uuid) => {
    setAttachments((prev) => prev.filter((a) => a.uuid !== uuid));
  }, []);

  const handleSetLink = useCallback(() => {
    if (!editor) return;
    const previousUrl = editor.getAttributes('link').href;
    const url = window.prompt('URL', previousUrl || 'https://');
    if (url === null) return;
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    }
  }, [editor]);

  const handleInsertImage = useCallback(() => {
    if (!editor) return;
    const url = window.prompt('Image URL', 'https://');
    if (url) {
      editor.chain().focus().setImage({ src: url }).run();
    }
  }, [editor]);

  // AI Assist
  const handleAiAction = useCallback(
    async (promptKey) => {
      if (!editor) return;
      const content = editor.getHTML();
      if (!content || content === '<p></p>') return;

      setAiLoading(true);
      try {
        const { data } = await api.post('/ai/completion', {
          prompt_key: promptKey,
          content: editor.getText(),
        });
        if (data.data?.result) {
          editor.commands.setContent(data.data.result);
        }
      } catch {
        // ignore
      } finally {
        setAiLoading(false);
      }
    },
    [editor]
  );

  // Send message
  const handleSend = useCallback(async () => {
    if (!editor) return;
    const content = editor.getHTML();
    if (!content || content === '<p></p>') return;

    setSending(true);
    try {
      const payload = {
        content,
        is_private: isPrivate,
      };

      // Parse CC/BCC
      if (!isPrivate && cc.trim()) {
        payload.cc = cc
          .split(',')
          .map((e) => e.trim())
          .filter(Boolean);
      }
      if (!isPrivate && bcc.trim()) {
        payload.bcc = bcc
          .split(',')
          .map((e) => e.trim())
          .filter(Boolean);
      }

      const { data } = await api.post(`/conversations/${conversationUuid}/messages`, payload);

      // Clear editor
      editor.commands.clearContent();
      setAttachments([]);
      setCc('');
      setBcc('');

      // Delete draft
      try {
        await api.delete(`/conversations/${conversationUuid}/drafts`);
      } catch {
        // ignore
      }

      if (onMessageSent && data.data) {
        onMessageSent(data.data);
      }
    } catch {
      // ignore
    } finally {
      setSending(false);
    }
  }, [editor, conversationUuid, isPrivate, cc, bcc, onMessageSent]);

  // Handle Cmd/Ctrl + Enter to send
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSend();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleSend]);

  if (!editor) return null;

  return (
    <div
      className={cn(
        'rounded-t-lg border-t-0',
        isPrivate ? 'bg-yellow-500/5' : 'bg-background'
      )}
    >
      {/* CC/BCC fields */}
      {showCcBcc && !isPrivate && (
        <div className="px-3 pt-2 space-y-1.5">
          <div className="flex items-center gap-2">
            <Label className="text-xs text-muted-foreground w-8 shrink-0">CC</Label>
            <Input
              value={cc}
              onChange={(e) => setCc(e.target.value)}
              placeholder="email1@example.com, email2@example.com"
              className="h-7 text-xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <Label className="text-xs text-muted-foreground w-8 shrink-0">BCC</Label>
            <Input
              value={bcc}
              onChange={(e) => setBcc(e.target.value)}
              placeholder="email@example.com"
              className="h-7 text-xs"
            />
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex items-center gap-0.5 px-2 pt-2 pb-1 flex-wrap">
        <ToolbarButton
          icon={Bold}
          label="Bold"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        />
        <ToolbarButton
          icon={Italic}
          label="Italic"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        />
        <ToolbarButton
          icon={UnderlineIcon}
          label="Underline"
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        />

        <Separator orientation="vertical" className="h-5 mx-1" />

        <ToolbarButton
          icon={List}
          label="Bullet List"
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        />
        <ToolbarButton
          icon={ListOrdered}
          label="Numbered List"
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        />

        <Separator orientation="vertical" className="h-5 mx-1" />

        <ToolbarButton
          icon={LinkIcon}
          label="Insert Link"
          active={editor.isActive('link')}
          onClick={handleSetLink}
        />
        <ToolbarButton
          icon={ImageIcon}
          label="Insert Image"
          onClick={handleInsertImage}
        />

        <div className="flex-1" />

        {/* CC/BCC toggle */}
        {!isPrivate && (
          <Button
            variant="ghost"
            size="sm"
            className={cn('h-7 text-xs', showCcBcc && 'bg-accent')}
            onClick={() => setShowCcBcc(!showCcBcc)}
          >
            CC/BCC
          </Button>
        )}
      </div>

      {/* Editor content */}
      <div className="px-2">
        <div
          className={cn(
            'rounded-md border border-input bg-background min-h-[80px] cursor-text',
            isPrivate && 'border-yellow-500/40 bg-yellow-500/5'
          )}
          onClick={() => editor.chain().focus().run()}
        >
          <EditorContent editor={editor} />
        </div>
      </div>

      {/* Attachments preview */}
      {attachments.length > 0 && (
        <div className="px-3 pt-2">
          <div className="flex flex-wrap gap-2">
            {attachments.map((file) => (
              <div
                key={file.uuid}
                className="flex items-center gap-1.5 rounded border border-border bg-muted px-2 py-1 text-xs"
              >
                <FileText className="h-3 w-3 text-muted-foreground" />
                <span className="max-w-[120px] truncate">{file.filename || file.name}</span>
                <button
                  type="button"
                  onClick={() => removeAttachment(file.uuid)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer actions */}
      <div className="flex items-center justify-between px-3 py-2">
        <div className="flex items-center gap-2">
          {/* Attach file */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={handleFileChange}
          />
          <TooltipProvider>
            <Tooltip delayDuration={300}>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={handleAttachClick}
                  disabled={uploading}
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Paperclip className="h-4 w-4" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent className="text-xs">Attach file</TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {/* AI Assist */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs gap-1"
                disabled={aiLoading}
              >
                {aiLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                AI Assist
                <ChevronDown className="h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              {AI_ACTIONS.map((action) => (
                <DropdownMenuItem
                  key={action.key}
                  onClick={() => handleAiAction(action.key)}
                  className="flex flex-col items-start"
                >
                  <span className="font-medium">{action.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {action.description}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Private note toggle */}
          <div className="flex items-center gap-2 ml-2">
            <Switch
              checked={isPrivate}
              onCheckedChange={setIsPrivate}
              className="h-4 w-8 [&>span]:h-3 [&>span]:w-3 data-[state=checked]:bg-yellow-500"
            />
            <Label className="text-xs text-muted-foreground cursor-pointer" onClick={() => setIsPrivate(!isPrivate)}>
              {isPrivate ? (
                <span className="flex items-center gap-1 text-yellow-600">
                  <StickyNote className="h-3 w-3" />
                  Private note
                </span>
              ) : (
                <span className="flex items-center gap-1">
                  <MessageSquare className="h-3 w-3" />
                  Reply
                </span>
              )}
            </Label>
          </div>
        </div>

        {/* Send button */}
        <Button
          size="sm"
          className="h-8 gap-1.5"
          onClick={handleSend}
          disabled={sending || !editor.getText().trim()}
        >
          {sending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          {isPrivate ? 'Add Note' : 'Send Reply'}
        </Button>
      </div>
    </div>
  );
}
