import { fetchAllCustomers, fetchAllOrders, fetchAllPayments, fetchBusinessSettings, fetchProducts } from "./data";
import { downloadJson, fileStamp } from "./download";

const KEY = "ed-last-backup";

export function lastBackupAt(): Date | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? new Date(raw) : null;
  } catch {
    return null;
  }
}

/** One file holding every product, customer, order, payment and business setting. */
export async function downloadFullBackup() {
  const [products, customers, orders, payments, settings] = await Promise.all([
    fetchProducts(),
    fetchAllCustomers(),
    fetchAllOrders(),
    fetchAllPayments(5000),
    fetchBusinessSettings(),
  ]);
  downloadJson(`exotic-delights-backup-${fileStamp()}.json`, {
    business: settings.business_name || "Exotic Delights",
    exported_at: new Date().toISOString(),
    counts: {
      products: products.length,
      customers: customers.length,
      orders: orders.length,
      payments: payments.length,
    },
    settings,
    products,
    customers,
    orders,
    payments,
  });
  try {
    localStorage.setItem(KEY, new Date().toISOString());
  } catch {
    // The reminder date is a convenience only.
  }
  return {
    products: products.length,
    customers: customers.length,
    orders: orders.length,
    payments: payments.length,
  };
}
