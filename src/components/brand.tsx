import { cn } from "@/lib/utils";

export function Brand({ className, tagline = true }: { className?: string; tagline?: boolean }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className="bg-gold-gradient flex size-10 shrink-0 items-center justify-center rounded-xl font-display text-lg font-semibold text-gold-foreground shadow-soft">
        ED
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block font-display text-[1.05rem] font-semibold tracking-[0.14em]">
          EXOTIC DELIGHTS
        </span>
        {tagline && <span className="block text-xs opacity-70">Order Management</span>}
      </span>
    </div>
  );
}
