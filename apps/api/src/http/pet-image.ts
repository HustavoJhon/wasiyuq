import type { Context } from "hono";
import type { PetImage, PetService } from "@wasiyuq/module-pets";
import { petImageQuerySchema } from "@wasiyuq/validation";
import type { AppEnv } from "./context";
import { parseQuery } from "./validation";

/**
 * Answer with a photo the caller is allowed to see. Its bytes never change, but who may see them can (reserved,
 * archived or deleted pet), so caches must ask every time; the usual answer is an empty 304.
 */
export async function sendPetImage(c: Context<AppEnv>, pets: PetService, scope: "public" | "private", find: () => Promise<PetImage>) {
  const { w } = parseQuery(c, petImageQuerySchema);
  const image = await find();
  const etag = w ? `"${image.id}-${w}"` : `"${image.id}"`;
  const headers = { "Cache-Control": `${scope}, no-cache`, ETag: etag };
  if (c.req.header("if-none-match") === etag) return c.body(null, 304, headers);
  const { contentType, bytes } = await pets.readImage(image, w);
  return c.body(Uint8Array.from(bytes).buffer, 200, { ...headers, "Content-Type": contentType });
}
