import axios, { type AxiosInstance } from "axios";
import { type Env } from "../config/env.js";
import { type VintedSessionManager } from "../session/session.manager.js";
import { RateLimiter } from "./rate_limiter.js";
import {
  VintedCatalogItemsResponseSchema,
  VintedCatalogFiltersResponseSchema,
  VintedFilterSearchResponseSchema,
  VintedBrandResponseSchema,
  VintedFacetedCategoriesResponseSchema,
  VintedFilterFacetsResponseSchema,
  type VintedCatalogItemsResponse,
  type VintedCatalogFiltersResponse,
  type VintedFilterSearchResponse,
  type VintedBrandResponse,
  type VintedFacetedCategoriesResponse,
  type VintedFilterFacetsResponse
} from "./vinted.schemas.js";
import {
  extractCatalogItems,
  parseItemBox,
  rscValue,
  type SsrCatalogItem,
  type SsrCatalogItems
} from "./vinted.ssr.js";

/** Items per server-rendered catalog page (not configurable through the URL). */
const SSR_PAGE_SIZE = 96;

const GROUPED_SIZE_KEYS = [
  "sizeIds4", "sizeIds7", "sizeIds14", "sizeIds38", "sizeIds52", "sizeIds53", "sizeIds60",
  "sizeIds61", "sizeIds62", "sizeIds63", "sizeIds64", "sizeIds73", "sizeIds74", "sizeIds75", "sizeIds77"
] as const;

type FilterSelection = {
  catalogIds?: number[];
  sizeIds?: number[];
  brandIds?: number[];
  statusIds?: number[];
  colorIds?: number[];
  materialIds?: number[];
};

/** Size facets come grouped (`{ id: "WOMEN-LT", options: [...] }`); flatten to leaf options. */
function flattenGroupedOptions(data: any): any {
  if (!data || !Array.isArray(data.options)) return data;
  const out: any[] = [];
  const visit = (o: any) => {
    if (Array.isArray(o?.options) && o.options.length) o.options.forEach(visit);
    else out.push(o);
  };
  data.options.forEach(visit);
  return { ...data, options: out };
}

export type VintedSearchParams = {
  searchText: string;
  page: number;
  perPage: number;
  order: string;
  priceFrom?: number;
  priceTo?: number;
  currency?: string;
  catalogIds?: number[];
  brandIds?: number[];
  sizeIds?: number[];
  // Grouped sizes as used by Vinted web UI filters.
  sizeIds4?: number[];
  sizeIds14?: number[];
  sizeIds7?: number[];
  sizeIds53?: number[];
  sizeIds64?: number[];
  sizeIds38?: number[];
  sizeIds52?: number[];
  sizeIds60?: number[];
  sizeIds61?: number[];
  sizeIds62?: number[];
  sizeIds63?: number[];
  sizeIds73?: number[];
  sizeIds74?: number[];
  sizeIds75?: number[];
  sizeIds77?: number[];
  statusIds?: number[];
  colorIds?: number[];
  materialIds?: number[];
};

export class VintedClient {
  private readonly http: AxiosInstance;
  private readonly limiter: RateLimiter;
  /** e.g. https://www.vinted.fr (web pages, legacy /api/v2 endpoints). */
  private readonly webOrigin: string;
  /** e.g. https://api.vinted.fr (svc-* microservices used by the web frontend). */
  private readonly apiOrigin: string;

  constructor(
    private readonly env: Env,
    private readonly sessions: VintedSessionManager
  ) {
    const web = new URL(env.VINTED_BOOTSTRAP_URL);
    this.webOrigin = web.origin;
    this.apiOrigin = `${web.protocol}//${web.hostname.replace(/^www\./, "api.")}`;

    this.http = axios.create({
      baseURL: this.webOrigin,
      timeout: 20_000,
      // Catalog pages are ~4MB of HTML.
      maxContentLength: 32 * 1024 * 1024,
      headers: {
        accept: "application/json",
        locale: env.VINTED_LOCALE
      }
    });

    this.limiter = new RateLimiter({
      maxConcurrent: env.VINTED_MAX_CONCURRENCY,
      minSpacingMs: env.VINTED_MIN_SPACING_MS,
      maxQueue: 50
    });
  }

