import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import {
  computeOrderFinancials,
  DEFAULT_BUSINESS_SETTINGS,
  safeDeliveryStatus,
  safePaymentMethod,
  safePaymentStatus,
  type BusinessSettings,
  type DeliveryStatus,
  type PaymentMethod,
  type PaymentStatus,
} from "./domain";
import { dayStart, startOfMonth, startOfToday } from "./format";
import type { ImportedProduct } from "./product-import";

// Typed loose handle for new columns/tables added by docs/supabase-upgrade-migration.sql
// so we never have to edit the auto-generated src/integrations/supabase/types.ts file.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export interface Product {
  id: string;
  name: string;
  category: string | null;
  price: number | null;
  image_url: string | null;
  is_available: boolean;
  created_at: string;
  updated_at?: string;
}

export interface OrderItem {
  id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number | null;
  position: number;
}

export interface Order {
  id: string;
  order_no: number;
  order_code: string | null;
  customer_id: string;
  customer_name: string;
  mobile: string;
  address: string | null;
  notes: string | null;
  total_amount: number;
  order_date: string;
  created_at: string;
  updated_at: string;
  delivery_status: DeliveryStatus;
  delivery_status_updated_at: string;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  grand_total: number;
  payment_method: PaymentMethod | null;
  payment_status: PaymentStatus;
  amount_paid: number;
  balance_due: number;
  payment_notes: string | null;
  invoice_number: string | null;
  invoice_generated_at: string | null;
  order_items: OrderItem[];
}

export interface OrderPayment {
  id: string;
  order_id: string;
  amount: number;
  method: PaymentMethod;
  payment_date: string;
  notes: string | null;
  created_at: string;
}

export interface OrderPaymentWithOrder extends OrderPayment {
  order_code?: string | null;
  customer_name?: string | null;
  mobile?: string | null;
}

export interface OrderActivityLog {
  id: string;
  order_id: string;
  event_type: string;
  description: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface CustomerSummary {
  id: string;
  name: string;
  mobile: string;
  address: string | null;
  created_at: string;
  order_count: number;
  last_order_at: string | null;
  total_spent: number;
  outstanding_balance: number;
}

const ORDER_SELECT =
  "*, order_items(id, product_id, product_name, quantity, unit_price, position)" as const;
const PAGE = 1000;
export const ORDERS_PER_PAGE = 25;
export const CUSTOMERS_PER_PAGE = 30;

function fail(error: { message: string } | null | undefined): void {
  if (error) throw new Error(error.message);
}

/** True when Postgres reports a missing column/table/function (pre-upgrade migration state). */
function isSchemaMissingError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42703" || // undefined_column
    code === "42P01" || // undefined_table
    code === "42883" || // undefined_function
    code === "PGRST204" ||
    code === "PGRST205" ||
    code === "PGRST202" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function")
  );
}

/** Characters that would break a search filter are dropped. */
function searchTerm(q: string): string {
  return q.replace(/[,()%*\\"']/g, " ").trim();
}

function normaliseProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row["id"] ?? ""),
    name: String(row["name"] ?? ""),
    category: row["category"] === null || row["category"] === undefined ? null : String(row["category"]),
    price: row["price"] === null || row["price"] === undefined ? null : Number(row["price"]),
    image_url: row["image_url"] === null || row["image_url"] === undefined ? null : String(row["image_url"]),
    is_available: row["is_available"] === undefined || row["is_available"] === null ? true : Boolean(row["is_available"]),
    created_at: String(row["created_at"] ?? ""),
    ...(row["updated_at"] ? { updated_at: String(row["updated_at"]) } : {}),
  };
}

