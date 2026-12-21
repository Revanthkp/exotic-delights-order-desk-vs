import { describe, expect, it } from "vitest";

import { parseCsv, toCsv } from "@/lib/csv";
import { draftTotal, ordersToCsvRows, validateOrder, type DraftItem, type OrderDraft } from "@/lib/orders";
import { rowsToProducts } from "@/lib/product-import";

const item = (over: Partial<DraftItem> = {}): DraftItem => ({
  key: "k",
  product_id: null,
  product_name: "Almonds - 1kg",
  quantity: "1",
  unit_price: "",
  ...over,
});

const draft = (over: Partial<OrderDraft> = {}): OrderDraft => ({
  customer_name: "Lakshmi",
  mobile: "9876543210",
  address: "",
  notes: "",
  items: [item()],
  ...over,
});

describe("order rules", () => {
  it("requires the customer name", () => {
    expect(validateOrder(draft({ customer_name: "  " }))).toMatch(/name/i);
  });

  it("requires a mobile number", () => {
    expect(validateOrder(draft({ mobile: "" }))).toMatch(/mobile/i);
    expect(validateOrder(draft({ mobile: "12345" }))).toMatch(/mobile/i);
  });

  it("never requires an address, a price or notes", () => {
    expect(validateOrder(draft({ address: "", notes: "" }))).toBeNull();
  });

  it("needs at least one product with a quantity", () => {
    expect(validateOrder(draft({ items: [item({ product_name: "" })] }))).toMatch(/product/i);
    expect(validateOrder(draft({ items: [item({ quantity: "0" })] }))).toMatch(/quantity/i);
  });

  it("accepts several products and ignores blank rows", () => {
    const items = [item(), item({ product_name: "Honey", quantity: "2", unit_price: "360" }), item({ product_name: "" })];
    expect(validateOrder(draft({ items }))).toBeNull();
  });

  it("totals quantity times price and counts unpriced products as zero", () => {
    const items = [item({ quantity: "2", unit_price: "360" }), item({ quantity: "3", unit_price: "" }), item({ quantity: "0.5", unit_price: "200" })];
    expect(draftTotal(items)).toBe(820);
  });
});

describe("exports and imports", () => {
  it("writes one CSV row per product and survives commas and quotes", () => {
    const rows = ordersToCsvRows([
      {
        order_code: "ED-00001",
        order_date: "2026-12-21T08:00:00Z",
        customer_name: 'Ravi "Anna", Kumar',
        mobile: "9876543210",
        address: null,
        notes: null,
        total_amount: 720,
        order_items: [
          { product_name: "Honey", quantity: 2, unit_price: 360, position: 1 },
          { product_name: "Almonds", quantity: 1, unit_price: null, position: 0 },
        ],
      },
    ]);
    expect(rows).toHaveLength(3);
    const back = parseCsv(toCsv(rows));
    expect(back[1]?.[2]).toBe('Ravi "Anna", Kumar');
    expect(back[1]?.[5]).toBe("Almonds");
    expect(back[2]?.[8]).toBe("720");
  });

  it("reads products from a sheet with headings in any order", () => {
    const products = rowsToProducts([
      ["Price", "Product Name", "Category"],
      ["₹1,300", "Almonds - 1kg", "Dry Fruits"],
      ["", "Plain item", ""],
      ["10", "almonds - 1KG", "Duplicate"],
    ]);
    expect(products).toEqual([
      { name: "Almonds - 1kg", category: "Dry Fruits", price: 1300 },
      { name: "Plain item", category: null, price: null },
    ]);
  });

  it("reads products from a sheet without headings as name, category, price", () => {
    expect(rowsToProducts([["Ghee 500g", "Groceries", 450]])).toEqual([{ name: "Ghee 500g", category: "Groceries", price: 450 }]);
  });
});
