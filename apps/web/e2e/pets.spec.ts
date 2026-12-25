import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectAccessible, newClient, verifiedUser } from "./support";

const photo = (name: string) => ({
  name: `${name}.webp`,
  mimeType: "image/webp",
  buffer: readFileSync(new URL(`../../../database/demo/photos/${name}.webp`, import.meta.url)),
});
const unique = (name: string) => `${name} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

async function createOrganization(page: Page, name: string): Promise<string> {
  await page.getByRole("link", { name: "Organizaciones" }).click();
  await page.getByLabel("Nombre de la organización").fill(name);
  await page.getByRole("button", { name: "Crear organización" }).click();
  await expect(page.getByLabel("Organización activa").locator("option:checked")).toHaveText(name);
  await page.getByRole("link", { name: "Mascotas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Mascotas", exact: true })).toBeVisible();
  await expect(page.getByText(name).last()).toBeVisible();
  return new URL(page.url()).pathname.split("/")[3];
}

async function createPet(page: Page, name: string, photos: string[] = []) {
  await page.getByRole("link", { name: "Nueva mascota" }).click();
  if (photos.length) {
    await page.getByLabel("Añadir fotos").setInputFiles(photos.map(photo));
    await expect(page.getByRole("button", { name: /^Eliminar foto/ })).toHaveCount(photos.length);
  }
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.getByText("Perro", { exact: true }).click();
  await page.getByText("Mediano", { exact: true }).click();
  await page.getByRole("button", { name: "Guardar mascota" }).click();
  await expect(page.getByRole("link", { name })).toBeVisible();
}

const overflows = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

test("a shelter publishes a pet with photos, edits it, pauses it and archives it", async ({ browser }) => {
  const shelter = await verifiedUser(browser, "Rosa");
  const visitor = await newClient(browser);
  const page = shelter.page;
  const organization = unique("Refugio E2E");
  const pet = unique("Kusi");
  await createOrganization(page, organization);
  await expect(page.getByText("Aún no hay mascotas")).toBeVisible();

  // Validation happens in place, before anything is sent.
  await page.getByRole("link", { name: "Nueva mascota" }).click();
  await page.getByRole("button", { name: "Guardar mascota" }).click();
  await expect(page.getByLabel("Nombre", { exact: true })).toBeFocused();
  await page.getByRole("link", { name: "Cancelar" }).click();

  await createPet(page, pet, ["dog-black-tan", "golden"]);
  await expect(page.getByText(`${pet} ya aparece en el catálogo`)).toBeVisible();

  // Anonymous visitor: search, open, browse photos.
  await visitor.page.goto("/");
  await expect(visitor.page).toHaveURL(/\/mascotas$/);
  await visitor.page.getByLabel("Buscar por nombre o raza").fill(pet);
  await expect(visitor.page.getByRole("status").first()).toHaveText("1 mascota");
  await visitor.page.getByRole("link", { name: pet }).click();
  await expect(visitor.page.getByRole("heading", { name: pet })).toBeVisible();
  await expect(visitor.page.getByText("Disponible")).toBeVisible();
  await expect(visitor.page.getByText(organization)).toBeVisible();
  await visitor.page.getByRole("button", { name: "Ver foto 2" }).click();
  const main = visitor.page.getByRole("img", { name: `${pet}, foto 2 de 2` });
  await expect.poll(() => main.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const petUrl = visitor.page.url();

  // Edit, change the cover.
  await page.getByRole("link", { name: pet }).click();
  await page.getByLabel("Raza").fill("Cruce de husky");
  await page.getByLabel("Descripción").fill("Le encanta la nieve.");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados")).toBeVisible();
  const cover = page.getByRole("img", { name: "Foto de portada" });
  const before = await cover.getAttribute("src");
  await expectAccessible(page, "pet editor");
  await page.getByRole("button", { name: "Usar la foto 2 como portada" }).click();
  await expect(cover).not.toHaveAttribute("src", before!);
  await visitor.page.reload();
  await expect(visitor.page.getByText("Le encanta la nieve.")).toBeVisible();

  // Pause: out of the catalog, still open by link.
  await page.getByRole("button", { name: "Reservar" }).click();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("button", { name: "Reservar" })).toBeVisible();
  await page.getByRole("button", { name: "Reservar" }).click();
  await expect(page.getByRole("button", { name: "Publicar" })).toBeVisible();
  await visitor.page.goto(`/mascotas?search=${encodeURIComponent(pet)}`);
  await expect(visitor.page.getByText("Nadie coincide con esa búsqueda")).toBeVisible();
  await visitor.page.goto(petUrl);
  await expect(visitor.page.getByText("Reservado")).toBeVisible();
  // Only what identifies it: no shelter, no story, one photo.
  await expect(visitor.page.getByRole("heading", { name: pet })).toBeVisible();
  await expect(visitor.page.getByText(organization)).toHaveCount(0);
  await expect(visitor.page.getByText("Le encanta la nieve.")).toHaveCount(0);
  await expect(visitor.page.getByRole("img", { name: pet })).toHaveCount(1);
  await expectAccessible(visitor.page, "reserved pet");

  // Archive, with confirmation: gone for the public, kept for the team.
  await page.getByRole("button", { name: "Archivar mascota" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archivar" }).click();
  await expect(page.getByText("Todas están archivadas.")).toBeVisible();
  await visitor.page.reload();
  await expect(visitor.page.getByRole("heading", { name: "Esta mascota ya no está publicada" })).toBeVisible();

  await page.getByRole("button", { name: /^Archivadas/ }).click();
  await page.getByRole("link", { name: pet }).click();
  await expect(page.getByText("Rosa la archivó")).toBeVisible();
  await expectAccessible(page, "archived pet");
  await page.getByRole("button", { name: "Restaurar" }).click();
  await expect(page.getByLabel("Descripción")).toHaveValue("Le encanta la nieve.");
  // It comes back reserved, not published.
  await expect(page.getByRole("button", { name: "Publicar" })).toBeVisible();
  await visitor.page.reload();
  await expect(visitor.page.getByText("Reservado")).toBeVisible();

  await shelter.context.close();
  await visitor.context.close();
});

test("internal health notes stay with the team while the summary is public", async ({ browser }) => {
  const { page, context } = await verifiedUser(browser, "Julia");
  await createOrganization(page, unique("Refugio Salud"));
  const pet = unique("Salvia");
  await createPet(page, pet);
  await page.getByRole("link", { name: pet }).click();
  await page.getByLabel("Resumen de salud").fill("Vacunada y esterilizada.");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados")).toBeVisible();
  const notes = page.getByLabel("Observaciones, evaluaciones y cuidados");
  await notes.fill("Cojera por evaluar.");
  // They count as unsaved work too.
  await page.getByRole("link", { name: "Inicio" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Seguir editando" }).click();
  await page.getByRole("button", { name: "Guardar notas" }).click();
  await expect(page.getByText("Notas internas guardadas")).toBeVisible();
  await page.reload();
  await expect(notes).toHaveValue("Cojera por evaluar.");

  // Everything the browser receives while visiting the public pages.
  const visitor = await newClient(browser);
  const received: Promise<string>[] = [];
  visitor.page.on("response", (response) => {
    if (response.url().includes("/api/")) received.push(response.text().catch(() => ""));
  });
  await visitor.page.goto(`/mascotas?search=${encodeURIComponent(pet)}`);
  await visitor.page.getByRole("link", { name: pet }).click();
  await expect(visitor.page.getByText("Vacunada y esterilizada.")).toBeVisible();
  await visitor.page.waitForLoadState("networkidle");
  const bodies = (await Promise.all(received)).join();
  expect(bodies).toContain("Vacunada y esterilizada.");
  expect(bodies).not.toContain("Cojera");
  await visitor.context.close();
  await context.close();
});

test("shared links follow a pet through its renames with a real redirect", async ({ browser }) => {
  const { page, context } = await verifiedUser(browser, "Tania");
  await createOrganization(page, unique("Refugio Enlaces"));
  const first = unique("Uno");
  await createPet(page, first);
  await page.getByRole("link", { name: first }).click();
  await expect(page.getByRole("heading", { name: first })).toBeVisible();
  const petId = new URL(page.url()).pathname.split("/").at(-1)!;
  const slugOf = (name: string) => `/mascotas/${name.toLowerCase().replace(" ", "-")}`;
  const names = [first, unique("Dos"), unique("Tres")];
  for (const name of names.slice(1)) {
    await page.getByLabel("Nombre", { exact: true }).fill(name);
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }
  const current = slugOf(names[2]);
  for (const old of [slugOf(names[0]), slugOf(names[1]), `/mascotas/${petId}`]) {
    const response = await page.request.get(`${old}?ref=qr`, { maxRedirects: 0 });
    expect([response.status(), response.headers().location]).toEqual([301, `${current}?ref=qr`]);
  }
  expect((await page.request.get(current, { maxRedirects: 0 })).status()).toBe(200);

  // Back to the first name: a browser that already followed the old redirect must not loop.
  await page.goto(slugOf(names[0]));
  await expect(page).toHaveURL(new RegExp(`${current}$`));
  await page.goto(`/app/organizations/${await page.evaluate(() => fetch("/api/v1/me").then((r) => r.json()).then((me) => me.activeOrganizationId as string))}/pets/${petId}`);
  await page.getByLabel("Nombre", { exact: true }).fill(first);
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("heading", { name: first })).toBeVisible();
  for (const link of [current, slugOf(first)]) {
    await page.goto(link);
    await expect(page).toHaveURL(new RegExp(`${slugOf(first)}$`));
    await expect(page.getByRole("heading", { name: first })).toBeVisible();
  }
  await context.close();
});

test("an organization cannot open or change another organization's pets", async ({ browser }) => {
  const owner = await verifiedUser(browser, "Elena");
  const intruder = await verifiedUser(browser, "Mario");
  const orgId = await createOrganization(owner.page, unique("Refugio Privado"));
  const pet = unique("Luna");
  await createPet(owner.page, pet);
  await owner.page.getByRole("link", { name: pet }).click();
  await expect(owner.page.getByRole("heading", { name: pet })).toBeVisible();
  const editor = new URL(owner.page.url()).pathname;
  const petId = editor.split("/").at(-1)!;
  const ownOrgId = await createOrganization(intruder.page, unique("Refugio Ajeno"));

  for (const path of [editor, `/app/organizations/${orgId}/pets`, `/app/organizations/${ownOrgId}/pets/${petId}`]) {
    await intruder.page.goto(path);
    await expect(intruder.page.getByRole("alert")).toBeVisible();
    await expect(intruder.page.getByText(pet)).toHaveCount(0);
  }
  const statuses = await intruder.page.evaluate(
    async ([victim, own, id]) =>
      Promise.all(
        [victim, own].flatMap((org) => [
          fetch(`/api/v1/organizations/${org}/pets/${id}`).then((r) => r.status),
          fetch(`/api/v1/organizations/${org}/pets/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: '{"name":"Robada"}' }).then((r) => r.status),
          fetch(`/api/v1/organizations/${org}/pets/${id}`, { method: "DELETE" }).then((r) => r.status),
        ]),
      ),
    [orgId, ownOrgId, petId] as const,
  );
  expect(statuses).toEqual([404, 404, 404, 404, 404, 404]);
  await owner.page.reload();
  await expect(owner.page.getByRole("heading", { name: pet })).toBeVisible();

  await owner.context.close();
  await intruder.context.close();
});

