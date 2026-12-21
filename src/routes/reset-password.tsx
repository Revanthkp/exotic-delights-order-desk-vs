import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/reset-password")({
  head: () => pageHead("Choose a New Password", "Set a new password for the Exotic Delights owner account."),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [ready, setReady] = useState<"checking" | "yes" | "no">("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fromLink = window.location.hash.includes("type=recovery");
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (fromLink && session)) setReady("yes");
    });
    void supabase.auth.getSession().then(({ data: s }) => {
      setReady((current) => (current === "yes" ? current : s.session && fromLink ? "yes" : fromLink ? current : "no"));
    });
    const timer = setTimeout(() => setReady((current) => (current === "checking" ? "no" : current)), 6000);
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("The password needs at least 8 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) return setError(err.message);
    toast.success("Password updated");
    void navigate({ to: "/dashboard", replace: true });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-7 shadow-soft">
        <Brand />
        <h1 className="mt-7 text-2xl font-semibold">Choose a new password</h1>
        {ready === "checking" && <p className="mt-3 text-sm text-muted-foreground">Checking your reset link…</p>}
        {ready === "no" && (
          <div className="mt-3 text-sm text-muted-foreground">
            <p>This reset link is invalid or has expired.</p>
            <Button asChild className="mt-5 w-full rounded-xl">
              <Link to="/auth">Back to log in</Link>
            </Button>
          </div>
        )}
        {ready === "yes" && (
          <form onSubmit={(e) => void onSubmit(e)} className="mt-5 space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="new-password">New password</Label>
              <Input id="new-password" type="password" autoComplete="new-password" maxLength={72} className="h-11 rounded-xl" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm-password">Repeat new password</Label>
              <Input id="confirm-password" type="password" autoComplete="new-password" maxLength={72} className="h-11 rounded-xl" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
            {error && (
              <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" className="h-11 w-full rounded-xl" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              Save Password
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
