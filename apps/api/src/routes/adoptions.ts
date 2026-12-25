import { Hono } from "hono";
import { adoptionDecisionRequestSchema, adoptionsQuerySchema, submitAdoptionRequestSchema } from "@wasiyuq/validation";
import type { ApiServices, AppEnv } from "../http/context";
import { toMyAdoption, toMyAdoptionDetail, toOrganizationAdoption, toOrganizationAdoptionDetail, toPagination } from "../http/mappers";
import { currentAuth } from "../http/middleware";
import { rateLimit } from "../http/rate-limit";
import { parseBody, parseQuery, uuidParam } from "../http/validation";

type Services = Pick<ApiServices, "adoptions">;

/** The caller's own applications, mounted at /adoptions. */
export function myAdoptionRoutes({ adoptions }: Services) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const query = parseQuery(c, adoptionsQuerySchema);
    const found = await adoptions.listMine(currentAuth(c).user.id, query);
    return c.json({ adoptions: found.adoptions.map(toMyAdoption), pagination: toPagination(query, found.total) });
  });

  // Each one sends emails to a whole team.
  app.post("/", rateLimit({ windowMs: 3_600_000, max: 20, key: (c) => c.get("auth")?.user.id ?? null }), async (c) => {
    const { petId, agreement: _, ...answers } = await parseBody(c, submitAdoptionRequestSchema);
    const userId = currentAuth(c).user.id;
    const { id } = await adoptions.submit(userId, petId, answers);
    return c.json({ adoption: toMyAdoptionDetail(await adoptions.getMine(userId, id)) }, 201);
  });

  app.get("/check/:petId", async (c) => c.json(await adoptions.check(currentAuth(c).user.id, uuidParam(c, "petId"))));

  app.get("/:adoptionId", async (c) => c.json({ adoption: toMyAdoptionDetail(await adoptions.getMine(currentAuth(c).user.id, uuidParam(c, "adoptionId"))) }));

  app.post("/:adoptionId/withdraw", async (c) => {
    const [userId, id] = [currentAuth(c).user.id, uuidParam(c, "adoptionId")];
    await adoptions.withdraw(userId, id);
    return c.json({ adoption: toMyAdoptionDetail(await adoptions.getMine(userId, id)) });
  });

  return app;
}

/** Applications received by an organization, mounted at /organizations/:orgId/adoptions. */
export function organizationAdoptionRoutes({ adoptions }: Services) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const orgId = uuidParam(c, "orgId");
    const query = parseQuery(c, adoptionsQuerySchema);
    const { adoptions: found, total, statusCounts } = await adoptions.list(currentAuth(c).user.id, orgId, query);
    return c.json({ adoptions: found.map(toOrganizationAdoption), pagination: toPagination(query, total), statusCounts });
  });

  app.get("/:adoptionId", async (c) =>
    c.json({ adoption: toOrganizationAdoptionDetail(await adoptions.get(currentAuth(c).user.id, uuidParam(c, "orgId"), uuidParam(c, "adoptionId"))) }),
  );

  for (const step of ["approve", "reject", "cancel", "complete"] as const) {
    app.post(`/:adoptionId/${step}`, async (c) => {
      const [userId, orgId, id] = [currentAuth(c).user.id, uuidParam(c, "orgId"), uuidParam(c, "adoptionId")];
      const { note } = await parseBody(c, adoptionDecisionRequestSchema);
      await adoptions.decide(userId, orgId, id, step, note);
      return c.json({ adoption: toOrganizationAdoptionDetail(await adoptions.get(userId, orgId, id)) });
    });
  }

  return app;
}
