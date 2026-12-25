import { Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { checkDatabaseHealth, describeDatabase, type DatabaseHandle } from "@wasiyuq/db";
import { healthResponseSchema, PET_IMAGE_MAX_BYTES, readinessResponseSchema, type DependencyCheck } from "@wasiyuq/validation";
import type { ApiServices, AppEnv } from "./http/context";
import { errorResponse, HttpError, httpError } from "./http/errors";
import { cacheControl, originGuard, requestContext, requireAuth, requireVerifiedEmail } from "./http/middleware";
import { rateLimit } from "./http/rate-limit";
import { log } from "./logger";
import { adminRoutes } from "./routes/admin";
import { myAdoptionRoutes, organizationAdoptionRoutes } from "./routes/adoptions";
import { invitationRoutes } from "./routes/invitations";
import { meRoutes } from "./routes/me";
import { organizationRoutes } from "./routes/organizations";
import { petRoutes } from "./routes/pets";
import { publicPetRoutes } from "./routes/public-pets";
import { roleRoutes } from "./routes/roles";

export interface AppOptions {
  /** Database handle, or null when the database is not configured. */
  database: DatabaseHandle | null;
  /** Identity/organization services. When absent only /health and /ready are served. */
  services?: ApiServices;
  /** Returns true once graceful shutdown has started; readiness then reports not_ready. */
  isShuttingDown?: () => boolean;
  readinessTimeoutMs?: number;
}

const SERVICE = "api";
const PET_IMAGE_UPLOAD = /^\/api\/v1\/organizations\/[^/]+\/pets\/[^/]+\/images$/;
const PET_IMAGE = /^\/api\/v1\/organizations\/[^/]+\/pets\/[^/]+\/images\/[^/]+$/;

export function createApp(options: AppOptions) {
  const { database, services, isShuttingDown = () => false, readinessTimeoutMs = 2000 } = options;
  const app = new Hono<AppEnv>();

  app.use("*", requestContext);
  app.use("*", secureHeaders());

  // Liveness: the process is running. Deliberately does not touch the database.
  app.get("/health", (c) =>
    c.json(healthResponseSchema.parse({ status: "ok", service: SERVICE, timestamp: new Date().toISOString() })),
  );

  // Readiness: the API can serve traffic that needs PostgreSQL.
  app.get("/ready", async (c) => {
    let check: DependencyCheck;

    if (!database) {
      check = { status: "not_configured" };
    } else if (isShuttingDown()) {
      check = { status: "down", code: "SHUTTING_DOWN" };
    } else {
      const health = await checkDatabaseHealth(database, readinessTimeoutMs);
      if (health.status === "up") {
        check = { status: "up", latencyMs: health.latencyMs };
      } else {
        check = { status: "down", latencyMs: health.latencyMs, code: health.code ?? "UNAVAILABLE" };
        log("error", "database readiness check failed", {
          ...describeDatabase(database.config),
          error: health.error,
          code: health.code,
          latencyMs: health.latencyMs,
        });
      }
    }

    const ready = check.status === "up";
    const body = readinessResponseSchema.parse({
      status: ready ? "ready" : "not_ready",
      service: SERVICE,
      timestamp: new Date().toISOString(),
      // Email delivery state is deliberately absent: any per-message signal on a public endpoint can reveal
      // whether a request (e.g. a password reset for some address) produced an email. See /api/v1/admin/email-health.
      checks: { database: check },
    });
    return c.json(body, ready ? 200 : 503);
  });

  if (services) {
    // Authentication (Better Auth): sign-up/in/out, verification, password reset, OAuth. Responses use Better Auth's format.
    app.on(["GET", "POST"], `${services.auth.basePath}/*`, (c) => services.auth.handler(c.req.raw));

    // Public: which sign-in methods the UI should offer.
    app.get("/api/public/auth-providers", (c) => c.json(services.providers));

    app.route("/api/v1/public", publicPetRoutes(services));

    const v1 = new Hono<AppEnv>();
    // Bounded request bodies (defence in depth against oversized payloads reaching validation).
    const limitBody = (maxSize: number, message: string): MiddlewareHandler =>
      bodyLimit({
        maxSize,
        onError: () => {
          throw new HttpError("PAYLOAD_TOO_LARGE", message);
        },
      });
    const jsonLimit = limitBody(64 * 1024, "La solicitud es demasiado grande");
    const imageLimit = limitBody(PET_IMAGE_MAX_BYTES, "La foto supera los 5 MB");
    const sizeLimit: MiddlewareHandler = (c, next) => (c.req.method === "POST" && PET_IMAGE_UPLOAD.test(c.req.path) ? imageLimit : jsonLimit)(c, next);
    // Private data stays out of every cache.
    v1.use("*", cacheControl("no-store"));
    v1.use("*", sizeLimit);
    v1.use("*", originGuard(services));
    v1.use("*", requireAuth(services));
    const perUser = (max: number) => rateLimit({ windowMs: 60_000, max, key: (c) => c.get("auth")?.user.id ?? null });
    const requests = perUser(120);
    // One management page shows dozens of photos.
    const photos = perUser(1200);
    const userLimit: MiddlewareHandler<AppEnv> = (c, next) => (c.req.method === "GET" && PET_IMAGE.test(c.req.path) ? photos : requests)(c, next);
    v1.use("*", userLimit);
    v1.route("/me", meRoutes(services));
    v1.route("/roles", roleRoutes());
    for (const path of ["/organizations", "/organizations/*", "/invitations/*", "/adoptions", "/adoptions/*"]) v1.use(path, requireVerifiedEmail);
    v1.use("/invitations/*", rateLimit({ windowMs: 60_000, max: 20, key: (c) => `inv:${c.get("auth")?.user.id ?? ""}` }));
    v1.route("/organizations", organizationRoutes(services));
    v1.route("/organizations/:orgId/pets", petRoutes(services));
    v1.route("/organizations/:orgId/adoptions", organizationAdoptionRoutes(services));
    v1.route("/adoptions", myAdoptionRoutes(services));
    v1.route("/invitations", invitationRoutes(services));
    v1.route("/admin", adminRoutes(services));
    app.route("/api/v1", v1);
  }

  app.notFound((c) => errorResponse(c, httpError.notFound()));
  app.onError((error, c) => errorResponse(c, error));

  return app;
}