  private async getSessionHeaders(): Promise<Record<string, string>> {
    const session = await this.sessions.getSession();
    return session.headers;
  }

  private isUnauthorized(status: number): boolean {
    return status === 401 || status === 403;
  }

  private async getWithBackoff(
    path: string,
    headers: Record<string, string>,
    opts?: { responseType?: "json" | "text" }
  ) {
    const attempt = async () =>
      this.limiter.run(() =>
        this.http.get(path, {
          headers,
          responseType: opts?.responseType,
          validateStatus: () => true
        })
      );

    let res = await attempt();

    // Handle rate limiting: respect Retry-After when present, otherwise cooldown.
    if (res.status === 429) {
      const retryAfter = res.headers?.["retry-after"];
      const parsed = typeof retryAfter === "string" ? Number(retryAfter) : NaN;
      const ms =
        Number.isFinite(parsed) && parsed > 0
          ? Math.min(10 * 60_000, Math.floor(parsed * 1000))
          : this.env.VINTED_COOLDOWN_ON_429_MS;
      this.limiter.setCooldown(ms);

      // Don't immediately hammer again: only retry once and only if server provided Retry-After.
      if (Number.isFinite(parsed) && parsed > 0) {
        res = await attempt();
      }
    }

    return res;
  }

  private async getJsonWithRetry<T>(path: string, opts?: { responseType?: "json" | "text" }): Promise<{ res: any; data: T }> {
    const make = async () => {
      const headers = await this.getSessionHeaders();
      return this.getWithBackoff(
        path,
        opts?.responseType === "text" ? { ...headers, accept: "text/html,application/xhtml+xml" } : headers,
        opts
      );
    };
    let res = await make();
    if (this.isUnauthorized(res.status)) {
      await this.sessions.getSession({ forceRefresh: true, reason: "upstream_unauthorized" });
      res = await make();
    }
    return { res, data: res.data as T };
  }

  private upstreamError(res: { status: number; statusText?: string; data?: unknown }, reason?: string): Error {
    const err = new Error(
      `Vinted upstream error: ${res.status} ${res.statusText ?? ""}${reason ? ` (${reason})` : ""}`.trim()
    );
    (err as any).upstreamStatus = res.status;
    (err as any).upstreamBody = typeof res.data === "string" ? res.data.slice(0, 500) : res.data;
    return err;
  }

  /**
   * Fetches one server-rendered catalog page (always 96 items) and parses its RSC state.
   * Throws when Vinted served a block/challenge page instead of the catalog.
   */
  private async fetchCatalogPage(qp: URLSearchParams): Promise<SsrCatalogItems> {
    const path = `/catalog?${qp.toString()}`;
    const make = async () =>
      this.getWithBackoff(
        path,
        { ...(await this.getSessionHeaders()), accept: "text/html,application/xhtml+xml" },
        { responseType: "text" }
      );

    let res = await make();
    let parsed = res.status === 200 ? extractCatalogItems(String(res.data)) : null;
    if (!parsed && (this.isUnauthorized(res.status) || res.status === 200)) {
      // Challenge page / missing state: refresh the browser session and retry once.
      await this.sessions.getSession({ forceRefresh: true, reason: "upstream_unauthorized" });
      res = await make();
      parsed = res.status === 200 ? extractCatalogItems(String(res.data)) : null;
    }
    if (!parsed) {
      const challenged = res.headers?.["cf-mitigated"] === "challenge";
      throw this.upstreamError(
        res,
        challenged ? "cloudflare_challenge" : res.status === 200 ? "catalog_state_not_found" : undefined
      );
    }
    return parsed;
  }

  private mapSsrItem(it: SsrCatalogItem) {
    const p = it.productItem;
    const { brand, size, status } = parseItemBox(p);
    const photos = (rscValue(p.photos) ?? [])
      .filter((ph) => typeof ph?.url === "string")
      // RSC may encode a missing flag as the string "$undefined": keep booleans only.
      .map((ph) => ({ url: ph.url, is_main: typeof ph.isMain === "boolean" ? ph.isMain : undefined }));
    const main = photos.find((ph) => ph.is_main)?.url ?? photos[0]?.url ?? rscValue(p.thumbnailUrl ?? undefined);
    return {
      id: p.id ?? it.id,
      title: p.title,
      url: new URL(p.url, this.webOrigin).toString(),
      price: { amount: p.price.amount, currency_code: p.price.currencyCode },
      brand_title: brand,
      size_title: size,
      status,
      photo: main ? { url: main } : undefined,
      photos
    };
  }

