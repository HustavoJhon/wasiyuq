import { Hono } from "hono";
import {
  changePetStatusRequestSchema,
  createPetRequestSchema,
  organizationPetsQuerySchema,
  reorderPetImagesRequestSchema,
  updatePetHealthNotesRequestSchema,
  updatePetRequestSchema,
} from "@wasiyuq/validation";
import type { ApiServices, AppEnv } from "../http/context";
import { toPagination, toPet, toPetImage } from "../http/mappers";
import { currentAuth } from "../http/middleware";
import { sendPetImage } from "../http/pet-image";
import { parseBody, parseQuery, uuidParam } from "../http/validation";

/** Pet management, mounted at /organizations/:orgId/pets. PetService authorizes every call in that organization. */
export function petRoutes(services: Pick<ApiServices, "pets">) {
  const app = new Hono<AppEnv>();
  const { pets } = services;

  app.get("/", async (c) => {
    const orgId = uuidParam(c, "orgId");
    const query = parseQuery(c, organizationPetsQuerySchema);
    const { pets: found, total, ...counts } = await pets.list(currentAuth(c).user.id, orgId, query);
    return c.json({ pets: found.map(toPet), pagination: toPagination(query, total), ...counts });
  });

  app.post("/", async (c) => {
    const orgId = uuidParam(c, "orgId");
    const input = await parseBody(c, createPetRequestSchema);
    return c.json({ pet: toPet(await pets.create(currentAuth(c).user.id, orgId, input)) }, 201);
  });

  app.get("/:petId", async (c) =>
    c.json({ pet: toPet(await pets.get(currentAuth(c).user.id, uuidParam(c, "orgId"), uuidParam(c, "petId"))) }),
  );

  app.patch("/:petId", async (c) => {
    const [orgId, petId] = [uuidParam(c, "orgId"), uuidParam(c, "petId")];
    const changes = await parseBody(c, updatePetRequestSchema);
    return c.json({ pet: toPet(await pets.update(currentAuth(c).user.id, orgId, petId, changes)) });
  });

  app.delete("/:petId", async (c) => {
    await pets.remove(currentAuth(c).user.id, uuidParam(c, "orgId"), uuidParam(c, "petId"));
    return c.body(null, 204);
  });

  app.post("/:petId/archive", async (c) =>
    c.json({ pet: toPet(await pets.archive(currentAuth(c).user.id, uuidParam(c, "orgId"), uuidParam(c, "petId"))) }),
  );

  app.post("/:petId/restore", async (c) =>
    c.json({ pet: toPet(await pets.restore(currentAuth(c).user.id, uuidParam(c, "orgId"), uuidParam(c, "petId"))) }),
  );

  app.get("/:petId/health-notes", async (c) =>
    c.json({ healthNotes: await pets.getHealthNotes(currentAuth(c).user.id, uuidParam(c, "orgId"), uuidParam(c, "petId")) }),
  );

  app.put("/:petId/health-notes", async (c) => {
    const [orgId, petId] = [uuidParam(c, "orgId"), uuidParam(c, "petId")];
    const { healthNotes } = await parseBody(c, updatePetHealthNotesRequestSchema);
    return c.json({ healthNotes: await pets.updateHealthNotes(currentAuth(c).user.id, orgId, petId, healthNotes) });
  });

  app.put("/:petId/status", async (c) => {
    const [orgId, petId] = [uuidParam(c, "orgId"), uuidParam(c, "petId")];
    const { status } = await parseBody(c, changePetStatusRequestSchema);
    return c.json({ pet: toPet(await pets.changeStatus(currentAuth(c).user.id, orgId, petId, status)) });
  });

  /** The request body is the image file itself. Its real type is detected from the content. */
  app.post("/:petId/images", async (c) => {
    const [orgId, petId] = [uuidParam(c, "orgId"), uuidParam(c, "petId")];
    const file = new Uint8Array(await c.req.arrayBuffer());
    const image = await pets.addImage(currentAuth(c).user.id, orgId, petId, file);
    return c.json({ image: toPetImage({ id: petId, organizationId: orgId }, image) }, 201);
  });

  app.get("/:petId/images/:imageId", (c) => {
    const [orgId, petId, imageId] = [uuidParam(c, "orgId"), uuidParam(c, "petId"), uuidParam(c, "imageId")];
    return sendPetImage(c, pets, "private", () => pets.getImage(currentAuth(c).user.id, orgId, petId, imageId));
  });

  app.put("/:petId/images/order", async (c) => {
    const [orgId, petId] = [uuidParam(c, "orgId"), uuidParam(c, "petId")];
    const { imageIds } = await parseBody(c, reorderPetImagesRequestSchema);
    return c.json({ pet: toPet(await pets.reorderImages(currentAuth(c).user.id, orgId, petId, imageIds)) });
  });

  app.delete("/:petId/images/:imageId", async (c) => {
    await pets.removeImage(currentAuth(c).user.id, uuidParam(c, "orgId"), uuidParam(c, "petId"), uuidParam(c, "imageId"));
    return c.body(null, 204);
  });

  return app;
}
