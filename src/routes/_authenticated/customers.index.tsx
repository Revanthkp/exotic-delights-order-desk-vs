import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ChevronRight as Arrow, Download, Loader2, Search, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { EmptyState, PageHeader, Panel, RouteError, RouteNotFound } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CUSTOMERS_PER_PAGE, customersPageQuery, fetchAllCustomers } from "@/lib/data";
import { downloadCsv, fileStamp } from "@/lib/download";
import { formatDate, formatMoney } from "@/lib/format";
import { pageHead } from "@/lib/head";

interface CustomersSearch {
  q?: string;
  page?: number;
}

export const Route = createFileRoute("/_authenticated/customers/")({
  head: () => pageHead("Customers", "Find a customer by name or mobile number and see their order history."),
  validateSearch: (s: Record<string, unknown>): CustomersSearch => {
    const out: CustomersSearch = {};
    const q = typeof s["q"] === "number" ? String(s["q"]) : s["q"];
    if (typeof q === "string" && q.trim() !== "") out.q = q.slice(0, 80);
    const page = Number(s["page"]);
    if (Number.isInteger(page) && page > 1) out.page = page;
    return out;
  },
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: Customers,
});

function Customers() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const q = search.q ?? "";
  const page = search.page ?? 1;
  const { data, isLoading, error } = useQuery({ ...customersPageQuery(q, page), placeholderData: keepPreviousData });
  const [text, setText] = useState(q);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (text.trim() === q) return;
    const timer = setTimeout(() => {
      void navigate({ to: ".", replace: true, search: text.trim() === "" ? {} : { q: text.trim() } });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  async function exportCsv() {
    setExporting(true);
    try {
      const all = await fetchAllCustomers();
      downloadCsv(`exotic-delights-customers-${fileStamp()}.csv`, [
        ["Customer Name", "Mobile Number", "Address", "Orders", "Total Purchase Amount", "Outstanding Balance", "Last Order"],
        ...all.map((c) => [
          c.name,
          c.mobile,
          c.address,
          c.order_count,
          c.total_spent,
          c.outstanding_balance,
          c.last_order_at ? formatDate(c.last_order_at) : "",
        ]),
      ]);
      toast.success(`Exported ${all.length} customers`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / CUSTOMERS_PER_PAGE));

  return (
    <>
      <PageHeader
        title="Customers"
        description="Customers are saved automatically when you record their first order."
        actions={
          <Button variant="outline" className="rounded-xl" disabled={exporting} onClick={() => void exportCsv()}>
            {exporting ? <Loader2 className="animate-spin" /> : <Download />}
            Export CSV
          </Button>
        }
      />
      <div className="relative mb-5 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Search customers"
          className="h-11 rounded-xl bg-card pl-9 shadow-soft"
          placeholder="Search by mobile number or name"
          maxLength={80}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>

      <Panel className="overflow-hidden">
        {error ? (
          <p role="alert" className="p-6 text-sm text-destructive">
            The customers could not be loaded: {error.message}
          </p>
        ) : isLoading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        ) : data && data.customers.length > 0 ? (
          <ul className="divide-y">
            {data.customers.map((c) => (
              <li key={c.id}>
                <Link
                  to="/customers/$customerId"
                  params={{ customerId: c.id }}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/50"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gold-soft font-display text-base font-semibold text-accent-foreground">
                    {c.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{c.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {c.mobile}
                      {c.address ? ` · ${c.address}` : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-3 text-right">
                    <span>
                      <span className="block text-sm font-semibold">
                        {c.order_count} {c.order_count === 1 ? "order" : "orders"}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {c.total_spent > 0 ? formatMoney(c.total_spent) : c.last_order_at ? formatDate(c.last_order_at) : "—"}
                      </span>
                      {c.outstanding_balance > 0 && (
                        <span className="block text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                          Due {formatMoney(c.outstanding_balance)}
                        </span>
                      )}
                    </span>
                    <Arrow className="size-4 text-muted-foreground" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Users} title={q ? "No customer found" : "No customers yet"}>
            {q ? "Check the number or name and try again." : "They will appear here after your first order."}
          </EmptyState>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm">
            <span className="text-muted-foreground">
              Page {page} of {pages}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="rounded-lg" disabled={page <= 1} onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, page: page - 1 }) })}>
                <ChevronLeft /> Previous
              </Button>
              <Button variant="outline" size="sm" className="rounded-lg" disabled={page >= pages} onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, page: page + 1 }) })}>
                Next <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </Panel>
    </>
  );
}
