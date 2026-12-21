import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Image as ImageIcon, Loader2, Package, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { EmptyState, PageHeader, Panel, RouteError, RouteNotFound } from "@/components/page";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { parseCsv } from "@/lib/csv";
import {
  createProduct,
  deleteProduct,
  importProducts,
  productsQuery,
  toggleProductAvailability,
  updateProduct,
  type Product,
} from "@/lib/data";
import { isValidImageUrl } from "@/lib/domain";
import { downloadCsv, fileStamp } from "@/lib/download";
import { formatMoney } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { rowsToProducts, type ImportedProduct } from "@/lib/product-import";

export const Route = createFileRoute("/_authenticated/products")({
  head: () => pageHead("Products", "Maintain the Exotic Delights product catalogue used when recording orders."),
  loader: ({ context }) => context.queryClient.ensureQueryData(productsQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: Products,
});

const ALL = "__all__";
const STEP = 60;

function ProductDialog({
  product,
  categories,
  onClose,
}: {
  product: Product | null;
  categories: string[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [price, setPrice] = useState(product?.price === null || product?.price === undefined ? "" : String(Number(product.price)));
  const [imageUrl, setImageUrl] = useState(product?.image_url ?? "");
  const [isAvailable, setIsAvailable] = useState(product?.is_available ?? true);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const input = {
        name: name.trim(),
        category: category.trim() || null,
        price: price.trim() === "" ? null : Number(price),
        image_url: imageUrl.trim() || null,
        is_available: isAvailable,
      };
      if (product) await updateProduct(product.id, input);
      else await createProduct(input);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      toast.success(product ? "Product updated" : "Product added");
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save the product."),
  });

  function handleImageUpload(file: File) {
    if (file.size > 500_000) {
      setError("Please pick an image smaller than 500 KB (or paste an image URL).");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") setImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{product ? "Edit product" : "Add product"}</DialogTitle>
          <DialogDescription>Only the name is required. Images and prices are optional.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() === "") return setError("Enter the product name.");
            if (price.trim() !== "" && (!Number.isFinite(Number(price)) || Number(price) < 0)) return setError("Enter a valid price.");
            if (imageUrl.trim() !== "" && !isValidImageUrl(imageUrl)) return setError("Enter a valid http(s) image URL or upload an image file.");
            setError(null);
            save.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="product-name">Product name *</Label>
            <Input id="product-name" autoFocus maxLength={200} className="h-11 rounded-xl" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="product-category">Category</Label>
              <Input id="product-category" list="category-options" maxLength={100} className="h-11 rounded-xl" placeholder="e.g. Spices" value={category} onChange={(e) => setCategory(e.target.value)} />
              <datalist id="category-options">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="product-price">Selling Price ₹ (optional)</Label>
              <Input id="product-price" type="number" inputMode="decimal" min="0" step="any" className="h-11 rounded-xl" value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-image">Product Image URL (optional)</Label>
            <div className="flex items-center gap-2">
              <Input
                id="product-image"
                placeholder="https://… or upload below"
                className="h-10 rounded-xl"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
              />
              <Label className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border bg-background px-3 text-xs font-semibold hover:bg-accent">
                <Upload className="size-3.5" />
                Upload
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImageUpload(f);
                    e.target.value = "";
                  }}
                />
              </Label>
            </div>
            {imageUrl && isValidImageUrl(imageUrl) && (
              <div className="mt-2 flex items-center gap-3">
                <img src={imageUrl} alt="Preview" className="size-14 rounded-xl border object-cover" />
                <Button type="button" variant="ghost" size="sm" onClick={() => setImageUrl("")}>
                  Remove image
                </Button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border bg-muted/40 px-4 py-3">
            <div>
              <p className="text-sm font-medium">Available in stock</p>
              <p className="text-xs text-muted-foreground">Shows availability status when adding orders.</p>
            </div>
            <Switch checked={isAvailable} onCheckedChange={setIsAvailable} />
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
            <Button type="submit" className="rounded-xl" disabled={save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" />}
              {product ? "Save Changes" : "Add Product"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ImportedProduct[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function readFile(file: File) {
    setError(null);
    setRows(null);
    setFileName(file.name);
    try {
      if (file.size > 5_000_000) throw new Error("That file is too large (5 MB limit).");
      let parsed: ImportedProduct[];
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        parsed = rowsToProducts(await readSheet(file));
      } else if (/\.(csv|txt)$/i.test(file.name)) {
        parsed = rowsToProducts(parseCsv(await file.text()));
      } else {
        throw new Error("Please choose a .csv or .xlsx file. Older .xls files can be re-saved as .xlsx or CSV from Excel.");
      }
      if (parsed.length === 0) throw new Error("No products were found in that file.");
      setRows(parsed);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That file could not be read.");
    }
  }

  const run = useMutation({
    mutationFn: () => importProducts(rows ?? []),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      toast.success(`${result.added} added, ${result.updated} updated`);
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "The import failed."),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Import products</DialogTitle>
          <DialogDescription>
            Choose a CSV or Excel (.xlsx) file with Name, Category, Price, and optional Image URL &amp; Availability columns. Existing names are updated, not duplicated.
          </DialogDescription>
        </DialogHeader>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.txt,.xlsx"
          className="sr-only"
          aria-label="Product file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void readFile(file);
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="rounded-xl" onClick={() => fileRef.current?.click()}>
            <Upload /> Choose file
          </Button>
          <Button
            variant="ghost"
            className="rounded-xl"
            onClick={() => downloadCsv("product-import-template.csv", [["Name", "Category", "Price", "Image URL", "Availability"]])}
          >
            <FileSpreadsheet /> Download template
          </Button>
        </div>
        {fileName && !error && rows && (
          <div className="rounded-xl border">
            <p className="border-b bg-muted/50 px-3 py-2 text-sm font-medium">
              {rows.length} products found in {fileName}
            </p>
            <ul className="max-h-52 divide-y overflow-y-auto text-sm">
              {rows.slice(0, 50).map((r) => (
                <li key={r.name} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-3 py-1.5">
                  <span className="truncate">
                    {r.name}
                    {r.category && <span className="text-muted-foreground"> · {r.category}</span>}
                  </span>
                  <span className="tabular-nums text-muted-foreground">{r.price === null ? "—" : formatMoney(r.price)}</span>
                </li>
              ))}
            </ul>
            {rows.length > 50 && <p className="border-t px-3 py-1.5 text-xs text-muted-foreground">…and {rows.length - 50} more</p>}
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" className="rounded-xl" onClick={onClose}>
            Cancel
          </Button>
          <Button className="rounded-xl" disabled={!rows || run.isPending} onClick={() => run.mutate()}>
            {run.isPending && <Loader2 className="animate-spin" />}
            Import {rows ? rows.length : ""} Products
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Products() {
  const { data: products } = useSuspenseQuery(productsQuery);
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [category, setCategory] = useState(ALL);
  const [availability, setAvailability] = useState<"all" | "in" | "out">("all");
  const [shown, setShown] = useState(STEP);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [toDelete, setToDelete] = useState<Product | null>(null);

  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b)),
    [products],
  );
  const filtered = useMemo(() => {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return products.filter((p) => {
      if (category !== ALL && p.category !== category) return false;
      if (availability === "in" && !p.is_available) return false;
      if (availability === "out" && p.is_available) return false;
      return words.every((w) => p.name.toLowerCase().includes(w));
    });
  }, [products, text, category, availability]);

  const toggleAvail = useMutation({
    mutationFn: ({ id, next }: { id: string; next: boolean }) => toggleProductAvailability(id, next),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update availability."),
  });

  const remove = useMutation({
    mutationFn: deleteProduct,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      toast.success("Product deleted");
      setToDelete(null);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not delete the product."),
  });

  return (
    <>
      <PageHeader
        title="Products"
        description={`${products.length} products in your catalogue · Reference: exoticdelights.in`}
        actions={
          <>
            <Button
              variant="outline"
              className="rounded-xl"
              disabled={products.length === 0}
              onClick={() =>
                downloadCsv(`exotic-delights-products-${fileStamp()}.csv`, [
                  ["Name", "Category", "Price", "Image URL", "Availability"],
                  ...products.map((p) => [
                    p.name,
                    p.category,
                    p.price === null ? null : Number(p.price),
                    p.image_url ?? "",
                    p.is_available ? "In Stock" : "Out of Stock",
                  ]),
                ])
              }
            >
              <Download /> Export
            </Button>
            <Button variant="outline" className="rounded-xl" onClick={() => setImporting(true)}>
              <Upload /> Import
            </Button>
            <Button className="rounded-xl" onClick={() => setEditing("new")}>
              <Plus /> Add Product
            </Button>
          </>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_13rem_11rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search products"
            className="h-11 rounded-xl bg-card pl-9 shadow-soft"
            placeholder="Search products by name"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setShown(STEP);
            }}
          />
        </div>
        <Select
          value={category}
          onValueChange={(v) => {
            setCategory(v);
            setShown(STEP);
          }}
        >
          <SelectTrigger className="h-11 rounded-xl bg-card shadow-soft" aria-label="Filter by category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All categories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={availability}
          onValueChange={(v) => {
            setAvailability(v as "all" | "in" | "out");
            setShown(STEP);
          }}
        >
          <SelectTrigger className="h-11 rounded-xl bg-card shadow-soft" aria-label="Filter by availability">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All stock</SelectItem>
            <SelectItem value="in">In stock</SelectItem>
            <SelectItem value="out">Out of stock</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Panel className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState icon={Package} title={products.length === 0 ? "No products yet" : "No matching products"}>
            {products.length === 0 ? "Add products one by one or import a CSV or Excel file." : "Try a different name, category or availability filter."}
          </EmptyState>
        ) : (
          <>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-5 py-3 font-semibold">Product</th>
                  <th className="hidden px-3 py-3 font-semibold sm:table-cell">Category</th>
                  <th className="px-3 py-3 text-right font-semibold">Price</th>
                  <th className="hidden px-3 py-3 text-center font-semibold md:table-cell">Available</th>
                  <th className="w-24 px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, shown).map((p) => (
                  <tr key={p.id} className="border-b transition-colors last:border-0 hover:bg-muted/50">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        {p.image_url && isValidImageUrl(p.image_url) ? (
                          <img src={p.image_url} alt={p.name} className="size-10 shrink-0 rounded-lg border object-cover" />
                        ) : (
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                            <ImageIcon className="size-4" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="font-medium">{p.name}</p>
                          <p className="text-xs text-muted-foreground sm:hidden">
                            {[p.category, p.is_available ? "In stock" : "Out of stock"].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-3 py-3 sm:table-cell">
                      {p.category ? (
                        <span className="inline-flex rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">
                          {p.category}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">
                      {p.price === null ? <span className="font-normal text-muted-foreground">—</span> : formatMoney(Number(p.price))}
                    </td>
                    <td className="hidden px-3 py-3 text-center md:table-cell">
                      <Switch
                        checked={p.is_available}
                        aria-label={`Toggle availability for ${p.name}`}
                        onCheckedChange={(checked) => toggleAvail.mutate({ id: p.id, next: checked })}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-0.5">
                        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                          <Pencil />
                        </Button>
                        <Button variant="ghost" size="icon-sm" className="hover:text-destructive" aria-label={`Delete ${p.name}`} onClick={() => setToDelete(p)}>
                          <Trash2 />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length > shown && (
              <div className="border-t p-3 text-center">
                <Button variant="ghost" className="rounded-xl" onClick={() => setShown((n) => n + STEP)}>
                  Show more ({filtered.length - shown} remaining)
                </Button>
              </div>
            )}
          </>
        )}
      </Panel>

      {editing && <ProductDialog product={editing === "new" ? null : editing} categories={categories} onClose={() => setEditing(null)} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {toDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              It is removed from your catalogue. Orders already saved with this product keep it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep product</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (toDelete) remove.mutate(toDelete.id);
              }}
            >
              Delete product
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
