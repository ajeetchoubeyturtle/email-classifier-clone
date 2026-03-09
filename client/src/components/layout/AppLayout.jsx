import React, { useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { useAppStore } from '@/stores/appStore';
import { useNotificationStore } from '@/stores/notificationStore';
import { useConversationStore } from '@/stores/conversationStore';
import { connectSocket, disconnectSocket, getSocket } from '@/lib/socket';
import Sidebar from '@/components/layout/Sidebar';
import Header from '@/components/layout/Header';

export default function AppLayout() {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuthStore();
  const fetchAll = useAppStore((s) => s.fetchAll);
  const { fetchNotifications, fetchUnreadCount, addNotification } =
    useNotificationStore();
  const { updateConversation, addMessage } = useConversationStore();

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  // On mount: fetch app data and notifications
  useEffect(() => {
    if (!isAuthenticated) return;

    fetchAll();
    fetchNotifications();
    fetchUnreadCount();
  }, [isAuthenticated, fetchAll, fetchNotifications, fetchUnreadCount]);

  // WebSocket connection and event listeners
  useEffect(() => {
    if (!isAuthenticated || !user) return;

    const socket = connectSocket(user.session_id);

    const handleConversationNew = (conversation) => {
      // A new conversation was created — could trigger a re-fetch or toast
      useConversationStore.getState().fetchConversations();
    };

    const handleConversationUpdated = (data) => {
      if (data?.uuid) {
        updateConversation(data.uuid, data);
      }
    };

    const handleMessageNew = (message) => {
      addMessage(message);
    };

    const handleNotificationNew = (notification) => {
      addNotification(notification);
    };

    socket.on('conversation:new', handleConversationNew);
    socket.on('conversation:updated', handleConversationUpdated);
    socket.on('message:new', handleMessageNew);
    socket.on('notification:new', handleNotificationNew);

    return () => {
      socket.off('conversation:new', handleConversationNew);
      socket.off('conversation:updated', handleConversationUpdated);
      socket.off('message:new', handleMessageNew);
      socket.off('notification:new', handleNotificationNew);
      disconnectSocket();
    };
  }, [isAuthenticated, user, updateConversation, addMessage, addNotification]);

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Sidebar */}
      <Sidebar />

      {/* Main content area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <Header />
        <main className="flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
