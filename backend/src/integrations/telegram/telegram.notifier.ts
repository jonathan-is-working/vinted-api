import axios, { type AxiosInstance } from "axios";
import FormData from "form-data";
import https from "node:https";
import { type SearchItem } from "../../domain/search.types.js";
import { type AlertFailureReport } from "../../notifications/item.notifier.js";

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Truncates plain text before it is escaped, so markup is never cut in half. */
function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

const priceFormats = new Map<string, Intl.NumberFormat>();

function formatPrice(minor: number, currency: string): string {
  try {
    let format = priceFormats.get(currency);
    if (!format) {
      format = new Intl.NumberFormat("fr-FR", { style: "currency", currency, currencyDisplay: "narrowSymbol" });
      priceFormats.set(currency, format);
    }
    return format.format(minor / 100);
  } catch {
    // Intl throws a RangeError for a currency code it does not know.
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
}

/** Photo caption: price and title (linking to the listing), then brand, size and condition. */
export function formatItemCaption(item: SearchItem): string {
  const price = formatPrice(item.price.minor, item.price.currency);
  const title = truncate(item.title.trim() || "Voir l'annonce", 200);
  const details = [item.brand, item.size, item.condition]
    .map((value) => value?.trim())
    .filter((value): value is string => !!value);

  const lines = [`<b>${escapeHtml(price)}</b> · <a href="${escapeHtml(item.url)}">${escapeHtml(title)}</a>`];
  if (details.length) lines.push(escapeHtml(truncate(details.join(" · "), 200)));
  return lines.join("\n");
}

export function formatAlertFailure(report: AlertFailureReport): string {
  const heading = report.alertName
    ? `L'alerte « ${report.alertName} » ne fonctionne plus`
    : "Les alertes Vinted ne fonctionnent plus";
  return [
    `⚠️ <b>${escapeHtml(heading)}</b>`,
    escapeHtml(report.cause),
    `<code>${escapeHtml(truncate(report.detail, 300))}</code>`
  ].join("\n");
}

/**
 * Listings sent, or being sent, to each chat by this process. Live feeds, alerts and backfills
 * claim items separately, so without this one listing could reach the same chat twice.
 */
const sentToChat = new Set<string>();
const SENT_TO_CHAT_MAX = 5_000;

function claimChatItem(key: string): boolean {
  if (sentToChat.has(key)) return false;
  sentToChat.add(key);
  if (sentToChat.size > SENT_TO_CHAT_MAX) {
    for (const oldest of sentToChat) {
      sentToChat.delete(oldest);
      break;
    }
  }
  return true;
}

export type TelegramNotifierConfig = {
  botToken: string;
  chatId: string;
  disableWebPreview?: boolean;
};

/**
 * Sends only two kinds of messages: a listing (photo + caption) and an explicit alert failure report.
 */
export class TelegramNotifier {
  constructor(private readonly cfg: TelegramNotifierConfig) {}

  private http(): AxiosInstance {
    return axios.create({
      baseURL: `https://api.telegram.org/bot${this.cfg.botToken}`,
      timeout: 10_000,
      // Docker has no IPv6 route on this host; Telegram exposes AAAA records.
      httpsAgent: new https.Agent({ family: 4 })
    });
  }

  private async downloadImage(url: string): Promise<Buffer | null> {
    const MAX_ATTEMPTS = 5;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      try {
        const response = await axios.get<ArrayBuffer>(url, {
          responseType: "arraybuffer",
          timeout: 15_000,
          httpsAgent: new https.Agent({ family: 4 }),
          validateStatus: (status) => status >= 200 && status < 300
        });
        const contentType = String(response.headers["content-type"] ?? "").toLowerCase();
        const image = Buffer.from(response.data);
        if (!contentType.startsWith("image/") || image.length === 0) {
          throw new Error("InvalidImageResponse");
        }
        return image;
      } catch (err) {
        if (attempt === MAX_ATTEMPTS) {
          const code = (err as { code?: string } | null)?.code ?? "UNKNOWN";
          console.error("[telegram] image unavailable after retries; notification skipped", { url, code });
          return null;
        }
        // Exponential back-off: 500ms, 1s, 2s, 4s
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** (attempt - 1)));
      }
    }

    return null;
  }

  /** Fire-and-forget wrapper: attempts to send, never throws, never blocks the caller. */
  private sendAsync(fn: () => Promise<void>): void {
    fn().catch((err) => {
      const e = err as { code?: string; response?: { status?: number; data?: { description?: string } } } | null;
      // Telegram's description says why it refused the message (markup, blocked bot, rate limit...).
      console.error("[telegram] message not sent", {
        code: e?.code ?? "UNKNOWN",
        status: e?.response?.status,
        description: e?.response?.data?.description
      });
    });
  }

  notifyNewItem(input: {
    sourceType: "alert" | "query";
    sourceKey: string;
    item: SearchItem;
    sendPhoto?: boolean;
  }): void {
    const { item } = input;
    // Every item notification must include a usable image. Never fall back to a text-only message.
    if (!item.imageUrl || input.sendPhoto === false) return;
    const imageUrl = item.imageUrl;

    const sentKey = `${this.cfg.botToken}|${this.cfg.chatId}|${item.id}`;
    if (!claimChatItem(sentKey)) return;
    const caption = formatItemCaption(item);

    // Non-blocking: download + send run in the background; caller is never awaited.
    this.sendAsync(async () => {
      let sent = false;
      try {
        const image = await this.downloadImage(imageUrl);
        if (!image) return; // already logged inside downloadImage

        const form = new FormData();
        form.append("chat_id", this.cfg.chatId);
        form.append("photo", image, "vinted.jpg");
        form.append("caption", caption);
        form.append("parse_mode", "HTML");
        await this.http().post("/sendPhoto", form, { headers: form.getHeaders() });
        sent = true;
      } finally {
        // A listing that never reached the chat may still be sent later (e.g. by resend-missed).
        if (!sent) sentToChat.delete(sentKey);
      }
    });
  }

  notifyAlertFailure(report: AlertFailureReport): void {
    const text = formatAlertFailure(report);
    this.sendAsync(async () => {
      await this.http().post("/sendMessage", {
        chat_id: this.cfg.chatId,
        text,
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true }
      });
    });
  }
}
