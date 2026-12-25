import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  assertMigrationTargetAllowed,
  checkDatabaseHealth,
  createDatabase,
  loadDatabaseConfig,
  organizationMemberships,
  runMigrations,
  users,
  type DatabaseConfig,
  type DatabaseHandle,
} from "@wasiyuq/db";
import { CLIENT_IP_HEADER, loadAuthConfig, MemoryEmailSender } from "@wasiyuq/module-identity";
import { apiErrorSchema, organizationPetsResponseSchema, organizationRoles, petSchema, publicPetSchema, publicPetsResponseSchema, reservedPetSchema, type OrganizationRole } from "@wasiyuq/validation";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { loadMediaRoot } from "../media";
import { createServices } from "../services";

async function resolveTestDatabase(): Promise<DatabaseConfig | null> {
  if (!process.env.TEST_DATABASE_URL) return null;
  const config = loadDatabaseConfig("test");
  assertMigrationTargetAllowed(config);
  const probe = createDatabase({ ...config, connectTimeoutSeconds: 2 });
  const health = await checkDatabaseHealth(probe, 3000);
  await probe.close();
  if (health.status !== "up") return null;
  await runMigrations(config);
  return config;
}

const testDb = await resolveTestDatabase();
const ORIGIN = "http://localhost:5173";
const PASSWORD = "correct-horse-battery";
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let seq = 0;
const octet = () => Math.floor(Math.random() * 254) + 1;
const ip = () => `10.${octet()}.${octet()}.${octet()}`;
/** 1×1 PNG. */
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));

