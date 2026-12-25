import { Hono } from "hono";
import { CLIENT_IP_HEADER } from "@wasiyuq/module-identity";
import { petReferenceSchema, publicPetsQuerySchema } from "@wasiyuq/validation";
import type { ApiServices, AppEnv } from "../http/context";
import { errorResponse, httpError } from "../http/errors";
import { toPagination, toPublicPetPage, toPublicPetSummary } from "../http/mappers";
import { cacheControl } from "../http/middleware";
import { sendPetImage } from "../http/pet-image";
import { rateLimit } from "../http/rate-limit";
import { parseQuery, uuidParam } from "../http/validation";

/** Anonymous, read-only catalog. Mounted before the authenticated /api/v1 router. */
export function publicPetRoutes(services: Pick<ApiServices, "pets">) {
  const app = new Hono<AppEnv>();
  const perClient = (max: number, scope: string) =>
    rateLimit({
      windowMs: 60_000,
      max,
      key: (c) => {
        const ip = c.req.header(CLIENT_IP_HEADER);
        return ip ? `${scope}:${ip}` : null;
      },
    });

  // A pet can be reserved, archived or renamed at any time: no copy is shown without asking first.
  app.use("*", cacheControl("no-cache"));
  app.use("/pets/*", perClient(240, "pets"));
  // One catalog page loads a dozen images.
  app.use("/pet-images/*", perClient(1200, "images"));

  app.get("/pets", async (c) => {
    const query = parseQuery(c, publicPetsQuerySchema);
    const { pets, total, speciesCounts } = await services.pets.searchCatalog(query);
    return c.json({ pets: pets.map(toPublicPetSummary), pagination: toPagination(query, total), speciesCounts });
  });

  app.get("/pets/:reference", async (c) => {
    const reference = petReferenceSchema.safeParse(c.req.param("reference"));
    if (!reference.success) throw httpError.notFound("Mascota no encontrada");
    const pet = await services.pets.getPublished(reference.data);
    if (pet.slug !== reference.data) {
      // Permanent, but always revalidated (see above): a pet may take an old name back, and browsers that remembered
      // both redirects would then bounce between them.
      return c.redirect(`/api/v1/public/pets/${pet.slug}`, 301);
    }
    return c.json({ pet: toPublicPetPage(pet) });
  });

  app.get("/pet-images/:imageId", (c) => {
    const imageId = uuidParam(c, "imageId");
    return sendPetImage(c, services.pets, "public", () => services.pets.getPublishedImage(imageId));
  });

  app.all("*", (c) => errorResponse(c, httpError.notFound()));
  return app;
}
