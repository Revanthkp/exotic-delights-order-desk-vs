import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Database,
  DatabaseBackup,
  Download,
  FileText,
  KeyRound,
  Loader2,
  LogOut,
  Palette,
  Save,
  ShieldCheck,
  Upload,
  Wallet,
} from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { useSignOut } from "@/components/app-shell";
import { PageHeader, Panel } from "@/components/page";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { downloadFullBackup, lastBackupAt } from "@/lib/backup";
import {
  businessSettingsQuery,
  fetchAllCustomers,
  fetchAllOrders,
  fetchAllPayments,
  fetchProducts,
  saveBusinessSettings,
  schemaStatusQuery,
} from "@/lib/data";
import { DEFAULT_BUSINESS_SETTINGS, PAYMENT_METHOD_SHORT } from "@/lib/domain";
import { downloadCsv, fileStamp } from "@/lib/download";
import { formatDateTime } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { ordersToCsvRows } from "@/lib/orders";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => pageHead("Settings", "Business profile, invoice branding, tax details, backup and account settings."),
  component: Settings,
});

function Section({ icon: Icon, title, children, className }: { icon: typeof Palette; title: string; children: ReactNode; className?: string }) {
  return (
    <Panel className={`animate-rise p-5 sm:p-6 ${className ?? ""}`}>
      <h2 className="mb-4 flex items-center gap-2.5 text-xl font-semibold">
        <span className="flex size-8 items-center justify-center rounded-lg bg-gold-soft text-accent-foreground">
          <Icon className="size-4" />
        </span>
        {title}
      </h2>
      {children}
    </Panel>
  );
}

