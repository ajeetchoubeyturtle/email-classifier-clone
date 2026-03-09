import { Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { TooltipProvider } from '@/components/ui/tooltip';

// Layouts
import AppLayout from '@/components/layout/AppLayout';
import AuthLayout from '@/components/layout/AuthLayout';

// Pages
import Login from '@/pages/Login';
import Profile from '@/pages/Profile';
import ConversationList from '@/pages/conversations/ConversationList';
import ContactList from '@/pages/contacts/ContactList';
import ContactDetail from '@/pages/contacts/ContactDetail';
import Views from '@/pages/views/Views';

// Admin pages
import Agents from '@/pages/admin/Agents';
import Teams from '@/pages/admin/Teams';
import Inboxes from '@/pages/admin/Inboxes';
import Tags from '@/pages/admin/Tags';
import Roles from '@/pages/admin/Roles';
import Automations from '@/pages/admin/Automations';
import Macros from '@/pages/admin/Macros';
import Templates from '@/pages/admin/Templates';
import Settings from '@/pages/admin/Settings';
import CustomAttributes from '@/pages/admin/CustomAttributes';
import Webhooks from '@/pages/admin/Webhooks';
import RoutingRules from '@/pages/admin/RoutingRulesPage';

export default function App() {
  return (
    <TooltipProvider delayDuration={200}>
      <Routes>
        {/* Auth routes */}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<Login />} />
        </Route>

        {/* App routes (authenticated) */}
        <Route element={<AppLayout />}>
          {/* Conversations */}
          <Route path="/conversations" element={<ConversationList />} />
          <Route path="/conversations/:uuid" element={<ConversationList />} />

          {/* Contacts */}
          <Route path="/contacts" element={<ContactList />} />
          <Route path="/contacts/:id" element={<ContactDetail />} />

          {/* Views */}
          <Route path="/views" element={<Views />} />

          {/* Profile */}
          <Route path="/profile" element={<Profile />} />

          {/* Admin */}
          <Route path="/admin/agents" element={<Agents />} />
          <Route path="/admin/teams" element={<Teams />} />
          <Route path="/admin/inboxes" element={<Inboxes />} />
          <Route path="/admin/tags" element={<Tags />} />
          <Route path="/admin/roles" element={<Roles />} />
          <Route path="/admin/automations" element={<Automations />} />
          <Route path="/admin/macros" element={<Macros />} />
          <Route path="/admin/templates" element={<Templates />} />
          <Route path="/admin/settings" element={<Settings />} />
          <Route path="/admin/custom-attributes" element={<CustomAttributes />} />
          <Route path="/admin/webhooks" element={<Webhooks />} />
          <Route path="/admin/routing-rules" element={<RoutingRules />} />
        </Route>

        {/* Redirect root to conversations */}
        <Route path="/" element={<Navigate to="/conversations" replace />} />
        <Route path="*" element={<Navigate to="/conversations" replace />} />
      </Routes>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3000,
          style: {
            background: 'hsl(var(--background))',
            color: 'hsl(var(--foreground))',
            border: '1px solid hsl(var(--border))',
          },
        }}
      />
    </TooltipProvider>
  );
}
