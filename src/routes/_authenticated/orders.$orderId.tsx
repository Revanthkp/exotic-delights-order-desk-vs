import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  FileText,
  History,
  IndianRupee,
  Loader2,
  MessageCircle,
  PackageCheck,
  PackageOpen,
  Pencil,
  Plus,
  Printer,
  Trash2,
  Truck,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { InvoicePreviewDialog } from "@/components/invoice-dialog";
import { DeleteOrderDialog } from "@/components/orders-table";
import { PageHeader, Panel, RouteError, RouteNotFound } from "@/components/page";
import { RecordPaymentDialog } from "@/components/record-payment-dialog";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  businessSettingsQuery,
  deleteOrderPayment,
  ensureInvoiceNumber,
  orderActivityQuery,
  orderPaymentsQuery,
  orderQuery,
  setOrderPaymentMethod,
  updateDeliveryStatus,
  updateOrderPricing,
  type OrderPayment,
} from "@/lib/data";
import {
  ACTIVITY_EVENT_LABEL,
  computeOrderFinancials,
  DEFAULT_BUSINESS_SETTINGS,
  DELIVERY_STATUS_META,
  DELIVERY_STATUSES,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  type DeliveryStatus,
  type PaymentMethod,
} from "@/lib/domain";
import { downloadCsv } from "@/lib/download";
import { formatDateTime, formatMoney, formatQty } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { ordersToCsvRows, sortedItems } from "@/lib/orders";
import { shareInvoiceOnWhatsApp } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/orders/$orderId")({
  head: () => pageHead("Order Details", "Manage delivery status, payments, invoice and activity history."),
  loader: async ({ context, params }) => {
    const order = await context.queryClient.ensureQueryData(orderQuery(params.orderId));
    if (!order) throw notFound();
  },
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: OrderDetail,
});

const STATUS_ICON: Record<DeliveryStatus, typeof Clock> = {
  order_received: Clock,
  packing: PackageOpen,
  ready_for_dispatch: PackageCheck,
  out_for_delivery: Truck,
  delivered: CheckCircle2,
  cancelled: XCircle,
};

const PROGRESS_STEPS: DeliveryStatus[] = [
  "order_received",
  "packing",
  "ready_for_dispatch",
  "out_for_delivery",
  "delivered",
];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm font-medium">{children}</dd>
    </div>
  );
}

