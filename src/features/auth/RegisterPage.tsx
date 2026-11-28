import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Loader2, MailCheck } from "lucide-react";
import AuthLayout from "./AuthLayout";
import { useAuth } from "./AuthContext";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export default function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const { needsConfirmation } = await register(name, email, password);
      if (needsConfirmation) setSentTo(email.trim());
      else navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  if (user) return <Navigate to="/" replace />;

  if (sentTo) {
    return (
      <AuthLayout title="Check your email" subtitle="One more step before you can sign in.">
        <div className="flex items-start gap-3 rounded-xl border bg-card p-4">
          <span className="size-9 rounded-lg bg-brand-soft text-brand flex items-center justify-center shrink-0">
            <MailCheck size={18} />
          </span>
          <p className="text-sm text-muted-foreground">
            We sent a confirmation link to <span className="font-medium text-foreground">{sentTo}</span>. Open it to
            activate your account, then come back and log in.
          </p>
        </div>
        <p className="text-sm text-muted-foreground mt-8 text-center">
          Confirmed already?{" "}
          <Link to="/login" className="text-foreground font-medium hover:underline">
            Log in
          </Link>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create your account" subtitle="Set up Timon to start tracking what matters.">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label htmlFor="name">Name</Label>
          <Input
            id="name"
            type="text"
            autoComplete="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Alex Rivet"
          />
        </div>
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
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 6 characters"
          />
          {password.length > 0 && password.length < 6 && (
            <p className="text-xs text-muted-foreground mt-1.5">{6 - password.length} more characters needed</p>
          )}
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <Button type="submit" disabled={submitting} className="w-full h-10">
          {submitting && <Loader2 className="animate-spin" />}
          {submitting ? "Creating account…" : "Create account"}
        </Button>
      </form>

      <p className="text-sm text-muted-foreground mt-8 text-center">
        Already have an account?{" "}
        <Link to="/login" className="text-foreground font-medium hover:underline">
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}
