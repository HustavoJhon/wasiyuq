import { expect, test, type Page } from "@playwright/test";
import { createOrganization, createPet, emailCount, expectAccessible, linkFromEmail, newClient, unique, uniqueEmail, verifiedUser, register, login } from "./support";

const motivation = "Tengo tiempo, espacio y muchas ganas de darle un hogar tranquilo. ".repeat(3);

async function fillApplication(page: Page) {
  await page.getByLabel("¿Por qué quieres adoptar?").fill(motivation);
  await page.getByText("Casa", { exact: true }).click();
  await page.getByRole("group", { name: "¿Tienes patio o jardín?" }).getByText("Sí", { exact: true }).click();
  await page.getByLabel("¿Con quién vives?").fill("Con mi pareja");
  await page.getByRole("group", { name: "¿Tienes experiencia con mascotas?" }).getByText("No", { exact: true }).click();
  await page.getByRole("checkbox", { name: /hogar responsable/ }).check();
}
async function apply(page: Page, petUrl: string) {
  await page.goto(petUrl);
  await page.getByRole("link", { name: "Quiero adoptar" }).click();
  await fillApplication(page);
  await page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(page.getByText("En revisión", { exact: true })).toBeVisible();
}
const confirm = (page: Page, action: string) => page.getByRole("alertdialog").getByRole("button", { name: action }).click();

test("two people apply, the shelter chooses one and confirms the handover", async ({ browser }) => {
  test.setTimeout(90_000);
  const [shelter, ana, luis] = [await verifiedUser(browser, "Rosa"), await verifiedUser(browser, "Ana"), await verifiedUser(browser, "Luis", { width: 390, height: 844 })];
  const pet = unique("Kusi");
  await createOrganization(shelter.page, unique("Refugio E2E"));
  await createPet(shelter.page, pet, ["golden"]);
  await shelter.page.goto(`/mascotas?search=${encodeURIComponent(pet)}`);
  await shelter.page.getByRole("link", { name: pet }).click();
  await expect(shelter.page.getByRole("heading", { name: pet })).toBeVisible();
  const petUrl = shelter.page.url();
  // Whoever decides is not invited to apply.
  await expect(shelter.page.getByRole("link", { name: "Quiero adoptar" })).toHaveCount(0);

  // The form explains what is missing and moves to it.
  await ana.page.goto(petUrl);
  await ana.page.getByRole("link", { name: "Quiero adoptar" }).click();
  await ana.page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(ana.page.getByLabel("¿Por qué quieres adoptar?")).toBeFocused();
  await expect(ana.page.getByText("Revisa 6 campos")).toBeVisible();
  await expectAccessible(ana.page, "application form with errors");
  await fillApplication(ana.page);
  await ana.page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(ana.page.getByText("Tu solicitud llegó")).toBeVisible();
  await expectAccessible(ana.page, "my application");
  await ana.page.goto(petUrl);
  await expect(ana.page.getByRole("link", { name: "Ver mi solicitud" })).toBeVisible();

  await apply(luis.page, petUrl);
  expect(await luis.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  // From the email to the decision.
  const page = shelter.page;
  await page.goto(await linkFromEmail(shelter.email, /Nueva solicitud de adopción/));
  await expect(page.getByRole("heading", { name: "Historial" })).toBeVisible();
  await page.goto("/app");
  await page.getByRole("link", { name: "2 solicitudes de adopción por revisar" }).click();
  await expectAccessible(page, "received applications");
  await page.getByRole("listitem").filter({ hasText: "Ana" }).getByRole("link", { name: pet }).click();
  await expect(page.getByRole("heading", { name: "Ana" })).toBeVisible();
  await page.getByLabel("Nota interna").fill("Visita del sábado, todo bien");
  await expectAccessible(page, "application review");
  await page.getByRole("button", { name: "Aprobar" }).click();
  await confirm(page, "Aprobar");
  await expect(page.getByText("Aprobó la solicitud")).toBeVisible();
  await expect(page.getByText("Visita del sábado, todo bien")).toBeVisible();

  await ana.page.goto(await linkFromEmail(ana.email, /Solicitud aprobada/));
  await expect(ana.page.getByText("Buenas noticias")).toBeVisible();
  await expect(ana.page.getByText("Visita del sábado")).toHaveCount(0);
  await ana.page.goto(petUrl);
  await expect(ana.page.getByText("Alguien ya inició el proceso para adoptarle.")).toBeVisible();

  await page.getByRole("button", { name: "Confirmar entrega" }).click();
  await confirm(page, "Confirmar entrega");
  await expect(page.getByText("La mascota ya está con su familia.")).toBeVisible();
  await luis.page.goto(await linkFromEmail(luis.email, /ya encontró un hogar/));
  await expect(luis.page.getByText("se fue con otra familia")).toBeVisible();
  expect(await emailCount(ana.email, /ya encontró un hogar/)).toBe(0);
  for (const { context } of [shelter, ana, luis]) await context.close();
});

test("a visitor signs in on the way to the form, and can change their mind afterwards", async ({ browser }) => {
  const shelter = await verifiedUser(browser, "Rosa");
  const pet = unique("Luna");
  const orgId = await createOrganization(shelter.page, unique("Refugio E2E"));
  await createPet(shelter.page, pet);
  await shelter.page.goto(`/mascotas?search=${encodeURIComponent(pet)}`);
  await shelter.page.getByRole("link", { name: pet }).click();
  await expect(shelter.page.getByRole("heading", { name: pet })).toBeVisible();
  const petUrl = shelter.page.url();

  const { context, page } = await newClient(browser);
  const email = uniqueEmail("sol");
  await register(page, "Sol", email);
  await page.goto(petUrl);
  await page.getByRole("link", { name: "Quiero adoptar" }).click();
  await expect(page).toHaveURL(/\/login/);
  await login(page, email);
  // An unverified account cannot sign in: the link in the email is the way in.
  await page.goto(await linkFromEmail(email, /Verifica tu correo/));
  await apply(page, petUrl);

  await page.getByRole("button", { name: "Cancelar solicitud" }).click();
  await confirm(page, "Cancelar solicitud");
  await expect(page.getByText("Cancelaste esta solicitud.")).toBeVisible();
  await page.goto(petUrl);
  await page.getByRole("link", { name: "Quiero adoptar" }).click();
  await page.getByLabel("¿Con quién vives?").fill("Con mi pareja");
  await page.getByRole("link", { name: "Volver a la ficha" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await confirm(page, "Salir sin guardar");
  await expect(page.getByRole("heading", { name: pet })).toBeVisible();

  // With nothing open, the pet can be archived and then deleted.
  await shelter.page.goto(`/app/organizations/${orgId}/pets`);
  await shelter.page.getByRole("link", { name: pet }).click();
  await shelter.page.getByRole("button", { name: "Archivar mascota" }).click();
  await confirm(shelter.page, "Archivar");
  await shelter.page.getByRole("button", { name: /^Archivadas/ }).click();
  await shelter.page.getByRole("link", { name: pet }).click();
  await shelter.page.getByRole("button", { name: "Eliminar mascota" }).click();
  await confirm(shelter.page, "Eliminar");
  await expect(shelter.page.getByText("Aún no hay mascotas")).toBeVisible();
  await page.goto("/app/applications");
  await expect(page.getByRole("link", { name: pet })).toBeVisible();
  for (const each of [shelter.context, context]) await each.close();
});
