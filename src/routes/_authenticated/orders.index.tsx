import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ClipboardList, Download, Loader2, PlusCircle, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { OrdersTable } from "@/components/orders-table";
import { EmptyState, PageHeader, Panel, RouteError, RouteNotFound } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fetchAllOrders, ORDERS_PER_PAGE, ordersPageQuery, type OrderFilters } from "@/lib/data";
import {
  DELIVERY_STATUS_META,
  DELIVERY_STATUSES,
  PAYMENT_METHOD_SHORT,
  PAYMENT_METHODS,
  PAYMENT_STATUS_META,
  PAYMENT_STATUSES,
  type DeliveryStatus,
  type PaymentMethod,
  type PaymentStatus,
} from "@/lib/domain";
import { downloadCsv, fileStamp } from "@/lib/download";
import { pageHead } from "@/lib/head";
import { ordersToCsvRows } from "@/lib/orders";
import { cn } from "@/lib/utils";

interface OrdersSearch {
  q?: string;
  from?: string;
  to?: string;
  sort?: "oldest";
  delivery?: DeliveryStatus | "pending_delivery";
  payment?: PaymentStatus | "pending_payment";
  method?: PaymentMethod;
  page?: number;
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export const Route = createFileRoute("/_authenticated/orders/")({
  head: () => pageHead("All Orders", "Search, filter and manage every saved customer order."),
  validateSearch: (s: Record<string, unknown>): OrdersSearch => {
    const out: OrdersSearch = {};
    const q = typeof s["q"] === "number" ? String(s["q"]) : s["q"];
    if (typeof q === "string" && q.trim() !== "") out.q = q.slice(0, 80);
    if (typeof s["from"] === "string" && YMD.test(s["from"])) out.from = s["from"];
    if (typeof s["to"] === "string" && YMD.test(s["to"])) out.to = s["to"];
    if (s["sort"] === "oldest") out.sort = "oldest";
    const del = s["delivery"];
    if (typeof del === "string" && (del === "pending_delivery" || (DELIVERY_STATUSES as readonly string[]).includes(del))) {
      out.delivery = del as DeliveryStatus | "pending_delivery";
    }
    const pay = s["payment"];
    if (typeof pay === "string" && (pay === "pending_payment" || (PAYMENT_STATUSES as readonly string[]).includes(pay))) {
      out.payment = pay as PaymentStatus | "pending_payment";
    }
    const met = s["method"];
    if (typeof met === "string" && (PAYMENT_METHODS as readonly string[]).includes(met)) {
      out.method = met as PaymentMethod;
    }
    const page = Number(s["page"]);
    if (Number.isInteger(page) && page > 1) out.page = page;
    return out;
  },
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: AllOrders,
});

function AllOrders() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const filters: OrderFilters = {
    q: search.q ?? "",
    from: search.from ?? "",
    to: search.to ?? "",
    sort: search.sort ?? "newest",
    delivery: search.delivery ?? "",
    payment: search.payment ?? "",
    method: search.method ?? "",
  };
  const page = search.page ?? 1;
  const { data, isLoading, isFetching, error } = useQuery({
    ...ordersPageQuery(filters, page),
    placeholderData: keepPreviousData,
  });
  const [text, setText] = useState(filters.q);
  const [exporting, setExporting] = useState(false);

  function setSearch(patch: OrdersSearch, clear: (keyof OrdersSearch)[] = []) {
    void navigate({
      to: ".",
      replace: true,
      search: (prev) => {
        const next: OrdersSearch = { ...prev, ...patch };
        for (const key of [...clear, "page" as const]) delete next[key];
        return next;
      },
    });
  }

