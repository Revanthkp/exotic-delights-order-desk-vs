import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useMemo, useState } from "react";

import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Product } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

const MAX_SHOWN = 60;

export function ProductPicker({
  products,
  loading,
  value,
  onPick,
  label,
}: {
  products: Product[];
  loading: boolean;
  value: string;
  onPick: (choice: { product_id: string | null; product_name: string; price: number | null }) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const matches = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return products.slice(0, MAX_SHOWN);
    return products
      .filter((p) => {
        const hay = `${p.name} ${p.category ?? ""}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .slice(0, MAX_SHOWN);
  }, [products, search]);

  const typed = search.trim();
  const exact = matches.some((p) => p.name.toLowerCase() === typed.toLowerCase());

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          className={cn(
            "flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-input bg-background px-3 text-left text-sm shadow-xs transition-colors hover:border-ring focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
            !value && "text-muted-foreground",
          )}
        >
          <span className="truncate">{value || "Search or type a product…"}</span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Type a product name…" value={search} onValueChange={setSearch} />
          <CommandList className="max-h-72">
            {loading && <p className="px-3 py-4 text-sm text-muted-foreground">Loading products…</p>}
            {!loading && matches.length === 0 && typed === "" && (
              <p className="px-3 py-4 text-sm text-muted-foreground">
                No products yet. Type a name to use it for this order.
              </p>
            )}
            {matches.length > 0 && (
              <CommandGroup>
                {matches.map((p) => (
                  <CommandItem
                    key={p.id}
                    value={p.id}
                    onSelect={() => {
                      onPick({ product_id: p.id, product_name: p.name, price: p.price === null ? null : Number(p.price) });
                      setOpen(false);
                    }}
                    className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 py-2"
                  >
                    {p.image_url ? (
                      <img src={p.image_url} alt="" className="size-7 rounded-md object-cover" />
                    ) : (
                      <Check className={cn("size-4", value === p.name ? "opacity-100" : "opacity-0")} />
                    )}
                    <span className="min-w-0">
                      <span className={cn("block truncate", !p.is_available && "opacity-60")}>
                        {p.name}
                      </span>
                      <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                        {p.category && <span>{p.category}</span>}
                        {!p.is_available && (
                          <span className="font-medium text-destructive">Out of stock</span>
                        )}
                      </span>
                    </span>
                    {p.price !== null && (
                      <span className="text-xs font-medium tabular-nums text-muted-foreground">
                        {formatMoney(Number(p.price))}
                      </span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {typed !== "" && !exact && (
              <CommandGroup heading="Not in your catalogue">
                <CommandItem
                  value={`custom-${typed}`}
                  onSelect={() => {
                    onPick({ product_id: null, product_name: typed.slice(0, 200), price: null });
                    setOpen(false);
                  }}
                >
                  <Plus className="size-4" />
                  <span className="truncate">Use “{typed}”</span>
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
