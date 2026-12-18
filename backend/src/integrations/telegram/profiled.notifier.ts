import { type ItemNotifier } from "../../notifications/item.notifier.js";
import { type TelegramProfilesRepo } from "../../telegram/profiles.repo.js";
import { TelegramNotifier } from "./telegram.notifier.js";

export class ProfiledTelegramNotifier implements ItemNotifier {
  constructor(
    private readonly profiles: TelegramProfilesRepo,
    private readonly fallback?: ItemNotifier
  ) {}

  /** The profile's chat, or the default chat without a profile. Never rejects: callers don't await. */
  private async target(profileId: string | null | undefined): Promise<ItemNotifier | undefined> {
    if (!profileId) return this.fallback;
    try {
      const profile = await this.profiles.get(profileId);
      return profile ? new TelegramNotifier({ botToken: profile.botToken, chatId: profile.chatId }) : undefined;
    } catch (err) {
      console.error("[telegram] profile lookup failed", {
        profileId,
        message: err instanceof Error ? err.message : String(err)
      });
      return undefined;
    }
  }

  async notifyNewItem(input: Parameters<ItemNotifier["notifyNewItem"]>[0]): Promise<void> {
    await (await this.target(input.profileId))?.notifyNewItem(input);
  }

  async notifyAlertFailure(input: Parameters<NonNullable<ItemNotifier["notifyAlertFailure"]>>[0]): Promise<void> {
    await (await this.target(input.profileId))?.notifyAlertFailure?.(input);
  }
}
