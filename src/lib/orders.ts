import type { CsvCell } from "./csv";
import {
  DELIVERY_STATUS_META,
  PAYMENT_METHOD_SHORT,
  PAYMENT_STATUS_META,
  safeDeliveryStatus,
  safePaymentMethod,
  safePaymentStatus,
  type DeliveryStatus,
  type PaymentMethod,
  type PaymentStatus,
} from "./domain";

export interface DraftItem {
  key: string;
  product_id: string | null;
  product_name: string;
  quantity: string;
  unit_price: string;
}

export interface OrderDraft {
  customer_name: string;
  mobile: string;
  address: string;
  notes: string;
  items: DraftItem[];
}

export interface SavedItem {
  product_name: string;
  quantity: number;
  unit_price: number | null;
  position: number;
}

export interface SavedOrder {
  order_code: string | null;
  order_date: string;
  customer_name: string;
  mobile: string;
  address: string | null;
  notes: string | null;
  total_amount: number;
  grand_total?: number | null;
  discount_amount?: number | null;
  tax_amount?: number | null;
  delivery_status?: DeliveryStatus | null;
  payment_status?: PaymentStatus | null;
  payment_method?: PaymentMethod | null;
  amount_paid?: number | null;
  balance_due?: number | null;
  invoice_number?: string | null;
  order_items: SavedItem[];
}

export function normaliseMobile(value: string): string {
  return value.replace(/[\s\-()]/g, "");
}

export function isValidMobile(value: string): boolean {
  return /^\+?\d{10,13}$/.test(normaliseMobile(value));
}

function num(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

export function lineTotal(item: Pick<DraftItem, "quantity" | "unit_price">): number {
  const q = num(item.quantity);
  const p = item.unit_price.trim() === "" ? 0 : num(item.unit_price);
  return Number.isNaN(q) || Number.isNaN(p) ? 0 : q * p;
}

export function draftTotal(items: DraftItem[]): number {
  return items.reduce((sum, item) => sum + lineTotal(item), 0);
}

/** Rows the owner left completely blank are ignored rather than reported. */
export function filledItems(items: DraftItem[]): DraftItem[] {
  return items.filter((i) => i.product_name.trim() !== "");
}

/** Returns the first problem that stops an order being saved, or null when it is ready. */
export function validateOrder(draft: OrderDraft): string | null {
  if (draft.customer_name.trim() === "") return "Enter the customer's name.";
  if (normaliseMobile(draft.mobile) === "") return "Enter the customer's mobile number.";
  if (!isValidMobile(draft.mobile)) return "Enter a valid mobile number (10 digits).";
  const items = filledItems(draft.items);
  if (items.length === 0) return "Add at least one product.";
  for (const item of items) {
    const q = num(item.quantity);
    if (Number.isNaN(q) || q <= 0) return `Enter a quantity for ${item.product_name.trim()}.`;
    if (item.unit_price.trim() !== "") {
      const p = num(item.unit_price);
      if (Number.isNaN(p) || p < 0) return `Enter a valid price for ${item.product_name.trim()}.`;
    }
  }
  return null;
}

export function sortedItems<T extends { position: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.position - b.position);
}

export function productsSummary(items: SavedItem[]): string {
  return sortedItems(items)
    .map((i) => `${Number(i.quantity)} × ${i.product_name}`)
    .join(", ");
}

export const ORDER_CSV_HEADER: CsvCell[] = [
  "Order ID",
  "Order Date",
  "Customer Name",
  "Mobile Number",
  "Address",
  "Product",
  "Quantity",
  "Price",
  "Line Total",
  "Order Total",
  "Notes",
  "Delivery Status",
  "Payment Status",
  "Payment Method",
  "Amount Paid",
  "Balance Due",
  "Invoice Number",
];

/** One spreadsheet row per product, so nothing is squeezed into a single cell. */
export function ordersToCsvRows(orders: SavedOrder[]): CsvCell[][] {
  const rows: CsvCell[][] = [ORDER_CSV_HEADER];
  for (const o of orders) {
    const date = new Date(o.order_date).toLocaleString("en-IN", { hour12: true });
    const grand = Number(o.grand_total ?? o.total_amount ?? 0);
    const paid = Number(o.amount_paid ?? 0);
    const balance = Number(o.balance_due ?? Math.max(grand - paid, 0));
    const deliveryLabel = DELIVERY_STATUS_META[safeDeliveryStatus(o.delivery_status)].label;
    const paymentLabel = PAYMENT_STATUS_META[safePaymentStatus(o.payment_status)].label;
    const method = safePaymentMethod(o.payment_method);
    const methodLabel = method ? PAYMENT_METHOD_SHORT[method] : "";

    for (const item of sortedItems(o.order_items)) {
      rows.push([
        o.order_code,
        date,
        o.customer_name,
        o.mobile,
        o.address,
        item.product_name,
        Number(item.quantity),
        item.unit_price,
        item.unit_price === null ? null : Number(item.quantity) * Number(item.unit_price),
        grand,
        o.notes,
        deliveryLabel,
        paymentLabel,
        methodLabel,
        paid,
        balance,
        o.invoice_number ?? "",
      ]);
    }
  }
  return rows;
}
