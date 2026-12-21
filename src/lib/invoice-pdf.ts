import type { Order } from "./data";
import {
  computeOrderFinancials,
  fallbackInvoiceNumber,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
  type BusinessSettings,
} from "./domain";
import { formatDate, formatQty } from "./format";
import { sortedItems } from "./orders";

function pdfMoney(value: number): string {
  // Using "Rs." in Helvetica PDF font ensures crisp glyph rendering everywhere without missing ₹ glyph boxes.
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
  return `Rs. ${formatted}`;
}

export function invoiceFilename(order: Order): string {
  const num = (order.invoice_number || fallbackInvoiceNumber(order.order_code, order.order_no)).replace(/[^\w-]+/g, "-");
  return `Invoice-${num}.pdf`;
}

async function loadImageAsDataUrl(url: string): Promise<{ dataUrl: string; format: "PNG" | "JPEG" } | null> {
  if (!url.trim()) return null;
  if (url.startsWith("data:image/png")) return { dataUrl: url, format: "PNG" };
  if (url.startsWith("data:image/jpeg") || url.startsWith("data:image/jpg")) return { dataUrl: url, format: "JPEG" };
  if (url.startsWith("data:image/")) return { dataUrl: url, format: "PNG" };
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const format: "PNG" | "JPEG" = blob.type.includes("png") ? "PNG" : "JPEG";
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === "string") resolve({ dataUrl: reader.result, format });
        else resolve(null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function generateInvoicePdf(order: Order, settings: BusinessSettings): Promise<{ blob: Blob; file: File; filename: string; invoiceNumber: string }> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;

  // Brand palette (matches cream, dark brown, subtle gold theme)
  const brown: [number, number, number] = [62, 42, 32];
  const gold: [number, number, number] = [184, 140, 62];
  const cream: [number, number, number] = [248, 243, 234];
  const muted: [number, number, number] = [110, 92, 80];
  const lineColor: [number, number, number] = [225, 214, 198];

  const invoiceNumber = order.invoice_number || fallbackInvoiceNumber(order.order_code, order.order_no);
  const items = sortedItems(order.order_items);
  const financials = computeOrderFinancials({
    subtotal: Number(order.total_amount ?? 0),
    discountAmount: Number(order.discount_amount ?? 0),
    taxRate: Number(order.tax_rate ?? 0),
    amountPaid: Number(order.amount_paid ?? 0),
  });

  // Header band
  doc.setFillColor(...brown);
  doc.rect(0, 0, pageWidth, 38, "F");
  doc.setFillColor(...gold);
  doc.rect(0, 38, pageWidth, 1.8, "F");

  let brandX = margin;
  if (settings.logo_url) {
    const img = await loadImageAsDataUrl(settings.logo_url);
    if (img) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(margin, 8, 22, 22, 2, 2, "F");
        doc.addImage(img.dataUrl, img.format, margin + 1.5, 9.5, 19, 19);
        brandX = margin + 27;
      } catch {
        brandX = margin;
      }
    }
  } else {
    doc.setFillColor(...gold);
    doc.roundedRect(margin, 10, 17, 17, 3, 3, "F");
    doc.setTextColor(...brown);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("ED", margin + 8.5, 20.5, { align: "center" });
    brandX = margin + 22;
  }

  doc.setTextColor(250, 245, 236);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text((settings.business_name || "EXOTIC DELIGHTS").toUpperCase(), brandX, 16.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(225, 212, 192);
  let metaY = 22;
  if (settings.address) {
    doc.text(settings.address.slice(0, 90), brandX, metaY);
    metaY += 4.2;
  }
  const contactParts: string[] = [];
  if (settings.mobile) contactParts.push(`Phone: ${settings.mobile}`);
  if (settings.email) contactParts.push(settings.email);
  if (contactParts.length > 0) {
    doc.text(contactParts.join("  |  "), brandX, metaY);
    metaY += 4.2;
  }
  if (settings.tax_enabled && settings.gstin && settings.gstin.trim() !== "") {
    doc.text(`${settings.tax_label || "GSTIN"}: ${settings.gstin.trim()}`, brandX, metaY);
  }

  // Right-side INVOICE title
  doc.setTextColor(235, 205, 138);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("INVOICE", pageWidth - margin, 17, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(245, 238, 226);
  doc.text(`#${invoiceNumber}`, pageWidth - margin, 23.5, { align: "right" });
  doc.text(`Date: ${formatDate(order.invoice_generated_at || order.order_date)}`, pageWidth - margin, 28.5, { align: "right" });

  // Bill To & Order Info Box
  const boxY = 47;
  doc.setFillColor(...cream);
  doc.setDrawColor(...lineColor);
  doc.roundedRect(margin, boxY, pageWidth - margin * 2, 30, 2.5, 2.5, "FD");

  doc.setTextColor(...muted);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("BILL TO", margin + 5, boxY + 7);
  doc.text("ORDER DETAILS", pageWidth / 2 + 5, boxY + 7);

  doc.setTextColor(...brown);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(order.customer_name, margin + 5, boxY + 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Mobile: ${order.mobile}`, margin + 5, boxY + 18.5);
  if (order.address) {
    const wrapped = doc.splitTextToSize(order.address, pageWidth / 2 - 20);
    doc.text(wrapped.slice(0, 2), margin + 5, boxY + 23.5);
  }

  doc.setFontSize(9);
  doc.text(`Order ID: ${order.order_code ?? "—"}`, pageWidth / 2 + 5, boxY + 13);
  doc.text(`Order Date: ${formatDate(order.order_date)}`, pageWidth / 2 + 5, boxY + 18.5);
  doc.text(`Payment Status: ${PAYMENT_STATUS_META[financials.paymentStatus].label}`, pageWidth / 2 + 5, boxY + 24);

  // Items table
  const tableBody = items.map((item, idx) => [
    String(idx + 1),
    item.product_name,
    formatQty(Number(item.quantity)),
    item.unit_price === null ? "—" : pdfMoney(Number(item.unit_price)),
    item.unit_price === null ? "—" : pdfMoney(Number(item.quantity) * Number(item.unit_price)),
  ]);

  autoTable(doc, {
    startY: boxY + 37,
    margin: { left: margin, right: margin },
    head: [["#", "Product Name", "Qty", "Unit Price", "Total"]],
    body: tableBody,
    theme: "plain",
    headStyles: {
      fillColor: brown,
      textColor: [250, 245, 236],
      fontStyle: "bold",
      fontSize: 9,
      cellPadding: 3.5,
    },
    bodyStyles: {
      textColor: brown,
      fontSize: 9,
      cellPadding: 3.2,
    },
    alternateRowStyles: {
      fillColor: [252, 249, 244],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: "auto" },
      2: { cellWidth: 20, halign: "right" },
      3: { cellWidth: 32, halign: "right" },
      4: { cellWidth: 34, halign: "right", fontStyle: "bold" },
    },
    styles: {
      lineColor: lineColor,
      lineWidth: 0.2,
    },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120) + 8;

  // Payment details box (left) and Totals box (right)
  const leftW = 86;
  const rightX = pageWidth - margin - 78;
  const summaryStartY = finalY > pageHeight - 75 ? (doc.addPage(), 20) : finalY;

  doc.setFillColor(...cream);
  doc.setDrawColor(...lineColor);
  doc.roundedRect(margin, summaryStartY, leftW, 34, 2.5, 2.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...muted);
  doc.text("PAYMENT SUMMARY", margin + 5, summaryStartY + 7);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...brown);
  const methodLabel = order.payment_method ? PAYMENT_METHOD_LABEL[order.payment_method] : "Not specified";
  doc.text(`Method: ${methodLabel}`, margin + 5, summaryStartY + 13.5);
  doc.text(`Status: ${PAYMENT_STATUS_META[financials.paymentStatus].label}`, margin + 5, summaryStartY + 19);
  doc.text(`Amount Paid: ${pdfMoney(financials.amountPaid)}`, margin + 5, summaryStartY + 24.5);
  doc.setFont("helvetica", "bold");
  doc.text(`Remaining Balance: ${pdfMoney(financials.balanceDue)}`, margin + 5, summaryStartY + 30);

  let ty = summaryStartY + 5;
  const row = (label: string, value: string, bold = false, accent = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(bold ? 10.5 : 9.2);
    if (accent) doc.setTextColor(...brown);
    else doc.setTextColor(...muted);
    doc.text(label, rightX + 3, ty);
    doc.setTextColor(...brown);
    doc.text(value, pageWidth - margin - 3, ty, { align: "right" });
    ty += bold ? 7 : 5.8;
  };

  row("Subtotal", pdfMoney(financials.subtotal));
  if (financials.discountAmount > 0) {
    row("Discount", `- ${pdfMoney(financials.discountAmount)}`);
  }
  if (financials.taxRate > 0 && financials.taxAmount > 0) {
    row(`${settings.tax_label || "GST"} (${financials.taxRate}%)`, pdfMoney(financials.taxAmount));
  }
  doc.setDrawColor(...gold);
  doc.setLineWidth(0.5);
  doc.line(rightX, ty - 2, pageWidth - margin, ty - 2);
  ty += 2.5;
  row("Grand Total", pdfMoney(financials.grandTotal), true, true);
  row("Amount Paid", pdfMoney(financials.amountPaid));
  row("Balance Due", pdfMoney(financials.balanceDue), true, true);

  if (order.notes && order.notes.trim() !== "") {
    const notesY = Math.max(summaryStartY + 42, ty + 6);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...muted);
    doc.text("NOTES", margin, notesY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(...brown);
    const wrapped = doc.splitTextToSize(order.notes, pageWidth - margin * 2);
    doc.text(wrapped.slice(0, 3), margin, notesY + 5);
  }

  // Footer thank you note
  const footerY = pageHeight - 20;
  doc.setDrawColor(...lineColor);
  doc.setLineWidth(0.3);
  doc.line(margin, footerY - 5, pageWidth - margin, footerY - 5);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(9.5);
  doc.setTextColor(...brown);
  doc.text(
    settings.thank_you_message || "Thank you for choosing Exotic Delights!",
    pageWidth / 2,
    footerY + 1,
    { align: "center" },
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...muted);
  doc.text(
    `${settings.business_name || "Exotic Delights"} · Computer-generated invoice`,
    pageWidth / 2,
    footerY + 6.5,
    { align: "center" },
  );

  const blob = doc.output("blob");
  const filename = invoiceFilename(order);
  const file = new File([blob], filename, { type: "application/pdf" });
  return { blob, file, filename, invoiceNumber };
}
