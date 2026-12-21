import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Eye, FileText, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { InvoicePreviewDialog } from "@/components/invoice-dialog";
import { DeliveryStatusBadge, PaymentMethodBadge, PaymentStatusBadge } from "@/components/status-badges";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deleteOrder, type Order } from "@/lib/data";
import { formatDateTime, formatMoney } from "@/lib/format";
import { productsSummary } from "@/lib/orders";

export function DeleteOrderDialog({
  order,
  onClose,
  onDeleted,
}: {
  order: Order | null;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: deleteOrder,
    onSuccess: async () => {
      toast.success(`Order ${order?.order_code ?? ""} deleted`);
      onClose();
      onDeleted?.();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["customers"] }),
        queryClient.invalidateQueries({ queryKey: ["payments"] }),
      ]);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not delete the order."),
  });
  return (
    <AlertDialog open={order !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete order {order?.order_code}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes the order for {order?.customer_name}. It cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep order</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={remove.isPending}
            onClick={(e) => {
              e.preventDefault();
              if (order) remove.mutate(order.id);
            }}
          >
            Delete order
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Actions({
  order,
  onInvoice,
  onDelete,
}: {
  order: Order;
  onInvoice: (o: Order) => void;
  onDelete: (o: Order) => void;
}) {
  return (
    <div className="flex items-center justify-end gap-0.5">
      <Button asChild variant="ghost" size="icon-sm" aria-label={`View ${order.order_code}`} title="View order">
        <Link to="/orders/$orderId" params={{ orderId: order.id }}>
          <Eye />
        </Link>
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Invoice ${order.order_code}`}
        title="Invoice / Share on WhatsApp"
        onClick={() => onInvoice(order)}
      >
        <FileText />
      </Button>
      <Button asChild variant="ghost" size="icon-sm" aria-label={`Duplicate ${order.order_code}`} title="Duplicate order">
        <Link to="/orders/new" search={{ duplicate: order.id }}>
          <Copy />
        </Link>
      </Button>
      <Button asChild variant="ghost" size="icon-sm" aria-label={`Edit ${order.order_code}`} title="Edit">
        <Link to="/orders/$orderId/edit" params={{ orderId: order.id }}>
          <Pencil />
        </Link>
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="hover:text-destructive"
        aria-label={`Delete ${order.order_code}`}
        title="Delete"
        onClick={() => onDelete(order)}
      >
        <Trash2 />
      </Button>
    </div>
  );
}

export function OrdersTable({ orders, showCustomer = true }: { orders: Order[]; showCustomer?: boolean }) {
  const [toDelete, setToDelete] = useState<Order | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b text-xs uppercase tracking-wider text-muted-foreground">
              <th className="px-5 py-3 font-semibold">Order ID</th>
              {showCustomer && <th className="px-3 py-3 font-semibold">Customer</th>}
              <th className="px-3 py-3 font-semibold">Products</th>
              <th className="px-3 py-3 font-semibold">Order date</th>
              <th className="px-3 py-3 font-semibold">Delivery</th>
              <th className="px-3 py-3 font-semibold">Payment</th>
              <th className="px-3 py-3 text-right font-semibold">Total</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => {
              const total = Number(o.grand_total ?? o.total_amount ?? 0);
              const due = Number(o.balance_due ?? 0);
              return (
                <tr key={o.id} className="border-b align-top transition-colors last:border-0 hover:bg-muted/50">
                  <td className="px-5 py-3.5">
                    <Link
                      to="/orders/$orderId"
                      params={{ orderId: o.id }}
                      className="inline-flex rounded-full bg-gold-soft px-2.5 py-0.5 text-xs font-semibold text-accent-foreground hover:underline"
                    >
                      {o.order_code}
                    </Link>
                    {o.invoice_number && (
                      <p className="mt-1 text-[11px] text-muted-foreground">{o.invoice_number}</p>
                    )}
                  </td>
                  {showCustomer && (
                    <td className="px-3 py-3.5">
                      <p className="font-medium">{o.customer_name}</p>
                      <p className="text-xs text-muted-foreground">{o.mobile}</p>
                      {o.address && <p className="mt-0.5 max-w-44 truncate text-xs text-muted-foreground">{o.address}</p>}
                    </td>
                  )}
                  <td className="max-w-56 px-3 py-3.5 text-muted-foreground">
                    <p className="line-clamp-2">{productsSummary(o.order_items)}</p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-xs text-muted-foreground">
                    {formatDateTime(o.order_date)}
                  </td>
                  <td className="px-3 py-3.5">
                    <DeliveryStatusBadge status={o.delivery_status} compact />
                  </td>
                  <td className="px-3 py-3.5">
                    <div className="flex flex-col items-start gap-1">
                      <PaymentStatusBadge status={o.payment_status} />
                      <PaymentMethodBadge method={o.payment_method} />
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-right tabular-nums">
                    <p className="font-semibold">{total > 0 ? formatMoney(total) : "—"}</p>
                    {o.payment_status !== "paid" && due > 0 && o.delivery_status !== "cancelled" && (
                      <p className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                        Due {formatMoney(due)}
                      </p>
                    )}
                  </td>
                  <td className="px-2 py-2.5">
                    <Actions order={o} onInvoice={setInvoiceOrder} onDelete={setToDelete} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="divide-y md:hidden">
        {orders.map((o) => {
          const total = Number(o.grand_total ?? o.total_amount ?? 0);
          const due = Number(o.balance_due ?? 0);
          return (
            <li key={o.id} className="p-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <div className="min-w-0">
                  <Link
                    to="/orders/$orderId"
                    params={{ orderId: o.id }}
                    className="inline-flex rounded-full bg-gold-soft px-2.5 py-0.5 text-xs font-semibold text-accent-foreground"
                  >
                    {o.order_code}
                  </Link>
                  {showCustomer && (
                    <>
                      <p className="mt-1.5 truncate font-medium">{o.customer_name}</p>
                      <p className="text-xs text-muted-foreground">{o.mobile}</p>
                      {o.address && <p className="truncate text-xs text-muted-foreground">{o.address}</p>}
                    </>
                  )}
                </div>
                <Actions order={o} onInvoice={setInvoiceOrder} onDelete={setToDelete} />
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{productsSummary(o.order_items)}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <DeliveryStatusBadge status={o.delivery_status} compact />
                <PaymentStatusBadge status={o.payment_status} />
                <PaymentMethodBadge method={o.payment_method} />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                <span>{formatDateTime(o.order_date)}</span>
                <span className="text-right">
                  {total > 0 && (
                    <span className="text-sm font-semibold text-foreground tabular-nums">
                      {formatMoney(total)}
                    </span>
                  )}
                  {o.payment_status !== "paid" && due > 0 && o.delivery_status !== "cancelled" && (
                    <span className="ml-1.5 font-medium text-rose-700 dark:text-rose-300">
                      (Due {formatMoney(due)})
                    </span>
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      <DeleteOrderDialog order={toDelete} onClose={() => setToDelete(null)} />
      <InvoicePreviewDialog order={invoiceOrder} open={invoiceOrder !== null} onClose={() => setInvoiceOrder(null)} />
    </>
  );
}