describe.skipIf(!testDb)("pets HTTP API", () => {
  let handle: DatabaseHandle;
  let app: ReturnType<typeof createApp>;
  let mediaRoot: string;

  beforeAll(async () => {
    handle = createDatabase(testDb as DatabaseConfig);
    mediaRoot = await mkdtemp(join(tmpdir(), "wasiyuq-media-"));
    const config = loadAuthConfig({ AUTH_SECRET: "api-test-secret-api-test-secret-123456", AUTH_BASE_URL: ORIGIN, WEB_APP_URL: ORIGIN, MAIL_TRANSPORT: "memory" });
    app = createApp({ database: handle, services: createServices(handle, config, { sender: new MemoryEmailSender(), retryBaseDelayMs: 0, signUpMinDurationMs: 0, mediaRoot }) });
  });
  afterAll(async () => {
    await handle?.close();
    if (mediaRoot) await rm(mediaRoot, { recursive: true, force: true });
  });

  type Init = { method?: string; body?: unknown; file?: Uint8Array; cookie?: string; origin?: string; ip?: string; headers?: Record<string, string> };
  const request = (path: string, init: Init = {}) => {
    const hasBody = init.body !== undefined || init.file !== undefined;
    return app.request(path, {
      method: init.method ?? (hasBody ? "POST" : "GET"),
      headers: {
        [CLIENT_IP_HEADER]: init.ip ?? ip(),
        origin: init.origin ?? ORIGIN,
        ...(init.cookie ? { cookie: init.cookie } : {}),
        ...(hasBody ? { "content-type": init.file ? "image/png" : "application/json" } : {}),
        ...init.headers,
      },
      body: init.file ? Buffer.from(init.file) : init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  };
  const codeOf = async (res: Response) => `${res.status} ${apiErrorSchema.parse(await res.json()).error.code}`;

  /** A signed-in user. Email verification has its own tests, so it is granted directly here. */
  async function newUser({ verified = true } = {}) {
    const email = `pets-api-${run}-${++seq}@example.test`;
    expect((await request("/api/auth/sign-up/email", { body: { name: "Usuario", email, password: PASSWORD } })).status).toBe(200);
    const [row] = await handle.db.update(users).set({ emailVerified: verified }).where(eq(users.email, email)).returning();
    const signIn = await request("/api/auth/sign-in/email", { body: { email, password: PASSWORD } });
    const cookie = signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    return { id: row.id, cookie };
  }
  async function newOrg() {
    const owner = await newUser();
    const res = await request("/api/v1/organizations", { cookie: owner.cookie, body: { name: `Refugio ${run} ${++seq}` } });
    const { organization } = await res.json();
    return { cookie: owner.cookie, id: organization.id as string, name: organization.name as string, pets: `/api/v1/organizations/${organization.id}/pets` };
  }
  async function joinAs(organizationId: string, role: OrganizationRole) {
    const user = await newUser();
    await handle.db.insert(organizationMemberships).values({ organizationId, userId: user.id, role });
    return user;
  }
  const publicImage = (id: string) => `/api/v1/public/pet-images/${id}`;
  const valid = (name = `Luna ${run} ${++seq}`) => ({ name, species: "dog", size: "medium" });
  async function newPet(org: { cookie: string; pets: string }, body: object = valid()) {
    const res = await request(org.pets, { cookie: org.cookie, body });
    expect(res.status).toBe(201);
    return petSchema.parse((await res.json()).pet);
  }

  test("management requires a session, a verified email and a trusted origin", async () => {
    const org = await newOrg();
    expect(await codeOf(await request(org.pets))).toBe("401 UNAUTHENTICATED");
    const unverified = await newUser({ verified: false });
    expect(await codeOf(await request(org.pets, { cookie: unverified.cookie }))).toBe("403 EMAIL_NOT_VERIFIED");
    expect(await codeOf(await request(org.pets, { cookie: org.cookie, body: valid(), origin: "https://evil.example" }))).toBe("403 INVALID_ORIGIN");
  });

  test("full lifecycle: create, publish, edit, pause, archive and restore", async () => {
    const org = await newOrg();
    const pet = await newPet(org, { ...valid(), breed: "Mestizo", ageYears: 2, gender: "female", healthSummary: "Vacunas al día" });
    expect(pet).toMatchObject({ status: "available", ageYears: 2, ageMonths: 0, organizationId: org.id });

    // Anonymous visitors see it in the catalog and on its page.
    const catalog = async () => publicPetsResponseSchema.parse(await (await request(`/api/v1/public/pets?search=${encodeURIComponent(pet.name)}`)).json());
    expect(await catalog()).toMatchObject({ pets: [{ slug: pet.slug, publisher: { name: org.name } }], pagination: { total: 1, totalPages: 1 } });
    const detail = publicPetSchema.strict().parse((await (await request(`/api/v1/public/pets/${pet.slug}`)).json()).pet);
    expect(detail).toMatchObject({ healthSummary: "Vacunas al día", status: "available" });

    const edited = await request(`${org.pets}/${pet.id}`, { method: "PATCH", cookie: org.cookie, body: { color: "Canela" } });
    expect((await edited.json()).pet).toMatchObject({ color: "Canela", breed: "Mestizo" });

    const paused = await request(`${org.pets}/${pet.id}/status`, { method: "PUT", cookie: org.cookie, body: { status: "withheld" } });
    expect((await paused.json()).pet.status).toBe("withheld");
    expect((await catalog()).pagination.total).toBe(0);

    const listing = organizationPetsResponseSchema.parse(await (await request(`${org.pets}?status=withheld`, { cookie: org.cookie })).json());
    expect(listing).toMatchObject({ pets: [{ id: pet.id }], statusCounts: { withheld: 1, available: 0 } });

    // Nobody can tell yet whether a pet has adoption processes, so nobody can delete one.
    expect(await codeOf(await request(`${org.pets}/${pet.id}`, { method: "DELETE", cookie: org.cookie }))).toBe("409 CONFLICT");
    const archived = petSchema.parse((await (await request(`${org.pets}/${pet.id}/archive`, { method: "POST", cookie: org.cookie })).json()).pet);
    expect(archived).toMatchObject({ status: "withheld", archive: { by: "Usuario" } });
    expect(await codeOf(await request(`/api/v1/public/pets/${pet.slug}`))).toBe("404 NOT_FOUND");
    expect(await codeOf(await request(`${org.pets}/${pet.id}`, { method: "PATCH", cookie: org.cookie, body: { color: "Negro" } }))).toBe("409 CONFLICT");
    const pets = async (query: string) => organizationPetsResponseSchema.parse(await (await request(`${org.pets}${query}`, { cookie: org.cookie })).json());
    expect(await pets("")).toMatchObject({ pets: [], archivedCount: 1, statusCounts: { withheld: 0 } });
    expect(await pets("?archived=true")).toMatchObject({ pets: [{ id: pet.id, archive: { by: "Usuario" } }] });
    const restored = await request(`${org.pets}/${pet.id}/restore`, { method: "POST", cookie: org.cookie });
    expect((await restored.json()).pet).toMatchObject({ status: "withheld", archive: null });
    expect(reservedPetSchema.safeParse((await (await request(`/api/v1/public/pets/${pet.slug}`)).json()).pet).success).toBe(true);
  });

  test("validation: field issues, forbidden statuses, unknown fields, bad queries and ids", async () => {
    const org = await newOrg();
    const pet = await newPet(org);
    const bad = await request(org.pets, { cookie: org.cookie, body: { name: " ", ageMonths: 12 } });
    expect(bad.status).toBe(400);
    expect(apiErrorSchema.parse(await bad.json()).error.issues!.map((i) => i.path)).toEqual(["name", "species", "ageMonths", "size"]);
    for (const [method, path, body] of [
      ["POST", org.pets, { ...valid(), status: "adopted" }],
      ["POST", org.pets, { ...valid(), organizationId: crypto.randomUUID() }],
      ["PATCH", `${org.pets}/${pet.id}`, { status: "adopted" }],
      ["PATCH", `${org.pets}/${pet.id}`, {}],
      ["PUT", `${org.pets}/${pet.id}/status`, { status: "in_process" }],
      ["GET", `${org.pets}?status=sold`, undefined],
      ["GET", "/api/v1/public/pets?perPage=1000", undefined],
    ] as const) {
      expect([method, path, body, await codeOf(await request(path, { method, cookie: org.cookie, body }))]).toEqual([method, path, body, "400 VALIDATION_FAILED"]);
    }
    expect(await codeOf(await request(`${org.pets}/not-a-uuid`, { cookie: org.cookie }))).toBe("404 NOT_FOUND");
    expect(await codeOf(await request("/api/v1/public/pets/..%2Fetc"))).toBe("404 NOT_FOUND");
    expect(await codeOf(await request("/api/v1/public/unknown"))).toBe("404 NOT_FOUND");
  });

  test("isolation: another organization's owner gets 404 on every operation, by either route", async () => {
    const org = await newOrg();
    const other = await newOrg();
    const pet = await newPet(org);
    const upload = await request(`${org.pets}/${pet.id}/images`, { cookie: org.cookie, file: PNG });
    const { image } = await upload.json();

    // Victim's organization id (not a member) and own organization id with the victim's pet id.
    for (const base of [org.pets, other.pets]) {
      for (const [method, path, init] of [
        ["GET", `${base}/${pet.id}`, {}],
        ["PATCH", `${base}/${pet.id}`, { body: { name: "Robado" } }],
        ["PUT", `${base}/${pet.id}/status`, { body: { status: "withheld" } }],
        ["POST", `${base}/${pet.id}/images`, { file: PNG }],
        ["PUT", `${base}/${pet.id}/images/order`, { body: { imageIds: [image.id] } }],
        ["DELETE", `${base}/${pet.id}/images/${image.id}`, {}],
        ["POST", `${base}/${pet.id}/archive`, {}],
        ["POST", `${base}/${pet.id}/restore`, {}],
        ["DELETE", `${base}/${pet.id}`, {}],
      ] as const) {
        const res = await request(path, { method, cookie: other.cookie, ...init });
        expect([method, path, await codeOf(res)]).toEqual([method, path, "404 NOT_FOUND"]);
      }
    }
    expect(await codeOf(await request(org.pets, { cookie: other.cookie }))).toBe("404 NOT_FOUND");
    expect(await codeOf(await request(org.pets, { cookie: other.cookie, body: valid() }))).toBe("404 NOT_FOUND");
    const own = await (await request(other.pets, { cookie: other.cookie })).json();
    expect(own.pagination.total).toBe(0);

    const intact = petSchema.parse((await (await request(`${org.pets}/${pet.id}`, { cookie: org.cookie })).json()).pet);
    expect(intact).toEqual({ ...pet, images: [image] });
  });

  test("RBAC: every role gets exactly its documented pet permissions", async () => {
    const org = await newOrg();
    const pet = await newPet(org);
    const expected: Record<Exclude<OrganizationRole, "owner">, [view: number, create: number, update: number, status: number, archive: number, restore: number, remove: number]> = {
      admin: [200, 201, 200, 200, 200, 200, 409],
      organization_manager: [200, 201, 200, 200, 200, 200, 409],
      pet_manager: [200, 201, 200, 200, 200, 200, 409],
      adoptions_coordinator: [200, 403, 403, 403, 403, 403, 403],
      member: [200, 403, 403, 403, 403, 403, 403],
      viewer: [200, 403, 403, 403, 403, 403, 403],
      blog_editor: [403, 403, 403, 403, 403, 403, 403],
    };
    for (const [role, statuses] of Object.entries(expected) as [OrganizationRole, number[]][]) {
      const { cookie } = await joinAs(org.id, role);
      const disposable = await newPet(org);
      const actual = [
        (await request(org.pets, { cookie })).status,
        (await request(org.pets, { cookie, body: valid() })).status,
        (await request(`${org.pets}/${pet.id}`, { method: "PATCH", cookie, body: { color: role } })).status,
        (await request(`${org.pets}/${pet.id}/status`, { method: "PUT", cookie, body: { status: "available" } })).status,
        (await request(`${org.pets}/${disposable.id}/archive`, { method: "POST", cookie })).status,
        (await request(`${org.pets}/${disposable.id}/restore`, { method: "POST", cookie })).status,
        // Allowed by the role, refused by the rule: there is no adoptions module to ask yet.
        (await request(`${org.pets}/${disposable.id}`, { method: "DELETE", cookie })).status,
      ];
      expect([role, actual]).toEqual([role, statuses]);
      const upload = await request(`${org.pets}/${pet.id}/images`, { cookie, file: PNG });
      expect([role, upload.status]).toEqual([role, statuses[2] === 200 ? 201 : 403]);
    }
  });

  test("images: upload, public delivery with safe headers, revalidation and removal", async () => {
    const org = await newOrg();
    const pet = await newPet(org);
    const base = `${org.pets}/${pet.id}/images`;
    const first = (await (await request(base, { cookie: org.cookie, file: PNG })).json()).image;
    const second = (await (await request(base, { cookie: org.cookie, file: PNG })).json()).image;
    // Where the file is stored stays private.
    expect(JSON.stringify(first)).not.toContain(".png");

    const res = await request(publicImage(first.id));
    expect(res.headers.get("cache-control")).toBe("public, no-cache");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
    expect((await request(publicImage(first.id), { headers: { "if-none-match": res.headers.get("etag")! } })).status).toBe(304);

    const reordered = await request(`${base}/order`, { method: "PUT", cookie: org.cookie, body: { imageIds: [second.id, first.id] } });
    expect((await reordered.json()).pet.images.map((i: { id: string }) => i.id)).toEqual([second.id, first.id]);
    expect((await (await request(`/api/v1/public/pets?search=${encodeURIComponent(pet.name)}`)).json()).pets[0].cover.id).toBe(second.id);

    expect((await request(`${base}/${second.id}`, { method: "DELETE", cookie: org.cookie })).status).toBe(204);
    expect((await request(publicImage(second.id))).status).toBe(404);
  });

  test("reserved pets: the public gets what identifies them and nothing else, by any route", async () => {
    const org = await newOrg();
    const secrets = { breed: `raza-${run}`, color: `color-${run}`, description: `historia-${run}`, healthSummary: `salud-${run}` };
    await request(`/api/v1/organizations/${org.id}`, { method: "PATCH", cookie: org.cookie, body: { phone: "+51 000 111 222", city: "Ciudadprivada", bio: `bio-${run}` } });
    const pet = await newPet(org, { ...valid(), ...secrets });
    const add = async () => (await (await request(`${org.pets}/${pet.id}/images`, { cookie: org.cookie, file: PNG })).json()).image as { id: string; url: string };
    const [cover, hidden] = [await add(), await add()];
    const page = `/api/v1/public/pets/${pet.slug}`;
    expect(publicPetSchema.parse((await (await request(page)).json()).pet).images.map((image) => image.url)).toEqual([publicImage(cover.id), publicImage(hidden.id)]);
    const cached = (await request(publicImage(hidden.id))).headers.get("etag")!;

    await request(`${org.pets}/${pet.id}/status`, { method: "PUT", cookie: org.cookie, body: { status: "withheld" } });
    const res = await request(page);
    expect(res.headers.get("cache-control")).toBe("no-cache");
    const text = await res.text();
    const reserved = reservedPetSchema.parse(JSON.parse(text).pet);
    expect(reserved).toEqual({ slug: pet.slug, name: pet.name, species: "dog", status: "withheld", cover: expect.objectContaining({ id: cover.id }) });
    for (const secret of [...Object.values(secrets), org.name, org.id, pet.id, "+51 000", "Ciudadprivada", `bio-${run}`, hidden.id]) expect(text).not.toContain(secret);

    // Same answer signed in, through the permanent id, and in the catalog and its searches.
    expect(await (await request(page, { cookie: org.cookie })).text()).toBe(text);
    const redirect = await request(`/api/v1/public/pets/${pet.id}`);
    expect([redirect.status, redirect.headers.get("location"), await redirect.text()]).toEqual([301, page, ""]);
    for (const search of [pet.name, secrets.breed]) {
      expect(await (await request(`/api/v1/public/pets?search=${encodeURIComponent(search)}`)).json()).toMatchObject({ pets: [], pagination: { total: 0 }, speciesCounts: { dog: 0 } });
    }
    // Photos follow the page, also for someone who kept a copy.
    expect((await request(publicImage(cover.id))).status).toBe(200);
    expect((await request(publicImage(hidden.id))).status).toBe(404);
    expect((await request(publicImage(hidden.id), { headers: { "if-none-match": cached } })).status).toBe(404);
    expect((await request(`${publicImage(hidden.id)}?w=160`)).status).toBe(404);
    // The team still sees them all, privately.
    const own = await request(hidden.url, { cookie: org.cookie });
    expect([own.status, own.headers.get("cache-control")]).toEqual([200, "private, no-cache"]);
    expect(await codeOf(await request(hidden.url))).toBe("401 UNAUTHENTICATED");
    const other = await newOrg();
    expect(await codeOf(await request(hidden.url, { cookie: other.cookie }))).toBe("404 NOT_FOUND");
    expect(await codeOf(await request(`${other.pets}/${pet.id}/images/${hidden.id}`, { cookie: other.cookie }))).toBe("404 NOT_FOUND");
    expect((await request(`${org.pets}/${pet.id}`, { cookie: org.cookie })).headers.get("cache-control")).toBe("no-store");
  });

  test("internal health notes: explicit permissions, and no trace anywhere else", async () => {
    const org = await newOrg();
    const secret = `confidencial-${run}`;
    const pet = await newPet(org, { ...valid(), healthSummary: "Esterilizada" });
    const path = `${org.pets}/${pet.id}/health-notes`;
    const write = (cookie: string | undefined, body: unknown, at = path) => request(at, { method: "PUT", cookie, body });
    expect(await (await write(org.cookie, { healthNotes: `  Tratamiento ${secret} ` })).json()).toEqual({ healthNotes: `Tratamiento ${secret}` });

    const allowed: Record<OrganizationRole, [read: number, write: number]> = {
      owner: [200, 200], admin: [200, 200], organization_manager: [200, 200], pet_manager: [200, 200],
      adoptions_coordinator: [200, 403], member: [403, 403], viewer: [403, 403], blog_editor: [403, 403],
    };
    for (const role of organizationRoles.filter((name) => name !== "owner")) {
      const { cookie } = await joinAs(org.id, role);
      const read = await request(path, { cookie });
      const written = await write(cookie, { healthNotes: `Tratamiento ${secret}` });
      expect([role, read.status, written.status]).toEqual([role, ...allowed[role]]);
      if (read.status !== 200) expect(await read.text()).not.toContain(secret);
      // Nor inside the pet itself, for any role.
      if (role !== "blog_editor") expect(await (await request(`${org.pets}/${pet.id}`, { cookie })).text()).not.toContain(secret);
    }
    expect(await codeOf(await request(path))).toBe("401 UNAUTHENTICATED");
    // Another organization cannot reach them through its own path either.
    const other = await newOrg();
    expect(await codeOf(await request(path, { cookie: other.cookie }))).toBe("404 NOT_FOUND");
    expect(await codeOf(await request(`${other.pets}/${pet.id}/health-notes`, { cookie: other.cookie }))).toBe("404 NOT_FOUND");
    expect(await codeOf(await write(other.cookie, { healthNotes: "x" }, `${other.pets}/${pet.id}/health-notes`))).toBe("404 NOT_FOUND");

    const everywhere = [`/api/v1/public/pets/${pet.slug}`, "/api/v1/public/pets", `/api/v1/public/pets?search=${secret}`];
    for (const url of everywhere) expect(await (await request(url)).text()).not.toContain(secret);
    for (const url of [org.pets, `${org.pets}?search=${secret}`]) expect(await (await request(url, { cookie: org.cookie })).text()).not.toContain(secret);
    expect(((await (await request(`${org.pets}?search=${secret}`, { cookie: org.cookie })).json()).pagination).total).toBe(0);
    // They cannot be written with the pet, not even under the old name.
    for (const field of ["medicalNotes", "healthNotes"]) {
      expect(await codeOf(await request(`${org.pets}/${pet.id}`, { method: "PATCH", cookie: org.cookie, body: { [field]: "x" } }))).toBe("400 VALIDATION_FAILED");
    }
    expect(await (await write(org.cookie, { healthNotes: "  " })).json()).toEqual({ healthNotes: null });
    expect(await codeOf(await write(org.cookie, { healthNotes: "x".repeat(5001) }))).toBe("400 VALIDATION_FAILED");
    expect(await codeOf(await write(org.cookie, {}))).toBe("400 VALIDATION_FAILED");
  });

  test("links: previous names and the permanent id redirect in one step to the current address", async () => {
    const org = await newOrg();
    const pet = await newPet(org);
    const rename = async (name: string) =>
      petSchema.parse((await (await request(`${org.pets}/${pet.id}`, { method: "PATCH", cookie: org.cookie, body: { name } })).json()).pet).slug;
    const slugs = [pet.slug, await rename(`Kusi ${run} ${++seq}`), await rename(`Sol ${run} ${++seq}`)];
    const page = (reference: string) => `/api/v1/public/pets/${reference}`;
    for (const reference of [slugs[0], slugs[1], pet.id]) {
      const res = await request(page(reference));
      expect([res.status, res.headers.get("location"), res.headers.get("cache-control")]).toEqual([301, page(slugs[2]), "no-cache"]);
      expect(await res.text()).toBe("");
    }
    expect((await request(page(slugs[2]))).status).toBe(200);

    // Back to the first name: the direction of the redirect flips, without a loop.
    expect(await rename(pet.name)).toBe(slugs[0]);
    expect((await request(page(slugs[0]))).status).toBe(200);
    expect((await request(page(slugs[2]))).headers.get("location")).toBe(page(slugs[0]));

    for (const unknown of ["no-existe", crypto.randomUUID(), "Mayúsculas"]) expect(await codeOf(await request(page(unknown)))).toBe("404 NOT_FOUND");
    expect(await codeOf(await request(org.pets, { cookie: org.cookie, body: { ...valid(), slug: crypto.randomUUID() } }))).toBe("400 VALIDATION_FAILED");
  });

  test("images: only the offered sizes can be requested", async () => {
    const org = await newOrg();
    const pet = await newPet(org);
    const large = await new Bun.Image(PNG).resize(600, 400).png().bytes();
    const { image } = await (await request(`${org.pets}/${pet.id}/images`, { cookie: org.cookie, file: large })).json();
    const url = publicImage(image.id);
    const small = await request(`${url}?w=160`);
    expect(small.headers.get("content-type")).toBe("image/webp");
    expect(small.headers.get("etag")).not.toBe((await request(url)).headers.get("etag"));
    expect(await new Bun.Image(await small.arrayBuffer()).metadata()).toMatchObject({ width: 160 });
    for (const w of ["161", "0", "9999", "abc"]) expect(await codeOf(await request(`${url}?w=${w}`))).toBe("400 VALIDATION_FAILED");
  });

  test("images: content decides the type, and size is limited before reading the body", async () => {
    const org = await newOrg();
    const pet = await newPet(org);
    const base = `${org.pets}/${pet.id}/images`;
    const html = new TextEncoder().encode("<script>alert(1)</script>");
    expect(await codeOf(await request(base, { cookie: org.cookie, file: html }))).toBe("415 UNSUPPORTED_MEDIA_TYPE");
    const huge = new Uint8Array(5 * 1024 * 1024 + 1);
    expect(await codeOf(await request(base, { cookie: org.cookie, file: huge }))).toBe("413 PAYLOAD_TOO_LARGE");
    // The larger limit applies only to that route.
    expect(await codeOf(await request(org.pets, { cookie: org.cookie, body: { ...valid(), description: "x".repeat(70_000) } }))).toBe("413 PAYLOAD_TOO_LARGE");
  });

  test("archiving an organization hides its pets from the public", async () => {
    const org = await newOrg();
    const pet = await newPet(org);
    expect((await request(`/api/v1/organizations/${org.id}`, { method: "DELETE", cookie: org.cookie, body: { confirmName: org.name } })).status).toBe(204);
    expect((await request(`/api/v1/public/pets/${pet.slug}`)).status).toBe(404);
  });

  test("the public catalog is rate limited per client", async () => {
    const client = ip();
    const statuses: number[] = [];
    for (let i = 0; i < 241; i++) statuses.push((await request("/api/v1/public/pets/no-existe", { ip: client })).status);
    expect(statuses.slice(0, 240).every((status) => status === 404)).toBe(true);
    expect(statuses[240]).toBe(429);
    expect((await request("/api/v1/public/pets/no-existe")).status).toBe(404);
  });
});

test("production must choose where images are stored", () => {
  expect(() => loadMediaRoot({ NODE_ENV: "production" })).toThrow();
  expect(loadMediaRoot({ NODE_ENV: "production", MEDIA_ROOT: "/srv/media" })).toBe("/srv/media");
  expect(loadMediaRoot({ NODE_ENV: "development" })).toEndWith("storage/media/development");
});
