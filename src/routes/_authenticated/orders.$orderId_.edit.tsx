import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";

import { OrderForm } from "@/components/order-form";
import { PageHeader, RouteError, RouteNotFound } from "@/components/page";
import { orderQuery } from "@/lib/data";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/_authenticated/orders/$orderId_/edit")({
  head: () => pageHead("Edit Order", "Change a saved customer order."),
  loader: async ({ context, params }) => {
    const order = await context.queryClient.ensureQueryData(orderQuery(params.orderId));
    if (!order) throw notFound();
  },
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: EditOrder,
});

function EditOrder() {
  const { orderId } = Route.useParams();
  const { data: order } = useSuspenseQuery(orderQuery(orderId));
  const navigate = useNavigate();
  if (!order) return <RouteNotFound />;
  return (
    <>
      <PageHeader title={`Edit ${order.order_code ?? "order"}`} description="Change the customer details or products, then save." />
      <OrderForm
        key={order.id}
        initial={order}
        onSaved={() => void navigate({ to: "/orders/$orderId", params: { orderId: order.id } })}
      />
    </>
  );
}