  async searchCatalogItems(params: VintedSearchParams): Promise<VintedCatalogItemsResponse> {
    const qp = new URLSearchParams();
    qp.set("search_text", params.searchText);
    qp.set("order", params.order);
    if (typeof params.priceFrom === "number") qp.set("price_from", String(params.priceFrom));
    if (typeof params.priceTo === "number") qp.set("price_to", String(params.priceTo));
    if (params.currency) qp.set("currency", params.currency);
    for (const id of params.catalogIds ?? []) qp.append("catalog[]", String(id));
    for (const id of params.brandIds ?? []) qp.append("brand_ids[]", String(id));
    // The web catalog only understands `size_ids[]`; grouped `size_ids_N[]` params are ignored,
    // so fold every size group into it (ids are globally unique).
    const sizeIds = new Set<number>([
      ...(params.sizeIds ?? []),
      ...GROUPED_SIZE_KEYS.flatMap((k) => params[k] ?? [])
    ]);
    for (const id of sizeIds) qp.append("size_ids[]", String(id));
    for (const id of params.statusIds ?? []) qp.append("status_ids[]", String(id));
    for (const id of params.colorIds ?? []) qp.append("color_ids[]", String(id));
    for (const id of params.materialIds ?? []) qp.append("material_ids[]", String(id));

    // The SSR page size is fixed by Vinted; emulate the requested page/perPage on top of it.
    const perPage = Math.max(1, Math.min(params.perPage, SSR_PAGE_SIZE));
    const startIndex = (Math.max(1, params.page) - 1) * perPage;
    const locate = (pageSize: number) => ({
      upstreamPage: Math.floor(startIndex / pageSize) + 1,
      offset: startIndex % pageSize
    });

    const pageQp = (n: number) => {
      const q = new URLSearchParams(qp);
      q.set("page", String(n));
      return q;
    };

    let { upstreamPage: firstUpstreamPage, offset } = locate(SSR_PAGE_SIZE);
    let first = await this.fetchCatalogPage(pageQp(firstUpstreamPage));
    // Trust the page size Vinted reports; if it ever differs from ours, re-locate the window.
    const reported = first.pagination?.per_page;
    const upstreamPerPage = typeof reported === "number" && reported > 0 ? reported : SSR_PAGE_SIZE;
    if (upstreamPerPage !== SSR_PAGE_SIZE) {
      const loc = locate(upstreamPerPage);
      offset = loc.offset;
      if (loc.upstreamPage !== firstUpstreamPage) {
        firstUpstreamPage = loc.upstreamPage;
        first = await this.fetchCatalogPage(pageQp(firstUpstreamPage));
      }
    }
    const items = [...first.items];
    const totalPagesUpstream = first.pagination?.total_pages;
    if (
      offset + perPage > items.length &&
      items.length >= upstreamPerPage &&
      (totalPagesUpstream == null || firstUpstreamPage < totalPagesUpstream)
    ) {
      const next = await this.fetchCatalogPage(pageQp(firstUpstreamPage + 1));
      items.push(...next.items);
    }

    const totalEntries = first.pagination?.total_entries;
    return VintedCatalogItemsResponseSchema.parse({
      items: items.slice(offset, offset + perPage).map((it) => this.mapSsrItem(it)),
      pagination:
        typeof totalEntries === "number"
          ? {
              current_page: params.page,
              per_page: perPage,
              total_entries: totalEntries,
              total_pages: Math.ceil(totalEntries / perPage)
            }
          : undefined
    });
  }

