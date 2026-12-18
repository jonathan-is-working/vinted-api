import { type SearchItem } from "../domain/search.types.js";

/** An alert that keeps failing, explained in plain language. */
export type AlertFailureReport = {
  /** Set when only this alert is affected; omitted when the cause hits every alert. */
  alertName?: string;
  /** What went wrong, in plain language. */
  cause: string;
  /** The raw error, for diagnosis. */
  detail: string;
};

export type ItemNotifier = {
  notifyNewItem(input: {
    sourceType: "alert" | "query";
    sourceKey: string;
    item: SearchItem;
    sendPhoto?: boolean;
    profileId?: string | null;
  }): void | Promise<void>;
  /** Reports a failing alert to the chat that receives its items. */
  notifyAlertFailure?(input: AlertFailureReport & { profileId?: string | null }): void | Promise<void>;
};
