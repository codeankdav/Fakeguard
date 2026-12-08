import { createHash, randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { UpstashVerificationBudget } from "../artifacts/api-server/src/services/verification/budget.ts";

const rl = createInterface({ input, output });
const url = (await rl.question("Upstash REST URL: ")).trim();
rl.close();
function hiddenPrompt(prompt) { return new Promise((resolve, reject) => { if (!input.isTTY || typeof input.setRawMode !== "function") return reject(new Error("A TTY is required so the token can be entered without echo.")); output.write(prompt); let value = ""; const onData = (chunk) => { const text = String(chunk); for (const char of text) { if (char === "\u0003") { input.setRawMode(false); input.pause(); reject(new Error("Token entry cancelled.")); return; } if (char === "\r" || char === "\n") { input.setRawMode(false); input.pause(); input.off("data", onData); output.write("\n"); resolve(value); return; } if (char === "\u007f" || char === "\b") value = value.slice(0, -1); else if (char >= " ") value += char; } }; input.setRawMode(true); input.resume(); input.on("data", onData); }); }
const token = (await hiddenPrompt("Upstash REST token (hidden): ")).trim();
if (!/^https:\/\/[^/]+$/.test(url) || !token) throw new Error("Provide an HTTPS Upstash REST URL and non-empty token.");
const namespace = `phase9b-${randomUUID().replaceAll("-", "").slice(0, 20)}`;
process.env.UPSTASH_REDIS_REST_URL = url;
process.env.UPSTASH_REDIS_REST_TOKEN = token;
process.env.TRUSTSHIELD_REDIS_NAMESPACE = namespace;
const investigationId = `integration-${randomUUID()}`;
const hash = (value) => createHash("sha256").update(value).digest("hex").slice(0, 32);
const day = new Date().toISOString().slice(0, 10);
const keys = [`${namespace}:verification:${day}:global:requests`, `${namespace}:verification:${day}:global:tokens`, `${namespace}:verification:${day}:investigation:${hash(investigationId)}:requests`, `${namespace}:verification:${day}:investigation:${hash(investigationId)}:tokens`];
async function pipeline(commands) { let response; try { response = await fetch(`${url}/pipeline`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(commands), signal: AbortSignal.timeout(5000) }); } catch { throw new Error("connectivity failure: could not reach the HTTPS Upstash endpoint"); } if (response.status === 401 || response.status === 403) throw new Error("authentication failure: Upstash rejected the supplied token"); if (!response.ok) throw new Error(`Upstash HTTP failure: status ${response.status}`); let data; try { data = await response.json(); } catch { throw new Error("response parsing failure: Upstash returned non-JSON data"); } if (!Array.isArray(data) || data[0]?.error) throw new Error(`Lua/Redis execution failure: ${String(data?.[0]?.error ?? "malformed response")}`); return data; }
const budget = new UpstashVerificationBudget(url, token, { globalDailyRequests: 3, globalDailyTokens: 100, investigationRequests: 3, investigationTokens: 100 });
try {
  const ping = await pipeline([["PING"]]); if (ping[0]?.result !== "PONG") throw new Error("response parsing failure: Redis PING was not PONG");
  const results = await Promise.all(Array.from({ length: 8 }, () => budget.reserve("evidence", investigationId, 10).catch((error) => { throw new Error(`budget reservation failure: ${error.message}`); })));
  const accepted = results.filter(Boolean).length; if (accepted !== 3) throw new Error(`quota failure: expected exactly 3 atomic reservations, received ${accepted}`);
  const ttl = await pipeline([["TTL", keys[0]]]); if (!(Number(ttl?.[0]?.result) > 0)) throw new Error("response parsing failure: generated key has no expiry");
  console.log(`PASS temporary_namespace=${namespace} accepted=${accepted} ttl_seconds=${ttl[0].result}`);
} finally {
  await pipeline([["DEL", ...keys]]).catch((error) => console.error(`cleanup failure: ${error.message}`));
  console.log("Removed only generated temporary namespace keys.");
}
