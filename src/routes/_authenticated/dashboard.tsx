import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  DatabaseBackup,
  FileDown,
  IndianRupee,
  PackageCheck,
  PackageOpen,
  PlusCircle,
  ShoppingBag,
  Sun,
  Truck,
  Wallet,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";

import { InvoicePreviewDialog } from "@/components/invoice-dialog";
import { OrdersTable } from "@/components/orders-table";
import { EmptyState, PageHeader, Panel, RouteError, RouteNotFound, StatCard } from "@/components/page";
import { PaymentMethodBadge } from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { lastBackupAt } from "@/lib/backup";
import { dashboardQuery, type Order } from "@/lib/data";
import { formatDateTime, formatMoney } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => pageHead("Dashboard", "Order summary, payments, delivery tracking and recent activity for Exotic Delights."),
  loader: ({ context }) => context.queryClient.ensureQueryData(dashboardQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: Dashboard,
});

type ActivityTab = "added" | "updated" | "delivered" | "payments";

function Dashboard() {
  const { data } = useSuspenseQuery(dashboardQuery);
  const { stats, recent, recentUpdated, recentDelivered, recentPayments } = data;
  const [backupDue, setBackupDue] = useState(false);
  const [tab, setTab] = useState<ActivityTab>("added");
  const [invoicePickerOpen, setInvoicePickerOpen] = useState(false);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  useEffect(() => {
    const last = lastBackupAt();
    setBackupDue(stats.total_orders > 0 && (!last || Date.now() - last.getTime() > 7 * 86_400_000));
  }, [stats.total_orders]);

  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={today}
        actions={
          <Button asChild className="h-11 rounded-xl px-5">
            <Link to="/orders/new">
              <PlusCircle />
              Add New Order
            </Link>
          </Button>
        }
      />

      {/* Quick Actions */}
      <div className="mb-6 flex flex-wrap gap-2">
        <Button asChild className="h-10 rounded-xl">
          <Link to="/orders/new">
            <PlusCircle /> Add New Order
          </Link>
        </Button>
        <Button asChild variant="outline" className="h-10 rounded-xl">
          <Link to="/orders">
            <ClipboardList /> View All Orders
          </Link>
        </Button>
        <Button asChild variant="outline" className="h-10 rounded-xl">
          <Link to="/orders" search={{ delivery: "pending_delivery" }}>
            <PackageOpen /> Pending Orders
          </Link>
        </Button>
        <Button asChild variant="outline" className="h-10 rounded-xl">
          <Link to="/payments" search={{ filter: "pending" }}>
            <CreditCard /> Pending Payments
          </Link>
        </Button>
        <Button
          variant="outline"
          className="h-10 rounded-xl"
          disabled={recent.length === 0}
          onClick={() => setInvoicePickerOpen(true)}
        >
          <FileDown /> Download Invoice
        </Button>
      </div>

      {/* Order Summary */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Order Summary</h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard label="Total Orders" value={stats.total_orders} icon={ShoppingBag} highlight hint={`${stats.customers} customers saved`} />
          <StatCard label="Today's Orders" value={stats.today_orders} icon={Sun} delay={40} hint={formatMoney(stats.today_amount)} />
          <StatCard label="This Month's Orders" value={stats.month_orders} icon={CalendarDays} delay={80} hint={formatMoney(stats.month_amount)} />
          <Link to="/orders" search={{ delivery: "packing" }} className="block">
            <StatCard label="Orders in Packing" value={stats.packing_orders} icon={PackageOpen} delay={120} hint="Tap to view" />
          </Link>
          <Link to="/orders" search={{ delivery: "ready_for_dispatch" }} className="block">
            <StatCard label="Ready for Dispatch" value={stats.ready_orders} icon={PackageCheck} delay={160} hint="Tap to view" />
          </Link>
          <Link to="/orders" search={{ delivery: "out_for_delivery" }} className="block">
            <StatCard label="Out for Delivery" value={stats.out_for_delivery_orders} icon={Truck} delay={200} hint="Tap to view" />
          </Link>
          <Link to="/orders" search={{ delivery: "delivered" }} className="block">
            <StatCard label="Delivered Orders" value={stats.delivered_orders} icon={CheckCircle2} delay={240} hint="Completed deliveries" />
          </Link>
          <Link to="/orders" search={{ delivery: "cancelled" }} className="block">
            <StatCard label="Cancelled Orders" value={stats.cancelled_orders} icon={XCircle} delay={280} hint="Excluded from sales" />
          </Link>
        </div>
      </section>

      {/* Payment Summary */}
      <section className="mt-7 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Payment Summary</h2>
          <Link to="/payments" className="text-sm font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            Manage payments
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
          <Panel className="animate-rise p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <span>Order Value</span>
              <IndianRupee className="size-4 text-gold" />
            </div>
            <p className="mt-2 font-display text-2xl font-semibold tabular-nums">
              {formatMoney(stats.total_order_value)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Excluding cancelled</p>
          </Panel>
          <Panel className="animate-rise p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <span>Received</span>
              <Wallet className="size-4" />
            </div>
            <p className="mt-2 font-display text-2xl font-semibold text-emerald-800 tabular-nums dark:text-emerald-300">
              {formatMoney(stats.total_amount_received)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Collected so far</p>
          </Panel>
          <Link to="/payments" search={{ filter: "pending" }} className="block">
            <Panel className="h-full animate-rise p-4 transition-shadow hover:shadow-lift sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                <span>Pending</span>
                <AlertCircle className="size-4" />
              </div>
              <p className="mt-2 font-display text-2xl font-semibold text-rose-800 tabular-nums dark:text-rose-300">
                {formatMoney(stats.pending_payments_amount)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{stats.unpaid_orders} unpaid orders</p>
            </Panel>
          </Link>
          <Link to="/payments" search={{ filter: "partially_paid" }} className="block">
            <Panel className="h-full animate-rise p-4 transition-shadow hover:shadow-lift sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <span>Partially Paid</span>
                <Clock className="size-4 text-gold" />
              </div>
              <p className="mt-2 font-display text-2xl font-semibold tabular-nums">
                {stats.partially_paid_orders}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Orders with balance</p>
            </Panel>
          </Link>
          <Link to="/payments" search={{ filter: "cod" }} className="col-span-2 block lg:col-span-1">
            <Panel className="h-full animate-rise p-4 transition-shadow hover:shadow-lift sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <span>COD Pending</span>
                <CreditCard className="size-4 text-gold" />
              </div>
              <p className="mt-2 font-display text-2xl font-semibold tabular-nums">
                {formatMoney(stats.cod_pending_amount)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{stats.cod_pending_orders} to collect</p>
            </Panel>
          </Link>
        </div>
      </section>

      {backupDue && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold/50 bg-gold-soft px-5 py-3 text-sm text-accent-foreground">
          <span className="flex items-center gap-2 font-medium">
            <DatabaseBackup className="size-4" />
            It's been over a week since you downloaded a backup.
          </span>
          <Link to="/settings" className="font-semibold underline underline-offset-4">
            Back up now
          </Link>
        </div>
      )}

      {/* Recent Activity */}
      <Panel className="mt-7 animate-rise overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <h2 className="text-xl font-semibold">Recent Activity</h2>
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Recent activity">
            {(
              [
                { id: "added", label: "Added" },
                { id: "updated", label: "Updated" },
                { id: "delivered", label: "Delivered" },
                { id: "payments", label: "Payments" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                  tab === item.id
                    ? "border-transparent bg-primary text-primary-foreground"
                    : "bg-background hover:bg-accent",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t">
          {tab === "added" &&
            (recent.length === 0 ? (
              <EmptyState icon={ClipboardList} title="No orders yet">
                Record your first customer order and it will appear here.
              </EmptyState>
            ) : (
              <OrdersTable orders={recent} />
            ))}

          {tab === "updated" &&
            (recentUpdated.length === 0 ? (
              <EmptyState icon={Clock} title="No updated orders yet">
                Updates to orders, delivery statuses and payments will appear here.
              </EmptyState>
            ) : (
              <OrdersTable orders={recentUpdated} />
            ))}

          {tab === "delivered" &&
            (recentDelivered.length === 0 ? (
              <EmptyState icon={CheckCircle2} title="No delivered orders yet">
                Orders marked as Delivered will appear here.
              </EmptyState>
            ) : (
              <OrdersTable orders={recentDelivered} />
            ))}

          {tab === "payments" &&
            (recentPayments.length === 0 ? (
              <EmptyState icon={Wallet} title="No payments recorded yet">
                Payments recorded on orders will appear here.
              </EmptyState>
            ) : (
              <ul className="divide-y">
                {recentPayments.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                    <div className="min-w-0">
                      <Link
                        to="/orders/$orderId"
                        params={{ orderId: p.order_id }}
                        className="font-semibold hover:underline"
                      >
                        {p.order_code ?? "Order"} · {p.customer_name ?? "Customer"}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(p.payment_date)}
                        {p.notes ? ` · ${p.notes}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <PaymentMethodBadge method={p.method} />
                      <span className="font-display text-lg font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                        + {formatMoney(p.amount)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            ))}
        </div>
      </Panel>

      {/* Quick Download Invoice picker modal */}
      <Dialog open={invoicePickerOpen} onOpenChange={setInvoicePickerOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Download Invoice</DialogTitle>
            <DialogDescription>Select a recent order to preview, download PDF, or share on WhatsApp.</DialogDescription>
          </DialogHeader>
          <ul className="max-h-80 divide-y overflow-y-auto rounded-xl border">
            {recent.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => {
                    setInvoicePickerOpen(false);
                    setInvoiceOrder(o);
                  }}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {o.order_code} · {o.customer_name}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(o.order_date)}</p>
                  </div>
                  <span className="font-semibold tabular-nums">{formatMoney(o.grand_total)}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex justify-end">
            <Button asChild variant="outline" className="rounded-xl">
              <Link to="/orders">Search all orders</Link>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <InvoicePreviewDialog order={invoiceOrder} open={invoiceOrder !== null} onClose={() => setInvoiceOrder(null)} />
    </>
  );
}
