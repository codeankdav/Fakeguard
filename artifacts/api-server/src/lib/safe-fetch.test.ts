import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import zlib from "node:zlib";
import type http from "node:http";
import { safeFetchText, SafeFetchError, isPublicIp } from "./safe-fetch.ts";

function createMockRequestFn(
  handler: (
    url: URL,
    options: http.RequestOptions,
    onResponse: (res: http.IncomingMessage) => void,
  ) => void,
): typeof http.request {
  return ((url: any, options: any, cb: any) => {
    const req = new EventEmitter() as any;
    req.destroyed = false;
    req.destroy = () => {
      req.destroyed = true;
    };
    req.end = () => {
      // Run custom lookup if provided to test connection-level DNS rebinding protection
      if (typeof options.lookup === "function") {
        const parsed = url instanceof URL ? url : new URL(String(url));
        const host = parsed.hostname.replace(/^\[|\]$/g, "");
        // Exercise Node's autoSelectFamily callback contract. With all:true,
        // lookup must return LookupAddress[], not an address/family tuple.
        options.lookup(host, { all: true }, (err: Error | null, addresses: any) => {
          if (err) {
            req.emit("error", err);
            return;
          }
          if (!Array.isArray(addresses) || addresses.length !== 2) {
            req.emit("error", new Error("lookup all:true must return every validated address"));
            return;
          }
          handler(parsed, options, cb);
        });
      } else {
        handler(url instanceof URL ? url : new URL(String(url)), options, cb);
      }
    };
    return req;
  }) as unknown as typeof http.request;
}

function createMockResponse(
  statusCode: number,
  headers: Record<string, string>,
  chunks: Buffer[],
  delayMs = 0,
): http.IncomingMessage {
  const stream = new PassThrough() as any;
  stream.statusCode = statusCode;
  stream.headers = headers;
  setTimeout(() => {
    for (const chunk of chunks) {
      if (stream.destroyed) return;
      stream.write(chunk);
    }
    if (!stream.destroyed) stream.end();
  }, delayMs);
  return stream as http.IncomingMessage;
}

const publicLookup = async () => [
  { address: "2606:4700:4700::1111", family: 6 },
  { address: "93.184.216.34", family: 4 },
];

test("allows valid public HTTP and HTTPS destinations", async () => {
  const mockHttp = createMockRequestFn((_url, _opts, cb) => {
    cb(createMockResponse(200, { "content-type": "text/html; charset=utf-8" }, [Buffer.from("<p>Hello world</p>")]));
  });

  const resHttp = await safeFetchText("http://example.com/article", {
    lookupFn: publicLookup,
    httpRequestFn: mockHttp,
    httpsRequestFn: mockHttp,
  });
  assert.equal(resHttp.status, 200);
  assert.equal(resHttp.body, "<p>Hello world</p>");

  const resHttps = await safeFetchText("https://example.com/article", {
    lookupFn: publicLookup,
    httpRequestFn: mockHttp,
    httpsRequestFn: mockHttp,
  });
  assert.equal(resHttps.status, 200);
});

test("rejects invalid URLs and unsupported protocols", async () => {
  await assert.rejects(() => safeFetchText("not-a-valid-url"), (err: any) => {
    return err instanceof SafeFetchError && err.code === "INVALID_URL";
  });
  await assert.rejects(() => safeFetchText("ftp://example.com/file"), (err: any) => {
    return err instanceof SafeFetchError && err.code === "UNSUPPORTED_PROTOCOL";
  });
  await assert.rejects(() => safeFetchText("file:///etc/passwd"), (err: any) => {
    return err instanceof SafeFetchError && err.code === "UNSUPPORTED_PROTOCOL";
  });
});

test("rejects embedded credentials and unsafe ports", async () => {
  await assert.rejects(() => safeFetchText("https://user:pass@example.com/"), (err: any) => {
    return err instanceof SafeFetchError && err.code === "CREDENTIALS_NOT_ALLOWED";
  });
  await assert.rejects(() => safeFetchText("http://example.com:8080/"), (err: any) => {
    return err instanceof SafeFetchError && err.code === "UNSAFE_PORT";
  });
  await assert.rejects(() => safeFetchText("https://example.com:8443/"), (err: any) => {
    return err instanceof SafeFetchError && err.code === "UNSAFE_PORT";
  });
});

