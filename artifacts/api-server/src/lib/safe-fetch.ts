import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import type { LookupAddress } from "node:dns";
import type { Transform } from "node:stream";

export type SafeFetchErrorCode =
  | "INVALID_URL"
  | "UNSUPPORTED_PROTOCOL"
  | "CREDENTIALS_NOT_ALLOWED"
  | "UNSAFE_PORT"
  | "BLOCKED_DESTINATION"
  | "DNS_RESOLUTION_FAILED"
  | "TOO_MANY_REDIRECTS"
  | "INVALID_REDIRECT"
  | "UNSUPPORTED_CONTENT_TYPE"
  | "RESPONSE_TOO_LARGE"
  | "TIMEOUT"
  | "HTTP_ERROR"
  | "NETWORK_ERROR";

export class SafeFetchError extends Error {
  readonly code: SafeFetchErrorCode;
  readonly statusCode?: number;

  constructor(code: SafeFetchErrorCode, message: string, statusCode?: number) {
    super(message);
    this.name = "SafeFetchError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export type LookupFn = (
  hostname: string,
  options: { all: true },
) => Promise<LookupAddress[]>;

export interface SafeFetchOptions {
  signal?: AbortSignal;
  maxRedirects?: number;
  timeoutMs?: number;
  maxBytes?: number;
  allowedContentTypes?: string[];
  userAgent?: string;
  /** Injected for testing only */
  lookupFn?: LookupFn;
  /** Injected for testing only */
  httpRequestFn?: typeof http.request;
  /** Injected for testing only */
  httpsRequestFn?: typeof https.request;
}

export interface SafeFetchResult {
  url: string;
  status: number;
  contentType: string;
  body: string;
}

const DEFAULT_MAX_REDIRECTS = 3;
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024; // 2 MiB
const DEFAULT_ALLOWED_CONTENT_TYPES = [
  "text/html",
  "text/plain",
  "application/xhtml+xml",
];

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Checks whether an IPv4 address (4 octets) is non-public (private, loopback,
 * link-local, CGNAT, multicast, reserved, or unspecified).
 */
function isBlockedIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b, c] = parts;

  if (a === 0) return true; // 0.0.0.0/8 ("this" network)
  if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 (IETF protocol)
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmark)
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved)

  return false;
}

/**
 * Checks whether an IPv6 address is non-public (loopback, unspecified, ULA,
 * link-local, multicast, documentation, or IPv4-mapped non-public).
 */
function isBlockedIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase().split("%")[0];

  if (normalized === "::" || normalized === "::1") return true;

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (normalized.startsWith("::ffff:")) {
    const rest = normalized.slice(7);
    if (net.isIPv4(rest)) {
      return isBlockedIPv4(rest);
    }
    const hexParts = rest.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isBlockedIPv4(ipv4);
      }
    }
    return true;
  }

  const firstHextet = parseInt(normalized.split(":")[0] || "0", 16);
  if (Number.isNaN(firstHextet)) return true;

  if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 (ULA)
  if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
  if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)
  if (normalized.startsWith("2001:db8:") || normalized.startsWith("2001:0db8:")) {
    return true; // 2001:db8::/32 (documentation)
  }

  return false;
}

export function isPublicIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return !isBlockedIPv4(ip);
  if (version === 6) return !isBlockedIPv6(ip);
  return false;
}

/**
 * Validates URL syntax, protocol, credentials, port, and literal IP hosts.
 */
export function validateTargetUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SafeFetchError("INVALID_URL", "Invalid article URL format.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SafeFetchError(
      "UNSUPPORTED_PROTOCOL",
      "Only HTTP and HTTPS article URLs are supported.",
    );
  }

  if (parsed.username || parsed.password) {
    throw new SafeFetchError(
      "CREDENTIALS_NOT_ALLOWED",
      "Article URL cannot include embedded credentials.",
    );
  }

  if (parsed.port) {
    const allowedPort = parsed.protocol === "https:" ? "443" : "80";
    if (parsed.port !== allowedPort) {
      throw new SafeFetchError(
        "UNSAFE_PORT",
        "Article URL uses an unsupported port.",
      );
    }
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new SafeFetchError("INVALID_URL", "Invalid article URL hostname.");
  }

  if (hostname.toLowerCase() === "localhost" || hostname.toLowerCase().endsWith(".localhost")) {
    throw new SafeFetchError(
      "BLOCKED_DESTINATION",
      "Target URL destination is not allowed.",
    );
  }

  if (net.isIP(hostname) !== 0 && !isPublicIp(hostname)) {
    throw new SafeFetchError(
      "BLOCKED_DESTINATION",
      "Target URL destination is not allowed.",
    );
  }

  return parsed;
}