  /** `attribute_ids[...]` params used by the `svc-filters` service. */
  private filterAttributes(qp: URLSearchParams, p: FilterSelection): void {
    const join = (ids?: number[]) => (ids?.length ? ids.join(",") : "");
    qp.set("attribute_ids[catalog]", join(p.catalogIds));
    qp.set("attribute_ids[size]", join(p.sizeIds));
    qp.set("attribute_ids[brand]", join(p.brandIds));
    qp.set("attribute_ids[status]", join(p.statusIds));
    qp.set("attribute_ids[color]", join(p.colorIds));
    qp.set("attribute_ids[material]", join(p.materialIds));
  }

  private async getFiltersService<T>(path: string, qp: URLSearchParams): Promise<T> {
    const url = `${this.apiOrigin}/svc-filters${path}?${qp.toString()}`;
    const { res, data } = await this.getJsonWithRetry<any>(url);
    if (res.status < 200 || res.status >= 300) throw this.upstreamError({ ...res, data });
    return data as T;
  }

  async getCatalogFilters(params: FilterSelection & {
    searchText?: string;
    currency: string;
    order: string;
  }): Promise<VintedCatalogFiltersResponse> {
    const qp = new URLSearchParams();
    qp.set("search_text", params.searchText ?? "");
    qp.set("order", params.order);
    qp.set("currency", params.currency);
    this.filterAttributes(qp, params);
    return VintedCatalogFiltersResponseSchema.parse(await this.getFiltersService("/filters", qp));
  }

  async getFacetedCategories(params: FilterSelection & {
    currency: string;
  }): Promise<VintedFacetedCategoriesResponse> {
    const qp = new URLSearchParams();
    qp.set("search_text", "");
    qp.set("currency", params.currency);
    this.filterAttributes(qp, params);
    return VintedFacetedCategoriesResponseSchema.parse(
      await this.getFiltersService("/faceted_categories", qp)
    );
  }

  async getFilterFacets(params: FilterSelection & {
    filterCode: string;
    searchText: string;
    currency: string;
  }): Promise<VintedFilterFacetsResponse> {
    const qp = new URLSearchParams();
    qp.set("search_text", params.searchText);
    qp.set("currency", params.currency);
    this.filterAttributes(qp, params);
    qp.set("filter_code", params.filterCode);
    const data = await this.getFiltersService<any>("/filters/facets", qp);
    return VintedFilterFacetsResponseSchema.parse(flattenGroupedOptions(data));
  }

  async searchFilterOptions(params: FilterSelection & {
    filterSearchCode: string;
    searchText: string;
    currency: string;
  }): Promise<VintedFilterSearchResponse> {
    // `searchText` is the text typed in the filter's search box (e.g. a brand name).
    const qp = new URLSearchParams();
    qp.set("search_text", "");
    qp.set("currency", params.currency);
    this.filterAttributes(qp, params);
    qp.set("filter_search_code", params.filterSearchCode);
    qp.set("filter_search_text", params.searchText);
    const data = await this.getFiltersService<any>("/filters/search", qp);
    return VintedFilterSearchResponseSchema.parse(flattenGroupedOptions(data));
  }

  async getBrand(id: number): Promise<VintedBrandResponse> {
    const path = `/api/v2/brands/${id}`;
    const { res, data } = await this.getJsonWithRetry<any>(path);
    if (res.status < 200 || res.status >= 300) {
      const err = new Error(`Vinted upstream error: ${res.status} ${res.statusText}`);
      (err as any).upstreamStatus = res.status;
      (err as any).upstreamBody = data;
      throw err;
    }
    return VintedBrandResponseSchema.parse(data);
  }

  async getItemHtml(id: number): Promise<{ html: string; finalUrl: string | null }> {
    // We intentionally fetch the public item HTML (not API) as a fallback when the item-details API
    // is not observable. Requires valid session cookies/headers.
    const path = `/items/${id}`;
    const { res, data } = await this.getJsonWithRetry<any>(path, { responseType: "text" });
    if (res.status < 200 || res.status >= 300) {
      const err = new Error(`Vinted upstream error: ${res.status} ${res.statusText}`);
      (err as any).upstreamStatus = res.status;
      (err as any).upstreamBody = data;
      throw err;
    }
    return {
      html: typeof data === "string" ? data : String(data),
      finalUrl: (res.request as any)?.res?.responseUrl ?? null
    };
  }
}
