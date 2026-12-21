import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, ClipboardList, Download, Pencil, PlusCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { OrdersTable } from "@/components/orders-table";
import { EmptyState, PageHeader, Panel, RouteError, RouteNotFound } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { customerQuery, updateCustomer, type CustomerSummary } from "@/lib/data";
import { downloadCsv } from "@/lib/download";
import { formatDate, formatMoney } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { ordersToCsvRows } from "@/lib/orders";

export const Route = createFileRoute("/_authenticated/customers/$customerId")({
  head: () => pageHead("Customer History", "A customer's details and all their previous orders."),
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(customerQuery(params.customerId));
    if (!data) throw notFound();
  },
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: CustomerDetail,
});

function EditCustomer({ customer, onClose }: { customer: CustomerSummary; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(customer.name);
  const [address, setAddress] = useState(customer.address ?? "");
  const save = useMutation({
    mutationFn: () => updateCustomer(customer.id, { name: name.trim(), address: address.trim() || null }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
      toast.success("Customer details updated");
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save the changes."),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit customer</DialogTitle>
          <DialogDescription>Used for this customer's future orders. Past orders keep the details they were saved with.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() === "") {
              toast.error("Enter the customer's name.");
              return;
            }
            save.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="edit-name">Customer name</Label>
            <Input id="edit-name" maxLength={150} className="h-11 rounded-xl" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-address">Address (optional)</Label>
            <Input id="edit-address" maxLength={500} className="h-11 rounded-xl" value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="rounded-xl" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="rounded-xl" disabled={save.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CustomerDetail() {
  const { customerId } = Route.useParams();
  const { data } = useSuspenseQuery(customerQuery(customerId));
  const [editing, setEditing] = useState(false);
  if (!data) return <RouteNotFound />;
  const { customer, orders } = data;

  return (
    <>
      <Link to="/customers" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Customers
      </Link>
      <PageHeader
        title={customer.name}
        description={
          <>
            <a href={`tel:${customer.mobile}`} className="font-medium underline-offset-4 hover:underline">
              {customer.mobile}
            </a>
            {customer.address ? ` · ${customer.address}` : ""}
          </>
        }
        actions={
          <>
            <Button variant="outline" className="rounded-xl" onClick={() => setEditing(true)}>
              <Pencil /> Edit
            </Button>
            <Button
              variant="outline"
              className="rounded-xl"
              disabled={orders.length === 0}
              onClick={() => downloadCsv(`orders-${customer.name.replace(/[^\w]+/g, "-")}-${customer.mobile}.csv`, ordersToCsvRows(orders))}
            >
              <Download /> Download history
            </Button>
            <Button asChild className="rounded-xl">
              <Link to="/orders/new" search={{ mobile: customer.mobile }}>
                <PlusCircle /> New order
              </Link>
            </Button>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Total Orders", value: String(customer.order_count), tone: "" },
          { label: "Total Purchases", value: formatMoney(customer.total_spent), tone: "" },
          {
            label: "Outstanding Balance",
            value: formatMoney(customer.outstanding_balance),
            tone: customer.outstanding_balance > 0 ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300",
          },
          { label: "Last Order", value: customer.last_order_at ? formatDate(customer.last_order_at) : "—", tone: "" },
        ].map((s) => (
          <Panel key={s.label} className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{s.label}</p>
            <p className={`mt-1 font-display text-xl font-semibold tabular-nums sm:text-2xl ${s.tone}`}>{s.value}</p>
          </Panel>
        ))}
      </div>

      <Panel className="overflow-hidden">
        <h2 className="px-5 py-4 text-xl font-semibold">Previous orders</h2>
        <div className="border-t">
          {orders.length === 0 ? (
            <EmptyState icon={ClipboardList} title="No orders">
              This customer has no saved orders.
            </EmptyState>
          ) : (
            <OrdersTable orders={orders} showCustomer={false} />
          )}
        </div>
      </Panel>
      {editing && <EditCustomer customer={customer} onClose={() => setEditing(false)} />}
    </>
  );
}
