import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Loader2, Info } from "lucide-react";
import AuthLayout from "./AuthLayout";
import { useAuth } from "./AuthContext";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  const [email, setEmail] = useState("alex@timon.app");
  const [password, setPassword] = useState("password");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to see what deserves your attention today.">
      <div className="flex items-start gap-2.5 rounded-lg bg-brand-soft text-sm px-3.5 py-3 mb-6">
        <Info size={15} className="text-brand shrink-0 mt-0.5" />
        <p className="text-foreground/80">The demo account is pre-filled — just hit Log in.</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <Button type="submit" disabled={submitting} className="w-full h-10">
          {submitting && <Loader2 className="animate-spin" />}
          {submitting ? "Logging in…" : "Log in"}
        </Button>
      </form>

      <p className="text-sm text-muted-foreground mt-8 text-center">
        Don't have an account?{" "}
        <Link to="/register" className="text-foreground font-medium hover:underline">
          Sign up
        </Link>
      </p>
    </AuthLayout>
  );
}
