import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Edit2,
  Save,
  X,
  Trash2,
  MessageSquare,
  StickyNote,
  Info,
  Plus,
} from 'lucide-react';
import api from '@/lib/api';
import { formatDate, formatFullDate, getInitials } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Spinner, PageLoader, EmptyState } from '@/components/ui/spinner';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

const editSchema = z.object({
  first_name: z.string().min(1, 'Required').max(100),
  last_name: z.string().max(100).optional().default(''),
  phone: z.string().max(50).optional().default(''),
});

export default function ContactDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [noteContent, setNoteContent] = useState('');

  // Fetch contact
  const { data: contact, isLoading } = useQuery({
    queryKey: ['contact', id],
    queryFn: async () => {
      const { data } = await api.get(`/contacts/${id}`);
      return data.data;
    },
  });

  // Fetch conversations
  const { data: conversationsData } = useQuery({
    queryKey: ['contact-conversations', id],
    queryFn: async () => {
      const { data } = await api.get('/conversations', {
        params: { contact_id: id, per_page: 50 },
      });
      return data.data || [];
    },
    enabled: !!id,
  });

  // Fetch notes
  const { data: notes = [] } = useQuery({
    queryKey: ['contact-notes', id],
    queryFn: async () => {
      const { data } = await api.get(`/contacts/${id}/notes`);
      return data.data || [];
    },
    enabled: !!id,
  });

  // Update contact mutation
  const updateMutation = useMutation({
    mutationFn: (values) => api.put(`/contacts/${id}`, values),
    onSuccess: () => {
      toast.success('Contact updated');
      queryClient.invalidateQueries({ queryKey: ['contact', id] });
      setEditing(false);
    },
    onError: (err) =>
      toast.error(err.response?.data?.message || 'Failed to update contact'),
  });

  // Add note mutation
  const addNoteMutation = useMutation({
    mutationFn: (content) => api.post(`/contacts/${id}/notes`, { content }),
    onSuccess: () => {
      toast.success('Note added');
      setNoteContent('');
      queryClient.invalidateQueries({ queryKey: ['contact-notes', id] });
    },
    onError: () => toast.error('Failed to add note'),
  });

  // Delete note mutation
  const deleteNoteMutation = useMutation({
    mutationFn: (noteId) => api.delete(`/contacts/${id}/notes/${noteId}`),
    onSuccess: () => {
      toast.success('Note deleted');
      queryClient.invalidateQueries({ queryKey: ['contact-notes', id] });
    },
    onError: () => toast.error('Failed to delete note'),
  });

  // Edit form
  const {
    register,
    handleSubmit,
    reset: resetForm,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(editSchema),
    values: {
      first_name: contact?.first_name || '',
      last_name: contact?.last_name || '',
      phone: contact?.phone || '',
    },
  });

  const onEditSubmit = (values) => updateMutation.mutate(values);

  const handleCancelEdit = () => {
    setEditing(false);
    resetForm();
  };

  if (isLoading) return <PageLoader />;
  if (!contact) {
    return (
      <EmptyState
        title="Contact not found"
        description="The contact you're looking for doesn't exist."
        action={
          <Button variant="outline" onClick={() => navigate('/contacts')}>
            Back to Contacts
          </Button>
        }
      />
    );
  }

  const name = [contact.first_name, contact.last_name].filter(Boolean).join(' ') || 'Unknown';

  return (
    <div className="flex flex-col h-full overflow-auto">
      {/* Header */}
      <div className="border-b p-6">
        <Button
          variant="ghost"
          size="sm"
          className="mb-4"
          onClick={() => navigate('/contacts')}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Contacts
        </Button>

        <div className="flex items-start gap-4">
          <Avatar className="h-16 w-16 text-lg">
            <AvatarFallback>
              {getInitials(contact.first_name, contact.last_name)}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1">
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold">{name}</h1>
              {contact.is_blocked ? (
                <Badge variant="destructive">Blocked</Badge>
              ) : (
                <Badge variant="secondary">Active</Badge>
              )}
            </div>
            <p className="text-muted-foreground">{contact.email}</p>
            <p className="text-xs text-muted-foreground mt-1">
              Created {formatFullDate(contact.created_at)}
              {contact.conversation_count != null && (
                <> · {contact.conversation_count} conversation{contact.conversation_count !== 1 ? 's' : ''}</>
              )}
            </p>
          </div>
          {!editing && (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Edit2 className="mr-2 h-4 w-4" />
              Edit
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="conversations" className="flex-1 flex flex-col">
        <div className="border-b px-6">
          <TabsList className="bg-transparent h-auto p-0 gap-4">
            <TabsTrigger
              value="conversations"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 pb-3"
            >
              <MessageSquare className="mr-2 h-4 w-4" />
              Conversations
            </TabsTrigger>
            <TabsTrigger
              value="notes"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 pb-3"
            >
              <StickyNote className="mr-2 h-4 w-4" />
              Notes
            </TabsTrigger>
            <TabsTrigger
              value="details"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-1 pb-3"
            >
              <Info className="mr-2 h-4 w-4" />
              Details
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Conversations Tab */}
        <TabsContent value="conversations" className="flex-1 p-6">
          {!conversationsData || conversationsData.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="No conversations"
              description="This contact has no conversations yet."
            />
          ) : (
            <div className="space-y-2">
              {conversationsData.map((conv) => (
                <Card
                  key={conv.uuid || conv.id}
                  className="cursor-pointer hover:bg-accent/50 transition-colors"
                  onClick={() => navigate(`/conversations/${conv.uuid}`)}
                >
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">
                          {conv.subject || '(No subject)'}
                        </p>
                        <p className="text-xs text-muted-foreground truncate mt-0.5">
                          {conv.last_message_preview}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 ml-4 shrink-0">
                        {conv.status_name && (
                          <Badge variant="outline" className="text-xs capitalize">
                            {conv.status_name}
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
        </TabsContent>

        {/* Notes Tab */}
        <TabsContent value="notes" className="flex-1 p-6">
          <div className="max-w-2xl space-y-4">
            {/* Add note form */}
            <Card>
              <CardContent className="p-4">
                <Textarea
                  placeholder="Write a note…"
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  rows={3}
                />
                <div className="flex justify-end mt-2">
                  <Button
                    size="sm"
                    disabled={!noteContent.trim() || addNoteMutation.isPending}
                    onClick={() => addNoteMutation.mutate(noteContent.trim())}
                  >
                    {addNoteMutation.isPending ? <Spinner size="sm" className="mr-2" /> : <Plus className="mr-2 h-4 w-4" />}
                    Add Note
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Separator />

            {/* Notes list */}
            {notes.length === 0 ? (
              <EmptyState
                icon={StickyNote}
                title="No notes"
                description="Add a note to keep track of important information."
              />
            ) : (
              <div className="space-y-3">
                {notes.map((note) => (
                  <Card key={note.id}>
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm whitespace-pre-wrap">{note.content}</p>
                          <p className="text-xs text-muted-foreground mt-2">
                            {[note.first_name, note.last_name].filter(Boolean).join(' ')} ·{' '}
                            {formatFullDate(note.created_at)}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 shrink-0"
                          onClick={() => deleteNoteMutation.mutate(note.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        {/* Details Tab */}
        <TabsContent value="details" className="flex-1 p-6">
          <div className="max-w-2xl space-y-6">
            {/* Editable Contact Info */}
            {editing ? (
              <Card>
                <CardHeader>
                  <CardTitle>Edit Contact</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSubmit(onEditSubmit)} className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label>First Name</Label>
                        <Input {...register('first_name')} />
                        {errors.first_name && (
                          <p className="text-xs text-destructive">{errors.first_name.message}</p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label>Last Name</Label>
                        <Input {...register('last_name')} />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Phone</Label>
                      <Input {...register('phone')} />
                    </div>
                    <div className="flex gap-2">
                      <Button type="submit" disabled={updateMutation.isPending}>
                        {updateMutation.isPending ? <Spinner size="sm" className="mr-2" /> : <Save className="mr-2 h-4 w-4" />}
                        Save
                      </Button>
                      <Button type="button" variant="outline" onClick={handleCancelEdit}>
                        <X className="mr-2 h-4 w-4" />
                        Cancel
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle>Contact Information</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-muted-foreground">First Name</p>
                      <p className="font-medium">{contact.first_name || '—'}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Last Name</p>
                      <p className="font-medium">{contact.last_name || '—'}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Email</p>
                      <p className="font-medium">{contact.email}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Phone</p>
                      <p className="font-medium">{contact.phone || '—'}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Channels */}
            {contact.channels && contact.channels.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Channels</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {contact.channels.map((ch) => (
                      <div
                        key={ch.id}
                        className="flex items-center justify-between p-2 rounded border text-sm"
                      >
                        <div>
                          <p className="font-medium">{ch.name || ch.identifier}</p>
                          <p className="text-xs text-muted-foreground">
                            {ch.inbox_name} ({ch.channel})
                          </p>
                        </div>
                        <Badge variant="outline" className="capitalize">
                          {ch.channel}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Custom Attributes */}
            {contact.custom_attributes && Object.keys(contact.custom_attributes).length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Custom Attributes</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    {Object.entries(contact.custom_attributes).map(([key, value]) => (
                      <div key={key}>
                        <p className="text-muted-foreground">{key}</p>
                        <p className="font-medium">{String(value)}</p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
