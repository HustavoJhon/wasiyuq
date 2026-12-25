import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { newClient, verifiedUser } from "./support";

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
  return new URL(page.url()).pathname.split("/")[3]!;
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

test("a shelter publishes a pet with photos, edits it, pauses it and deletes it", async ({ browser }) => {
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
  await expect(visitor.page.getByRole("status").first()).toHaveText("1 resultado");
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
  await page.getByRole("button", { name: "Usar la foto 2 como portada" }).click();
  await expect(cover).not.toHaveAttribute("src", before!);
  await visitor.page.reload();
  await expect(visitor.page.getByText("Le encanta la nieve.")).toBeVisible();

  // Pause: out of the catalog, still open by link.
  await page.getByRole("button", { name: "Reservar" }).click();
  await expect(page.getByRole("button", { name: "Publicar" })).toBeVisible();
  await visitor.page.goto(`/mascotas?search=${encodeURIComponent(pet)}`);
  await expect(visitor.page.getByText("Nadie coincide con esa búsqueda")).toBeVisible();
  await visitor.page.goto(petUrl);
  await expect(visitor.page.getByText("Reservado")).toBeVisible();

  // Delete, with confirmation.
  await page.getByRole("button", { name: "Eliminar mascota" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminar" }).click();
  await expect(page.getByText("Aún no hay mascotas")).toBeVisible();
  await visitor.page.reload();
  await expect(visitor.page.getByRole("heading", { name: "Esta mascota ya no está publicada" })).toBeVisible();

  await shelter.context.close();
  await visitor.context.close();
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
  }
  await page.goto("/mascotas");
  for (const control of [page.getByRole("button", { name: /^Perros/ }), page.getByLabel("Tamaño"), page.getByLabel("Buscar por nombre o raza"), page.getByRole("link", { name: "Mi panel" })]) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }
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
