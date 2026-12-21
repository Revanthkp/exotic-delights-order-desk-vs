import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { OrderForm } from "@/components/order-form";
import { PageHeader, PageLoading } from "@/components/page";
import { orderQuery } from "@/lib/data";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/_authenticated/orders/new")({
  head: () => pageHead("Add New Order", "Record a new customer order for Exotic Delights."),
  validateSearch: (s: Record<string, unknown>): { mobile?: string; duplicate?: string } => {
    const out: { mobile?: string; duplicate?: string } = {};
    const m = s["mobile"];
    const value = typeof m === "number" ? String(m) : m;
    if (typeof value === "string" && /^\+?\d{7,15}$/.test(value)) out.mobile = value;
    const dup = s["duplicate"];
    if (typeof dup === "string" && dup.trim() !== "") out.duplicate = dup.trim();
    return out;
  },
  component: NewOrder,
});

function NewOrder() {
  const { mobile, duplicate } = Route.useSearch();
  const navigate = useNavigate();
  const dupQuery = useQuery({
    ...orderQuery(duplicate ?? ""),
    enabled: Boolean(duplicate),
  });

  if (duplicate && dupQuery.isLoading) {
    return <PageLoading />;
  }

  const duplicateFrom = duplicate ? (dupQuery.data ?? undefined) : undefined;

  return (
    <>
      <PageHeader
        title={duplicateFrom ? "Duplicate Order" : "Add New Order"}
        description={
          duplicateFrom
            ? `Repeat order based on ${duplicateFrom.order_code} — a brand new Order ID will be generated.`
            : "Enter the mobile number first — returning customers fill in automatically."
        }
      />
      <OrderForm
        key={duplicate ? `dup-${duplicate}` : mobile ?? "new"}
        {...(mobile ? { prefillMobile: mobile } : {})}
        {...(duplicateFrom ? { duplicateFrom } : {})}
        onSaved={(order, then) => {
          if (then === "view") void navigate({ to: "/orders/$orderId", params: { orderId: order.id } });
          else if (mobile || duplicate) void navigate({ to: "/orders/new", replace: true });
        }}
      />
    </>
  );
}
