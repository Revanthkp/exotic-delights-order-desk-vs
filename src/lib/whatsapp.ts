import { downloadBlob } from "./download";
import {
  buildWhatsAppChatUrl,
  buildWhatsAppInvoiceMessage,
  computeOrderFinancials,
  fallbackInvoiceNumber,
  isValidWhatsAppPhone,
  type BusinessSettings,
} from "./domain";
import { generateInvoicePdf } from "./invoice-pdf";
import type { Order } from "./data";

export type WhatsAppShareOutcome =
  | { kind: "shared_native"; invoiceNumber: string; filename: string; message: string }
  | { kind: "downloaded_and_opened"; invoiceNumber: string; filename: string; message: string }
  | { kind: "cancelled" };

export function prepareOrderWhatsAppMessage(order: Order, settings: BusinessSettings): { message: string; invoiceNumber: string; url: string } {
  const invoiceNumber = order.invoice_number || fallbackInvoiceNumber(order.order_code, order.order_no);
  const financials = computeOrderFinancials({
    subtotal: Number(order.total_amount ?? 0),
    discountAmount: Number(order.discount_amount ?? 0),
    taxRate: Number(order.tax_rate ?? 0),
    amountPaid: Number(order.amount_paid ?? 0),
  });
  const message = buildWhatsAppInvoiceMessage({
    customerName: order.customer_name,
    orderCode: order.order_code ?? "Order",
    invoiceNumber,
    totalAmount: financials.grandTotal,
    amountPaid: financials.amountPaid,
    balanceDue: financials.balanceDue,
    paymentStatus: financials.paymentStatus,
    businessName: settings.business_name,
  });
  return { message, invoiceNumber, url: buildWhatsAppChatUrl(order.mobile, message) };
}

/**
 * 100% Free WhatsApp sharing:
 * - On devices supporting native PDF file sharing (most mobile browsers), opens the native share sheet with the actual PDF + message.
 * - Otherwise, downloads the PDF and opens free WhatsApp Click-to-Chat (wa.me) with the prepared message so the owner can attach the file manually.
 * - Never claims the invoice was automatically sent!
 */
export async function shareInvoiceOnWhatsApp(
  order: Order,
  settings: BusinessSettings,
): Promise<WhatsAppShareOutcome> {
  if (!isValidWhatsAppPhone(order.mobile)) {
    throw new Error("The saved customer mobile number is missing or invalid.");
  }

  const { file, blob, filename, invoiceNumber } = await generateInvoicePdf(order, settings);
  const { message, url } = prepareOrderWhatsAppMessage({ ...order, invoice_number: invoiceNumber }, settings);

  const nav = typeof navigator !== "undefined" ? navigator : null;
  if (nav && typeof nav.share === "function" && typeof nav.canShare === "function") {
    try {
      if (nav.canShare({ files: [file] })) {
        await nav.share({
          title: `Invoice ${invoiceNumber} - ${settings.business_name}`,
          text: message,
          files: [file],
        });
        return { kind: "shared_native", invoiceNumber, filename, message };
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return { kind: "cancelled" };
      }
      // Fall back to download + wa.me click-to-chat
    }
  }

  downloadBlob(blob, filename);
  window.open(url, "_blank", "noopener,noreferrer");
  return { kind: "downloaded_and_opened", invoiceNumber, filename, message };
}
