import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PlusCircle,
  Settings,
  Users,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { schemaStatusQuery } from "@/lib/data";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/orders/new", label: "Add New Order", icon: PlusCircle },
  { to: "/orders", label: "All Orders", icon: ClipboardList },
  { to: "/products", label: "Products", icon: Package },
  { to: "/customers", label: "Customers", icon: Users },
  { to: "/payments", label: "Payments", icon: CreditCard },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

function isActive(pathname: string, to: string): boolean {
  if (to === "/orders") return pathname.startsWith("/orders") && pathname !== "/orders/new";
  return pathname === to || pathname.startsWith(`${to}/`);
}

export function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  };
}

function SidebarContent({ email, onNavigate }: { email: string; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const signOut = useSignOut();
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="px-5 pb-5 pt-6">
        <Brand className="text-sidebar-accent-foreground" />
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Main">
        {NAV.map(({ to, label, icon: Icon }) => {
          const active = isActive(pathname, to);
          return (
            <Link
              key={to}
              to={to}
              {...(onNavigate ? { onClick: onNavigate } : {})}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
              )}
            >
              <span
                className={cn(
                  "absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-sidebar-primary transition-opacity",
                  active ? "opacity-100" : "opacity-0",
                )}
              />
              <Icon className={cn("size-4.5 shrink-0", active && "text-sidebar-primary")} />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="space-y-3 border-t border-sidebar-border p-4">
        <ThemeToggle className="w-full justify-center" />
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <div className="min-w-0">
            <p className="text-xs opacity-60">Signed in as</p>
            <p className="truncate text-sm font-medium">{email}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            aria-label="Log out"
            title="Log out"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ email, children }: { email: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { data: schemaUpgraded } = useQuery(schemaStatusQuery);
  return (
    <div className="min-h-screen bg-background">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <SidebarContent email={email} />
      </aside>

      <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b bg-background/90 px-4 backdrop-blur lg:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <button
              type="button"
              aria-label="Open menu"
              className="flex size-9 items-center justify-center rounded-lg border bg-card"
            >
              <Menu className="size-4.5" />
            </button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 border-0 p-0">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <SheetDescription className="sr-only">Main navigation</SheetDescription>
            <SidebarContent email={email} onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>
        <span className="truncate font-display text-base font-semibold tracking-[0.14em]">EXOTIC DELIGHTS</span>
        <span className="size-9" />
      </header>

      <main className="lg:pl-64">
        <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">
          {schemaUpgraded === false && (
            <div
              role="status"
              className="no-print mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
            >
              <span className="flex items-center gap-2 font-medium">
                <AlertTriangle className="size-4 shrink-0" />
                One-time database upgrade needed to save Delivery Status, Payments, Invoices, Activity Logs &amp; Settings permanently.
              </span>
              <Link to="/settings" className="font-semibold underline underline-offset-4">
                View setup steps
              </Link>
            </div>
          )}
          {children}
        </div>
      </main>

      {pathname !== "/orders/new" && !pathname.endsWith("/edit") && (
        <Link
          to="/orders/new"
          className="no-print bg-gold-gradient fixed bottom-5 right-5 z-20 flex h-13 items-center gap-2 rounded-full px-5 text-sm font-semibold text-gold-foreground shadow-lift transition-transform hover:scale-[1.03] lg:hidden"
        >
          <PlusCircle className="size-5" />
          New Order
        </Link>
      )}
    </div>
  );
}
