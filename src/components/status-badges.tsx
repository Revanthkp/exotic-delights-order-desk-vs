import {
  CheckCircle2,
  Clock,
  PackageCheck,
  PackageOpen,
  Truck,
  XCircle,
} from "lucide-react";

import {
  DELIVERY_STATUS_META,
  PAYMENT_METHOD_SHORT,
  PAYMENT_STATUS_META,
  type DeliveryStatus,
  type PaymentMethod,
  type PaymentStatus,
} from "@/lib/domain";
import { cn } from "@/lib/utils";

const DELIVERY_ICON: Record<DeliveryStatus, typeof Clock> = {
  order_received: Clock,
  packing: PackageOpen,
  ready_for_dispatch: PackageCheck,
  out_for_delivery: Truck,
  delivered: CheckCircle2,
  cancelled: XCircle,
};

export function DeliveryStatusBadge({
  status,
  compact = false,
  className,
}: {
  status: DeliveryStatus;
  compact?: boolean;
  className?: string;
}) {
  const meta = DELIVERY_STATUS_META[status];
  const Icon = DELIVERY_ICON[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        meta.badgeClass,
        className,
      )}
    >
      <Icon className="size-3 shrink-0" />
      {compact ? meta.short : meta.label}
    </span>
  );
}

export function PaymentStatusBadge({
  status,
  className,
}: {
  status: PaymentStatus;
  className?: string;
}) {
  const meta = PAYMENT_STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        meta.badgeClass,
        className,
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          status === "paid" && "bg-emerald-600 dark:bg-emerald-400",
          status === "partially_paid" && "bg-gold",
          status === "unpaid" && "bg-rose-600 dark:bg-rose-400",
        )}
      />
      {meta.label}
    </span>
  );
}

export function PaymentMethodBadge({
  method,
  className,
}: {
  method: PaymentMethod | null;
  className?: string;
}) {
  if (!method) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-md border bg-muted/70 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground",
        className,
      )}
    >
      {PAYMENT_METHOD_SHORT[method]}
    </span>
  );
}