function defaultLookup(hostname: string, options: { all: true }): Promise<LookupAddress[]> {
  return dns.promises.lookup(hostname, options);
}

/**
 * Performs a single HTTP(S) request with connection-level DNS rebinding protection,
 * total timeout enforcement, and streaming decompressed size limits.
 */
async function executeSingleRequest(
  targetUrl: URL,
  deadlineMs: number,
  maxBytes: number,
  allowedContentTypes: string[],
  userAgent: string,
  lookupFn: LookupFn,
  httpRequestFn: typeof http.request,
  httpsRequestFn: typeof https.request,
  signal?: AbortSignal,
): Promise<{ status: number; location?: string; contentType: string; body: string }> {
  const remainingMs = deadlineMs - Date.now();
  if (remainingMs <= 0) {
    throw new SafeFetchError("TIMEOUT", "Timed out while fetching article URL.");
  }

  const isHttps = targetUrl.protocol === "https:";
  const requestFn = isHttps ? httpsRequestFn : httpRequestFn;

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finishError = (err: SafeFetchError) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      reject(err);
    };
    const abort = () => finishError(new SafeFetchError("TIMEOUT", "Article retrieval was cancelled."));
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener("abort", abort, { once: true });

    const customLookup: http.RequestOptions["lookup"] = (hostname, lookupOptions, callback) => {
      const respond = (addresses: LookupAddress[]) => {
        // Node's lookup callback has a different result shape when the agent
        // requests all address families (used by autoSelectFamily).
        if (lookupOptions?.all) {
          (callback as (err: NodeJS.ErrnoException | null, addresses?: LookupAddress[]) => void)(
            null,
            addresses,
          );
        } else {
          const chosen = addresses[0];
          callback(null, chosen.address, chosen.family);
        }
      };
      const fail = (error: SafeFetchError) => {
        if (lookupOptions?.all) {
          (callback as (err: NodeJS.ErrnoException | null, addresses?: LookupAddress[]) => void)(error);
        } else {
          callback(error, "", 4);
        }
      };
      const cleanHost = hostname.replace(/^\[|\]$/g, "");
      if (net.isIP(cleanHost) !== 0) {
        if (!isPublicIp(cleanHost)) {
          fail(new SafeFetchError("BLOCKED_DESTINATION", "Target URL destination is not allowed."));
          return;
        }
        respond([{ address: cleanHost, family: net.isIPv6(cleanHost) ? 6 : 4 }]);
        return;
      }

      lookupFn(cleanHost, { all: true })
        .then((addresses) => {
          if (!addresses || addresses.length === 0) {
            fail(new SafeFetchError("DNS_RESOLUTION_FAILED", "Could not resolve article hostname."));
            return;
          }
          for (const entry of addresses) {
            if (!isPublicIp(entry.address)) {
              fail(new SafeFetchError("BLOCKED_DESTINATION", "Target URL destination is not allowed."));
              return;
            }
          }
          respond(addresses);
        })
        .catch(() => {
          fail(new SafeFetchError("DNS_RESOLUTION_FAILED", "Could not resolve article hostname."));
        });
    };

    const req = requestFn(
      targetUrl,
      {
        method: "GET",
        headers: {
          accept: "text/html, text/plain;q=0.9, application/xhtml+xml;q=0.8",
          "accept-encoding": "gzip, deflate, br",
          "user-agent": userAgent,
        },
        lookup: customLookup,
      },
      (res) => {
        const status = res.statusCode ?? 0;

        if (REDIRECT_STATUSES.has(status)) {
          const location = res.headers.location;
          res.resume();
          if (settled) return;
          settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
          resolve({ status, location, contentType: "", body: "" });
          return;
        }

        if (status < 200 || status >= 300) {
          res.resume();
          finishError(
            new SafeFetchError(
              "HTTP_ERROR",
              `Could not fetch article URL (HTTP ${status}).`,
              status,
            ),
          );
          return;
        }

        const rawContentType = res.headers["content-type"] ?? "";
        const mediaType = rawContentType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
        const isAllowed =
          mediaType === "" ||
          allowedContentTypes.some((allowed) => mediaType === allowed);

        if (!isAllowed) {
          res.resume();
          finishError(
            new SafeFetchError(
              "UNSUPPORTED_CONTENT_TYPE",
              "The URL did not return readable HTML or plain text.",
            ),
          );
          return;
        }

        const encoding = (res.headers["content-encoding"] ?? "").toLowerCase().trim();
        let stream: NodeJS.ReadableStream = res;
        let decompressor: Transform | null = null;

        if (encoding === "gzip" || encoding === "x-gzip") {
          decompressor = zlib.createGunzip();
        } else if (encoding === "deflate") {
          decompressor = zlib.createInflate();
        } else if (encoding === "br") {
          decompressor = zlib.createBrotliDecompress();
        }

        if (decompressor) {
          stream = res.pipe(decompressor);
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        stream.on("data", (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > maxBytes) {
            req.destroy();
            res.destroy();
            if (decompressor) decompressor.destroy();
            finishError(
              new SafeFetchError(
                "RESPONSE_TOO_LARGE",
                "The article response exceeded the maximum allowed size.",
              ),
            );
            return;
          }
          chunks.push(chunk);
        });

        stream.on("end", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener("abort", abort);
          resolve({
            status,
            contentType: mediaType,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });

        stream.on("error", () => {
          req.destroy();
          finishError(
            new SafeFetchError("NETWORK_ERROR", "Failed while reading article response."),
          );
        });
      },
    );

    timer = setTimeout(() => {
      req.destroy();
      finishError(new SafeFetchError("TIMEOUT", "Timed out while fetching article URL."));
    }, remainingMs);

    req.on("error", (err: unknown) => {
      if (err instanceof SafeFetchError) {
        finishError(err);
        return;
      }
      finishError(
        new SafeFetchError("NETWORK_ERROR", "Unable to connect to the article URL."),
      );
    });

    req.end();
  });
}

