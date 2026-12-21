// Retry reads only. Permanent authentication/permission errors need user action.
export function retryHistoryRead(failureCount: number, error: unknown): boolean {
  if (failureCount >= 3) return false;
  if (error instanceof Error && error.name === "AbortError") return false;
  const status = (error as { status?: number } | null)?.status;
  return status === undefined || status === 408 || status === 429 || status >= 500;
}

export function historyRetryDelay(attempt: number, error: unknown): number {
  const headers = (error as { headers?: Headers } | null)?.headers;
  const value = headers?.get("retry-after");
  const seconds = value ? Number(value) : NaN;
  const dateDelay = value ? Date.parse(value) - Date.now() : NaN;
  const requested = Number.isFinite(seconds) ? seconds * 1000 : dateDelay;
  return Math.min(30_000, Math.max(1000, Number.isFinite(requested) ? requested : 1000 * 2 ** attempt));
}

export function historyErrorMessage(error: unknown): string {
  const status = (error as { status?: number } | null)?.status;
  if (status === 401) return "Your session needs refreshing. Sign in again to load your history.";
  if (status === 403) return "Your account does not have access to these records.";
  if (status === 429) return "History requests are temporarily limited. Wait a moment, then try again.";
  return "We couldn’t refresh your history. Check your connection and try again.";
}