test("on a phone everything fits, and controls are comfortable to touch", async ({ browser }) => {
  const { page, context } = await verifiedUser(browser, "Nadia", { width: 375, height: 740 });
  const orgId = await createOrganization(page, unique("Refugio Móvil con un nombre bastante largo"));
  const pet = unique("Nombre-larguísimo-sin-espacios-para-forzar-el-ancho");
  await createPet(page, pet, ["puppy-brown"]);
  await page.getByRole("link", { name: pet }).click();
  await expect(page.getByRole("button", { name: "Guardar cambios" })).toBeVisible();
  const editor = page.url();

  await page.goto(`/mascotas?search=${encodeURIComponent(pet)}`);
  await page.getByRole("link", { name: pet }).click();
  await expect(page.getByRole("heading", { name: pet })).toBeVisible();
  const detail = page.url();

  for (const url of ["/mascotas", detail, editor, "/app", "/app/profile", "/app/organizations", `/app/organizations/${orgId}`, `/app/organizations/${orgId}/pets`, `/app/organizations/${orgId}/pets/new`]) {
    await page.goto(url);
    await expect(page.locator("h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await overflows(page), `horizontal overflow in ${url}`).toBe(false);
    await expectAccessible(page, url);
  }
  await page.goto("/mascotas");
  for (const control of [page.getByRole("button", { name: /^Perros/ }), page.getByRole("button", { name: "Filtros" }), page.getByLabel("Buscar por nombre o raza"), page.getByRole("link", { name: "Mi panel" })]) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }

  // On phones the secondary filters live in a sheet.
  await page.getByRole("button", { name: "Filtros" }).click();
  const sheet = page.getByRole("dialog", { name: "Filtros" });
  await expectAccessible(page, "filter sheet");
  await sheet.getByText("Mediano", { exact: true }).click();
  await expect(page).toHaveURL(/size=medium/);
  await sheet.getByRole("button", { name: /^Ver / }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Filtros (1)" })).toBeVisible();
  await page.getByRole("button", { name: "Quitar filtros" }).click();
  await expect(page).toHaveURL(/\/mascotas$/);
  await context.close();
});

test("filters live in the URL: they can be shared, and invalid ones are ignored", async ({ browser }) => {
  const { page, context } = await newClient(browser);
  await page.goto("/mascotas?species=dragon&page=abc");
  await expect(page.getByRole("button", { name: /^Todas/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Perros/ }).click();
  await page.getByLabel("Tamaño").selectOption("medium");
  await expect(page).toHaveURL(/species=dog/);
  await expect(page).toHaveURL(/size=medium/);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Perros/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Tamaño")).toHaveValue("medium");
  await context.close();
});

test("going back from a pet returns to the same results and position", async ({ browser }) => {
  const shelter = await verifiedUser(browser, "Paola");
  const tag = unique("Lote").replace(" ", "");
  const orgId = await createOrganization(shelter.page, unique("Refugio Lote"));
  const created = await shelter.page.evaluate(
    async ([org, name]) =>
      Promise.all(
        Array.from({ length: 9 }, (_, i) =>
          fetch(`/api/v1/organizations/${org}/pets`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: `${name} ${i}`, species: "cat", size: "small" }),
          }).then((r) => r.status),
        ),
      ),
    [orgId, tag] as const,
  );
  expect(created).toEqual(Array(9).fill(201));
  await shelter.context.close();

  const { page, context } = await newClient(browser);
  await page.goto(`/mascotas?species=cat&search=${tag}`);
  await expect(page.getByRole("status").first()).toHaveText("9 mascotas");
  const last = page.getByRole("link", { name: tag }).last();
  await last.scrollIntoViewIfNeeded();
  const position = await page.evaluate(() => window.scrollY);
  expect(position).toBeGreaterThan(100);
  await last.click();
  await expect(page.getByRole("heading", { level: 1, name: tag })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page).toHaveTitle(new RegExp(tag));

  await page.getByRole("link", { name: "Volver a los resultados" }).click();
  await expect(page).toHaveURL(new RegExp(`species=cat.*search=${tag}`));
  await expect(page.getByRole("button", { name: /^Gatos/ })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(position - 50);
  await context.close();
});

test("unsaved changes, photo deletion and switching organization are safe", async ({ browser }) => {
  const { page, context } = await verifiedUser(browser, "Irma");
  const first = unique("Refugio Uno");
  await createOrganization(page, first);
  const pet = unique("Bruno");
  await createPet(page, pet, ["dog-black-tan", "golden"]);
  await page.getByRole("link", { name: pet }).click();

  // Leaving with changes asks first; staying keeps what was typed.
  await page.getByLabel("Raza").fill("Mestizo");
  await expect(page.getByText("Cambios sin guardar")).toBeVisible();
  await page.getByRole("link", { name: "Inicio" }).click();
  const leave = page.getByRole("alertdialog", { name: "¿Salir sin guardar?" });
  await leave.getByRole("button", { name: "Seguir editando" }).click();
  await expect(page.getByLabel("Raza")).toHaveValue("Mestizo");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados")).toBeVisible();
  await expect(page.getByText("Cambios sin guardar")).toBeHidden();

  // Deleting a published photo is confirmed.
  await page.getByRole("button", { name: "Eliminar foto 2" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("button", { name: /^Eliminar foto/ })).toHaveCount(2);
  await page.getByRole("button", { name: "Eliminar foto 2" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar foto" }).click();
  await expect(page.getByRole("button", { name: /^Eliminar foto/ })).toHaveCount(1);

  // Saved: leaving no longer asks. Switching organization opens the same section of the other one.
  await page.getByRole("link", { name: "Inicio" }).click();
  await expect(page.getByRole("link", { name: "1 Disponible" })).toBeVisible();
  const second = unique("Refugio Dos");
  const secondId = await createOrganization(page, second);
  await expect(page.getByText("Aún no hay mascotas")).toBeVisible();
  await page.getByLabel("Organización activa").selectOption({ label: first });
  await expect(page.getByRole("link", { name: pet })).toBeVisible();
  expect(page.url()).not.toContain(secondId);
  await context.close();
});