/**
 * Securely fetches an HTML or plain-text article URL with SSRF protection,
 * DNS rebinding prevention, manual redirect validation, total timeout, and
 * streaming decompressed size limits.
 */
export async function safeFetchText(
  rawUrl: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const allowedContentTypes = options.allowedContentTypes ?? DEFAULT_ALLOWED_CONTENT_TYPES;
  const userAgent = options.userAgent ?? "FakeGuard/1.0 (+https://fakeguard.local)";
  const lookupFn = options.lookupFn ?? defaultLookup;
  const httpRequestFn = options.httpRequestFn ?? http.request;
  const httpsRequestFn = options.httpsRequestFn ?? https.request;

  const deadlineMs = Date.now() + timeoutMs;
  let currentUrl = validateTargetUrl(rawUrl);

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const result = await executeSingleRequest(
      currentUrl,
      deadlineMs,
      maxBytes,
      allowedContentTypes,
      userAgent,
      lookupFn,
      httpRequestFn,
      httpsRequestFn,
      options.signal,
    );

    if (REDIRECT_STATUSES.has(result.status)) {
      if (hop >= maxRedirects) {
        throw new SafeFetchError(
          "TOO_MANY_REDIRECTS",
          "Article URL exceeded the maximum number of redirects.",
        );
      }
      if (!result.location) {
        throw new SafeFetchError(
          "INVALID_REDIRECT",
          "Article URL returned an invalid redirect.",
        );
      }
      let nextUrlStr: string;
      try {
        nextUrlStr = new URL(result.location, currentUrl).toString();
      } catch {
        throw new SafeFetchError(
          "INVALID_REDIRECT",
          "Article URL returned an invalid redirect.",
        );
      }
      currentUrl = validateTargetUrl(nextUrlStr);
      continue;
    }

    return {
      url: currentUrl.toString(),
      status: result.status,
      contentType: result.contentType,
      body: result.body,
    };
  }

  throw new SafeFetchError(
    "TOO_MANY_REDIRECTS",
    "Article URL exceeded the maximum number of redirects.",
  );
}
