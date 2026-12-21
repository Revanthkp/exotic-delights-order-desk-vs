import { describe, expect, it } from "vitest";

import {
  buildWhatsAppChatUrl,
  buildWhatsAppInvoiceMessage,
  computeOrderFinancials,
  derivePaymentStatus,
  fallbackInvoiceNumber,
  formatInvoiceNumber,
  isValidWhatsAppPhone,
  isPendingDelivery,
  isValidImageUrl,
  toWhatsAppPhone,
} from "@/lib/domain";
import { rowsToProducts } from "@/lib/product-import";

describe("financial and payment calculations", () => {
  it("computes subtotal, discount, tax, grand total and remaining balance accurately", () => {
    const fin = computeOrderFinancials({
      subtotal: 5000,
      discountAmount: 0,
      taxRate: 0,
      amountPaid: 2000,
    });
    expect(fin.grandTotal).toBe(5000);
    expect(fin.amountPaid).toBe(2000);
    expect(fin.balanceDue).toBe(3000);
    expect(fin.paymentStatus).toBe("partially_paid");
  });

  it("applies discount before tax", () => {
    const fin = computeOrderFinancials({
      subtotal: 1000,
      discountAmount: 100,
      taxRate: 5,
      amountPaid: 0,
    });
    expect(fin.taxableAmount).toBe(900);
    expect(fin.taxAmount).toBe(45);
    expect(fin.grandTotal).toBe(945);
    expect(fin.balanceDue).toBe(945);
    expect(fin.paymentStatus).toBe("unpaid");
  });

  it("automatically marks Paid when full amount is received", () => {
    expect(derivePaymentStatus(5000, 0)).toBe("unpaid");
    expect(derivePaymentStatus(5000, 2000)).toBe("partially_paid");
    expect(derivePaymentStatus(5000, 5000)).toBe("paid");
    expect(derivePaymentStatus(5000, 5500)).toBe("paid");
  });

  it("clamps balance due at zero and caps discount at subtotal", () => {
    const fin = computeOrderFinancials({
      subtotal: 500,
      discountAmount: 900,
      taxRate: 0,
      amountPaid: 600,
    });
    expect(fin.discountAmount).toBe(500);
    expect(fin.grandTotal).toBe(0);
    expect(fin.balanceDue).toBe(0);
  });
});

describe("invoice numbering and WhatsApp sharing", () => {
  it("formats invoice numbers with configurable prefix and padding", () => {
    expect(formatInvoiceNumber("ED-INV-", 7, 5)).toBe("ED-INV-00007");
    expect(fallbackInvoiceNumber("ED-00042")).toBe("ED-INV-00042");
  });

  it("normalizes Indian phone numbers for wa.me", () => {
    expect(toWhatsAppPhone("9876543210")).toBe("919876543210");
    expect(toWhatsAppPhone("09876543210")).toBe("919876543210");
    expect(toWhatsAppPhone("+91 98765-43210")).toBe("919876543210");
    expect(isValidWhatsAppPhone("9876543210")).toBe(true);
    expect(isValidWhatsAppPhone("+1 202 555 0142")).toBe(true);
    expect(isValidWhatsAppPhone("")).toBe(false);
    expect(isValidWhatsAppPhone("12345")).toBe(false);
  });

  it("builds the exact customer-friendly WhatsApp message template", () => {
    const msg = buildWhatsAppInvoiceMessage({
      customerName: "Anitha",
      orderCode: "ED-00012",
      invoiceNumber: "ED-INV-00012",
      totalAmount: 5000,
      amountPaid: 2000,
      balanceDue: 3000,
      paymentStatus: "partially_paid",
      businessName: "Exotic Delights",
    });
    expect(msg).toContain("Hello Anitha,");
    expect(msg).toContain("Thank you for choosing Exotic Delights!");
    expect(msg).toContain("Order ID: ED-00012");
    expect(msg).toContain("Invoice Number: ED-INV-00012");
    expect(msg).toContain("Total Amount: ₹5,000");
    expect(msg).toContain("Amount Paid: ₹2,000");
    expect(msg).toContain("Remaining Balance: ₹3,000");
    expect(msg).toContain("Payment Status: Partially Paid");
    expect(msg).toContain("Team Exotic Delights.");

    const url = buildWhatsAppChatUrl("9876543210", msg);
    expect(url.startsWith("https://wa.me/919876543210?text=")).toBe(true);
  });
});

describe("delivery helpers and product import", () => {
  it("tracks pending delivery statuses correctly", () => {
    expect(isPendingDelivery("order_received")).toBe(true);
    expect(isPendingDelivery("packing")).toBe(true);
    expect(isPendingDelivery("ready_for_dispatch")).toBe(true);
    expect(isPendingDelivery("out_for_delivery")).toBe(true);
    expect(isPendingDelivery("delivered")).toBe(false);
    expect(isPendingDelivery("cancelled")).toBe(false);
  });

  it("validates image URLs safely", () => {
    expect(isValidImageUrl("https://www.exoticdelights.in/logo.png")).toBe(true);
    expect(isValidImageUrl("data:image/png;base64,abc")).toBe(true);
    expect(isValidImageUrl("javascript:alert(1)")).toBe(false);
    expect(isValidImageUrl("")).toBe(false);
  });

  it("imports optional Image URL and Availability columns", () => {
    const items = rowsToProducts([
      ["Name", "Category", "Price", "Image URL", "Availability"],
      ["Cashew - 1kg", "Dry Fruits", "1200", "https://example.com/cashew.jpg", "In Stock"],
      ["Rare Oil", "Cold pressed Oils", "500", "", "Out of Stock"],
    ]);
    expect(items).toEqual([
      {
        name: "Cashew - 1kg",
        category: "Dry Fruits",
        price: 1200,
        image_url: "https://example.com/cashew.jpg",
        is_available: true,
      },
      {
        name: "Rare Oil",
        category: "Cold pressed Oils",
        price: 500,
        is_available: false,
      },
    ]);
  });
});
