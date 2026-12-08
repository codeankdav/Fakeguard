import test from "node:test";

const enabled = process.env.TRUSTSHIELD_V11_INTEGRATION === "true";
const pending = (name: string) => test(name, { skip: enabled ? false : "Set TRUSTSHIELD_V11_INTEGRATION=true only in the isolated Preview runner." }, async () => {
  throw new Error("Integration harness is intentionally executed only against the owner-approved isolated Preview database.");
});

pending("persists verification results transactionally and rolls back invalid citations");
pending("retrieves verification results only for the authenticated owner");
pending("cascades verification claims, evidence, and citations when an article is deleted");
pending("rejects citation records whose evidence or claim belongs to another result");
pending("runs bounded Google Fact Check search and preserves insufficient evidence without a definitive verdict");