  useEffect(() => {
    if (text.trim() === filters.q) return;
    const timer = setTimeout(() => {
      if (text.trim() === "") setSearch({}, ["q"]);
      else setSearch({ q: text.trim() });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  async function exportCsv() {
    setExporting(true);
    try {
      const orders = await fetchAllOrders(filters);
      if (orders.length === 0) {
        toast.info("There are no orders to export.");
        return;
      }
      downloadCsv(`exotic-delights-orders-${fileStamp()}.csv`, ordersToCsvRows(orders));
      toast.success(`Exported ${orders.length} ${orders.length === 1 ? "order" : "orders"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / ORDERS_PER_PAGE));
  const filtered =
    filters.q !== "" ||
    filters.from !== "" ||
    filters.to !== "" ||
    filters.delivery !== "" ||
    filters.payment !== "" ||
    filters.method !== "";

  return (
    <>
      <PageHeader
        title="All Orders"
        description={isLoading ? "Loading…" : `${total} ${total === 1 ? "order" : "orders"}${filtered ? " match your filters" : " saved"}`}
        actions={
          <>
            <Button variant="outline" className="rounded-xl" disabled={exporting} onClick={() => void exportCsv()}>
              {exporting ? <Loader2 className="animate-spin" /> : <Download />}
              Export CSV
            </Button>
            <Button asChild className="rounded-xl">
              <Link to="/orders/new">
                <PlusCircle /> New Order
              </Link>
            </Button>
          </>
        }
      />

      {/* Quick Filter Chips (Packing, Pending Delivery, Unpaid, COD) */}
      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { label: "All Orders", active: !filters.delivery && !filters.payment && !filters.method, onClick: () => setSearch({}, ["delivery", "payment", "method"]) },
          { label: "Pending Packing & Delivery", active: filters.delivery === "pending_delivery", onClick: () => setSearch({ delivery: "pending_delivery" }, ["payment", "method"]) },
          { label: "Packing", active: filters.delivery === "packing", onClick: () => setSearch({ delivery: "packing" }, ["payment", "method"]) },
          { label: "Ready for Dispatch", active: filters.delivery === "ready_for_dispatch", onClick: () => setSearch({ delivery: "ready_for_dispatch" }, ["payment", "method"]) },
          { label: "Out for Delivery", active: filters.delivery === "out_for_delivery", onClick: () => setSearch({ delivery: "out_for_delivery" }, ["payment", "method"]) },
          { label: "Delivered", active: filters.delivery === "delivered", onClick: () => setSearch({ delivery: "delivered" }, ["payment", "method"]) },
          { label: "Pending Payment", active: filters.payment === "pending_payment", onClick: () => setSearch({ payment: "pending_payment" }, ["delivery", "method"]) },
          { label: "COD Orders", active: filters.method === "cod", onClick: () => setSearch({ method: "cod" }, ["delivery", "payment"]) },
        ].map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={chip.onClick}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              chip.active ? "border-transparent bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
            )}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Filter Panel */}
      <Panel className="mb-5 space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_10rem_10rem_9.5rem]">
          <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
            <Label htmlFor="order-search" className="text-xs text-muted-foreground">Search</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="order-search"
                className="h-10 rounded-xl pl-9"
                placeholder="Customer name, mobile or Order ID"
                maxLength={80}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="date-from" className="text-xs text-muted-foreground">From date</Label>
            <Input
              id="date-from"
              type="date"
              className="h-10 rounded-xl"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(e) => (e.target.value ? setSearch({ from: e.target.value }) : setSearch({}, ["from"]))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="date-to" className="text-xs text-muted-foreground">To date</Label>
            <Input
              id="date-to"
              type="date"
              className="h-10 rounded-xl"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(e) => (e.target.value ? setSearch({ to: e.target.value }) : setSearch({}, ["to"]))}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Sort</Label>
            <Select
              value={filters.sort}
              onValueChange={(v) => (v === "oldest" ? setSearch({ sort: "oldest" }) : setSearch({}, ["sort"]))}
            >
              <SelectTrigger className="h-10 rounded-xl" aria-label="Sort orders">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest first</SelectItem>
                <SelectItem value="oldest">Oldest first</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[12rem_12rem_12rem_auto] lg:items-end">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Delivery Status</Label>
            <Select
              value={filters.delivery || "__all__"}
              onValueChange={(v) =>
                v === "__all__" ? setSearch({}, ["delivery"]) : setSearch({ delivery: v as DeliveryStatus | "pending_delivery" })
              }
            >
              <SelectTrigger className="h-10 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All deliveries</SelectItem>
                <SelectItem value="pending_delivery">Pending (Not delivered)</SelectItem>
                {DELIVERY_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>{DELIVERY_STATUS_META[s].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Payment Status</Label>
            <Select
              value={filters.payment || "__all__"}
              onValueChange={(v) =>
                v === "__all__" ? setSearch({}, ["payment"]) : setSearch({ payment: v as PaymentStatus | "pending_payment" })
              }
            >
              <SelectTrigger className="h-10 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All payments</SelectItem>
                <SelectItem value="pending_payment">Pending (Unpaid + Partial)</SelectItem>
                {PAYMENT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>{PAYMENT_STATUS_META[s].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Payment Method</Label>
            <Select
              value={filters.method || "__all__"}
              onValueChange={(v) =>
                v === "__all__" ? setSearch({}, ["method"]) : setSearch({ method: v as PaymentMethod })
              }
            >
              <SelectTrigger className="h-10 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All methods</SelectItem>
                {PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m} value={m}>{PAYMENT_METHOD_SHORT[m]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {filtered && (
            <Button
              variant="ghost"
              className="h-10 rounded-xl lg:justify-self-start"
              onClick={() => {
                setText("");
                setSearch({}, ["q", "from", "to", "delivery", "payment", "method"]);
              }}
            >
              <X /> Clear all
            </Button>
          )}
        </div>
      </Panel>

      <Panel className={`overflow-hidden transition-opacity ${isFetching && !isLoading ? "opacity-70" : ""}`}>
        {error ? (
          <p role="alert" className="p-6 text-sm text-destructive">
            The orders could not be loaded: {error.message}
          </p>
        ) : isLoading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        ) : data && data.orders.length > 0 ? (
          <OrdersTable orders={data.orders} />
        ) : (
          <EmptyState icon={ClipboardList} title={filtered ? "No matching orders" : "No orders yet"}>
            {filtered ? "Try changing your search or status filters." : "Orders you record will be listed here."}
          </EmptyState>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm">
            <span className="text-muted-foreground">
              Page {page} of {pages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg"
                disabled={page <= 1}
                onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, page: page - 1 }) })}
              >
                <ChevronLeft /> Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg"
                disabled={page >= pages}
                onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, page: page + 1 }) })}
              >
                Next <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </Panel>
    </>
  );
}
