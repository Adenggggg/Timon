import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { db } from "@/lib/supabase";

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface RegisterResult {
  /** True when the project requires email confirmation before the first sign-in. */
  needsConfirmation: boolean;
}

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<RegisterResult>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// The old mock auth stored accounts (with plain-text passwords) in localStorage. Remove them.
function clearLegacyStorage() {
  try {
    ["timon.accounts", "timon.session", "timon.workspace.v1"].forEach((k) => localStorage.removeItem(k));
  } catch {
    // storage unavailable — nothing to clean
  }
}

function friendly(message: string) {
  if (/failed to fetch|network|load failed/i.test(message)) return "Can't reach the server. Check your connection and try again.";
  if (message === "Invalid login credentials") return "Invalid email or password.";
  return message;
}

function toUser(u: SupabaseUser): User {
  const email = u.email ?? "";
  const name = (u.user_metadata?.name as string | undefined)?.trim() || email.split("@")[0] || "You";
  return { id: u.id, name, email, role: "Member" };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    clearLegacyStorage();
    const auth = db().auth;

    auth.getSession().then(({ data }) => {
      setUser(data.session ? toUser(data.session.user) : null);
      setIsLoading(false);
    });

    // Keeps state in sync across sign-in, sign-out, token refresh and other tabs.
    const { data } = auth.onAuthStateChange((_event, session) => {
      setUser((prev) => {
        const next = session ? toUser(session.user) : null;
        // Avoid re-rendering the whole app on token refresh when nothing visible changed.
        return prev && next && prev.id === next.id && prev.name === next.name && prev.email === next.email ? prev : next;
      });
      setIsLoading(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function login(email: string, password: string) {
    const { error } = await db().auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(friendly(error.message));
  }

  async function register(name: string, email: string, password: string): Promise<RegisterResult> {
    const { data, error } = await db().auth.signUp({
      email: email.trim(),
      password,
      options: { data: { name: name.trim() }, emailRedirectTo: window.location.origin },
    });
    if (error) throw new Error(friendly(error.message));
    return { needsConfirmation: !data.session };
  }

  async function logout() {
    await db().auth.signOut();
  }

  return <AuthContext.Provider value={{ user, isLoading, login, register, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
