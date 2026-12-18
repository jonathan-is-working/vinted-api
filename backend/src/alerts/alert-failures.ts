/** Consecutive failed runs before an alert is reported: a one-off upstream blip stays silent. */
export const FAILED_RUNS_BEFORE_REPORT = 3;

export type AlertFailure = {
  /** Failures with the same code share one cause. */
  code: string;
  /** True when the cause hits every alert (Vinted, network, session), not only this alert's query. */
  global: boolean;
  cause: string;
  detail: string;
};

const NETWORK_ERROR_CODES = new Set([
  "ECONNABORTED",
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ERR_NETWORK"
]);

/** Explains an alert run error in plain language, keeping the raw message as detail. */
export function describeAlertError(err: unknown): AlertFailure {
  const e = (typeof err === "object" && err !== null ? err : {}) as {
    name?: unknown;
    code?: unknown;
    upstreamStatus?: unknown;
    response?: { status?: unknown };
  };
  const detail = err instanceof Error ? err.message : String(err);
  const status =
    typeof e.upstreamStatus === "number"
      ? e.upstreamStatus
      : typeof e.response?.status === "number"
        ? e.response.status
        : undefined;
  const code = typeof e.code === "string" ? e.code : undefined;

  const failure = (id: string, global: boolean, cause: string): AlertFailure => ({ code: id, global, cause, detail });

  if (detail.includes("cloudflare_challenge") || status === 401 || status === 403) {
    return failure("blocked", true, "Vinted bloque les requêtes (protection anti-bot ou accès refusé).");
  }
  if (status === 429) {
    return failure("rate_limited", true, "Vinted limite les requêtes : trop de recherches en peu de temps.");
  }
  if (detail === "RateLimiterQueueFull") {
    return failure("queue_full", true, "Trop de recherches en attente : trop d'alertes ou intervalles trop courts.");
  }
  if (status !== undefined && status >= 500) {
    return failure("upstream_down", true, `Vinted répond en erreur (HTTP ${status}) : le site est peut-être en panne.`);
  }
  if (detail.includes("catalog_state_not_found") || e.name === "ZodError") {
    return failure("unreadable", true, "La réponse de Vinted est illisible : le site a peut-être changé.");
  }
  if (/^(Vinted bootstrap|browserType\.|browserContext\.|page\.)/.test(detail)) {
    return failure("session", true, "Impossible d'ouvrir une session Vinted.");
  }
  if (code && NETWORK_ERROR_CODES.has(code)) {
    return failure("network", true, "Vinted est injoignable (réseau, DNS ou délai dépassé).");
  }
  if (status !== undefined) {
    return failure(`http_${status}`, false, `Vinted refuse la recherche de cette alerte (HTTP ${status}).`);
  }
  return failure("unknown", false, "Erreur inattendue pendant la recherche.");
}

/**
 * Decides when a failing alert is reported, so each problem reaches the chat once: an alert is
 * reported after FAILED_RUNS_BEFORE_REPORT consecutive failed runs, once per failure episode, and
 * a cause that hits every alert is reported once per chat until all the alerts it hit recover.
 */
export class AlertFailureTracker {
  private readonly failedRuns = new Map<string, number>();
  /** Incident key -> alerts counted in it. */
  private readonly incidents = new Map<string, Set<string>>();
  /** Alert -> incident it was counted in. */
  private readonly incidentOf = new Map<string, string>();

  /** Records a failed run. Returns true when this failure must be reported now. */
  recordFailure(alertId: string, chatKey: string, failure: AlertFailure): boolean {
    const failedRuns = (this.failedRuns.get(alertId) ?? 0) + 1;
    this.failedRuns.set(alertId, failedRuns);
    if (failedRuns < FAILED_RUNS_BEFORE_REPORT || this.incidentOf.has(alertId)) return false;

    const key = failure.global ? `${chatKey}|${failure.code}` : `${chatKey}|${failure.code}|${alertId}`;
    this.incidentOf.set(alertId, key);
    const members = this.incidents.get(key);
    if (members) {
      members.add(alertId);
      return false;
    }
    this.incidents.set(key, new Set([alertId]));
    return true;
  }

  /** Records a successful run, or forgets a stopped alert: its failure episode is over. */
  reset(alertId: string): void {
    this.failedRuns.delete(alertId);
    const key = this.incidentOf.get(alertId);
    if (key === undefined) return;
    this.incidentOf.delete(alertId);
    const members = this.incidents.get(key);
    members?.delete(alertId);
    if (members?.size === 0) this.incidents.delete(key);
  }
}
