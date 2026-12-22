import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";

import { AppShell, useSignOut } from "@/components/app-shell";
import { PageLoading } from "@/components/page";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { isOwnerEmail } from "@/lib/access";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    if (!isOwnerEmail(data.user.email)) {
      await supabase.auth.signOut();
      throw redirect({ to: "/auth" });
    }
    const { data: isOwner } = await supabase.rpc("has_role", { _user_id: data.user.id, _role: "owner" });
    return { user: { id: data.user.id, email: data.user.email ?? "" }, isOwner: isOwner === true };
  },
  pendingComponent: () => (
    <div className="mx-auto max-w-4xl p-8">
      <PageLoading />
    </div>
  ),
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { user, isOwner } = Route.useRouteContext();
  const signOut = useSignOut();

  // The storage rules already refuse every read and write for non-owners; this screen only explains why.
  if (!isOwner) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-5">
        <div className="max-w-sm rounded-2xl border bg-card p-8 text-center shadow-soft">
          <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <ShieldAlert className="size-6" />
          </span>
          <h1 className="text-2xl font-semibold">Not authorised</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {user.email} is not the owner account for Exotic Delights, so no orders or customers can be shown.
          </p>
          <Button className="mt-6 rounded-xl" onClick={() => void signOut()}>
            Log out
          </Button>
        </div>
      </div>
    );
  }

  return (
    <AppShell email={user.email}>
      <Outlet />
    </AppShell>
  );
}
