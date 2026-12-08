const required = [
  "DATABASE_URL",
  "CLERK_SECRET_KEY",
  "CLERK_PUBLISHABLE_KEY",
  "GROQ_API_KEY",
  "GROQ_MODEL",
  "LLM_PROVIDER",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "ALLOWED_ORIGINS",
  "PUBLIC_APP_URL",
  "TRUST_PROXY_HOPS",
  "VITE_CLERK_PUBLISHABLE_KEY",
];
const missing = required.filter((name) => !process.env[name]?.trim());
const errors = [];
if (process.env.LLM_PROVIDER !== "groq") errors.push("LLM_PROVIDER must be groq.");
if (process.env.NODE_ENV === "production") {
  for (const name of ["DATABASE_URL", "CLERK_SECRET_KEY", "GROQ_API_KEY", "UPSTASH_REDIS_REST_TOKEN"]) {
    if (process.env[name]?.trim() && /^(changeme|replace_me|your_)/i.test(process.env[name].trim())) errors.push(`${name} contains a placeholder.`);
  }
  if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_live_")) errors.push("CLERK_SECRET_KEY must be a production Clerk key.");
  if (!process.env.CLERK_PUBLISHABLE_KEY?.startsWith("pk_live_") || !process.env.VITE_CLERK_PUBLISHABLE_KEY?.startsWith("pk_live_")) errors.push("CLERK_PUBLISHABLE_KEY and VITE_CLERK_PUBLISHABLE_KEY must be production Clerk keys.");
  try {
    const app = new URL(process.env.PUBLIC_APP_URL ?? "");
    if (app.protocol !== "https:") errors.push("PUBLIC_APP_URL must use HTTPS in production.");
  } catch { errors.push("PUBLIC_APP_URL must be a valid absolute URL."); }
  try {
    const origins = process.env.ALLOWED_ORIGINS.split(",").map((value) => new URL(value.trim()));
    if (origins.some((origin) => origin.protocol !== "https:")) errors.push("Production ALLOWED_ORIGINS entries must use HTTPS.");
  } catch { errors.push("ALLOWED_ORIGINS must be a comma-separated list of absolute origins."); }
}
const proxyHops = Number(process.env.TRUST_PROXY_HOPS);
if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 3) errors.push("TRUST_PROXY_HOPS must be an integer from 0 to 3.");
if (missing.length) errors.push(`Missing required variables: ${missing.join(", ")}`);
if (errors.length) {
  process.stderr.write(`${errors.map((error) => `- ${error}`).join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write("V1 configuration is structurally valid. Secret values were not printed.\n");
}
