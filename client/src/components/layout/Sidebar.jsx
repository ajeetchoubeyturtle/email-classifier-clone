import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  MessageSquare,
  Users,
  Eye,
  Inbox,
  UsersRound,
  UserCog,
  Shield,
  Tag,
  Zap,
  FileText,
  LayoutTemplate,
  ListChecks,
  Webhook,
  Route,
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Headphones,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const mainNavItems = [
  { label: 'Conversations', icon: MessageSquare, path: '/conversations' },
  { label: 'Contacts', icon: Users, path: '/contacts' },
  { label: 'Views', icon: Eye, path: '/views' },
];

const adminNavItems = [
  { label: 'Inboxes', icon: Inbox, path: '/admin/inboxes', permission: 'inboxes:read' },
  { label: 'Teams', icon: UsersRound, path: '/admin/teams', permission: 'teams:read' },
  { label: 'Agents', icon: UserCog, path: '/admin/agents', permission: 'agents:read' },
  { label: 'Roles', icon: Shield, path: '/admin/roles', permission: 'roles:read' },
  { label: 'Tags', icon: Tag, path: '/admin/tags', permission: 'tags:read' },
  { label: 'Automations', icon: Zap, path: '/admin/automations', permission: 'automations:read' },
  { label: 'Macros', icon: ListChecks, path: '/admin/macros', permission: 'macros:read' },
  { label: 'Templates', icon: LayoutTemplate, path: '/admin/templates', permission: 'templates:read' },
  { label: 'Custom Attributes', icon: FileText, path: '/admin/custom-attributes', permission: 'custom_attributes:read' },
  { label: 'Webhooks', icon: Webhook, path: '/admin/webhooks', permission: 'webhooks:read' },
  { label: 'Routing Rules', icon: Route, path: '/admin/routing-rules', permission: 'settings:read' },
  { label: 'Settings', icon: Settings, path: '/admin/settings', permission: 'settings:read' },
];

function NavItem({ item, collapsed, isActive }) {
  const content = (
    <Link
      to={item.path}
      className={cn(
        'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
        'hover:bg-accent hover:text-accent-foreground',
        isActive
          ? 'bg-accent text-accent-foreground'
          : 'text-muted-foreground',
        collapsed && 'justify-center px-2'
      )}
    >
      <item.icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  );

  if (collapsed) {
    return (
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>{content}</TooltipTrigger>
        <TooltipContent side="right" className="font-medium">
          {item.label}
        </TooltipContent>
      </Tooltip>
    );
  }

  return content;
}

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout, hasPermission, hasAnyPermission } = useAuthStore();

  const isActive = (path) => location.pathname.startsWith(path);

  const visibleAdminItems = adminNavItems.filter(
    (item) => hasPermission(item.permission)
  );

  const showAdminSection = hasAnyPermission(
    ...adminNavItems.map((i) => i.permission)
  );

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const userInitials = user
    ? `${user.first_name?.[0] || ''}${user.last_name?.[0] || ''}`.toUpperCase() || user.email?.[0]?.toUpperCase()
    : '?';

  const userName = user
    ? `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.email
    : '';

  return (
    <TooltipProvider>
      <aside
        className={cn(
          'flex h-screen flex-col border-r bg-background transition-all duration-300',
          collapsed ? 'w-16' : 'w-64'
        )}
      >
        {/* Logo */}
        <div className={cn('flex h-14 items-center border-b px-4', collapsed && 'justify-center px-2')}>
          <Link to="/" className="flex items-center gap-2">
            <Headphones className="h-6 w-6 text-primary" />
            {!collapsed && (
              <span className="text-lg font-bold tracking-tight">LibreDesk</span>
            )}
          </Link>
        </div>

        {/* Navigation */}
        <ScrollArea className="flex-1 px-3 py-4">
          <nav className="flex flex-col gap-1">
            {mainNavItems.map((item) => (
              <NavItem
                key={item.path}
                item={item}
                collapsed={collapsed}
                isActive={isActive(item.path)}
              />
            ))}
          </nav>

          {/* Admin Section */}
          {showAdminSection && (
            <>
              <Separator className="my-4" />
              {!collapsed && (
                <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Administration
                </p>
              )}
              <nav className="flex flex-col gap-1">
                {visibleAdminItems.map((item) => (
                  <NavItem
                    key={item.path}
                    item={item}
                    collapsed={collapsed}
                    isActive={isActive(item.path)}
                  />
                ))}
              </nav>
            </>
          )}
        </ScrollArea>

        {/* Collapse Toggle */}
        <Separator />
        <div className="flex items-center justify-end p-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => setCollapsed((prev) => !prev)}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </Button>
        </div>

        {/* User section */}
        <Separator />
        <div className={cn('p-3', collapsed && 'flex justify-center p-2')}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className={cn(
                  'w-full justify-start gap-3 px-2',
                  collapsed && 'h-10 w-10 justify-center p-0'
                )}
              >
                <Avatar className="h-8 w-8">
                  {user?.avatar_url && <AvatarImage src={user.avatar_url} alt={userName} />}
                  <AvatarFallback className="text-xs">{userInitials}</AvatarFallback>
                </Avatar>
                {!collapsed && (
                  <span className="truncate text-sm font-medium">{userName}</span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side={collapsed ? 'right' : 'top'}
              align="start"
              className="w-56"
            >
              <div className="px-2 py-1.5">
                <p className="text-sm font-medium">{userName}</p>
                <p className="text-xs text-muted-foreground">{user?.email}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate('/profile')}>
                <UserCog className="mr-2 h-4 w-4" />
                Profile
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleLogout} className="text-destructive">
                <LogOut className="mr-2 h-4 w-4" />
                Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </TooltipProvider>
  );
}