function OrderDetail() {
  const { orderId } = Route.useParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const { data: order } = useSuspenseQuery(orderQuery(orderId));
  const { data: payments = [] } = useQuery(orderPaymentsQuery(orderId));
  const { data: activity = [] } = useQuery(orderActivityQuery(orderId));
  const { data: settingsData } = useQuery(businessSettingsQuery);
  const settings = settingsData ?? DEFAULT_BUSINESS_SETTINGS;

  const [deleting, setDeleting] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [codCollectMode, setCodCollectMode] = useState(false);
  const [deletingPayment, setDeletingPayment] = useState<OrderPayment | null>(null);
  const [editingPricing, setEditingPricing] = useState(false);
  const [discountInput, setDiscountInput] = useState("");
  const [taxInput, setTaxInput] = useState("");
  const [payNotesInput, setPayNotesInput] = useState("");
  const [waBusy, setWaBusy] = useState(false);

  const changeDelivery = useMutation({
    mutationFn: (status: DeliveryStatus) => updateDeliveryStatus(orderId, status),
    onSuccess: async (_, status) => {
      toast.success(`Delivery updated to ${DELIVERY_STATUS_META[status].label}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["customers"] }),
      ]);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update delivery status."),
  });

  const changeMethod = useMutation({
    mutationFn: (method: PaymentMethod) => setOrderPaymentMethod(orderId, method),
    onSuccess: async (_, method) => {
      toast.success(`Payment method set to ${PAYMENT_METHOD_LABEL[method]}`);
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update payment method."),
  });

  const savePricing = useMutation({
    mutationFn: () =>
      updateOrderPricing(orderId, {
        discount_amount: discountInput.trim() === "" ? 0 : Number(discountInput),
        tax_rate: taxInput.trim() === "" ? 0 : Number(taxInput),
        payment_method: order?.payment_method ?? null,
        payment_notes: payNotesInput.trim() || null,
      }),
    onSuccess: async () => {
      toast.success("Totals updated");
      setEditingPricing(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["customers"] }),
      ]);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update pricing."),
  });

  const removePayment = useMutation({
    mutationFn: (paymentId: string) => deleteOrderPayment(paymentId),
    onSuccess: async () => {
      toast.success("Payment entry removed");
      setDeletingPayment(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["payments"] }),
        queryClient.invalidateQueries({ queryKey: ["customers"] }),
      ]);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not remove payment."),
  });

  if (!order) return <RouteNotFound />;
  const items = sortedItems(order.order_items);
  const financials = computeOrderFinancials({
    subtotal: Number(order.total_amount ?? 0),
    discountAmount: Number(order.discount_amount ?? 0),
    taxRate: Number(order.tax_rate ?? 0),
    amountPaid: Number(order.amount_paid ?? 0),
  });
  const activeStep = DELIVERY_STATUS_META[order.delivery_status].step;

  async function quickShareWhatsApp() {
    if (!order) return;
    setWaBusy(true);
    try {
      let current = order;
      if (!current.invoice_number) {
        try {
          const inv = await ensureInvoiceNumber(current.id);
          current = { ...current, invoice_number: inv, invoice_generated_at: new Date().toISOString() };
          await queryClient.invalidateQueries({ queryKey: ["orders"] });
        } catch {
          // Proceed with fallback invoice number
        }
      }
      const outcome = await shareInvoiceOnWhatsApp(current, settings);
      if (outcome.kind === "shared_native") {
        toast.success("Ready to Share on WhatsApp");
      } else if (outcome.kind === "downloaded_and_opened") {
        toast.success("Invoice Downloaded · WhatsApp Opened (attach PDF manually)");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not share invoice.");
    } finally {
      setWaBusy(false);
    }
  }

  return (
    <>
      <Link to="/orders" className="no-print mb-3 inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All Orders
      </Link>

      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span>Order {order.order_code ?? ""}</span>
            <DeliveryStatusBadge status={order.delivery_status} />
            <PaymentStatusBadge status={order.payment_status} />
          </span>
        }
        description={
          <>
            Placed {formatDateTime(order.order_date)}
            {order.invoice_number ? ` · Invoice ${order.invoice_number}` : ""}
          </>
        }
        actions={
          <>
            <Button className="rounded-xl" onClick={() => setInvoiceOpen(true)}>
              <FileText /> Invoice Preview / PDF
            </Button>
            <Button
              className="rounded-xl bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              disabled={waBusy}
              onClick={() => void quickShareWhatsApp()}
            >
              {waBusy ? <Loader2 className="animate-spin" /> : <MessageCircle />}
              Share on WhatsApp
            </Button>
            <Button asChild variant="outline" className="rounded-xl">
              <Link to="/orders/new" search={{ duplicate: order.id }}>
                <Copy /> Duplicate
              </Link>
            </Button>
            <Button asChild variant="outline" className="rounded-xl">
              <Link to="/orders/$orderId/edit" params={{ orderId: order.id }}>
                <Pencil /> Edit
              </Link>
            </Button>
            <Button variant="outline" className="rounded-xl" onClick={() => downloadCsv(`order-${order.order_code}.csv`, ordersToCsvRows([order]))}>
              <Download /> CSV
            </Button>
            <Button variant="outline" className="rounded-xl" onClick={() => setInvoiceOpen(true)}>
              <Printer /> Print
            </Button>
            <Button variant="outline" className="rounded-xl text-destructive hover:text-destructive" onClick={() => setDeleting(true)}>
              <Trash2 /> Delete
            </Button>
          </>
        }
      />

      {/* Separate DELIVERY TRACKING section */}
      <Panel className="mb-5 animate-rise p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold">Delivery Status</h2>
            <p className="text-xs text-muted-foreground">
              Last updated: {formatDateTime(order.delivery_status_updated_at)} · Independent of payment status
            </p>
          </div>
          <DeliveryStatusBadge status={order.delivery_status} />
        </div>

        {/* Visual Progress Tracker */}
        {order.delivery_status !== "cancelled" && (
          <div className="mb-5 overflow-x-auto pb-1">
            <div className="flex min-w-[460px] items-center justify-between gap-1">
              {PROGRESS_STEPS.map((st, idx) => {
                const done = activeStep >= idx;
                const current = order.delivery_status === st;
                const Icon = STATUS_ICON[st];
                return (
                  <div key={st} className="flex flex-1 items-center last:flex-none">
                    <div className="flex flex-col items-center gap-1.5 text-center">
                      <span
                        className={cn(
                          "flex size-9 items-center justify-center rounded-full border-2 transition-all",
                          done
                            ? "border-gold bg-gold-gradient text-gold-foreground shadow-soft"
                            : "border-border bg-muted text-muted-foreground",
                          current && "scale-110 ring-4 ring-gold/25",
                        )}
                      >
                        {done && !current ? <Check className="size-4" /> : <Icon className="size-4" />}
                      </span>
                      <span
                        className={cn(
                          "whitespace-nowrap text-[11px] font-medium",
                          done ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        {DELIVERY_STATUS_META[st].short}
                      </span>
                    </div>
                    {idx < PROGRESS_STEPS.length - 1 && (
                      <div
                        className={cn(
                          "mx-2 -mt-5 h-0.5 flex-1 rounded-full transition-colors",
                          activeStep > idx ? "bg-gold" : "bg-border",
                        )}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* One-Click Checkbox-Style Status Controls */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {DELIVERY_STATUSES.map((st) => {
            const selected = order.delivery_status === st;
            const meta = DELIVERY_STATUS_META[st];
            const Icon = STATUS_ICON[st];
            return (
              <button
                key={st}
                type="button"
                disabled={changeDelivery.isPending}
                aria-pressed={selected}
                onClick={() => changeDelivery.mutate(st)}
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all",
                  selected
                    ? st === "cancelled"
                      ? "border-destructive bg-destructive text-destructive-foreground shadow-soft"
                      : "border-primary bg-primary text-primary-foreground shadow-soft"
                    : "bg-background hover:border-gold hover:bg-accent",
                )}
              >
                <span
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded border",
                    selected ? "border-current bg-white/20" : "border-muted-foreground/40",
                  )}
                >
                  {selected && <Check className="size-3" />}
                </span>
                <Icon className="hidden size-3.5 shrink-0 sm:block" />
                <span className="leading-tight">{meta.label}</span>
              </button>
            );
          })}
        </div>
      </Panel>

      {/* Main Grid: Customer + Products & Payment */}
      <div className="grid gap-5 lg:grid-cols-[1fr_2fr]">
        <div className="space-y-5">
          <Panel className="animate-rise p-5 sm:p-6">
            <h2 className="mb-4 text-xl font-semibold">Customer</h2>
            <dl className="space-y-4">
              <Field label="Name">{order.customer_name}</Field>
              <Field label="Mobile">
                <a href={`tel:${order.mobile}`} className="underline-offset-4 hover:underline">
                  {order.mobile}
                </a>
              </Field>
              {order.address && <Field label="Address">{order.address}</Field>}
              {order.notes && <Field label="Order notes">{order.notes}</Field>}
            </dl>
            <Button asChild variant="outline" className="no-print mt-5 w-full rounded-xl">
              <Link to="/customers/$customerId" params={{ customerId: order.customer_id }}>
                <History /> Customer history
              </Link>
            </Button>
          </Panel>

          {/* Order Activity Timeline */}
          <Panel className="animate-rise p-5 sm:p-6">
            <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold">
              <Activity className="size-4.5 text-gold" />
              Activity History
            </h2>
            {activity.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Order created {formatDateTime(order.created_at)}. Future status, payment and invoice events will appear here.
              </p>
            ) : (
              <ol className="relative space-y-4 border-l-2 border-gold/40 pl-4">
                {activity.map((ev) => (
                  <li key={ev.id} className="relative">
                    <span className="absolute -left-[21px] top-1 size-2.5 rounded-full bg-gold ring-4 ring-card" />
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {ACTIVITY_EVENT_LABEL[ev.event_type] ?? ev.event_type}
                    </p>
                    <p className="text-sm font-medium">{ev.description}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(ev.created_at)}</p>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          {/* Products & Totals */}
          <Panel className="animate-rise overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 sm:px-6">
              <h2 className="text-xl font-semibold">Products</h2>
              <Button
                variant="ghost"
                size="sm"
                className="rounded-lg text-xs"
                onClick={() => {
                  setDiscountInput(String(order.discount_amount || ""));
                  setTaxInput(String(order.tax_rate || ""));
                  setPayNotesInput(order.payment_notes ?? "");
                  setEditingPricing((v) => !v);
                }}
              >
                {editingPricing ? "Close" : "Adjust Discount / Tax"}
              </Button>
            </div>
            <div className="overflow-x-auto border-t">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-5 py-3 font-semibold sm:px-6">Product</th>
                    <th className="px-3 py-3 text-right font-semibold">Qty</th>
                    <th className="px-3 py-3 text-right font-semibold">Price</th>
                    <th className="px-5 py-3 text-right font-semibold sm:px-6">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id} className="border-b last:border-0">
                      <td className="px-5 py-3 font-medium sm:px-6">{i.product_name}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatQty(Number(i.quantity))}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                        {i.unit_price === null ? "—" : formatMoney(Number(i.unit_price))}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold tabular-nums sm:px-6">
                        {i.unit_price === null ? "—" : formatMoney(Number(i.quantity) * Number(i.unit_price))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {editingPricing && (
              <form
                className="grid gap-3 border-t bg-muted/40 p-4 sm:grid-cols-3 sm:items-end sm:px-6"
                onSubmit={(e) => {
                  e.preventDefault();
                  savePricing.mutate();
                }}
              >
                <div className="space-y-1">
                  <Label htmlFor="adj-discount" className="text-xs">Discount (₹)</Label>
                  <Input
                    id="adj-discount"
                    type="number"
                    min="0"
                    step="any"
                    className="h-9 rounded-lg bg-background"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="adj-tax" className="text-xs">{settings.tax_label || "Tax"} (%)</Label>
                  <Input
                    id="adj-tax"
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    className="h-9 rounded-lg bg-background"
                    value={taxInput}
                    onChange={(e) => setTaxInput(e.target.value)}
                  />
                </div>
                <Button type="submit" size="sm" className="h-9 rounded-lg" disabled={savePricing.isPending}>
                  {savePricing.isPending && <Loader2 className="animate-spin" />}
                  Save Totals
                </Button>
              </form>
            )}

            <div className="space-y-1.5 border-t bg-muted/50 px-5 py-4 text-sm sm:px-6">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="tabular-nums">{formatMoney(financials.subtotal)}</span>
              </div>
              {financials.discountAmount > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Discount</span>
                  <span className="tabular-nums">- {formatMoney(financials.discountAmount)}</span>
                </div>
              )}
              {financials.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {settings.tax_label || "Tax"} ({financials.taxRate}%)
                  </span>
                  <span className="tabular-nums">{formatMoney(financials.taxAmount)}</span>
                </div>
              )}
              <div className="flex items-center justify-between border-t pt-2">
                <span className="font-semibold">Grand Total</span>
                <span className="font-display text-2xl font-semibold tabular-nums">
                  {formatMoney(financials.grandTotal)}
                </span>
              </div>
            </div>
          </Panel>

          {/* Separate PAYMENT DETAILS section */}
          <Panel className="animate-rise p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-xl font-semibold">
                  <CreditCard className="size-4.5 text-gold" />
                  Payment Details
                </h2>
                <p className="text-xs text-muted-foreground">
                  Independent of delivery status. COD orders remain Unpaid until collected.
                </p>
              </div>
              <PaymentStatusBadge status={financials.paymentStatus} />
            </div>

            <div className="mb-4 grid grid-cols-3 gap-3">
              <div className="rounded-xl border bg-background p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Total Amount</p>
                <p className="mt-1 font-display text-lg font-semibold tabular-nums sm:text-xl">
                  {formatMoney(financials.grandTotal)}
                </p>
              </div>
              <div className="rounded-xl border bg-background p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Amount Paid
                </p>
                <p className="mt-1 font-display text-lg font-semibold text-emerald-800 tabular-nums sm:text-xl dark:text-emerald-300">
                  {formatMoney(financials.amountPaid)}
                </p>
              </div>
              <div className="rounded-xl border bg-background p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                  Balance Due
                </p>
                <p className="mt-1 font-display text-lg font-semibold text-rose-800 tabular-nums sm:text-xl dark:text-rose-300">
                  {formatMoney(financials.balanceDue)}
                </p>
              </div>
            </div>

            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div className="w-56 space-y-1.5">
                <Label className="text-xs text-muted-foreground">Order Payment Method</Label>
                <Select
                  value={order.payment_method ?? "__none__"}
                  onValueChange={(v) => {
                    if (v !== "__none__") changeMethod.mutate(v as PaymentMethod);
                  }}
                >
                  <SelectTrigger className="h-10 rounded-xl">
                    <SelectValue placeholder="Choose method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" disabled>Not specified</SelectItem>
                    {PAYMENT_METHODS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {PAYMENT_METHOD_LABEL[m]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap gap-2">
                {order.payment_method === "cod" && financials.paymentStatus !== "paid" && (
                  <Button
                    className="h-10 rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
                    onClick={() => {
                      setCodCollectMode(true);
                      setPaymentOpen(true);
                    }}
                  >
                    <IndianRupee /> Mark COD Collected
                  </Button>
                )}
                <Button
                  className="h-10 rounded-xl"
                  onClick={() => {
                    setCodCollectMode(false);
                    setPaymentOpen(true);
                  }}
                >
                  <Plus /> Record Payment
                </Button>
              </div>
            </div>

            {/* Payment Ledger */}
            <div className="rounded-xl border">
              <p className="border-b bg-muted/50 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Payment History ({payments.length})
              </p>
              {payments.length === 0 ? (
                <p className="px-4 py-5 text-center text-sm text-muted-foreground">
                  No payments recorded yet. Click "Record Payment" to log an advance or full settlement.
                </p>
              ) : (
                <ul className="divide-y">
                  {payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold tabular-nums">{formatMoney(p.amount)}</span>
                          <PaymentMethodBadge method={p.method} />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(p.payment_date)}
                          {p.notes ? ` · ${p.notes}` : ""}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground hover:text-destructive"
                        aria-label="Delete payment entry"
                        onClick={() => setDeletingPayment(p)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>
        </div>
      </div>

      <InvoicePreviewDialog order={order} open={invoiceOpen} onClose={() => setInvoiceOpen(false)} />

      <RecordPaymentDialog
        order={order}
        open={paymentOpen}
        {...(codCollectMode ? { defaultMethod: "cod" as PaymentMethod, titleOverride: `Mark COD Collected · ${order.order_code}` } : {})}
        onClose={() => setPaymentOpen(false)}
      />

      <DeleteOrderDialog
        order={deleting ? order : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => void navigate({ to: "/orders" })}
      />

      <AlertDialog open={deletingPayment !== null} onOpenChange={(o) => !o && setDeletingPayment(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove payment of {formatMoney(deletingPayment?.amount ?? 0)}?</AlertDialogTitle>
            <AlertDialogDescription>
              The order's remaining balance and payment status will be recalculated automatically.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={removePayment.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deletingPayment) removePayment.mutate(deletingPayment.id);
              }}
            >
              Remove Payment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
