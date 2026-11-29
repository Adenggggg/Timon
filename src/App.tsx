import type { ReactNode } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/features/auth/AuthContext";
import { ThemeProvider } from "@/features/theme/ThemeContext";
import { WorkspaceProvider } from "@/data/WorkspaceContext";
import { ToastProvider } from "@/components/Toast";
import { TaskActionsProvider } from "@/features/tasks/TaskActionsContext";
import { isSupabaseConfigured } from "@/lib/supabase";
import SetupRequired from "@/features/setup/SetupRequired";
import RequireAuth from "@/features/auth/RequireAuth";
import LoginPage from "@/features/auth/LoginPage";
import AppShell from "@/layouts/AppShell";
import FocusPage from "@/features/focus/FocusPage";
import InboxPage from "@/features/inbox/InboxPage";
import MessagesPage from "@/features/messages/MessagesPage";
import ProjectsPage from "@/features/projects/ProjectsPage";
import SettingsPage from "@/features/settings/SettingsPage";

/** Keyed by user id so switching accounts never shows the previous user's data. */
function UserWorkspace({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return (
    <WorkspaceProvider key={user?.id}>
      <TaskActionsProvider>{children}</TaskActionsProvider>
    </WorkspaceProvider>
  );
}

export default function App() {
  if (!isSupabaseConfigured) {
    return (
      <ThemeProvider>
        <SetupRequired />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              {/* Private app: sign-ups are closed (also enforced in the database). */}
              <Route path="/register" element={<Navigate to="/login" replace />} />

              <Route
                element={
                  <RequireAuth>
                    <UserWorkspace>
                      <AppShell />
                    </UserWorkspace>
                  </RequireAuth>
                }
              >
                <Route index element={<FocusPage />} />
                <Route path="inbox" element={<InboxPage />} />
                <Route path="messages" element={<MessagesPage />} />
                <Route path="projects" element={<ProjectsPage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
