import React from 'react';
import { Outlet, Navigate } from 'react-router-dom';
import { Headphones } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { Card, CardContent } from '@/components/ui/card';

export default function AuthLayout() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  // If already logged in, redirect to main app
  if (isAuthenticated) {
    return <Navigate to="/conversations" replace />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="mb-8 flex flex-col items-center gap-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Headphones className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">LibreDesk</h1>
          <p className="text-sm text-muted-foreground">
            Customer support made simple
          </p>
        </div>

        {/* Auth card */}
        <Card>
          <CardContent className="pt-6">
            <Outlet />
          </CardContent>
        </Card>

        {/* Footer */}
        <p className="mt-6 text-center text-xs text-muted-foreground">
          &copy; {new Date().getFullYear()} LibreDesk. All rights reserved.
        </p>
      </div>
    </div>
  );
}