test("blocks non-public IPv4 and IPv6 literal destinations", async () => {
  const blocked = [
    "http://127.0.0.1/",
    "http://10.0.0.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://192.168.1.1/",
    "http://172.16.0.1/",
    "http://100.64.0.1/",
    "http://localhost/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[fe80::1]/",
    "http://[fc00::1]/",
  ];
  for (const url of blocked) {
    await assert.rejects(() => safeFetchText(url), (err: any) => {
      return err instanceof SafeFetchError && err.code === "BLOCKED_DESTINATION";
    });
  }
  assert.equal(isPublicIp("93.184.216.34"), true);
  assert.equal(isPublicIp("127.0.0.1"), false);
});

test("enforces connection-level DNS rebinding protection", async () => {
  const mockHttp = createMockRequestFn((_url, _opts, cb) => {
    cb(createMockResponse(200, { "content-type": "text/plain" }, [Buffer.from("should not reach")]));
  });

  await assert.rejects(
    () =>
      safeFetchText("https://rebind.example.com/", {
        lookupFn: async () => [{ address: "169.254.169.254", family: 4 }],
        httpsRequestFn: mockHttp,
      }),
    (err: any) => err instanceof SafeFetchError && err.code === "BLOCKED_DESTINATION",
  );
});

test("revalidates redirect destinations and enforces redirect limit", async () => {
  const mockRedirectToInternal = createMockRequestFn((_url, _opts, cb) => {
    cb(createMockResponse(302, { location: "http://127.0.0.1/admin" }, []));
  });

  await assert.rejects(
    () =>
      safeFetchText("https://example.com/start", {
        lookupFn: publicLookup,
        httpsRequestFn: mockRedirectToInternal,
        httpRequestFn: mockRedirectToInternal,
      }),
    (err: any) => err instanceof SafeFetchError && err.code === "BLOCKED_DESTINATION",
  );

  let hopCount = 0;
  const mockTooManyRedirects = createMockRequestFn((_url, _opts, cb) => {
    hopCount++;
    cb(createMockResponse(302, { location: `https://example.com/hop-${hopCount}` }, []));
  });

  await assert.rejects(
    () =>
      safeFetchText("https://example.com/start", {
        maxRedirects: 3,
        lookupFn: publicLookup,
        httpsRequestFn: mockTooManyRedirects,
      }),
    (err: any) => err instanceof SafeFetchError && err.code === "TOO_MANY_REDIRECTS",
  );
});

test("enforces request timeout", async () => {
  const mockSlow = createMockRequestFn((_url, _opts, cb) => {
    cb(createMockResponse(200, { "content-type": "text/plain" }, [Buffer.from("late")], 200));
  });

  await assert.rejects(
    () =>
      safeFetchText("https://example.com/slow", {
        timeoutMs: 30,
        lookupFn: publicLookup,
        httpsRequestFn: mockSlow,
      }),
    (err: any) => err instanceof SafeFetchError && err.code === "TIMEOUT",
  );
});

test("enforces streaming response-size limit on decompressed content", async () => {
  const bigPayload = Buffer.alloc(1024 * 64, "a"); // 64 KiB
  const gzipped = zlib.gzipSync(bigPayload);

  const mockBigGzip = createMockRequestFn((_url, _opts, cb) => {
    cb(
      createMockResponse(
        200,
        { "content-type": "text/plain", "content-encoding": "gzip" },
        [gzipped],
      ),
    );
  });

  await assert.rejects(
    () =>
      safeFetchText("https://example.com/big", {
        maxBytes: 1024, // 1 KiB limit
        lookupFn: publicLookup,
        httpsRequestFn: mockBigGzip,
      }),
    (err: any) => err instanceof SafeFetchError && err.code === "RESPONSE_TOO_LARGE",
  );
});

test("rejects unsupported content types", async () => {
  const mockPdf = createMockRequestFn((_url, _opts, cb) => {
    cb(createMockResponse(200, { "content-type": "application/pdf" }, [Buffer.from("%PDF-1.4")]));
  });

  await assert.rejects(
    () =>
      safeFetchText("https://example.com/doc.pdf", {
        lookupFn: publicLookup,
        httpsRequestFn: mockPdf,
      }),
    (err: any) => err instanceof SafeFetchError && err.code === "UNSUPPORTED_CONTENT_TYPE",
  );
});
