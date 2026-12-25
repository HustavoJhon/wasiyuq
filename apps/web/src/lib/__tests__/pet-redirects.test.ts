import { expect, test } from "bun:test";
import { canonicalPetPath } from "../../../server/pet-redirects";

test("shared links follow the API redirect and keep their query", async () => {
  const asked: string[] = [];
  const api = ((url: string, init: RequestInit) => {
    asked.push(url);
    expect(init.redirect).toBe("manual");
    const moved = url.endsWith("/antes");
    return Promise.resolve(new Response(null, moved ? { status: 301, headers: { location: "/api/v1/public/pets/ahora" } } : { status: url.endsWith("/nadie") ? 404 : 200 }));
  }) as unknown as typeof fetch;
  expect(await canonicalPetPath("/mascotas/antes?utm=qr", "http://api", api)).toBe("/mascotas/ahora?utm=qr");
  expect(await canonicalPetPath("/mascotas/ahora", "http://api", api)).toBeNull();
  expect(await canonicalPetPath("/mascotas/nadie", "http://api", api)).toBeNull();
  // Only pet pages are asked about.
  for (const path of ["/", "/mascotas", "/mascotas/a/b", "/app"]) expect(await canonicalPetPath(path, "http://api", api)).toBeNull();
  expect(asked).toEqual(["http://api/api/v1/public/pets/antes", "http://api/api/v1/public/pets/ahora", "http://api/api/v1/public/pets/nadie"]);
});
