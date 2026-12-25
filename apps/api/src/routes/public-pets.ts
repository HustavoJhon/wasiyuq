import { Hono } from "hono";
import { CLIENT_IP_HEADER } from "@wasiyuq/module-identity";
import { petImageQuerySchema, petReferenceSchema, publicPetsQuerySchema } from "@wasiyuq/validation";
import type { ApiServices, AppEnv } from "../http/context";
import { errorResponse, httpError } from "../http/errors";
import { toPagination, toPublicPet, toPublicPetSummary } from "../http/mappers";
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
      // Permanent, but always revalidated: a pet may take an old name back, and browsers that remembered both
      // redirects would then bounce between them.
      c.header("Cache-Control", "no-cache");
      return c.redirect(`/api/v1/public/pets/${pet.slug}`, 301);
    }
    return c.json({ pet: toPublicPet(pet) });
  });

  app.get("/pet-images/:imageId", async (c) => {
    const imageId = uuidParam(c, "imageId");
    const { w } = parseQuery(c, petImageQuerySchema);
    const { contentType, bytes } = await services.pets.readImage(imageId, w);
    const etag = w ? `"${imageId}-${w}"` : `"${imageId}"`;
    // Image bytes never change, but their visibility can (deleted pet, archived organization): revalidate often.
    const headers = { "Cache-Control": "public, max-age=300", ETag: etag };
    if (c.req.header("if-none-match") === etag) return c.body(null, 304, headers);
    return c.body(Uint8Array.from(bytes).buffer, 200, { ...headers, "Content-Type": contentType });
  });

  app.all("*", (c) => errorResponse(c, httpError.notFound()));
  return app;
}
