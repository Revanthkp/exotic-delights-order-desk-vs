import { useMutation, useQueryClient } from "@tanstack/react-query";
import { IndianRupee, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { recordOrderPayment, type Order } from "@/lib/data";
import { PAYMENT_METHOD_LABEL, PAYMENT_METHODS, type PaymentMethod } from "@/lib/domain";
import { formatMoney, toYmd } from "@/lib/format";

export function RecordPaymentDialog({
  order,
  open,
  defaultMethod,
  titleOverride,
  onClose,
}: {
  order: Order | null;
  open: boolean;
  defaultMethod?: PaymentMethod;
  titleOverride?: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [date, setDate] = useState(() => toYmd(new Date()));
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (order && open) {
      const due = Math.max(0, Number(order.balance_due ?? 0));
      setAmount(due > 0 ? String(due) : "");
      setMethod(defaultMethod ?? order.payment_method ?? "upi");
      setDate(toYmd(new Date()));
      setNotes(defaultMethod === "cod" ? "COD collected" : "");
      setError(null);
    }
  }, [order, open, defaultMethod]);

  const record = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error("No order selected");
      const num = Number(amount);
      if (!Number.isFinite(num) || num <= 0) throw new Error("Enter a valid payment amount greater than 0.");
      await recordOrderPayment({
        orderId: order.id,
        amount: num,
        method,
        paymentDate: new Date(`${date}T${new Date().toTimeString().slice(0, 8)}`).toISOString(),
        notes,
      });
    },
    onSuccess: async () => {
      toast.success("Payment recorded");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["payments"] }),
        queryClient.invalidateQueries({ queryKey: ["customers"] }),
      ]);
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not record payment."),
  });

  if (!order) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IndianRupee className="size-5 text-gold" />
            {titleOverride ?? `Record Payment · ${order.order_code}`}
          </DialogTitle>
          <DialogDescription>
            {order.customer_name} · Total {formatMoney(order.grand_total)} · Paid {formatMoney(order.amount_paid)} · Balance{" "}
            <strong className="text-foreground">{formatMoney(order.balance_due)}</strong>
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            record.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pay-amount">Amount Received (₹) *</Label>
              <Input
                id="pay-amount"
                type="number"
                inputMode="decimal"
                step="any"
                min="0.01"
                autoFocus
                className="h-11 rounded-xl"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Method *</Label>
              <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                <SelectTrigger className="h-11 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {PAYMENT_METHOD_LABEL[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pay-date">Payment Date</Label>
            <Input
              id="pay-date"
              type="date"
              className="h-11 rounded-xl"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pay-notes">Payment Notes (optional)</Label>
            <Textarea
              id="pay-notes"
              rows={2}
              maxLength={1000}
              className="rounded-xl"
              placeholder="UPI ref, cash received by, COD confirmation…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" className="rounded-xl" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="rounded-xl" disabled={record.isPending}>
              {record.isPending && <Loader2 className="animate-spin" />}
              Save Payment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