function normaliseOrder(row: Record<string, unknown>): Order {
  const subtotal = Number(row["total_amount"] ?? 0);
  const discount = Number(row["discount_amount"] ?? 0);
  const taxRate = Number(row["tax_rate"] ?? 0);
  const paid = Number(row["amount_paid"] ?? 0);
  const fin = computeOrderFinancials({ subtotal, discountAmount: discount, taxRate, amountPaid: paid });
  const hasNewTotals = row["grand_total"] !== undefined && row["grand_total"] !== null;
  const grandTotal = hasNewTotals ? Number(row["grand_total"]) : fin.grandTotal;
  const balanceDue =
    row["balance_due"] !== undefined && row["balance_due"] !== null
      ? Number(row["balance_due"])
      : Math.max(grandTotal - paid, 0);

  const itemsRaw = Array.isArray(row["order_items"]) ? row["order_items"] : [];
  const items: OrderItem[] = itemsRaw.map((it) => {
    const o = it as Record<string, unknown>;
    return {
      id: String(o["id"] ?? ""),
      product_id: o["product_id"] === null || o["product_id"] === undefined ? null : String(o["product_id"]),
      product_name: String(o["product_name"] ?? ""),
      quantity: Number(o["quantity"] ?? 0),
      unit_price: o["unit_price"] === null || o["unit_price"] === undefined ? null : Number(o["unit_price"]),
      position: Number(o["position"] ?? 0),
    };
  });

  return {
    id: String(row["id"] ?? ""),
    order_no: Number(row["order_no"] ?? 0),
    order_code: row["order_code"] === null || row["order_code"] === undefined ? null : String(row["order_code"]),
    customer_id: String(row["customer_id"] ?? ""),
    customer_name: String(row["customer_name"] ?? ""),
    mobile: String(row["mobile"] ?? ""),
    address: row["address"] === null || row["address"] === undefined ? null : String(row["address"]),
    notes: row["notes"] === null || row["notes"] === undefined ? null : String(row["notes"]),
    total_amount: subtotal,
    order_date: String(row["order_date"] ?? ""),
    created_at: String(row["created_at"] ?? ""),
    updated_at: String(row["updated_at"] ?? row["created_at"] ?? ""),
    delivery_status: safeDeliveryStatus(row["delivery_status"] as string | null | undefined),
    delivery_status_updated_at: String(row["delivery_status_updated_at"] ?? row["order_date"] ?? ""),
    discount_amount: discount,
    tax_rate: taxRate,
    tax_amount: row["tax_amount"] !== undefined && row["tax_amount"] !== null ? Number(row["tax_amount"]) : fin.taxAmount,
    grand_total: grandTotal,
    payment_method: safePaymentMethod(row["payment_method"] as string | null | undefined),
    payment_status:
      row["payment_status"] !== undefined && row["payment_status"] !== null
        ? safePaymentStatus(row["payment_status"] as string)
        : fin.paymentStatus,
    amount_paid: paid,
    balance_due: balanceDue,
    payment_notes: row["payment_notes"] === null || row["payment_notes"] === undefined ? null : String(row["payment_notes"]),
    invoice_number: row["invoice_number"] === null || row["invoice_number"] === undefined ? null : String(row["invoice_number"]),
    invoice_generated_at:
      row["invoice_generated_at"] === null || row["invoice_generated_at"] === undefined
        ? null
        : String(row["invoice_generated_at"]),
    order_items: items,
  };
}

function toSummary(row: Record<string, unknown>): CustomerSummary {
  const spent = Number(row["total_spent"] ?? 0);
  return {
    id: String(row["id"] ?? ""),
    name: String(row["name"] ?? ""),
    mobile: String(row["mobile"] ?? ""),
    address: row["address"] === null || row["address"] === undefined ? null : String(row["address"]),
    created_at: String(row["created_at"] ?? ""),
    order_count: Number(row["order_count"] ?? 0),
    last_order_at: row["last_order_at"] === null || row["last_order_at"] === undefined ? null : String(row["last_order_at"]),
    total_spent: spent,
    outstanding_balance: Number(row["outstanding_balance"] ?? 0),
  };
}

// ---- Schema upgrade detection ----------------------------------------

export async function checkSchemaUpgraded(): Promise<boolean> {
  const { error } = await db.from("business_settings").select("id").limit(1);
  if (error) {
    if (isSchemaMissingError(error)) return false;
    return true;
  }
  return true;
}

export const schemaStatusQuery = queryOptions({
  queryKey: ["schema-status"],
  queryFn: checkSchemaUpgraded,
  staleTime: 5 * 60_000,
});

function requireUpgradeMessage(): Error {
  return new Error(
    "Database upgrade required: Please run docs/supabase-upgrade-migration.sql once in your Supabase SQL Editor to enable this feature permanently.",
  );
}

// ---- Business Settings ------------------------------------------------

export async function fetchBusinessSettings(): Promise<BusinessSettings> {
  const { data, error } = await db.from("business_settings").select("*").eq("id", 1).maybeSingle();
  if (error) {
    if (isSchemaMissingError(error)) return DEFAULT_BUSINESS_SETTINGS;
    fail(error);
  }
  if (!data) return DEFAULT_BUSINESS_SETTINGS;
  return {
    id: 1,
    business_name: String(data.business_name ?? "Exotic Delights"),
    logo_url: data.logo_url ?? null,
    address: data.address ?? null,
    mobile: data.mobile ?? null,
    email: data.email ?? null,
    invoice_prefix: String(data.invoice_prefix ?? "ED-INV-"),
    invoice_padding: Number(data.invoice_padding ?? 5),
    currency: String(data.currency ?? "INR"),
    tax_enabled: Boolean(data.tax_enabled),
    tax_label: String(data.tax_label ?? "GST"),
    tax_rate: Number(data.tax_rate ?? 0),
    gstin: data.gstin ?? null,
    thank_you_message: String(data.thank_you_message ?? DEFAULT_BUSINESS_SETTINGS.thank_you_message),
    ...(data.updated_at ? { updated_at: String(data.updated_at) } : {}),
  };
}

