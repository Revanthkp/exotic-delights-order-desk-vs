export interface ImportedProduct {
  name: string;
  category: string | null;
  price: number | null;
  image_url?: string | null;
  is_available?: boolean;
}

type Cell = string | number | boolean | Date | null | undefined;

function text(cell: Cell): string {
  return cell === null || cell === undefined ? "" : String(cell).trim();
}

function parsePrice(cell: Cell): number | null {
  const cleaned = text(cell).replace(/[₹,\s]|rs\.?/gi, "");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseAvailability(cell: Cell): boolean | undefined {
  const raw = text(cell).toLowerCase();
  if (raw === "") return undefined;
  if (["false", "no", "0", "out", "out of stock", "unavailable", "sold out"].includes(raw)) return false;
  if (["true", "yes", "1", "in", "in stock", "available"].includes(raw)) return true;
  return undefined;
}

function findColumn(header: string[], words: string[]): number {
  return header.findIndex((h) => words.some((w) => h.includes(w)));
}

/**
 * Turns spreadsheet rows into products. A heading row is recognised by a
 * "name" or "product" column; without one the columns are read as
 * name, category, price.
 */
export function rowsToProducts(rows: Cell[][]): ImportedProduct[] {
  const first = (rows[0] ?? []).map((c) => text(c).toLowerCase());
  let nameCol = findColumn(first, ["name", "product", "item"]);
  let categoryCol = -1;
  let priceCol = -1;
  let imageCol = -1;
  let availCol = -1;
  let body = rows;

  if (nameCol >= 0) {
    categoryCol = findColumn(first, ["category", "type", "group"]);
    priceCol = findColumn(first, ["price", "rate", "mrp", "amount"]);
    imageCol = findColumn(first, ["image", "photo", "picture", "img"]);
    availCol = findColumn(first, ["avail", "stock", "status"]);
    body = rows.slice(1);
  } else {
    nameCol = 0;
    categoryCol = 1;
    priceCol = 2;
  }

  const seen = new Set<string>();
  const products: ImportedProduct[] = [];
  for (const row of body) {
    const name = text(row[nameCol]).slice(0, 200);
    if (name === "") continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const category = categoryCol >= 0 ? text(row[categoryCol]).slice(0, 100) : "";
    const imageUrl = imageCol >= 0 ? text(row[imageCol]) : "";
    const avail = availCol >= 0 ? parseAvailability(row[availCol]) : undefined;
    const product: ImportedProduct = {
      name,
      category: category === "" ? null : category,
      price: priceCol >= 0 ? parsePrice(row[priceCol]) : null,
    };
    if (imageUrl !== "") product.image_url = imageUrl;
    if (avail !== undefined) product.is_available = avail;
    products.push(product);
  }
  return products;
}
