import { chromium, type Browser, type BrowserContext } from "playwright";
import { type Env } from "../config/env.js";
import { type VintedSession } from "./session.types.js";

/** Cookie set by the Vinted web app for anonymous visitors; required by api.vinted.fr/svc-*. */
const ACCESS_TOKEN_COOKIE = "access_token_web";

function toCookieHeader(cookies: Array<{ name: string; value: string }>): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join("; ");
}

/**
 * Opens the Vinted home page in a real Chromium so Cloudflare and the web app set the
 * anonymous session cookies (`access_token_web`, `anon_id`, `__cf_bm`, ...), then returns
 * headers that let plain HTTP requests reuse that session.
 *
 * Note: the previous approach (calling `/api/v2/catalog/items` from inside the page and
 * capturing its headers) no longer works: that endpoint is now behind a Cloudflare
 * challenge, even for in-page requests.
 */
export async function bootstrapVintedSessionWithPlaywright(env: Env): Promise<VintedSession> {
  let browser: Browser | undefined;
  let context: BrowserContext | undefined;

  try {
    browser = await chromium.launch({ headless: true });

    // Headless Chromium advertises "HeadlessChrome" in its UA; present a regular Chrome UA so
    // the replayed requests look like the browser that obtained the cookies.
    const probe = await browser.newContext();
    const defaultUa = await (await probe.newPage()).evaluate(() => navigator.userAgent);
    await probe.close();
    const userAgent = defaultUa.replace("HeadlessChrome", "Chrome");

    context = await browser.newContext({
      locale: env.VINTED_LOCALE,
      userAgent,
      extraHTTPHeaders: { "accept-language": env.VINTED_ACCEPT_LANGUAGE }
    });
    const page = await context.newPage();

    // A Cloudflare interstitial answers 403/503 and is solved in-page, so the status alone
    // doesn't mean failure: wait for the session cookie instead.
    const res = await page.goto(env.VINTED_BOOTSTRAP_URL, {
      waitUntil: "domcontentloaded",
      timeout: env.VINTED_BOOTSTRAP_TIMEOUT_MS
    });
    const firstStatus = res?.status() ?? null;

    // The access token cookie can be set after DOMContentLoaded (or after a challenge).
    const deadline = Date.now() + Math.min(20_000, env.VINTED_BOOTSTRAP_TIMEOUT_MS);
    let cookies = await context.cookies();
    while (!cookies.some((c) => c.name === ACCESS_TOKEN_COOKIE) && Date.now() < deadline) {
      await page.waitForTimeout(250);
      cookies = await context.cookies();
    }
    if (!cookies.some((c) => c.name === ACCESS_TOKEN_COOKIE)) {
      throw new Error(
        `Vinted bootstrap did not receive the ${ACCESS_TOKEN_COOKIE} cookie (first HTTP status: ${firstStatus ?? "none"})`
      );
    }

    const anonId = cookies.find((c) => c.name === "anon_id")?.value;
    const headers: Record<string, string> = {
      accept: "application/json",
      locale: env.VINTED_LOCALE,
      "user-agent": userAgent,
      "accept-language": env.VINTED_ACCEPT_LANGUAGE,
      origin: new URL(env.VINTED_BOOTSTRAP_URL).origin,
      referer: env.VINTED_BOOTSTRAP_URL,
      cookie: toCookieHeader(cookies)
    };
    if (anonId) headers["x-anon-id"] = anonId;

    return { createdAt: Date.now(), headers };
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
  }
}