export const businessSettingsQuery = queryOptions({
  queryKey: ["business-settings"],
  queryFn: fetchBusinessSettings,
  staleTime: 60_000,
});

export async function saveBusinessSettings(input: Omit<BusinessSettings, "id" | "updated_at">): Promise<BusinessSettings> {
  const payload = {
    id: 1,
    business_name: input.business_name.trim() || "Exotic Delights",
    logo_url: input.logo_url?.trim() || null,
    address: input.address?.trim() || null,
    mobile: input.mobile?.trim() || null,
    email: input.email?.trim() || null,
    invoice_prefix: input.invoice_prefix.trim() || "ED-INV-",
    invoice_padding: Math.min(8, Math.max(3, Math.floor(input.invoice_padding || 5))),
    currency: input.currency.trim() || "INR",
    tax_enabled: Boolean(input.tax_enabled),
    tax_label: input.tax_label.trim() || "GST",
    tax_rate: Math.min(100, Math.max(0, Number(input.tax_rate) || 0)),
    gstin: input.gstin?.trim() || null,
    thank_you_message: input.thank_you_message.trim() || DEFAULT_BUSINESS_SETTINGS.thank_you_message,
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from("business_settings").upsert(payload, { onConflict: "id" });
  if (error) {
    if (isSchemaMissingError(error)) throw requireUpgradeMessage();
    fail(error);
  }
  return fetchBusinessSettings();
}

// ---- Products ---------------------------------------------------------

export async function fetchProducts(): Promise<Product[]> {
  const all: Product[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("products")
      .select("*")
      .order("name")
      .order("id")
      .range(from, from + PAGE - 1);
    fail(error);
    all.push(...((data ?? []) as Record<string, unknown>[]).map(normaliseProduct));
    if (!data || data.length < PAGE) break;
  }
  return all;
}

export const productsQuery = queryOptions({
  queryKey: ["products"],
  queryFn: fetchProducts,
  staleTime: 60_000,
});

export interface ProductInput {
  name: string;
  category: string | null;
  price: number | null;
  image_url?: string | null;
  is_available?: boolean;
}

function productError(error: { message: string; code?: string } | null): void {
  if (!error) return;
  if (error.code === "23505") throw new Error("A product with this name already exists.");
  throw new Error(error.message);
}

export async function createProduct(input: ProductInput) {
  const { error } = await db.from("products").insert(input);
  if (error && isSchemaMissingError(error)) {
    const { error: fallbackErr } = await supabase
      .from("products")
      .insert({ name: input.name, category: input.category, price: input.price });
    productError(fallbackErr);
    return;
  }
  productError(error);
}

export async function updateProduct(id: string, input: ProductInput) {
  const { error } = await db
    .from("products")
    .update({ ...input, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error && isSchemaMissingError(error)) {
    const { error: fallbackErr } = await supabase
      .from("products")
      .update({ name: input.name, category: input.category, price: input.price })
      .eq("id", id);
    productError(fallbackErr);
    return;
  }
  productError(error);
}

export async function toggleProductAvailability(id: string, is_available: boolean) {
  const { error } = await db
    .from("products")
    .update({ is_available, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) {
    if (isSchemaMissingError(error)) throw requireUpgradeMessage();
    fail(error);
  }
}

export async function deleteProduct(id: string) {
  const { error } = await supabase.from("products").delete().eq("id", id);
  fail(error);
}

/** Adds new products and updates existing ones without duplicating names. */
export async function importProducts(items: ImportedProduct[]) {
  const existing = await fetchProducts();
  const byName = new Map(existing.map((p) => [p.name.trim().toLowerCase(), p]));
  const toInsert: ImportedProduct[] = [];
  let updated = 0;

  for (const item of items) {
    const match = byName.get(item.name.toLowerCase());
    if (!match) {
      toInsert.push(item);
      continue;
    }
    const category = item.category ?? match.category;
    const price = item.price ?? match.price;
    const image_url = item.image_url ?? match.image_url;
    const is_available = item.is_available ?? match.is_available;
    const changed =
      category !== match.category ||
      Number(price ?? -1) !== Number(match.price ?? -1) ||
      image_url !== match.image_url ||
      is_available !== match.is_available;
    if (changed) {
      await updateProduct(match.id, { name: match.name, category, price, image_url, is_available });
      updated++;
    }
  }
  for (let i = 0; i < toInsert.length; i += 500) {
    const chunk = toInsert.slice(i, i + 500);
    const { error } = await db.from("products").insert(chunk);
    if (error && isSchemaMissingError(error)) {
      const { error: fb } = await supabase
        .from("products")
        .insert(chunk.map((c) => ({ name: c.name, category: c.category, price: c.price })));
      productError(fb);
    } else {
      productError(error);
    }
  }
  return { added: toInsert.length, updated };
}

// ---- Orders -----------------------------------------------------------

export interface OrderFilters {
  q: string;
  from: string;
  to: string;
  sort: "newest" | "oldest";
  delivery?: DeliveryStatus | "pending_delivery" | "";
  payment?: PaymentStatus | "pending_payment" | "";
  method?: PaymentMethod | "";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyOrderFilters(query: any, filters: OrderFilters, includeNewColumns = true) {
  let q = query;
  const term = searchTerm(filters.q);
  if (term) {
    q = q.or(
      `customer_name.ilike.%${term}%,mobile.ilike.%${term}%,order_code.ilike.%${term}%`,
    );
  }
  if (filters.from) q = q.gte("order_date", dayStart(filters.from).toISOString());
  if (filters.to) q = q.lt("order_date", dayStart(filters.to, 1).toISOString());
  if (includeNewColumns) {
    if (filters.delivery === "pending_delivery") {
      q = q.in("delivery_status", ["order_received", "packing", "ready_for_dispatch", "out_for_delivery"]);
    } else if (filters.delivery) {
      q = q.eq("delivery_status", filters.delivery);
    }
    if (filters.payment === "pending_payment") {
      q = q.in("payment_status", ["unpaid", "partially_paid"]).neq("delivery_status", "cancelled");
    } else if (filters.payment) {
      q = q.eq("payment_status", filters.payment);
    }
    if (filters.method) {
      q = q.eq("payment_method", filters.method);
    }
  }
  return q;
}

export async function fetchOrdersPage(filters: OrderFilters, page: number) {
  const from = (page - 1) * ORDERS_PER_PAGE;
  const ascending = filters.sort === "oldest";
  const base = db.from("orders").select(ORDER_SELECT, { count: "exact" });
  let res = await applyOrderFilters(base, filters, true)
    .order("order_date", { ascending })
    .order("id", { ascending })
    .range(from, from + ORDERS_PER_PAGE - 1);

  if (res.error && isSchemaMissingError(res.error)) {
    const fbBase = db.from("orders").select(ORDER_SELECT, { count: "exact" });
    res = await applyOrderFilters(fbBase, filters, false)
      .order("order_date", { ascending })
      .order("id", { ascending })
      .range(from, from + ORDERS_PER_PAGE - 1);
  }
  fail(res.error);
  return {
    orders: ((res.data ?? []) as Record<string, unknown>[]).map(normaliseOrder),
    total: (res.count ?? 0) as number,
  };
}

export function ordersPageQuery(filters: OrderFilters, page: number) {
  return queryOptions({
    queryKey: ["orders", "list", filters, page],
    queryFn: () => fetchOrdersPage(filters, page),
  });
}

/** Every order matching the filters, for exports, reports, payments & backups. */
export async function fetchAllOrders(filters?: OrderFilters): Promise<Order[]> {
  const all: Order[] = [];
  const ascending = filters?.sort === "oldest";
  let includeNew = true;
  for (let from = 0; ; from += PAGE) {
    const base = db.from("orders").select(ORDER_SELECT);
    let res = await (filters ? applyOrderFilters(base, filters, includeNew) : base)
      .order("order_date", { ascending })
      .order("id", { ascending })
      .range(from, from + PAGE - 1);
    if (res.error && isSchemaMissingError(res.error) && includeNew) {
      includeNew = false;
      const fbBase = db.from("orders").select(ORDER_SELECT);
      res = await (filters ? applyOrderFilters(fbBase, filters, false) : fbBase)
        .order("order_date", { ascending })
        .order("id", { ascending })
        .range(from, from + PAGE - 1);
    }
    fail(res.error);
    const rows = (res.data ?? []) as Record<string, unknown>[];
    all.push(...rows.map(normaliseOrder));
    if (rows.length < PAGE) break;
  }
  return all;
}

export const allOrdersQuery = queryOptions({
  queryKey: ["orders", "all"],
  queryFn: () => fetchAllOrders(),
  staleTime: 30_000,
});

export async function fetchOrder(id: string): Promise<Order | null> {
  const { data, error } = await db.from("orders").select(ORDER_SELECT).eq("id", id).maybeSingle();
  fail(error);
  return data ? normaliseOrder(data as Record<string, unknown>) : null;
}

export function orderQuery(id: string) {
  return queryOptions({ queryKey: ["orders", "detail", id], queryFn: () => fetchOrder(id) });
}

export interface SaveOrderInput {
  orderId: string | null;
  customer_name: string;
  mobile: string;
  address: string;
  notes: string;
  items: { product_id: string | null; product_name: string; quantity: number; unit_price: number | null }[];
  discount_amount?: number;
  tax_rate?: number;
  payment_method?: PaymentMethod | null;
  initial_payment_amount?: number;
  initial_payment_notes?: string;
}

export async function saveOrder(input: SaveOrderInput): Promise<Order> {
  const { data, error } = await supabase.rpc("save_order", {
    // New orders pass no id; the generated type does not model the null.
    p_order_id: input.orderId as string,
    p_customer_name: input.customer_name,
    p_mobile: input.mobile,
    p_address: input.address,
    p_notes: input.notes,
    p_items: input.items,
  });
  fail(error);
  const orderId = data as string;

  // Apply optional pricing (discount/tax) and payment setup if the upgraded schema exists
  const wantsExtras =
    input.discount_amount !== undefined ||
    input.tax_rate !== undefined ||
    (input.payment_method !== undefined && input.payment_method !== null) ||
    (input.initial_payment_amount !== undefined && input.initial_payment_amount > 0);

  if (wantsExtras) {
    const subtotal = input.items.reduce(
      (sum, it) => sum + Number(it.quantity) * (it.unit_price ?? 0),
      0,
    );
    const fin = computeOrderFinancials({
      subtotal,
      discountAmount: input.discount_amount ?? 0,
      taxRate: input.tax_rate ?? 0,
      amountPaid: 0,
    });

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (input.discount_amount !== undefined) patch["discount_amount"] = fin.discountAmount;
    if (input.tax_rate !== undefined) {
      patch["tax_rate"] = fin.taxRate;
      patch["tax_amount"] = fin.taxAmount;
      patch["grand_total"] = fin.grandTotal;
    }
    if (input.payment_method !== undefined && input.payment_method !== null) {
      patch["payment_method"] = input.payment_method;
    }

    const { error: patchErr } = await db.from("orders").update(patch).eq("id", orderId);
    if (!patchErr) {
      // Recalculate balance_due / status cleanly
      await db.rpc("recalculate_order_payment", { p_order_id: orderId });
      // Record optional initial advance payment (only if > 0, never auto-marks COD paid unless owner entered an amount received!)
      if (!input.orderId && input.initial_payment_amount && input.initial_payment_amount > 0) {
        const method: PaymentMethod = input.payment_method ?? "cash";
        await db.rpc("record_order_payment", {
          p_order_id: orderId,
          p_amount: input.initial_payment_amount,
          p_method: method,
          p_payment_date: new Date().toISOString(),
          p_notes: input.initial_payment_notes?.trim() || "Advance payment recorded at order creation",
        });
      }
    } else if (!isSchemaMissingError(patchErr)) {
      fail(patchErr);
    }
  }

  const saved = await fetchOrder(orderId);
  if (!saved) throw new Error("The order was saved but could not be read back. Please check All Orders.");
  return saved;
}

export async function updateOrderPricing(
  orderId: string,
  input: { discount_amount: number; tax_rate: number; payment_method: PaymentMethod | null; payment_notes: string | null },
) {
  const order = await fetchOrder(orderId);
  if (!order) throw new Error("Order not found");
  const fin = computeOrderFinancials({
    subtotal: Number(order.total_amount),
    discountAmount: input.discount_amount,
    taxRate: input.tax_rate,
    amountPaid: Number(order.amount_paid),
  });
  const { error } = await db
    .from("orders")
    .update({
      discount_amount: fin.discountAmount,
      tax_rate: fin.taxRate,
      tax_amount: fin.taxAmount,
      grand_total: fin.grandTotal,
      balance_due: fin.balanceDue,
      payment_status: fin.paymentStatus,
      payment_method: input.payment_method,
      payment_notes: input.payment_notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", orderId);
  if (error) {
    if (isSchemaMissingError(error)) throw requireUpgradeMessage();
    fail(error);
  }
}

export async function deleteOrder(id: string) {
  const { error } = await supabase.from("orders").delete().eq("id", id);
  fail(error);
}

// ---- Delivery Tracking (Independent of payment!) ----------------------

export async function updateDeliveryStatus(orderId: string, status: DeliveryStatus) {
  const { error } = await db.rpc("update_delivery_status", {
    p_order_id: orderId,
    p_status: status,
  });
  if (error) {
    if (isSchemaMissingError(error)) throw requireUpgradeMessage();
    fail(error);
  }
}

// ---- Payments ---------------------------------------------------------

export async function fetchOrderPayments(orderId: string): Promise<OrderPayment[]> {
  const { data, error } = await db
    .from("order_payments")
    .select("*")
    .eq("order_id", orderId)
    .order("payment_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) {
    if (isSchemaMissingError(error)) return [];
    fail(error);
  }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r["id"] ?? ""),
    order_id: String(r["order_id"] ?? ""),
    amount: Number(r["amount"] ?? 0),
    method: safePaymentMethod(r["method"] as string) ?? "cash",
    payment_date: String(r["payment_date"] ?? ""),
    notes: r["notes"] === null || r["notes"] === undefined ? null : String(r["notes"]),
    created_at: String(r["created_at"] ?? ""),
  }));
}

export function orderPaymentsQuery(orderId: string) {
  return queryOptions({
    queryKey: ["orders", "payments", orderId],
    queryFn: () => fetchOrderPayments(orderId),
  });
}

export async function fetchAllPayments(limit = 500): Promise<OrderPaymentWithOrder[]> {
  const { data, error } = await db
    .from("order_payments")
    .select("*, orders(order_code, customer_name, mobile)")
    .order("payment_date", { ascending: false })
    .limit(limit);
  if (error) {
    if (isSchemaMissingError(error)) return [];
    fail(error);
  }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => {
    const ord = (r["orders"] as Record<string, unknown> | null) ?? null;
    return {
      id: String(r["id"] ?? ""),
      order_id: String(r["order_id"] ?? ""),
      amount: Number(r["amount"] ?? 0),
      method: safePaymentMethod(r["method"] as string) ?? "cash",
      payment_date: String(r["payment_date"] ?? ""),
      notes: r["notes"] === null || r["notes"] === undefined ? null : String(r["notes"]),
      created_at: String(r["created_at"] ?? ""),
      order_code: ord?.["order_code"] ? String(ord["order_code"]) : null,
      customer_name: ord?.["customer_name"] ? String(ord["customer_name"]) : null,
      mobile: ord?.["mobile"] ? String(ord["mobile"]) : null,
    };
  });
}

export const allPaymentsQuery = queryOptions({
  queryKey: ["payments", "all"],
  queryFn: () => fetchAllPayments(),
  staleTime: 30_000,
});

export async function recordOrderPayment(input: {
  orderId: string;
  amount: number;
  method: PaymentMethod;
  paymentDate?: string;
  notes?: string;
}) {
  const { data, error } = await db.rpc("record_order_payment", {
    p_order_id: input.orderId,
    p_amount: input.amount,
    p_method: input.method,
    p_payment_date: input.paymentDate ?? new Date().toISOString(),
    p_notes: input.notes?.trim() || null,
  });
  if (error) {
    if (isSchemaMissingError(error)) throw requireUpgradeMessage();
    fail(error);
  }
  return data as string;
}

export async function deleteOrderPayment(paymentId: string) {
  const { error } = await db.rpc("delete_order_payment", { p_payment_id: paymentId });
  if (error) {
    if (isSchemaMissingError(error)) throw requireUpgradeMessage();
    fail(error);
  }
}

export async function setOrderPaymentMethod(orderId: string, method: PaymentMethod | null) {
  const { error } = await db
    .from("orders")
    .update({ payment_method: method, updated_at: new Date().toISOString() })
    .eq("id", orderId);
  if (error) {
    if (isSchemaMissingError(error)) throw requireUpgradeMessage();
    fail(error);
  }
}

// ---- Invoices ---------------------------------------------------------

export async function ensureInvoiceNumber(orderId: string): Promise<string> {
  const { data, error } = await db.rpc("ensure_invoice_number", { p_order_id: orderId });
  if (error) {
    if (isSchemaMissingError(error)) {
      const ord = await fetchOrder(orderId);
      return ord?.order_code ? ord.order_code.replace(/^ED-/, "ED-INV-") : "ED-INV-DRAFT";
    }
    fail(error);
  }
  return data as string;
}

// ---- Activity History -------------------------------------------------

export async function fetchOrderActivity(orderId: string): Promise<OrderActivityLog[]> {
  const { data, error } = await db
    .from("order_activity_logs")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isSchemaMissingError(error)) return [];
    fail(error);
  }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r["id"] ?? ""),
    order_id: String(r["order_id"] ?? ""),
    event_type: String(r["event_type"] ?? ""),
    description: String(r["description"] ?? ""),
    metadata: (r["metadata"] as Record<string, unknown>) ?? {},
    created_at: String(r["created_at"] ?? ""),
  }));
}