function Settings() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const signOut = useSignOut();
  const { data: settingsData } = useQuery(businessSettingsQuery);
  const { data: schemaUpgraded } = useQuery(schemaStatusQuery);

  const [busy, setBusy] = useState<string | null>(null);
  const [lastBackup, setLastBackup] = useState<Date | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);

  // Business & Invoice Settings form
  const [businessName, setBusinessName] = useState(DEFAULT_BUSINESS_SETTINGS.business_name);
  const [logoUrl, setLogoUrl] = useState("");
  const [address, setAddress] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [invoicePrefix, setInvoicePrefix] = useState(DEFAULT_BUSINESS_SETTINGS.invoice_prefix);
  const [invoicePadding, setInvoicePadding] = useState(String(DEFAULT_BUSINESS_SETTINGS.invoice_padding));
  const [currency, setCurrency] = useState("INR");
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxLabel, setTaxLabel] = useState("GST");
  const [taxRate, setTaxRate] = useState("");
  const [gstin, setGstin] = useState("");
  const [thankYou, setThankYou] = useState(DEFAULT_BUSINESS_SETTINGS.thank_you_message);

  useEffect(() => {
    setLastBackup(lastBackupAt());
  }, []);

  useEffect(() => {
    if (!settingsData) return;
    setBusinessName(settingsData.business_name);
    setLogoUrl(settingsData.logo_url ?? "");
    setAddress(settingsData.address ?? "");
    setMobile(settingsData.mobile ?? "");
    setEmail(settingsData.email ?? "");
    setInvoicePrefix(settingsData.invoice_prefix);
    setInvoicePadding(String(settingsData.invoice_padding));
    setCurrency(settingsData.currency);
    setTaxEnabled(settingsData.tax_enabled);
    setTaxLabel(settingsData.tax_label);
    setTaxRate(settingsData.tax_rate > 0 ? String(settingsData.tax_rate) : "");
    setGstin(settingsData.gstin ?? "");
    setThankYou(settingsData.thank_you_message);
  }, [settingsData]);

  const saveBiz = useMutation({
    mutationFn: () =>
      saveBusinessSettings({
        business_name: businessName.trim() || "Exotic Delights",
        logo_url: logoUrl.trim() || null,
        address: address.trim() || null,
        mobile: mobile.trim() || null,
        email: email.trim() || null,
        invoice_prefix: invoicePrefix.trim() || "ED-INV-",
        invoice_padding: Math.min(8, Math.max(3, Number(invoicePadding) || 5)),
        currency: currency.trim() || "INR",
        tax_enabled: taxEnabled,
        tax_label: taxLabel.trim() || "GST",
        tax_rate: taxEnabled ? Math.min(100, Math.max(0, Number(taxRate) || 0)) : 0,
        gstin: gstin.trim() || null,
        thank_you_message: thankYou.trim() || DEFAULT_BUSINESS_SETTINGS.thank_you_message,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business-settings"] });
      toast.success("Business & invoice settings saved");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save settings."),
  });

  function handleLogoUpload(file: File) {
    if (file.size > 400_000) {
      toast.error("Please choose a logo smaller than 400 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") setLogoUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function run(id: string, job: () => Promise<string>) {
    setBusy(id);
    try {
      toast.success(await job());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't work. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setPwError(null);
    if (current === "") return setPwError("Enter your current password.");
    if (next.length < 8) return setPwError("The new password needs at least 8 characters.");
    setBusy("password");
    const { error } = await supabase.auth.updateUser({ password: next, current_password: current });
    setBusy(null);
    if (error) return setPwError(error.message);
    setCurrent("");
    setNext("");
    toast.success("Password changed");
  }

  return (
    <>
      <PageHeader title="Settings" description="Business branding, invoice format, tax settings, backups and account." />

      {schemaUpgraded === false && (
        <Section icon={Database} title="One-Time Database Upgrade Needed" className="mb-5 border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30">
          <div className="space-y-2 text-sm text-amber-950 dark:text-amber-100">
            <p>
              Your existing orders, customers and products are safe and working. To permanently store the new <strong>Delivery Status, Payment Ledger, COD Tracking, Invoice Numbers, Activity History, Product Images/Availability</strong> and <strong>Business Settings</strong> in Supabase, run this file once:
            </p>
            <p className="rounded-lg bg-black/5 px-3 py-2 font-mono text-xs dark:bg-white/10">
              docs/supabase-upgrade-migration.sql
            </p>
            <p className="text-xs opacity-85">
              Open your Supabase Dashboard → SQL Editor → paste the contents of that file → Run. It is completely additive and never deletes any existing records.
            </p>
          </div>
        </Section>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Business Profile & Logo */}
        <Section icon={Building2} title="Business Profile & Logo" className="lg:col-span-2">
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              saveBiz.mutate();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="biz-name">Business Name</Label>
                <Input id="biz-name" className="h-11 rounded-xl" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="biz-mobile">Business Mobile Number</Label>
                <Input id="biz-mobile" className="h-11 rounded-xl" placeholder="+91…" value={mobile} onChange={(e) => setMobile(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="biz-email">Business Email</Label>
                <Input id="biz-email" type="email" className="h-11 rounded-xl" placeholder="orders@exoticdelights.in" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="biz-currency">Currency</Label>
                <Input id="biz-currency" className="h-11 rounded-xl" value={currency} onChange={(e) => setCurrency(e.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="biz-address">Business Address (shown on invoices)</Label>
                <Textarea id="biz-address" rows={2} className="rounded-xl" placeholder="Street, City, State, PIN" value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Business Logo (shown on invoices)</Label>
                <div className="flex flex-wrap items-center gap-3">
                  {logoUrl ? (
                    <img src={logoUrl} alt="Business logo" className="size-16 rounded-xl border bg-white object-contain p-1" />
                  ) : (
                    <span className="flex size-16 items-center justify-center rounded-xl bg-gold-gradient font-display text-xl font-bold text-gold-foreground">
                      ED
                    </span>
                  )}
                  <Label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border bg-background px-4 text-sm font-semibold hover:bg-accent">
                    <Upload className="size-4" />
                    Upload Logo
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleLogoUpload(f);
                        e.target.value = "";
                      }}
                    />
                  </Label>
                  {logoUrl && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setLogoUrl("")}>
                      Remove logo
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Invoice Numbering & Thank You Note */}
            <div className="space-y-4 border-t pt-5">
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <FileText className="size-4 text-gold" /> Invoice Format &amp; Tax
              </h3>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="inv-prefix">Invoice Prefix</Label>
                  <Input id="inv-prefix" className="h-10 rounded-xl" value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="inv-pad">Number Digits</Label>
                  <Input id="inv-pad" type="number" min="3" max="8" className="h-10 rounded-xl" value={invoicePadding} onChange={(e) => setInvoicePadding(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-muted-foreground">Preview</Label>
                  <p className="flex h-10 items-center rounded-xl border bg-muted/40 px-3 font-mono text-sm">
                    {invoicePrefix || "ED-INV-"}{"1".padStart(Math.min(8, Math.max(3, Number(invoicePadding) || 5)), "0")}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border bg-muted/30 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">Enable Tax / GST on Invoices</p>
                    <p className="text-xs text-muted-foreground">
                      Disabled by default. Tax/GSTIN is only shown on invoices when you turn this on and enter your details.
                    </p>
                  </div>
                  <Switch checked={taxEnabled} onCheckedChange={setTaxEnabled} />
                </div>
                {taxEnabled && (
                  <div className="mt-4 grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="tax-label">Tax Label</Label>
                      <Input id="tax-label" className="h-10 rounded-xl bg-background" value={taxLabel} onChange={(e) => setTaxLabel(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="tax-rate">Default Tax Rate (%)</Label>
                      <Input id="tax-rate" type="number" min="0" max="100" step="any" className="h-10 rounded-xl bg-background" placeholder="e.g. 5 or 12" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="tax-gstin">GSTIN / Tax ID</Label>
                      <Input id="tax-gstin" className="h-10 rounded-xl bg-background" placeholder="Enter your GSTIN" value={gstin} onChange={(e) => setGstin(e.target.value)} />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="thank-you">Default Invoice Thank You Message</Label>
                <Textarea id="thank-you" rows={2} className="rounded-xl" value={thankYou} onChange={(e) => setThankYou(e.target.value)} />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" className="h-11 rounded-xl px-6" disabled={saveBiz.isPending}>
                {saveBiz.isPending ? <Loader2 className="animate-spin" /> : <Save />}
                Save Business Settings
              </Button>
            </div>
          </form>
        </Section>

        <Section icon={DatabaseBackup} title="Backup & Export">
          <p className="text-sm text-muted-foreground">
            Download a complete copy of your data anytime to keep on your phone, laptop or Google Drive.
          </p>
          <p className="mt-2 text-sm">
            Last backup on this device:{" "}
            <span className="font-semibold">{lastBackup ? formatDateTime(lastBackup.toISOString()) : "never"}</span>
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <Button
              className="h-11 justify-start rounded-xl"
              disabled={busy !== null}
              onClick={() =>
                void run("backup", async () => {
                  const c = await downloadFullBackup();
                  setLastBackup(new Date());
                  return `Backup downloaded: ${c.orders} orders, ${c.customers} customers, ${c.products} products, ${c.payments} payments`;
                })
              }
            >
              {busy === "backup" ? <Loader2 className="animate-spin" /> : <DatabaseBackup />}
              Download Full Backup (JSON)
            </Button>
            <Button
              variant="outline"
              className="h-11 justify-start rounded-xl"
              disabled={busy !== null}
              onClick={() =>
                void run("orders", async () => {
                  const orders = await fetchAllOrders();
                  downloadCsv(`exotic-delights-orders-${fileStamp()}.csv`, ordersToCsvRows(orders));
                  return `Exported ${orders.length} orders`;
                })
              }
            >
              {busy === "orders" ? <Loader2 className="animate-spin" /> : <Download />}
              Export All Orders (CSV)
            </Button>
            <Button
              variant="outline"
              className="h-11 justify-start rounded-xl"
              disabled={busy !== null}
              onClick={() =>
                void run("payments", async () => {
                  const payments = await fetchAllPayments(5000);
                  downloadCsv(`exotic-delights-payments-${fileStamp()}.csv`, [
                    ["Date", "Order ID", "Customer", "Mobile", "Method", "Amount", "Notes"],
                    ...payments.map((p) => [
                      formatDateTime(p.payment_date),
                      p.order_code ?? "",
                      p.customer_name ?? "",
                      p.mobile ?? "",
                      PAYMENT_METHOD_SHORT[p.method],
                      p.amount,
                      p.notes ?? "",
                    ]),
                  ]);
                  return `Exported ${payments.length} payments`;
                })
              }
            >
              {busy === "payments" ? <Loader2 className="animate-spin" /> : <Download />}
              Export All Payments (CSV)
            </Button>
            <Button
              variant="outline"
              className="h-11 justify-start rounded-xl"
              disabled={busy !== null}
              onClick={() =>
                void run("customers", async () => {
                  const all = await fetchAllCustomers();
                  downloadCsv(`exotic-delights-customers-${fileStamp()}.csv`, [
                    ["Customer Name", "Mobile Number", "Address", "Orders", "Total Purchases", "Outstanding Balance"],
                    ...all.map((c) => [c.name, c.mobile, c.address, c.order_count, c.total_spent, c.outstanding_balance]),
                  ]);
                  return `Exported ${all.length} customers`;
                })
              }
            >
              {busy === "customers" ? <Loader2 className="animate-spin" /> : <Download />}
              Export All Customers (CSV)
            </Button>
            <Button
              variant="outline"
              className="h-11 justify-start rounded-xl"
              disabled={busy !== null}
              onClick={() =>
                void run("products", async () => {
                  const all = await fetchProducts();
                  downloadCsv(`exotic-delights-products-${fileStamp()}.csv`, [
                    ["Name", "Category", "Price", "Image URL", "Availability"],
                    ...all.map((p) => [p.name, p.category, p.price, p.image_url ?? "", p.is_available ? "In Stock" : "Out of Stock"]),
                  ]);
                  return `Exported ${all.length} products`;
                })
              }
            >
              {busy === "products" ? <Loader2 className="animate-spin" /> : <Download />}
              Export All Products (CSV)
            </Button>
          </div>
        </Section>

        <div className="space-y-5">
          <Section icon={Palette} title="Appearance">
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm text-muted-foreground">Switch between the light and dark theme.</p>
              <ThemeToggle />
            </div>
          </Section>

          <Section icon={ShieldCheck} title="Account">
            <p className="text-sm text-muted-foreground">Signed in as</p>
            <p className="font-medium">{user.email}</p>
            <Button variant="outline" className="mt-4 rounded-xl" onClick={() => void signOut()}>
              <LogOut /> Log Out
            </Button>
          </Section>
        </div>

        <Section icon={KeyRound} title="Change Password">
          <form onSubmit={(e) => void changePassword(e)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="current-password">Current password</Label>
              <Input id="current-password" type="password" autoComplete="current-password" maxLength={72} className="h-11 rounded-xl" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="next-password">New password</Label>
              <Input id="next-password" type="password" autoComplete="new-password" maxLength={72} className="h-11 rounded-xl" value={next} onChange={(e) => setNext(e.target.value)} />
            </div>
            {pwError && (
              <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
                {pwError}
              </p>
            )}
            <Button type="submit" className="rounded-xl" disabled={busy !== null}>
              {busy === "password" && <Loader2 className="animate-spin" />}
              Update Password
            </Button>
          </form>
        </Section>

        <Section icon={Wallet} title="Free Usage & Costs">
          <ul className="space-y-2.5 text-sm text-muted-foreground">
            <li>Storage uses your existing Supabase database (free tier, subject to provider limits).</li>
            <li>PDF invoices are generated directly inside your browser using free open-source libraries (<code>jsPDF</code>) — zero PDF API fees.</li>
            <li>WhatsApp sharing uses free Click-to-Chat (<code>wa.me</code>) and native device sharing — zero WhatsApp Business API or monthly messaging fees.</li>
            <li>No paid add-ons or subscriptions are activated. You can export all data as CSV/JSON anytime.</li>
          </ul>
        </Section>
      </div>
    </>
  );
}
