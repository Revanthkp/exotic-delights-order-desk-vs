import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Copy, History, Loader2, Plus, Save, Trash2, UserCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Panel } from "@/components/page";
import { ProductPicker } from "@/components/product-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  businessSettingsQuery,
  fetchCustomerByMobile,
  productsQuery,
  saveOrder,
  type Order,
} from "@/lib/data";
import {
  computeOrderFinancials,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  type PaymentMethod,
} from "@/lib/domain";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  draftTotal,
  filledItems,
  isValidMobile,
  lineTotal,
  normaliseMobile,
  sortedItems,
  validateOrder,
  type DraftItem,
} from "@/lib/orders";

let keySeq = 0;
function blankItem(): DraftItem {
  keySeq += 1;
  return { key: `item-${keySeq}`, product_id: null, product_name: "", quantity: "1", unit_price: "" };
}

function itemsFrom(order: Order): DraftItem[] {
  return sortedItems(order.order_items).map((i) => {
    keySeq += 1;
    return {
      key: `item-${keySeq}`,
      product_id: i.product_id,
      product_name: i.product_name,
      quantity: String(Number(i.quantity)),
      unit_price: i.unit_price === null ? "" : String(Number(i.unit_price)),
    };
  });
}

export function OrderForm({
  initial,
  duplicateFrom,
  prefillMobile,
  onSaved,
}: {
  initial?: Order;
  duplicateFrom?: Order;
  prefillMobile?: string;
  onSaved: (order: Order, then: "view" | "another") => void;
}) {
  const source = initial ?? duplicateFrom;
  const queryClient = useQueryClient();
  const products = useQuery(productsQuery);
  const { data: settings } = useQuery(businessSettingsQuery);
  const [name, setName] = useState(source?.customer_name ?? "");
  const [mobile, setMobile] = useState(source?.mobile ?? prefillMobile ?? "");
  const [address, setAddress] = useState(source?.address ?? "");
  const [notes, setNotes] = useState(source?.notes ?? "");
  const [items, setItems] = useState<DraftItem[]>(() => (source ? itemsFrom(source) : [blankItem()]));
  const [showExtras, setShowExtras] = useState(Boolean(initial && (initial.discount_amount > 0 || initial.tax_rate > 0 || initial.payment_method)));
  const [discount, setDiscount] = useState(initial && initial.discount_amount > 0 ? String(initial.discount_amount) : "");
  const [taxRate, setTaxRate] = useState(
    initial && initial.tax_rate > 0 ? String(initial.tax_rate) : "",
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | "">(initial?.payment_method ?? "");
  const [advanceAmount, setAdvanceAmount] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const appliedFor = useRef<string | null>(null);
  const appliedTaxDefault = useRef(false);
  const qtyRefs = useRef(new Map<string, HTMLInputElement>());
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initial || appliedTaxDefault.current || !settings) return;
    if (settings.tax_enabled && settings.tax_rate > 0) {
      appliedTaxDefault.current = true;
      setTaxRate(String(settings.tax_rate));
    }
  }, [initial, settings]);

  useEffect(() => {
    if (initial) return;
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, [initial]);

  const mobileKey = normaliseMobile(mobile);
  const lookup = useQuery({
    queryKey: ["customers", "by-mobile", mobileKey],
    queryFn: () => fetchCustomerByMobile(mobileKey),
    enabled: isValidMobile(mobile),
  });
  const known = isValidMobile(mobile) ? (lookup.data ?? null) : null;

  // A returning customer's saved details fill in, without overwriting what was already typed.
  useEffect(() => {
    if (!known || initial || appliedFor.current === known.mobile) return;
    appliedFor.current = known.mobile;
    setName((current) => (current.trim() === "" ? known.name : current));
    setAddress((current) => (current.trim() === "" ? (known.address ?? "") : current));
  }, [known, initial]);

  const save = useMutation({ mutationFn: saveOrder });

  function update(key: string, patch: Partial<DraftItem>) {
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  }

  function submit(then: "view" | "another") {
    const problem = validateOrder({ customer_name: name, mobile, address, notes, items });
    setError(problem);
    if (problem) return;
    const discountNum = discount.trim() === "" ? 0 : Number(discount);
    const taxNum = taxRate.trim() === "" ? 0 : Number(taxRate);
    const advanceNum = advanceAmount.trim() === "" ? 0 : Number(advanceAmount);
    if (!Number.isFinite(discountNum) || discountNum < 0) return setError("Enter a valid discount amount.");
    if (!Number.isFinite(taxNum) || taxNum < 0 || taxNum > 100) return setError("Enter a valid tax rate (0–100%).");
    if (!initial && advanceAmount.trim() !== "" && (!Number.isFinite(advanceNum) || advanceNum < 0)) {
      return setError("Enter a valid advance payment amount.");
    }

    save.mutate(
      {
        orderId: initial?.id ?? null,
        customer_name: name.trim(),
        mobile: mobileKey,
        address: address.trim(),
        notes: notes.trim(),
        items: filledItems(items).map((i) => ({
          product_id: i.product_id,
          product_name: i.product_name.trim(),
          quantity: Number(i.quantity),
          unit_price: i.unit_price.trim() === "" ? null : Number(i.unit_price),
        })),
        ...(discountNum > 0 || initial ? { discount_amount: discountNum } : {}),
        ...(taxNum > 0 || initial ? { tax_rate: taxNum } : {}),
        ...(paymentMethod ? { payment_method: paymentMethod } : {}),
        ...(!initial && advanceNum > 0 ? { initial_payment_amount: advanceNum, initial_payment_notes: paymentNotes.trim() } : {}),
      },
      {
        onSuccess: async (order) => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["orders"] }),
            queryClient.invalidateQueries({ queryKey: ["customers"] }),
            queryClient.invalidateQueries({ queryKey: ["payments"] }),
          ]);
          toast.success(`Order ${order.order_code ?? ""} ${initial ? "updated" : "saved"}`);
          if (then === "another") {
            setName("");
            setMobile("");
            setAddress("");
            setNotes("");
            setDiscount("");
            setPaymentMethod("");
            setAdvanceAmount("");
            setPaymentNotes("");
            setItems([blankItem()]);
            appliedFor.current = null;
            nameRef.current?.focus();
          }
          onSaved(order, then);
        },
        onError: (e) => setError(e instanceof Error ? e.message : "The order could not be saved."),
      },
    );
  }

  const subtotal = draftTotal(items);
  const financials = computeOrderFinancials({
    subtotal,
    discountAmount: discount.trim() === "" ? 0 : Number(discount),
    taxRate: taxRate.trim() === "" ? 0 : Number(taxRate),
    amountPaid: initial ? Number(initial.amount_paid) : advanceAmount.trim() === "" ? 0 : Number(advanceAmount),
  });
  const total = financials.grandTotal;
  const differs =
    known !== null && !initial && !duplicateFrom && (known.name !== name.trim() || (known.address ?? "") !== address.trim());

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit("view");
      }}
      noValidate
    >
      {duplicateFrom && (
        <div className="flex items-center gap-2 rounded-2xl border border-gold/50 bg-gold-soft px-4 py-3 text-sm font-medium text-accent-foreground">
          <Copy className="size-4 shrink-0" />
          Copied from {duplicateFrom.order_code}. Adjust quantities if needed — saving creates a brand new order ID without overwriting the original.
        </div>
      )}

      <Panel className="animate-rise p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-semibold">Customer details</h2>
          <p className="text-xs text-muted-foreground">
            {initial ? (
              <>
                Order <span className="font-semibold text-foreground">{initial.order_code}</span> ·{" "}
                {formatDateTime(initial.order_date)}
              </>
            ) : (
              <>Order ID is created on save · {formatDateTime(now.toISOString())}</>
            )}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="mobile">Mobile number *</Label>
            <Input
              id="mobile"
              inputMode="tel"
              autoComplete="off"
              autoFocus={!initial && !prefillMobile}
              maxLength={16}
              className="h-11 rounded-xl"
              placeholder="10-digit mobile"
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/[^\d+\s-]/g, ""))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="customer-name">Customer name *</Label>
            <Input
              id="customer-name"
              ref={nameRef}
              autoComplete="off"
              maxLength={150}
              className="h-11 rounded-xl"
              placeholder="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="address">
              Address <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="address"
              autoComplete="off"
              maxLength={500}
              className="h-11 rounded-xl"
              placeholder="Leave blank if not needed"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>
        </div>
        {known && !initial && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-gold-soft px-4 py-3 text-sm text-accent-foreground">
            <span className="flex items-center gap-2 font-medium">
              <UserCheck className="size-4" />
              Returning customer: {known.name} · {known.order_count}{" "}
              {known.order_count === 1 ? "previous order" : "previous orders"}
            </span>
            {differs && (
              <button
                type="button"
                className="font-semibold underline underline-offset-4"
                onClick={() => {
                  setName(known.name);
                  setAddress(known.address ?? "");
                }}
              >
                Use saved details
              </button>
            )}
            <Link
              to="/customers/$customerId"
              params={{ customerId: known.id }}
              className="flex items-center gap-1 font-semibold underline underline-offset-4"
            >
              <History className="size-3.5" />
              View history
            </Link>
          </div>
        )}
      </Panel>

      <Panel className="animate-rise p-5 sm:p-6">
        <h2 className="mb-4 text-xl font-semibold">Products</h2>
        <div className="space-y-3">
          {items.map((item, index) => (
            <div
              key={item.key}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-3 rounded-xl border bg-background/60 p-3 sm:grid-cols-[minmax(0,1fr)_6rem_8rem_6.5rem_auto]"
            >
              <div className="col-span-3 space-y-1.5 sm:col-span-1">
                <Label className="text-xs text-muted-foreground">Product {index + 1}</Label>
                <ProductPicker
                  label={`Product ${index + 1}`}
                  products={products.data ?? []}
                  loading={products.isLoading}
                  value={item.product_name}
                  onPick={(choice) => {
                    update(item.key, {
                      product_id: choice.product_id,
                      product_name: choice.product_name,
                      unit_price: choice.price === null ? "" : String(choice.price),
                    });
                    setTimeout(() => qtyRefs.current.get(item.key)?.select(), 60);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`qty-${item.key}`} className="text-xs text-muted-foreground">
                  Quantity
                </Label>
                <Input
                  id={`qty-${item.key}`}
                  ref={(el) => {
                    if (el) qtyRefs.current.set(item.key, el);
                    else qtyRefs.current.delete(item.key);
                  }}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className="h-11 rounded-xl"
                  value={item.quantity}
                  onChange={(e) => update(item.key, { quantity: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`price-${item.key}`} className="text-xs text-muted-foreground">
                  Price ₹ (optional)
                </Label>
                <Input
                  id={`price-${item.key}`}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className="h-11 rounded-xl"
                  placeholder="—"
                  value={item.unit_price}
                  onChange={(e) => update(item.key, { unit_price: e.target.value })}
                />
              </div>
              <div className="hidden pb-3 text-right text-sm font-semibold tabular-nums sm:block">
                {item.unit_price.trim() === "" ? "—" : formatMoney(lineTotal(item))}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="mb-1 text-muted-foreground hover:text-destructive"
                aria-label={`Remove product ${index + 1}`}
                disabled={items.length === 1}
                onClick={() => setItems((list) => list.filter((i) => i.key !== item.key))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            className="h-10 rounded-xl"
            onClick={() => setItems((list) => [...list, blankItem()])}
          >
            <Plus />
            Add Another Product
          </Button>
          <p className="text-sm text-muted-foreground">
            Order total{" "}
            <span className="ml-2 font-display text-2xl font-semibold text-foreground tabular-nums">
              {formatMoney(total)}
            </span>
          </p>
        </div>
        <div className="mt-5 space-y-1.5">
          <Label htmlFor="notes">
            Additional notes <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id="notes"
            rows={2}
            maxLength={2000}
            className="rounded-xl"
            placeholder="Delivery time, special requests…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </Panel>

      {/* Optional Payment, Discount & Tax section (collapsed by default for ultra-fast entry) */}
      <Panel className="animate-rise overflow-hidden">
        <button
          type="button"
          onClick={() => setShowExtras((v) => !v)}
          className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-muted/40 sm:px-6"
        >
          <div>
            <h2 className="text-lg font-semibold">Payment, discount &amp; tax</h2>
            <p className="text-xs text-muted-foreground">
              Optional — you can also record payments or mark COD later on the order page.
            </p>
          </div>
          {showExtras ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
        </button>
        {showExtras && (
          <div className="space-y-4 border-t p-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="discount">Discount (₹)</Label>
                <Input
                  id="discount"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className="h-11 rounded-xl"
                  placeholder="0"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tax-rate">{settings?.tax_label || "Tax"} (%)</Label>
                <Input
                  id="tax-rate"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="any"
                  className="h-11 rounded-xl"
                  placeholder="0"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Payment Method</Label>
                <Select
                  value={paymentMethod || "__none__"}
                  onValueChange={(v) => setPaymentMethod(v === "__none__" ? "" : (v as PaymentMethod))}
                >
                  <SelectTrigger className="h-11 rounded-xl">
                    <SelectValue placeholder="Choose method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Not set yet</SelectItem>
                    {PAYMENT_METHODS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {PAYMENT_METHOD_LABEL[m]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {!initial && (
                <div className="space-y-1.5">
                  <Label htmlFor="advance">Advance Received (₹)</Label>
                  <Input
                    id="advance"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    className="h-11 rounded-xl"
                    placeholder="0 (leave blank for Unpaid/COD)"
                    value={advanceAmount}
                    onChange={(e) => setAdvanceAmount(e.target.value)}
                  />
                </div>
              )}
            </div>
            {!initial && advanceAmount.trim() !== "" && Number(advanceAmount) > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="pay-note">Payment note</Label>
                <Input
                  id="pay-note"
                  className="h-10 rounded-xl"
                  placeholder="UPI ref, cash note…"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                />
              </div>
            )}
            <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-xl bg-muted/50 px-4 py-3 text-sm">
              <span>Subtotal: <strong className="tabular-nums">{formatMoney(financials.subtotal)}</strong></span>
              {financials.discountAmount > 0 && (
                <span>Discount: <strong className="tabular-nums">- {formatMoney(financials.discountAmount)}</strong></span>
              )}
              {financials.taxAmount > 0 && (
                <span>{settings?.tax_label || "Tax"}: <strong className="tabular-nums">{formatMoney(financials.taxAmount)}</strong></span>
              )}
              <span>Grand Total: <strong className="tabular-nums">{formatMoney(financials.grandTotal)}</strong></span>
              <span>Balance Due: <strong className="tabular-nums">{formatMoney(financials.balanceDue)}</strong></span>
            </div>
          </div>
        )}
      </Panel>

      {error && (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
          {error}
        </p>
      )}

      <div className="sticky bottom-3 z-10 flex flex-wrap justify-end gap-2 rounded-2xl border bg-card/95 p-3 shadow-lift backdrop-blur">
        {!initial && (
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-xl px-5"
            disabled={save.isPending}
            onClick={() => submit("another")}
          >
            Save &amp; Add Another
          </Button>
        )}
        <Button type="submit" className="h-11 rounded-xl px-6" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
          {initial ? "Save Changes" : "Save Order"}
        </Button>
      </div>
    </form>
  );
}
