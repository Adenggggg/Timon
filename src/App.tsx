import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/features/auth/AuthContext";
import { ThemeProvider } from "@/features/theme/ThemeContext";
import { WorkspaceProvider } from "@/data/WorkspaceContext";
import { ToastProvider } from "@/components/Toast";
import { TaskActionsProvider } from "@/features/tasks/TaskActionsContext";
import RequireAuth from "@/features/auth/RequireAuth";
import LoginPage from "@/features/auth/LoginPage";
import RegisterPage from "@/features/auth/RegisterPage";
import AppShell from "@/layouts/AppShell";
import FocusPage from "@/features/focus/FocusPage";
import InboxPage from "@/features/inbox/InboxPage";
import MessagesPage from "@/features/messages/MessagesPage";
import ProjectsPage from "@/features/projects/ProjectsPage";
import SettingsPage from "@/features/settings/SettingsPage";

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            <Route
              element={
                <RequireAuth>
                  <WorkspaceProvider>
                    <ToastProvider>
                      <TaskActionsProvider>
                        <AppShell />
                      </TaskActionsProvider>
                    </ToastProvider>
                  </WorkspaceProvider>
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
    </ThemeProvider>
  );
}
