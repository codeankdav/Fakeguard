import express, { type Application } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware.js";
import router from "./routes/index.js";
import { logger } from "./lib/logger.js";
import { createCorsOptions, parseAllowedOrigins } from "./lib/security.js";

const app: Application = express();

app.disable("x-powered-by");
const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? "1");
if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 3) throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 3.");
app.set("trust proxy", proxyHops);
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req: any) {
        return {
          id: req.id,
          method: req.method,
          url: (req.url?.split("?")[0] ?? "").replace(/(\/api\/articles\/shared\/)[^/]+/i, "$1[REDACTED]"),
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

if (process.env.REPL_ID) { app.use(CLERK_PROXY_PATH, clerkProxyMiddleware()); }

app.use(cors(createCorsOptions(parseAllowedOrigins())));
app.use(express.json({ limit: "64kb" }));
app.use(express.urlencoded({ extended: true, limit: "64kb" }));

app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);

app.use("/api", router);

app.use(["/api/analyses", "/api/uploads"], (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  return res.status(410).json({ code: "CAPABILITY_DISABLED", message: "Image, audio, video, uploads, and background analyses are not available in V1." });
});

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err?.message === "Origin not allowed by CORS") return res.status(403).json({ error: "Origin not allowed" });
  if (err?.type === "entity.too.large" || err?.status === 413) return res.status(413).json({ error: "Request payload too large" });
  if (err instanceof SyntaxError && "body" in err) return res.status(400).json({ error: "Invalid JSON payload" });
  return res.status(500).json({ error: "Internal server error" });
});

export default app;
