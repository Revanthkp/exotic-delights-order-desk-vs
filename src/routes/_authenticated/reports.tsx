import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  BarChart3,
  Download,
  IndianRupee,
  ShoppingBag,
  Users,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";

import { EmptyState, PageHeader, Panel, RouteError, RouteNotFound, StatCard } from "@/components/page";
import { DeliveryStatusBadge, PaymentMethodBadge, PaymentStatusBadge } from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ordersRangeQuery, type Order } from "@/lib/data";
import { downloadCsv, fileStamp } from "@/lib/download";
import { dayStart, formatDate, formatMoney, formatQty, startOfMonth, startOfToday, toYmd } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { ordersToCsvRows, sortedItems } from "@/lib/orders";
import { cn } from "@/lib/utils";

const RANGES = [
  { id: "today", label: "Daily (Today)" },
  { id: "7d", label: "Weekly (7 days)" },
  { id: "month", label: "Monthly (This month)" },
  { id: "30d", label: "Last 30 days" },
  { id: "year", label: "This year" },
  { id: "custom", label: "Custom range" },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

type ReportTab =
  | "overview"
  | "delivered"
  | "pending"
  | "packing"
  | "paid"
  | "unpaid"
  | "cod"
  | "customers"
  | "outstanding";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

function presetDates(id: RangeId): { from: string; to: string } {
  const today = startOfToday();
  const to = toYmd(today);
  if (id === "today") return { from: to, to };
  if (id === "month") return { from: toYmd(startOfMonth()), to };
  if (id === "year") return { from: `${today.getFullYear()}-01-01`, to };
  const from = new Date(today);
  from.setDate(from.getDate() - (id === "7d" ? 6 : 29));
  return { from: toYmd(from), to };
}

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => pageHead("Reports", "Sales, payments, COD collections, delivery status and customer purchase reports."),
  validateSearch: (s: Record<string, unknown>): { range?: RangeId; from?: string; to?: string } => {
    const out: { range?: RangeId; from?: string; to?: string } = {};
    const r = s["range"];
    if (r === "today" || r === "7d" || r === "month" || r === "30d" || r === "year" || r === "custom") {
      out.range = r;
    }
    if (typeof s["from"] === "string" && YMD.test(s["from"])) out.from = s["from"];
    if (typeof s["to"] === "string" && YMD.test(s["to"])) out.to = s["to"];
    return out;
  },
  loaderDeps: ({ search }) => {
    const range: RangeId = search.range ?? "30d";
    if (range === "custom" && search.from && search.to) {
      return { range, from: search.from, to: search.to };
    }
    const p = presetDates(range);
    return { range, from: p.from, to: p.to };
  },
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(ordersRangeQuery(deps.from, deps.to)),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: Reports,
});