export function orderActivityQuery(orderId: string) {
  return queryOptions({
    queryKey: ["orders", "activity", orderId],
    queryFn: () => fetchOrderActivity(orderId),
  });
}

// ---- Dashboard and reports --------------------------------------------

export interface DashboardStats {
  total_orders: number;
  today_orders: number;
  month_orders: number;
  today_amount: number;
  month_amount: number;
  received_orders: number;
  packing_orders: number;
  ready_orders: number;
  out_for_delivery_orders: number;
  delivered_orders: number;
  cancelled_orders: number;
  total_order_value: number;
  total_amount_received: number;
  pending_payments_amount: number;
  partially_paid_orders: number;
  unpaid_orders: number;
  cod_pending_amount: number;
  cod_pending_orders: number;
  customers: number;
}

export async function fetchDashboard() {
  const [statsRes, recentAddedRes, recentUpdatedRes, recentDeliveredRes, recentPayments] = await Promise.all([
    supabase.rpc("dashboard_stats", {
      p_today_start: startOfToday().toISOString(),
      p_month_start: startOfMonth().toISOString(),
    }),
    db.from("orders").select(ORDER_SELECT).order("order_date", { ascending: false }).order("id", { ascending: false }).limit(8),
    db.from("orders").select(ORDER_SELECT).order("updated_at", { ascending: false }).limit(6),
    db.from("orders").select(ORDER_SELECT).eq("delivery_status", "delivered").order("delivery_status_updated_at", { ascending: false }).limit(6),
    fetchAllPayments(8),
  ]);

  fail(statsRes.error);
  fail(recentAddedRes.error);

  const rawStats = (statsRes.data ?? {}) as Record<string, unknown>;
  const recentAdded = ((recentAddedRes.data ?? []) as Record<string, unknown>[]).map(normaliseOrder);
  const recentUpdated = recentUpdatedRes.error
    ? recentAdded.slice(0, 6)
    : ((recentUpdatedRes.data ?? []) as Record<string, unknown>[]).map(normaliseOrder);
  const recentDelivered = recentDeliveredRes.error
    ? []
    : ((recentDeliveredRes.data ?? []) as Record<string, unknown>[]).map(normaliseOrder);

  const stats: DashboardStats = {
    total_orders: Number(rawStats["total_orders"] ?? 0),
    today_orders: Number(rawStats["today_orders"] ?? 0),
    month_orders: Number(rawStats["month_orders"] ?? 0),
    today_amount: Number(rawStats["today_amount"] ?? 0),
    month_amount: Number(rawStats["month_amount"] ?? 0),
    received_orders: Number(rawStats["received_orders"] ?? rawStats["total_orders"] ?? 0),
    packing_orders: Number(rawStats["packing_orders"] ?? 0),
    ready_orders: Number(rawStats["ready_orders"] ?? 0),
    out_for_delivery_orders: Number(rawStats["out_for_delivery_orders"] ?? 0),
    delivered_orders: Number(rawStats["delivered_orders"] ?? 0),
    cancelled_orders: Number(rawStats["cancelled_orders"] ?? 0),
    total_order_value: Number(rawStats["total_order_value"] ?? rawStats["month_amount"] ?? 0),
    total_amount_received: Number(rawStats["total_amount_received"] ?? 0),
    pending_payments_amount: Number(rawStats["pending_payments_amount"] ?? 0),
    partially_paid_orders: Number(rawStats["partially_paid_orders"] ?? 0),
    unpaid_orders: Number(rawStats["unpaid_orders"] ?? 0),
    cod_pending_amount: Number(rawStats["cod_pending_amount"] ?? 0),
    cod_pending_orders: Number(rawStats["cod_pending_orders"] ?? 0),
    customers: Number(rawStats["customers"] ?? 0),
  };

  // If old dashboard_stats RPC didn't include total_order_value yet, compute accurately from recent or all orders
  if (rawStats["total_order_value"] === undefined && stats.total_orders > 0) {
    const all = await fetchAllOrders();
    const active = all.filter((o) => o.delivery_status !== "cancelled");
    stats.total_order_value = active.reduce((s, o) => s + Number(o.grand_total), 0);
    stats.pending_payments_amount = active.reduce((s, o) => s + Number(o.balance_due), 0);
    stats.total_amount_received = all.reduce((s, o) => s + Number(o.amount_paid), 0);
    stats.received_orders = all.filter((o) => o.delivery_status === "order_received").length;
    stats.packing_orders = all.filter((o) => o.delivery_status === "packing").length;
    stats.ready_orders = all.filter((o) => o.delivery_status === "ready_for_dispatch").length;
    stats.out_for_delivery_orders = all.filter((o) => o.delivery_status === "out_for_delivery").length;
    stats.delivered_orders = all.filter((o) => o.delivery_status === "delivered").length;
    stats.cancelled_orders = all.filter((o) => o.delivery_status === "cancelled").length;
    stats.partially_paid_orders = active.filter((o) => o.payment_status === "partially_paid").length;
    stats.unpaid_orders = active.filter((o) => o.payment_status === "unpaid").length;
    const codPending = active.filter((o) => o.payment_method === "cod" && o.payment_status !== "paid");
    stats.cod_pending_orders = codPending.length;
    stats.cod_pending_amount = codPending.reduce((s, o) => s + Number(o.balance_due), 0);
  }

  return {
    stats,
    recent: recentAdded,
    recentUpdated,
    recentDelivered,
    recentPayments,
  };
}

