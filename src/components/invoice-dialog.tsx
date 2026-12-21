import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Download, FileText, Loader2, MessageCircle, Printer, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  businessSettingsQuery,
  ensureInvoiceNumber,
  type Order,
} from "@/lib/data";
import {
  computeOrderFinancials,
  DEFAULT_BUSINESS_SETTINGS,
  fallbackInvoiceNumber,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
} from "@/lib/domain";
import { downloadBlob } from "@/lib/download";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { generateInvoicePdf } from "@/lib/invoice-pdf";
import { sortedItems } from "@/lib/orders";
import { prepareOrderWhatsAppMessage, shareInvoiceOnWhatsApp } from "@/lib/whatsapp";

export function InvoicePreviewDialog({
  order,
  open,
  onClose,
}: {
  order: Order | null;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: settingsData } = useQuery({ ...businessSettingsQuery, enabled: open });
  const settings = settingsData ?? DEFAULT_BUSINESS_SETTINGS;
  const [busy, setBusy] = useState<"pdf" | "wa" | "regen" | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const regen = useMutation({
    mutationFn: async (o: Order) => ensureInvoiceNumber(o.id),
    onSuccess: async (inv) => {
      toast.success(`Invoice ${inv} ready`);
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not generate invoice number."),
  });

  if (!order) return null;

  const items = sortedItems(order.order_items);
  const invoiceNumber = order.invoice_number || fallbackInvoiceNumber(order.order_code, order.order_no);
  const financials = computeOrderFinancials({
    subtotal: Number(order.total_amount ?? 0),
    discountAmount: Number(order.discount_amount ?? 0),
    taxRate: Number(order.tax_rate ?? 0),
    amountPaid: Number(order.amount_paid ?? 0),
  });

  async function resolveOrderWithInvoice(): Promise<Order> {
    if (!order) throw new Error("No order selected");
    if (order.invoice_number) return order;
    try {
      const inv = await ensureInvoiceNumber(order.id);
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      return { ...order, invoice_number: inv, invoice_generated_at: new Date().toISOString() };
    } catch {
      return order;
    }
  }

  async function handleDownloadPdf() {
    if (!order) return;
    setBusy("pdf");
    setStatusNotice(null);
    try {
      const current = await resolveOrderWithInvoice();
      const { blob, filename, invoiceNumber: inv } = await generateInvoicePdf(current, settings);
      downloadBlob(blob, filename);
      setStatusNotice(`Invoice Downloaded (${filename}).`);
      toast.success(`Invoice ${inv} downloaded`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed to generate PDF invoice.";
      setStatusNotice(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  async function handleShareWhatsApp() {
    if (!order) return;
    setBusy("wa");
    setStatusNotice(null);
    try {
      const current = await resolveOrderWithInvoice();
      const outcome = await shareInvoiceOnWhatsApp(current, settings);
      if (outcome.kind === "shared_native") {
        setStatusNotice(`Ready to Share — device share sheet opened with ${outcome.filename}.`);
        toast.success("Ready to Share on WhatsApp");
      } else if (outcome.kind === "downloaded_and_opened") {
        setStatusNotice(
          `Invoice Downloaded (${outcome.filename}) & WhatsApp Opened. Please attach the downloaded PDF manually in the WhatsApp chat.`,
        );
        toast.success("Invoice Downloaded · WhatsApp Opened");
      } else {
        setStatusNotice("WhatsApp sharing was cancelled.");
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not prepare WhatsApp share.";
      setStatusNotice(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  async function handleCopyMessage() {
    if (!order) return;
    const { message } = prepareOrderWhatsAppMessage(
      { ...order, invoice_number: invoiceNumber },
      settings,
    );
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      toast.success("WhatsApp message copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy message.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-2xl">
            <FileText className="size-5 text-gold" />
            Invoice Preview · {invoiceNumber}
          </DialogTitle>
          <DialogDescription>
            Review before downloading, printing or sharing free via WhatsApp.
          </DialogDescription>
        </DialogHeader>

        {/* Action Bar */}
        <div className="no-print flex flex-wrap gap-2">
          <Button
            className="h-10 rounded-xl"
            disabled={busy !== null}
            onClick={() => void handleDownloadPdf()}
          >
            {busy === "pdf" ? <Loader2 className="animate-spin" /> : <Download />}
            Download PDF
          </Button>
          <Button
            className="h-10 rounded-xl bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            disabled={busy !== null}
            onClick={() => void handleShareWhatsApp()}
          >
            {busy === "wa" ? <Loader2 className="animate-spin" /> : <MessageCircle />}
            Share Invoice on WhatsApp
          </Button>
          <Button variant="outline" className="h-10 rounded-xl" onClick={() => void handleCopyMessage()}>
            {copied ? <Check className="text-emerald-600" /> : <Copy />}
            {copied ? "Copied" : "Copy Message"}
          </Button>
          <Button variant="outline" className="h-10 rounded-xl" onClick={() => window.print()}>
            <Printer /> Print
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-10 rounded-xl"
            disabled={regen.isPending || busy !== null}
            onClick={() => regen.mutate(order)}
          >
            {regen.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Regenerate #
          </Button>
        </div>

        {statusNotice && (
          <p
            role="status"
            className="no-print rounded-xl border border-gold/40 bg-gold-soft px-3.5 py-2.5 text-sm font-medium text-accent-foreground"
          >
            {statusNotice}
          </p>
        )}

        {/* Crisp Branded Invoice Sheet */}
        <div className="printable-invoice overflow-hidden rounded-2xl border bg-[#fffdf9] text-[#2b1e16] shadow-soft">
          {/* Header */}
          <div className="flex flex-col justify-between gap-4 border-b-4 border-[#b88c3e] bg-[#3e2a20] px-6 py-5 text-[#faf5ec] sm:flex-row sm:items-center">
            <div className="flex items-center gap-3.5">
              {settings.logo_url ? (
                <img
                  src={settings.logo_url}
                  alt={settings.business_name}
                  className="size-14 rounded-xl bg-white object-contain p-1"
                />
              ) : (
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#b88c3e] font-display text-lg font-bold text-[#2b1e16]">
                  ED
                </span>
              )}
              <div>
                <h3 className="font-display text-xl font-semibold tracking-[0.12em] uppercase">
                  {settings.business_name || "Exotic Delights"}
                </h3>
                {settings.address && <p className="mt-0.5 max-w-xs text-xs text-[#e5d8c5]">{settings.address}</p>}
                {(settings.mobile || settings.email) && (
                  <p className="text-xs text-[#e5d8c5]">
                    {[settings.mobile, settings.email].filter(Boolean).join(" · ")}
                  </p>
                )}
                {settings.tax_enabled && settings.gstin && (
                  <p className="text-xs font-medium text-[#ebd093]">
                    {settings.tax_label || "GSTIN"}: {settings.gstin}
                  </p>
                )}
              </div>
            </div>
            <div className="sm:text-right">
              <p className="font-display text-2xl font-semibold tracking-wider text-[#ebd093]">INVOICE</p>
              <p className="text-sm font-semibold">#{invoiceNumber}</p>
              <p className="text-xs text-[#e5d8c5]">
                Date: {formatDate(order.invoice_generated_at || order.order_date)}
              </p>
            </div>
          </div>

          <div className="space-y-5 p-6">
            {/* Bill To & Order Info */}
            <div className="grid gap-4 rounded-xl border border-[#e5dac8] bg-[#f8f3ea] p-4 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#7d695b]">Bill To</p>
                <p className="mt-1 font-semibold">{order.customer_name}</p>
                <p className="text-sm text-[#57453a]">{order.mobile}</p>
                {order.address && <p className="mt-0.5 text-xs text-[#57453a]">{order.address}</p>}
              </div>
              <div className="sm:text-right">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#7d695b]">Order Info</p>
                <p className="mt-1 text-sm">
                  Order ID: <span className="font-semibold">{order.order_code}</span>
                </p>
                <p className="text-sm">Order Date: {formatDate(order.order_date)}</p>
                <p className="text-sm">
                  Payment:{" "}
                  <span className="font-semibold">{PAYMENT_STATUS_META[financials.paymentStatus].label}</span>
                </p>
              </div>
            </div>

            {/* Line items */}
            <div className="overflow-x-auto rounded-xl border border-[#e5dac8]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#3e2a20] text-xs uppercase tracking-wider text-[#faf5ec]">
                  <tr>
                    <th className="w-10 px-3 py-2.5 text-center">#</th>
                    <th className="px-3 py-2.5">Product</th>
                    <th className="px-3 py-2.5 text-right">Qty</th>
                    <th className="px-3 py-2.5 text-right">Unit Price</th>
                    <th className="px-3 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ece2d2]">
                  {items.map((item, idx) => (
                    <tr key={item.id} className={idx % 2 === 1 ? "bg-[#fcf9f3]" : "bg-white"}>
                      <td className="px-3 py-2.5 text-center text-[#7d695b]">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-medium">{item.product_name}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatQty(Number(item.quantity))}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#57453a]">
                        {item.unit_price === null ? "—" : formatMoney(Number(item.unit_price))}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                        {item.unit_price === null
                          ? "—"
                          : formatMoney(Number(item.quantity) * Number(item.unit_price))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Payment Summary & Totals */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#e5dac8] bg-[#f8f3ea] p-4 text-sm">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#7d695b]">Payment Summary</p>
                <p>
                  Method:{" "}
                  <span className="font-semibold">
                    {order.payment_method ? PAYMENT_METHOD_LABEL[order.payment_method] : "Not specified"}
                  </span>
                </p>
                <p className="mt-0.5">
                  Status:{" "}
                  <span className="font-semibold">{PAYMENT_STATUS_META[financials.paymentStatus].label}</span>
                </p>
                <p className="mt-0.5">
                  Amount Paid: <span className="font-semibold tabular-nums">{formatMoney(financials.amountPaid)}</span>
                </p>
                <p className="mt-0.5">
                  Remaining Balance:{" "}
                  <span className="font-bold tabular-nums">{formatMoney(financials.balanceDue)}</span>
                </p>
              </div>
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#7d695b]">Subtotal</span>
                  <span className="tabular-nums">{formatMoney(financials.subtotal)}</span>
                </div>
                {financials.discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#7d695b]">Discount</span>
                    <span className="tabular-nums">- {formatMoney(financials.discountAmount)}</span>
                  </div>
                )}
                {financials.taxRate > 0 && financials.taxAmount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#7d695b]">
                      {settings.tax_label || "GST"} ({financials.taxRate}%)
                    </span>
                    <span className="tabular-nums">{formatMoney(financials.taxAmount)}</span>
                  </div>
                )}
                <div className="my-2 border-t-2 border-[#b88c3e]" />
                <div className="flex justify-between text-base font-bold">
                  <span>Grand Total</span>
                  <span className="tabular-nums">{formatMoney(financials.grandTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#7d695b]">Amount Paid</span>
                  <span className="tabular-nums">{formatMoney(financials.amountPaid)}</span>
                </div>
                <div className="flex justify-between text-base font-bold">
                  <span>Balance Due</span>
                  <span className="tabular-nums">{formatMoney(financials.balanceDue)}</span>
                </div>
              </div>
            </div>

            {order.notes && (
              <div className="rounded-xl border border-[#e5dac8] bg-white px-4 py-3 text-xs text-[#57453a]">
                <span className="font-bold uppercase tracking-wider text-[#7d695b]">Notes: </span>
                {order.notes}
              </div>
            )}

            <p className="border-t border-[#e5dac8] pt-4 text-center text-sm italic text-[#57453a]">
              {settings.thank_you_message || "Thank you for choosing Exotic Delights!"}
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
