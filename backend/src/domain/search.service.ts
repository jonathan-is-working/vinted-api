import { type Env } from "../config/env.js";
import { type VintedClient } from "../upstream/vinted.client.js";
import { type SearchQuery, type SearchResponse } from "./search.types.js";

function priceToMinor(amount: string): number {
  // Vinted gives strings like "40.0". Normalize to minor units (cents).
  const n = Number(amount);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

function pickImageUrl(vintedItem: {
  photo?: { url: string } | undefined;
  photos?: Array<{ url: string; is_main?: boolean | undefined }> | undefined;
}): string | null {
  if (vintedItem.photo?.url) return vintedItem.photo.url;
  const mainPhoto = vintedItem.photos?.find((p) => p.is_main);
  if (mainPhoto?.url) return mainPhoto.url;
  const first = vintedItem.photos?.[0];
  return first?.url ?? null;
}

export class SearchService {
  constructor(
    private readonly vinted: VintedClient,
    private readonly env: Env
  ) {}

  async search(input: SearchQuery, _opts?: { fillToPerPage?: boolean }): Promise<SearchResponse> {
    const priceFrom =
      typeof input.priceMin === "number" ? Math.floor(input.priceMin / 100) : undefined;
    const priceTo =
      typeof input.priceMax === "number" ? Math.ceil(input.priceMax / 100) : undefined;

    const order =
      input.sort === "relevance"
        ? this.env.VINTED_ORDER
        : input.sort === "newest"
          ? "newest_first"
          : input.sort === "price_asc"
            ? "price_low_to_high"
            : "price_high_to_low";

    type MappedItem = {
      id: number;
      title: string;
      price: { minor: number; currency: string };
      imageUrl: string | null;
      url: string;
      brand: string | null;
      size: string | null;
      condition: string | null;
      createdAt: number | null;
    };

    const mapItems = (items: Array<any>): MappedItem[] =>
      items.map((it) => ({
        id: it.id,
        title: it.title,
        price: { minor: priceToMinor(it.price.amount), currency: it.price.currency_code },
        imageUrl: pickImageUrl(it),
        url: it.url,
        brand: it.brand_title ?? null,
        size: it.size_title ?? null,
        condition: it.status ?? null,
        createdAt: typeof it.created_at_ts === "number" ? it.created_at_ts * 1000 : null
      }));

    const facetCounts = (values: Array<string | null>) => {
      const map = new Map<string, number>();
      for (const v of values) {
        if (!v) continue;
        map.set(v, (map.get(v) ?? 0) + 1);
      }
      return [...map.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
    };

    const matchOpt = (needle: string | undefined, hay: string | null) => {
      if (!needle) return true;
      return (hay ?? "").toLowerCase() === needle.toLowerCase();
    };

    const applyLocalFilters = (items: MappedItem[]) =>
      items.filter(
        (i) =>
          matchOpt(input.brand, i.brand) &&
          matchOpt(input.size, i.size) &&
          matchOpt(input.condition, i.condition)
      );

    const upstream = await this.vinted.searchCatalogItems({
      searchText: input.q,
      page: input.page,
      perPage: input.perPage,
      order,
      priceFrom,
      priceTo,
      currency: input.currency,
      catalogIds: input.catalogIds,
      brandIds: input.brandIds,
      sizeIds: input.sizeIds,
      sizeIds7: input.sizeIds7,
      sizeIds4: input.sizeIds4,
      sizeIds14: input.sizeIds14,
      sizeIds53: input.sizeIds53,
      sizeIds64: input.sizeIds64,
      sizeIds38: input.sizeIds38,
      sizeIds52: input.sizeIds52,
      sizeIds60: input.sizeIds60,
      sizeIds61: input.sizeIds61,
      sizeIds62: input.sizeIds62,
      sizeIds63: input.sizeIds63,
      sizeIds73: input.sizeIds73,
      sizeIds74: input.sizeIds74,
      sizeIds75: input.sizeIds75,
      sizeIds77: input.sizeIds77,
      statusIds: input.statusIds,
      colorIds: input.colorIds,
      materialIds: input.materialIds
    });

    const mapped = mapItems(upstream.items);
    const filtered = applyLocalFilters(mapped);
    const facets = {
      brands: facetCounts(mapped.map((i) => i.brand)),
      sizes: facetCounts(mapped.map((i) => i.size)),
      conditions: facetCounts(mapped.map((i) => i.condition))
    };

    return {
      items: filtered,
      page: upstream.pagination?.current_page ?? input.page,
      perPage: input.perPage,
      totalPages: upstream.pagination?.total_pages ?? null,
      totalItems: upstream.pagination?.total_entries ?? null,
      facets
    };
  }
}