export const dashboardQuery = queryOptions({ queryKey: ["orders", "dashboard"], queryFn: fetchDashboard });

export interface ReportSummary {
  order_count: number;
  total_amount: number;
  customer_count: number;
  daily: { day: string; orders: number; amount: number }[];
  top_products: { name: string; quantity: number; amount: number; orders: number }[];
}

export function reportQuery(fromYmd: string, toYmd: string) {
  return queryOptions({
    queryKey: ["orders", "report", fromYmd, toYmd],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("report_summary", {
        p_from: dayStart(fromYmd).toISOString(),
        p_to: dayStart(toYmd, 1).toISOString(),
        p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
      });
      fail(error);
      return data as unknown as ReportSummary;
    },
  });
}

export function ordersRangeQuery(fromYmd: string, toYmd: string) {
  return queryOptions({
    queryKey: ["orders", "range", fromYmd, toYmd],
    queryFn: () =>
      fetchAllOrders({
        q: "",
        from: fromYmd,
        to: toYmd,
        sort: "newest",
      }),
  });
}

// ---- Customers --------------------------------------------------------

export async function fetchCustomerByMobile(mobile: string): Promise<CustomerSummary | null> {
  const { data, error } = await db
    .from("customer_summaries")
    .select("*")
    .eq("mobile", mobile)
    .maybeSingle();
  fail(error);
  return data ? toSummary(data as Record<string, unknown>) : null;
}

