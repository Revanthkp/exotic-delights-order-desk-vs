// Pure domain definitions, financial math, status labels and WhatsApp helpers.
// Zero database or browser side-effect imports so everything here is unit-testable.

export const DELIVERY_STATUSES = [
  "order_received",
  "packing",
  "ready_for_dispatch",
  "out_for_delivery",
  "delivered",
  "cancelled",
] as const;

export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const DELIVERY_STATUS_META: Record<
  DeliveryStatus,
  { label: string; short: string; step: number; badgeClass: string }
> = {
  order_received: {
    label: "Order Received",
    short: "Received",
    step: 0,
    badgeClass: "bg-secondary text-secondary-foreground border-border",
  },
  packing: {
    label: "Packing",
    short: "Packing",
    step: 1,
    badgeClass: "bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/60",
  },
  ready_for_dispatch: {
    label: "Ready for Dispatch",
    short: "Ready",
    step: 2,
    badgeClass: "bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800/60",
  },
  out_for_delivery: {
    label: "Out for Delivery",
    short: "Out for Delivery",
    step: 3,
    badgeClass: "bg-indigo-100 text-indigo-900 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800/60",
  },
  delivered: {
    label: "Delivered",
    short: "Delivered",
    step: 4,
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/60",
  },
  cancelled: {
    label: "Cancelled",
    short: "Cancelled",
    step: -1,
    badgeClass: "bg-destructive/12 text-destructive border-destructive/30",
  },
};

export const PAYMENT_METHODS = [
  "cash",
  "upi",
  "card",
  "cod",
  "bank_transfer",
  "other",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  cod: "COD (Cash on Delivery)",
  bank_transfer: "Bank Transfer",
  other: "Other",
};

export const PAYMENT_METHOD_SHORT: Record<PaymentMethod, string> = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  cod: "COD",
  bank_transfer: "Bank",
  other: "Other",
};

export const PAYMENT_STATUSES = ["paid", "unpaid", "partially_paid"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; badgeClass: string }
> = {
  paid: {
    label: "Paid",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/60",
  },
  partially_paid: {
    label: "Partially Paid",
    badgeClass: "bg-gold-soft text-accent-foreground border-gold/40",
  },
  unpaid: {
    label: "Unpaid",
    badgeClass: "bg-rose-100 text-rose-900 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800/60",
  },
};

export interface BusinessSettings {
  id: number;
  business_name: string;
  logo_url: string | null;
  address: string | null;
  mobile: string | null;
  email: string | null;
  invoice_prefix: string;
  invoice_padding: number;
  currency: string;
  tax_enabled: boolean;
  tax_label: string;
  tax_rate: number;
  gstin: string | null;
  thank_you_message: string;
  updated_at?: string;
}

export const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  id: 1,
  business_name: "Exotic Delights",
  logo_url: null,
  address: null,
  mobile: null,
  email: null,
  invoice_prefix: "ED-INV-",
  invoice_padding: 5,
  currency: "INR",
  tax_enabled: false,
  tax_label: "GST",
  tax_rate: 0,
  gstin: null,
  thank_you_message: "Thank you for choosing Exotic Delights! We appreciate your business.",
};

