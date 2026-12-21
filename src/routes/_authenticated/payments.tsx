import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  IndianRupee,
  Plus,
  Search,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { EmptyState, PageHeader, Panel, RouteError, RouteNotFound } from "@/components/page";
import { RecordPaymentDialog } from "@/components/record-payment-dialog";
import { DeliveryStatusBadge, PaymentMethodBadge, PaymentStatusBadge } from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { allOrdersQuery, allPaymentsQuery, type Order } from "@/lib/data";
import { PAYMENT_METHOD_SHORT, PAYMENT_METHODS, type PaymentMethod } from "@/lib/domain";
import { downloadCsv, fileStamp } from "@/lib/download";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";

type FilterId = "pending" | "unpaid" | "partially_paid" | "paid" | "cod" | "all";

export const Route = createFileRoute("/_authenticated/payments")({
  head: () => pageHead("Payments", "Track order balances, advance payments, COD collections and payment history."),
  validateSearch: (s: Record<string, unknown>): { filter?: FilterId } => {
    const f = s["filter"];
    if (f === "unpaid" || f === "partially_paid" || f === "paid" || f === "cod" || f === "all" || f === "pending") {
      return { filter: f };
    }
    return {};
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(allOrdersQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: PaymentsPage,
});

function PaymentsPage() {
  const filter: FilterId = Route.useSearch().filter ?? "pending";
  const navigate = Route.useNavigate();
  const { data: allOrders } = useSuspenseQuery(allOrdersQuery);
  const { data: ledger = [] } = useQuery(allPaymentsQuery);
  const [text, setText] = useState("");
  const [methodFilter, setMethodFilter] = useState<PaymentMethod | "all">("all");
  const [view, setView] = useState<"orders" | "ledger">("orders");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [codCollect, setCodCollect] = useState(false);

  const activeOrders = useMemo(
    () => allOrders.filter((o) => o.delivery_status !== "cancelled"),
    [allOrders],
  );

  const totals = useMemo(() => {
    const orderValue = activeOrders.reduce((s, o) => s + Number(o.grand_total), 0);
    const received = allOrders.reduce((s, o) => s + Number(o.amount_paid), 0);
    const pending = activeOrders.reduce((s, o) => s + Number(o.balance_due), 0);
    const codPending = activeOrders
      .filter((o) => o.payment_method === "cod" && o.payment_status !== "paid")
      .reduce((s, o) => s + Number(o.balance_due), 0);
    const codCount = activeOrders.filter((o) => o.payment_method === "cod" && o.payment_status !== "paid").length;
    const partialCount = activeOrders.filter((o) => o.payment_status === "partially_paid").length;
    const unpaidCount = activeOrders.filter((o) => o.payment_status === "unpaid").length;
    return { orderValue, received, pending, codPending, codCount, partialCount, unpaidCount };
  }, [activeOrders, allOrders]);

  const filteredOrders = useMemo(() => {
    const q = text.trim().toLowerCase();
    return activeOrders.filter((o) => {
      if (filter === "pending" && o.payment_status === "paid") return false;
      if (filter === "unpaid" && o.payment_status !== "unpaid") return false;
      if (filter === "partially_paid" && o.payment_status !== "partially_paid") return false;
      if (filter === "paid" && o.payment_status !== "paid") return false;
      if (filter === "cod" && !(o.payment_method === "cod" && o.payment_status !== "paid")) return false;
      if (methodFilter !== "all" && o.payment_method !== methodFilter) return false;
      if (q) {
        const hay = `${o.order_code ?? ""} ${o.customer_name} ${o.mobile}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeOrders, filter, methodFilter, text]);

  function exportCsv() {
    if (view === "ledger") {
      if (ledger.length === 0) {
        toast.info("No payment transactions to export.");
        return;
      }
      downloadCsv(`exotic-delights-payment-ledger-${fileStamp()}.csv`, [
        ["Date", "Order ID", "Customer", "Mobile", "Method", "Amount", "Notes"],
        ...ledger.map((p) => [
          formatDateTime(p.payment_date),
          p.order_code ?? "",
          p.customer_name ?? "",
          p.mobile ?? "",
          PAYMENT_METHOD_SHORT[p.method],
          p.amount,
          p.notes ?? "",
        ]),
      ]);
      toast.success(`Exported ${ledger.length} payment entries`);
      return;
    }

    if (filteredOrders.length === 0) {
      toast.info("No orders to export.");
      return;
    }
    downloadCsv(`exotic-delights-payments-${filter}-${fileStamp()}.csv`, [
      ["Order ID", "Order Date", "Customer", "Mobile", "Delivery Status", "Method", "Payment Status", "Grand Total", "Amount Paid", "Balance Due"],
      ...filteredOrders.map((o) => [
        o.order_code ?? "",
        formatDate(o.order_date),
        o.customer_name,
        o.mobile,
        o.delivery_status,
        o.payment_method ? PAYMENT_METHOD_SHORT[o.payment_method] : "",
        o.payment_status,
        o.grand_total,
        o.amount_paid,
        o.balance_due,
      ]),
    ]);
    toast.success(`Exported ${filteredOrders.length} orders`);
  }

  return (
    <>
      <PageHeader
        title="Payments"
        description="Track advance payments, partial settlements, pending balances and COD collections."
        actions={
          <Button variant="outline" className="rounded-xl" onClick={exportCsv}>
            <Download /> Export CSV
          </Button>
        }
      />

      {/* Summary Cards */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Panel className="animate-rise p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Total Order Value</span>
            <IndianRupee className="size-4 text-gold" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums sm:text-3xl">
            {formatMoney(totals.orderValue)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Excl. cancelled orders</p>
        </Panel>

        <Panel className="animate-rise p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <span>Amount Received</span>
            <Wallet className="size-4" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold text-emerald-800 tabular-nums sm:text-3xl dark:text-emerald-300">
            {formatMoney(totals.received)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{ledger.length} payment entries</p>
        </Panel>

        <Panel className="animate-rise p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
            <span>Pending Balance</span>
            <AlertCircle className="size-4" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold text-rose-800 tabular-nums sm:text-3xl dark:text-rose-300">
            {formatMoney(totals.pending)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {totals.unpaidCount} unpaid · {totals.partialCount} partial
          </p>
        </Panel>

        <Panel className="animate-rise p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span>COD Pending</span>
            <CreditCard className="size-4 text-gold" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums sm:text-3xl">
            {formatMoney(totals.codPending)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{totals.codCount} orders to collect</p>
        </Panel>
      </div>

      {/* View Switch & Filter Chips */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setView("orders")}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              view === "orders" ? "border-transparent bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
            )}
          >
            Order Balances
          </button>
          <button
            type="button"
            onClick={() => setView("ledger")}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              view === "ledger" ? "border-transparent bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
            )}
          >
            Payment History ({ledger.length})
          </button>
        </div>
      </div>

      {view === "orders" ? (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            {(
              [
                { id: "pending", label: "Pending Balances" },
                { id: "unpaid", label: "Unpaid" },
                { id: "partially_paid", label: "Partially Paid" },
                { id: "cod", label: "COD Pending" },
                { id: "paid", label: "Paid" },
                { id: "all", label: "All Active Orders" },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => void navigate({ to: ".", search: chip.id === "pending" ? {} : { filter: chip.id } })}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  filter === chip.id ? "border-transparent bg-gold-gradient text-gold-foreground" : "bg-card hover:bg-accent",
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-10 rounded-xl bg-card pl-9"
                placeholder="Search customer, mobile or Order ID"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
            <Select value={methodFilter} onValueChange={(v) => setMethodFilter(v as PaymentMethod | "all")}>
              <SelectTrigger className="h-10 rounded-xl bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All methods</SelectItem>
                {PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m} value={m}>{PAYMENT_METHOD_SHORT[m]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Panel className="overflow-hidden">
            {filteredOrders.length === 0 ? (
              <EmptyState icon={CheckCircle2} title="Nothing pending here">
                No orders match this payment filter.
              </EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="px-5 py-3 font-semibold">Order</th>
                      <th className="px-3 py-3 font-semibold">Customer</th>
                      <th className="hidden px-3 py-3 font-semibold md:table-cell">Delivery</th>
                      <th className="px-3 py-3 font-semibold">Status</th>
                      <th className="px-3 py-3 text-right font-semibold">Total</th>
                      <th className="px-3 py-3 text-right font-semibold">Paid</th>
                      <th className="px-3 py-3 text-right font-semibold">Balance</th>
                      <th className="px-5 py-3 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.map((o) => (
                      <tr key={o.id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="px-5 py-3.5">
                          <Link
                            to="/orders/$orderId"
                            params={{ orderId: o.id }}
                            className="inline-flex rounded-full bg-gold-soft px-2.5 py-0.5 text-xs font-semibold text-accent-foreground hover:underline"
                          >
                            {o.order_code}
                          </Link>
                          <p className="mt-1 text-[11px] text-muted-foreground">{formatDate(o.order_date)}</p>
                        </td>
                        <td className="px-3 py-3.5">
                          <p className="font-medium">{o.customer_name}</p>
                          <p className="text-xs text-muted-foreground">{o.mobile}</p>
                        </td>
                        <td className="hidden px-3 py-3.5 md:table-cell">
                          <DeliveryStatusBadge status={o.delivery_status} compact />
                        </td>
                        <td className="px-3 py-3.5">
                          <div className="flex flex-col items-start gap-1">
                            <PaymentStatusBadge status={o.payment_status} />
                            <PaymentMethodBadge method={o.payment_method} />
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums">{formatMoney(o.grand_total)}</td>
                        <td className="px-3 py-3.5 text-right text-emerald-700 tabular-nums dark:text-emerald-300">
                          {formatMoney(o.amount_paid)}
                        </td>
                        <td className="px-3 py-3.5 text-right font-semibold tabular-nums">
                          {o.balance_due > 0 ? (
                            <span className="text-rose-700 dark:text-rose-300">{formatMoney(o.balance_due)}</span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {o.payment_status !== "paid" && o.grand_total > 0 ? (
                            <Button
                              size="sm"
                              className={cn(
                                "rounded-lg",
                                o.payment_method === "cod" && "bg-emerald-700 text-white hover:bg-emerald-800",
                              )}
                              onClick={() => {
                                setCodCollect(o.payment_method === "cod");
                                setSelectedOrder(o);
                              }}
                            >
                              {o.payment_method === "cod" ? (
                                <>
                                  <IndianRupee className="size-3.5" /> Collect COD
                                </>
                              ) : (
                                <>
                                  <Plus className="size-3.5" /> Pay
                                </>
                              )}
                            </Button>
                          ) : (
                            <Link
                              to="/orders/$orderId"
                              params={{ orderId: o.id }}
                              className="text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline"
                            >
                              View
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      ) : (
        <Panel className="overflow-hidden">
          {ledger.length === 0 ? (
            <EmptyState icon={Clock} title="No payment entries yet">
              Record an advance or payment on any order and it will appear in this ledger.
            </EmptyState>
          ) : (
            <ul className="divide-y">
              {ledger.map((p) => (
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
                      {p.mobile ? ` · ${p.mobile}` : ""}
                      {p.notes ? ` · ${p.notes}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <PaymentMethodBadge method={p.method} />
                    <span className="font-display text-lg font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                      + {formatMoney(p.amount)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      <RecordPaymentDialog
        order={selectedOrder}
        open={selectedOrder !== null}
        {...(codCollect && selectedOrder ? { defaultMethod: "cod" as PaymentMethod, titleOverride: `Mark COD Collected · ${selectedOrder.order_code}` } : {})}
        onClose={() => setSelectedOrder(null)}
      />
    </>
  );
}