export async function fetchCustomersPage(q: string, page: number) {
  const from = (page - 1) * CUSTOMERS_PER_PAGE;
  let query = db.from("customer_summaries").select("*", { count: "exact" });
  const term = searchTerm(q);
  if (term) query = query.or(`name.ilike.%${term}%,mobile.ilike.%${term}%`);
  const { data, error, count } = await query
    .order("last_order_at", { ascending: false, nullsFirst: false })
    .order("id")
    .range(from, from + CUSTOMERS_PER_PAGE - 1);
  fail(error);
  return {
    customers: ((data ?? []) as Record<string, unknown>[]).map(toSummary),
    total: (count ?? 0) as number,
  };
}

export function customersPageQuery(q: string, page: number) {
  return queryOptions({
    queryKey: ["customers", "list", q, page],
    queryFn: () => fetchCustomersPage(q, page),
  });
}

export async function fetchAllCustomers(): Promise<CustomerSummary[]> {
  const all: CustomerSummary[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("customer_summaries")
      .select("*")
      .order("name")
      .order("id")
      .range(from, from + PAGE - 1);
    fail(error);
    const rows = (data ?? []) as Record<string, unknown>[];
    all.push(...rows.map(toSummary));
    if (rows.length < PAGE) break;
  }
  return all;
}