export function roundMoney(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export interface OrderFinancialInput {
  subtotal: number;
  discountAmount?: number | null;
  taxRate?: number | null;
  amountPaid?: number | null;
}

export interface OrderFinancials {
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  paymentStatus: PaymentStatus;
}

/** Single source of truth for invoice, payment, dashboard and order totals. */
export function computeOrderFinancials(input: OrderFinancialInput): OrderFinancials {
  const subtotal = Math.max(0, roundMoney(input.subtotal));
  const discountAmount = Math.min(subtotal, Math.max(0, roundMoney(input.discountAmount ?? 0)));
  const taxableAmount = Math.max(0, roundMoney(subtotal - discountAmount));
  const taxRate = Math.min(100, Math.max(0, roundMoney(input.taxRate ?? 0)));
  const taxAmount = taxRate > 0 ? roundMoney((taxableAmount * taxRate) / 100) : 0;
  const grandTotal = roundMoney(taxableAmount + taxAmount);
  const amountPaid = Math.max(0, roundMoney(input.amountPaid ?? 0));
  const balanceDue = Math.max(0, roundMoney(grandTotal - amountPaid));
  const paymentStatus = derivePaymentStatus(grandTotal, amountPaid);

  return {
    subtotal,
    discountAmount,
    taxableAmount,
    taxRate,
    taxAmount,
    grandTotal,
    amountPaid,
    balanceDue,
    paymentStatus,
  };
}

/** Never marks an order Paid unless money received covers the grand total. */
export function derivePaymentStatus(grandTotal: number, amountPaid: number): PaymentStatus {
  const paid = roundMoney(Math.max(0, amountPaid));
  const total = roundMoney(Math.max(0, grandTotal));
  if (paid <= 0) return "unpaid";
  if (total === 0 || paid >= total) return "paid";
  return "partially_paid";
}

export function formatInvoiceNumber(prefix: string, seq: number, padding = 5): string {
  const safePad = Math.min(8, Math.max(3, Math.floor(padding)));
  return `${prefix}${String(Math.max(1, Math.floor(seq))).padStart(safePad, "0")}`;
}

export function fallbackInvoiceNumber(orderCode: string | null, orderNo?: number | null): string {
  if (orderCode && orderCode.trim() !== "") return orderCode.replace(/^ED-/, "ED-INV-");
  if (typeof orderNo === "number" && orderNo > 0) return formatInvoiceNumber("ED-INV-", orderNo, 5);
  return "ED-INV-PENDING";
}

/** Formats mobile number into digits suitable for wa.me (defaults 10-digit Indian numbers to 91). */
export function toWhatsAppPhone(mobile: string): string {
  const digits = mobile.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

export function isValidWhatsAppPhone(mobile: string): boolean {
  return /^\d{8,15}$/.test(toWhatsAppPhone(mobile));
}

export interface WhatsAppMessageData {
  customerName: string;
  orderCode: string;
  invoiceNumber: string;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  paymentStatus: PaymentStatus;
  businessName?: string;
}

function plainInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(roundMoney(amount));
}

export function buildWhatsAppInvoiceMessage(data: WhatsAppMessageData): string {
  const statusLabel = PAYMENT_STATUS_META[data.paymentStatus].label;
  const brand = data.businessName?.trim() || "Exotic Delights";
  return [
    `Hello ${data.customerName},`,
    "",
    `Thank you for choosing ${brand}!`,
    "",
    "Please find your order invoice.",
    "",
    `Order ID: ${data.orderCode}`,
    `Invoice Number: ${data.invoiceNumber}`,
    `Total Amount: ₹${plainInr(data.totalAmount)}`,
    `Amount Paid: ₹${plainInr(data.amountPaid)}`,
    `Remaining Balance: ₹${plainInr(data.balanceDue)}`,
    `Payment Status: ${statusLabel}`,
    "",
    "Thank you for your business!",
    "",
    `Team ${brand}.`,
  ].join("\n");
}

export function buildWhatsAppChatUrl(mobile: string, message: string): string {
  const phone = toWhatsAppPhone(mobile);
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function isValidImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith("data:image/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isPendingDelivery(status: DeliveryStatus): boolean {
  return status !== "delivered" && status !== "cancelled";
}

export function safeDeliveryStatus(value: string | null | undefined): DeliveryStatus {
  if (value && (DELIVERY_STATUSES as readonly string[]).includes(value)) return value as DeliveryStatus;
  return "order_received";
}

export function safePaymentStatus(value: string | null | undefined): PaymentStatus {
  if (value && (PAYMENT_STATUSES as readonly string[]).includes(value)) return value as PaymentStatus;
  return "unpaid";
}

export function safePaymentMethod(value: string | null | undefined): PaymentMethod | null {
  if (value && (PAYMENT_METHODS as readonly string[]).includes(value)) return value as PaymentMethod;
  return null;
}

export const ACTIVITY_EVENT_LABEL: Record<string, string> = {
  order_created: "Order Created",
  order_edited: "Order Edited",
  delivery_status_changed: "Delivery Updated",
  payment_recorded: "Payment Recorded",
  payment_deleted: "Payment Removed",
  invoice_generated: "Invoice Generated",
};