function Reports() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const range: RangeId = search.range ?? "30d";
  const defaults = presetDates(range === "custom" ? "30d" : range);
  const from = range === "custom" && search.from ? search.from : defaults.from;
  const to = range === "custom" && search.to ? search.to : defaults.to;

  const { data: orders } = useSuspenseQuery(ordersRangeQuery(from, to));
  const [tab, setTab] = useState<ReportTab>("overview");

  const activeOrders = useMemo(() => orders.filter((o) => o.delivery_status !== "cancelled"), [orders]);

  // Core financial distinction: Order Value vs Actual Amount Received vs Outstanding Amount
  const stats = useMemo(() => {
    const orderValue = activeOrders.reduce((s, o) => s + Number(o.grand_total), 0);
    const amountReceived = orders.reduce((s, o) => s + Number(o.amount_paid), 0);
    const outstanding = activeOrders.reduce((s, o) => s + Number(o.balance_due), 0);
    const uniqueCustomers = new Set(orders.map((o) => o.customer_id)).size;
    return { orderValue, amountReceived, outstanding, uniqueCustomers };
  }, [orders, activeOrders]);

  const dailySeries = useMemo(() => {
    const byKey = new Map<string, { orders: number; value: number; received: number }>();
    const useMonths = range === "year";
    for (const o of orders) {
      const localYmd = toYmd(new Date(o.order_date));
      const key = useMonths ? localYmd.slice(0, 7) : localYmd;
      const cur = byKey.get(key) ?? { orders: 0, value: 0, received: 0 };
      cur.orders += 1;
      if (o.delivery_status !== "cancelled") cur.value += Number(o.grand_total);
      cur.received += Number(o.amount_paid);
      byKey.set(key, cur);
    }

    const points: { key: string; label: string; orders: number; value: number; received: number }[] = [];
    if (useMonths) {
      const year = startOfToday().getFullYear();
      for (let m = 0; m <= startOfToday().getMonth(); m++) {
        const key = `${year}-${String(m + 1).padStart(2, "0")}`;
        const hit = byKey.get(key);
        points.push({
          key,
          label: new Date(year, m, 1).toLocaleDateString("en-IN", { month: "short" }),
          orders: hit?.orders ?? 0,
          value: hit?.value ?? 0,
          received: hit?.received ?? 0,
        });
      }
    } else {
      for (let d = dayStart(from); toYmd(d) <= to && points.length < 120; d.setDate(d.getDate() + 1)) {
        const key = toYmd(d);
        const hit = byKey.get(key);
        points.push({
          key,
          label: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
          orders: hit?.orders ?? 0,
          value: hit?.value ?? 0,
          received: hit?.received ?? 0,
        });
      }
    }
    return points;
  }, [orders, from, to, range]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; orders: number; quantity: number; amount: number }>();
    for (const o of activeOrders) {
      const seenInOrder = new Set<string>();
      for (const i of sortedItems(o.order_items)) {
        const cur = map.get(i.product_name) ?? { name: i.product_name, orders: 0, quantity: 0, amount: 0 };
        cur.quantity += Number(i.quantity);
        cur.amount += Number(i.quantity) * Number(i.unit_price ?? 0);
        if (!seenInOrder.has(i.product_name)) {
          cur.orders += 1;
          seenInOrder.add(i.product_name);
        }
        map.set(i.product_name, cur);
      }
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount || b.quantity - a.quantity).slice(0, 12);
  }, [activeOrders]);

  const customerHistory = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; mobile: string; orders: number; total: number; paid: number; due: number }
    >();
    for (const o of activeOrders) {
      const cur = map.get(o.customer_id) ?? {
        id: o.customer_id,
        name: o.customer_name,
        mobile: o.mobile,
        orders: 0,
        total: 0,
        paid: 0,
        due: 0,
      };
      cur.orders += 1;
      cur.total += Number(o.grand_total);
      cur.paid += Number(o.amount_paid);
      cur.due += Number(o.balance_due);
      map.set(o.customer_id, cur);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [activeOrders]);

  const reportOrders: Order[] = useMemo(() => {
    switch (tab) {
      case "delivered":
        return orders.filter((o) => o.delivery_status === "delivered");
      case "pending":
        return orders.filter((o) => o.delivery_status !== "delivered" && o.delivery_status !== "cancelled");
      case "packing":
        return orders.filter((o) => o.delivery_status === "packing");
      case "paid":
        return activeOrders.filter((o) => o.payment_status === "paid");
      case "unpaid":
        return activeOrders.filter((o) => o.payment_status === "unpaid");
      case "cod":
        return activeOrders.filter((o) => o.payment_method === "cod");
      case "outstanding":
        return activeOrders.filter((o) => o.balance_due > 0);
      default:
        return orders;
    }
  }, [orders, activeOrders, tab]);

  function exportCurrentReport(): void {
    if (tab === "customers") {
      if (customerHistory.length === 0) {
        toast.info("No customer data to export.");
        return;
      }
      downloadCsv(`exotic-delights-customer-report-${from}-to-${to}-${fileStamp()}.csv`, [
        ["Customer Name", "Mobile", "Orders", "Total Order Value", "Amount Received", "Outstanding Balance"],
        ...customerHistory.map((c) => [c.name, c.mobile, c.orders, c.total, c.paid, c.due]),
      ]);
      toast.success("Customer purchase report exported");
      return;
    }
    if (tab === "overview") {
      downloadCsv(`exotic-delights-sales-summary-${from}-to-${to}-${fileStamp()}.csv`, [
        ["Report Period", `${from} to ${to}`],
        ["Total Orders", orders.length],
        ["Total Order Value (excl. cancelled)", stats.orderValue],
        ["Actual Amount Received", stats.amountReceived],
        ["Outstanding Balance", stats.outstanding],
        [],
        ["Period", "Orders", "Order Value", "Amount Received"],
        ...dailySeries.map((d) => [d.key, d.orders, d.value, d.received]),
        [],
        ["Top Product", "Orders", "Qty", "Sales Value"],
        ...topProducts.map((p) => [p.name, p.orders, p.quantity, p.amount]),
      ]);
      toast.success("Sales summary report exported");
      return;
    }
    if (reportOrders.length === 0) {
      toast.info("No orders in this report to export.");
      return;
    }
    downloadCsv(`exotic-delights-${tab}-report-${from}-to-${to}-${fileStamp()}.csv`, ordersToCsvRows(reportOrders));
    toast.success(`Exported ${reportOrders.length} orders`);
  }

  const label = RANGES.find((r) => r.id === range)?.label ?? "";

  return (
    <>
      <PageHeader
        title="Reports & Analytics"
        description={`${label} · ${dayStart(from).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} to ${dayStart(to).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`}
        actions={
          <Button variant="outline" className="rounded-xl" onClick={exportCurrentReport}>
            <Download /> Export CSV
          </Button>
        }
      />

      {/* Date Range Presets */}
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Report period">
        {RANGES.map((r) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={r.id === range}
            onClick={() => {
              if (r.id === "custom") {
                void navigate({ to: ".", search: { range: "custom", from, to } });
              } else {
                void navigate({ to: ".", search: r.id === "30d" ? {} : { range: r.id } });
              }
            }}
            className={cn(
              "h-9 rounded-full border px-4 text-xs font-semibold transition-colors",
              r.id === range ? "border-transparent bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
            )}
          >
            {r.label}
          </button>
        ))}
      </div>

      {range === "custom" && (
        <Panel className="mb-5 flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1">
            <Label htmlFor="rep-from" className="text-xs text-muted-foreground">From date</Label>
            <Input
              id="rep-from"
              type="date"
              className="h-10 rounded-xl"
              value={from}
              max={to}
              onChange={(e) => {
                if (e.target.value) void navigate({ to: ".", search: { range: "custom", from: e.target.value, to } });
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rep-to" className="text-xs text-muted-foreground">To date</Label>
            <Input
              id="rep-to"
              type="date"
              className="h-10 rounded-xl"
              value={to}
              min={from}
              onChange={(e) => {
                if (e.target.value) void navigate({ to: ".", search: { range: "custom", from, to: e.target.value } });
              }}
            />
          </div>
        </Panel>
      )}

      {/* Key Financial Distinction Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Total Orders" value={orders.length} icon={ShoppingBag} highlight hint={`${stats.uniqueCustomers} customers`} />
        <StatCard label="Total Order Value" value={formatMoney(stats.orderValue)} icon={IndianRupee} delay={50} hint="Excl. cancelled" />
        <StatCard label="Amount Received" value={formatMoney(stats.amountReceived)} icon={Wallet} delay={100} hint="Actually collected" />
        <StatCard label="Outstanding Amount" value={formatMoney(stats.outstanding)} icon={AlertCircle} delay={150} hint="Pending balance" />
      </div>

      {/* Report Type Selector */}
      <div className="mt-6 flex flex-wrap gap-1.5" role="tablist" aria-label="Report type">
        {(
          [
            { id: "overview", label: "Sales Overview" },
            { id: "delivered", label: "Delivered" },
            { id: "pending", label: "Pending Orders" },
            { id: "packing", label: "Packing" },
            { id: "paid", label: "Paid" },
            { id: "unpaid", label: "Unpaid" },
            { id: "cod", label: "COD Report" },
            { id: "outstanding", label: "Outstanding Balance" },
            { id: "customers", label: "Customer History" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              tab === t.id ? "border-transparent bg-gold-gradient text-gold-foreground" : "bg-card hover:bg-accent",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {orders.length === 0 ? (
        <Panel className="mt-5">
          <EmptyState icon={BarChart3} title="No orders in this date range">
            Choose a longer period or adjust your custom dates.
          </EmptyState>
        </Panel>
      ) : tab === "overview" ? (
        <div className="mt-5 grid gap-5 lg:grid-cols-[3fr_2fr]">
          <Panel className="animate-rise p-5">
            <h2 className="mb-4 text-xl font-semibold">Order Value vs Received</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailySeries} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted-foreground)" minTickGap={18} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted-foreground)" />
                  <Tooltip
                    cursor={{ fill: "var(--muted)" }}
                    contentStyle={{
                      background: "var(--card)",
                      border: "1px solid var(--border)",
                      borderRadius: 12,
                      color: "var(--card-foreground)",
                      fontSize: 12,
                    }}
                    formatter={(value: number, name: string) => [formatMoney(value), name === "value" ? "Order Value" : "Received"]}
                  />
                  <Bar dataKey="value" fill="var(--gold)" radius={[5, 5, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="received" fill="var(--success)" radius={[5, 5, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="animate-rise overflow-hidden">
            <h2 className="px-5 py-4 text-xl font-semibold">Top Products</h2>
            <ol className="divide-y border-t">
              {topProducts.map((p, i) => (
                <li key={p.name} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-5 py-2.5 text-sm">
                  <span className="flex size-6 items-center justify-center rounded-full bg-gold-soft text-xs font-semibold text-accent-foreground">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.orders} orders · qty {formatQty(p.quantity)}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">{formatMoney(p.amount)}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      ) : tab === "customers" ? (
        <Panel className="mt-5 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-5 py-3 font-semibold">Customer</th>
                  <th className="px-3 py-3 text-right font-semibold">Orders</th>
                  <th className="px-3 py-3 text-right font-semibold">Order Value</th>
                  <th className="px-3 py-3 text-right font-semibold">Received</th>
                  <th className="px-5 py-3 text-right font-semibold">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {customerHistory.map((c) => (
                  <tr key={c.id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="px-5 py-3">
                      <p className="font-medium">{c.name}</p>
                      <p className="text-xs text-muted-foreground">{c.mobile}</p>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{c.orders}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatMoney(c.total)}</td>
                    <td className="px-3 py-3 text-right text-emerald-700 tabular-nums dark:text-emerald-300">
                      {formatMoney(c.paid)}
                    </td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums">
                      {c.due > 0 ? <span className="text-rose-700 dark:text-rose-300">{formatMoney(c.due)}</span> : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <Panel className="mt-5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-5 py-3 text-xs text-muted-foreground">
            <span>
              <strong className="text-foreground">{reportOrders.length}</strong> orders in this report
            </span>
            <div className="flex flex-wrap gap-4">
              <span>Order Value: <strong className="text-foreground">{formatMoney(reportOrders.reduce((s, o) => s + Number(o.grand_total), 0))}</strong></span>
              <span>Received: <strong className="text-emerald-700 dark:text-emerald-300">{formatMoney(reportOrders.reduce((s, o) => s + Number(o.amount_paid), 0))}</strong></span>
              <span>Balance: <strong className="text-rose-700 dark:text-rose-300">{formatMoney(reportOrders.reduce((s, o) => s + Number(o.balance_due), 0))}</strong></span>
            </div>
          </div>
          {reportOrders.length === 0 ? (
            <EmptyState icon={Users} title="No matching orders">
              There are no orders matching this report filter in the selected date range.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-5 py-3 font-semibold">Order ID</th>
                    <th className="px-3 py-3 font-semibold">Date</th>
                    <th className="px-3 py-3 font-semibold">Customer</th>
                    <th className="px-3 py-3 font-semibold">Delivery</th>
                    <th className="px-3 py-3 font-semibold">Payment</th>
                    <th className="px-3 py-3 text-right font-semibold">Total</th>
                    <th className="px-3 py-3 text-right font-semibold">Paid</th>
                    <th className="px-5 py-3 text-right font-semibold">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {reportOrders.map((o) => (
                    <tr key={o.id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="px-5 py-3 font-semibold">{o.order_code}</td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">{formatDate(o.order_date)}</td>
                      <td className="px-3 py-3">
                        <p className="font-medium">{o.customer_name}</p>
                        <p className="text-xs text-muted-foreground">{o.mobile}</p>
                      </td>
                      <td className="px-3 py-3">
                        <DeliveryStatusBadge status={o.delivery_status} compact />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <PaymentStatusBadge status={o.payment_status} />
                          <PaymentMethodBadge method={o.payment_method} />
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatMoney(o.grand_total)}</td>
                      <td className="px-3 py-3 text-right text-emerald-700 tabular-nums dark:text-emerald-300">
                        {formatMoney(o.amount_paid)}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold tabular-nums">
                        {o.balance_due > 0 ? (
                          <span className="text-rose-700 dark:text-rose-300">{formatMoney(o.balance_due)}</span>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
    </>
  );
}
