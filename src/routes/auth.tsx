import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { isOwnerEmail, OWNER_EMAIL } from "@/lib/access";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/auth")({
  head: () => pageHead("Owner Login", "Sign in to the Exotic Delights order management dashboard."),
  component: AuthPage,
});

type Mode = "signin" | "signup" | "forgot";

const COPY: Record<Mode, { title: string; lead: string; button: string }> = {
  signin: { title: "Welcome back", lead: "Sign in to manage your orders.", button: "Log In" },
  signup: {
    title: "Set up your owner account",
    lead: "Use the owner email address and choose a password. This is only needed once.",
    button: "Create Account",
  },
  forgot: {
    title: "Reset your password",
    lead: "We'll email you a link to choose a new password.",
    button: "Send Reset Link",
  },
};

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      if (isOwnerEmail(data.session.user.email)) {
        void navigate({ to: "/dashboard", replace: true });
        return;
      }
      await supabase.auth.signOut();
      setError(`Only ${OWNER_EMAIL} can access this application.`);
    });
  }, [navigate]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const address = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError("Enter a valid email address.");
    if (!isOwnerEmail(address)) return setError(`Only ${OWNER_EMAIL} can access this application.`);
    if (mode !== "forgot" && password.length < 8) return setError("The password needs at least 8 characters.");
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error: err } = await supabase.auth.signInWithPassword({ email: address, password });
        if (err) {
          setError(
            err.message.toLowerCase().includes("confirm")
              ? "Please open the confirmation link we emailed you, then log in."
              : "Wrong email or password.",
          );
          return;
        }
        void navigate({ to: "/dashboard", replace: true });
      } else if (mode === "signup") {
        const { data, error: err } = await supabase.auth.signUp({
          email: address,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (err) return setError(err.message);
        if (data.session) void navigate({ to: "/dashboard", replace: true });
        else setNotice("Check your email and open the confirmation link, then come back and log in.");
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(address, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (err) return setError(err.message);
        setNotice("If that email has an account, a reset link is on its way.");
      }
    } finally {
      setBusy(false);
    }
  }

  const copy = COPY[mode];
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-sidebar p-12 text-sidebar-foreground lg:flex lg:flex-col lg:justify-between">
        <Brand className="text-sidebar-accent-foreground" />
        <div>
          <p className="mb-4 text-sm uppercase tracking-[0.3em] text-sidebar-primary">Authentic · Organic · Traditional</p>
          <h2 className="max-w-md text-5xl font-semibold leading-tight text-sidebar-accent-foreground">
            Every customer order, safely in one place.
          </h2>
          <p className="mt-5 max-w-sm text-sm opacity-75">
            Record phone, WhatsApp and walk-in orders in seconds and find them again whenever you need.
          </p>
        </div>
        <p className="flex items-center gap-2 text-xs opacity-60">
          <Lock className="size-3.5" /> Private. Only the owner can sign in.
        </p>
        <div className="bg-gold-gradient pointer-events-none absolute -right-24 -top-24 size-72 rounded-full opacity-20 blur-3xl" />
      </div>

      <div className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Brand className="lg:invisible" />
          <ThemeToggle />
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-3xl font-semibold">{copy.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{copy.lead}</p>

          <form onSubmit={(e) => void onSubmit(e)} className="mt-7 space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                className="h-11 rounded-xl"
                maxLength={255}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            {mode !== "forgot" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      className="text-xs font-medium text-muted-foreground underline-offset-4 hover:underline"
                      onClick={() => setMode("forgot")}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    className="h-11 rounded-xl pr-10"
                    maxLength={72}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
            )}
            {error && (
              <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="rounded-xl bg-gold-soft px-3 py-2 text-sm font-medium text-accent-foreground">
                {notice}
              </p>
            )}
            <Button type="submit" className="h-11 w-full rounded-xl" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {copy.button}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {mode === "signin" ? (
              <>
                First time here?{" "}
                <button type="button" className="font-semibold text-foreground underline-offset-4 hover:underline" onClick={() => setMode("signup")}>
                  Set up owner account
                </button>
              </>
            ) : (
              <button type="button" className="font-semibold text-foreground underline-offset-4 hover:underline" onClick={() => setMode("signin")}>
                Back to log in
              </button>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
