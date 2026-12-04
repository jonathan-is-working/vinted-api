/**
 * Helpers to read the server-rendered state of Vinted's Next.js (App Router) pages.
 *
 * Since late 2026 the web catalog no longer calls `/api/v2/catalog/items` from the browser:
 * the item grid is rendered server-side and its data is streamed in the React Server
 * Components "flight" payload (`self.__next_f.push([1, "..."])` script tags). The old JSON
 * endpoint is now 404 / Cloudflare-challenged for non-browser clients, but the HTML page is not.
 */

const FLIGHT_CHUNK_RE = /self\.__next_f\.push\((\[.*?\])\)<\/script>/gs;

/** Concatenates the RSC flight payload embedded in a Next.js HTML page. */
export function extractNextFlight(html: string): string {
  let out = "";
  for (const m of html.matchAll(FLIGHT_CHUNK_RE)) {
    try {
      const chunk = JSON.parse(m[1]!) as unknown[];
      if (typeof chunk[1] === "string") out += chunk[1];
    } catch {
      // Ignore malformed / non-data chunks.
    }
  }
  return out;
}

/**
 * Finds `key` (e.g. `"items":`) in the flight text and parses the JSON object/array that
 * immediately follows it. Returns null when the key is absent or the value can't be parsed.
 */
export function extractJsonAfterKey<T = unknown>(flight: string, key: string, from = 0): T | null {
  let idx = flight.indexOf(key, from);
  while (idx >= 0) {
    const start = idx + key.length;
    const open = flight[start];
    if (open === "{" || open === "[") {
      const end = findBalancedEnd(flight, start);
      if (end > start) {
        try {
          return JSON.parse(flight.slice(start, end)) as T;
        } catch {
          // fall through to the next occurrence
        }
      }
    }
    idx = flight.indexOf(key, idx + key.length);
  }
  return null;
}

function findBalancedEnd(s: string, start: number): number {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/** RSC encodes `undefined` as the string "$undefined". */
export function rscValue<T>(v: T | "$undefined" | null | undefined): T | undefined {
  return v === "$undefined" || v == null ? undefined : (v as T);
}

export type SsrCatalogItem = {
  id: number;
  productItem: {
    id: number;
    title: string;
    url: string;
    price: { amount: string; currencyCode: string };
    thumbnailUrl?: string | null;
    photos?: Array<{ url: string; isMain?: boolean }> | "$undefined";
    itemBox?: { firstLine?: string | "$undefined"; secondLine?: string | "$undefined" } | "$undefined";
  };
};

export type SsrCatalogItems = {
  items: SsrCatalogItem[];
  pagination?: {
    current_page: number;
    per_page: number;
    total_entries: number;
    total_pages: number;
  };
};

/** Extracts the catalog item grid state (`"items":{"items":[...],"pagination":{...}}`). */
export function extractCatalogItems(html: string): SsrCatalogItems | null {
  const flight = extractNextFlight(html);
  if (!flight) return null;
  let from = 0;
  for (;;) {
    const idx = flight.indexOf('"items":{"items":[', from);
    if (idx < 0) return null;
    const parsed = extractJsonAfterKey<SsrCatalogItems>(flight, '"items":', idx);
    if (parsed && Array.isArray(parsed.items)) return parsed;
    from = idx + 1;
  }
}

const KNOWN_STATUSES = new Set(
  [
    "Neuf avec étiquette",
    "Neuf sans étiquette",
    "Très bon état",
    "Bon état",
    "Satisfaisant",
    "New with tags",
    "New without tags",
    "Very good",
    "Good",
    "Satisfactory"
  ].map((s) => s.toLowerCase())
);

/**
 * `itemBox.secondLine` is "<size> · <condition>" or just "<condition>" (no size, e.g. books).
 * `itemBox.firstLine` is the brand, or the title when the item has no brand.
 */
export function parseItemBox(item: SsrCatalogItem["productItem"]): {
  brand?: string;
  size?: string;
  status?: string;
} {
  const box = rscValue(item.itemBox);
  const clean = (v: string | undefined) => v?.replace(/\u00a0/g, " ").trim();
  const first = clean(rscValue(box?.firstLine));
  const second = clean(rscValue(box?.secondLine));

  const brand = first && first !== item.title.trim() ? first : undefined;

  let size: string | undefined;
  let status: string | undefined;
  if (second) {
    const parts = second.split(" · ").map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      status = parts[parts.length - 1];
      size = parts.slice(0, -1).join(" · ");
    } else if (parts.length === 1) {
      if (KNOWN_STATUSES.has(parts[0]!.toLowerCase())) status = parts[0];
      else size = parts[0];
    }
  }
  return { brand, size, status };
}