export async function fetchCustomerOrders(customerId: string): Promise<Order[]> {
  const all: Order[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("orders")
      .select(ORDER_SELECT)
      .eq("customer_id", customerId)
      .order("order_date", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE - 1);
    fail(error);
    const rows = (data ?? []) as Record<string, unknown>[];
    all.push(...rows.map(normaliseOrder));
    if (rows.length < PAGE) break;
  }
  return all;
}

export function customerQuery(id: string) {
  return queryOptions({
    queryKey: ["customers", "detail", id],
    queryFn: async () => {
      const [summary, orders] = await Promise.all([
        db.from("customer_summaries").select("*").eq("id", id).maybeSingle(),
        fetchCustomerOrders(id),
      ]);
      fail(summary.error);
      if (!summary.data) return null;
      const customer = toSummary(summary.data as Record<string, unknown>);
      // Fallback calculation if outstanding_balance wasn't in old view
      if ((summary.data as Record<string, unknown>)["outstanding_balance"] === undefined) {
        customer.outstanding_balance = orders
          .filter((o) => o.delivery_status !== "cancelled")
          .reduce((s, o) => s + Number(o.balance_due), 0);
      }
      return { customer, orders };
    },
  });
}

export async function updateCustomer(id: string, input: { name: string; address: string | null }) {
  const { error } = await supabase.from("customers").update(input).eq("id", id);
  fail(error);
}
