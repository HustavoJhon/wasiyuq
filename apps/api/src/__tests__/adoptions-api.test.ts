/** Adoptions over HTTP against PostgreSQL: roles, isolation, privacy, emails and what they block elsewhere. */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { assertMigrationTargetAllowed, checkDatabaseHealth, createDatabase, loadDatabaseConfig, organizationMemberships, runMigrations, users, type DatabaseConfig, type DatabaseHandle } from "@wasiyuq/db";
import { CLIENT_IP_HEADER, loadAuthConfig, MemoryEmailSender } from "@wasiyuq/module-identity";
import {
  apiErrorSchema,
  myAdoptionDetailSchema,
  myAdoptionsResponseSchema,
  organizationAdoptionDetailSchema,
  organizationAdoptionsResponseSchema,
  organizationRoles,
  type OrganizationRole,
} from "@wasiyuq/validation";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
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

// Every account costs two password hashes, which are slow by design: on a busy computer eight of them exceed 5 s.
setDefaultTimeout(30_000);

const testDb = await resolveTestDatabase();
const ORIGIN = "http://localhost:5173";
const PASSWORD = "correct-horse-battery";
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let seq = 0;
const octet = () => Math.floor(Math.random() * 254) + 1;
const MINE = "/api/v1/adoptions";
const secret = `privado-${run}`;
const answers = {
  motivation: `Quiero darle un hogar ${secret}. `.repeat(6),
  experienceWithPets: true,
  housingType: "house",
  hasYard: true,
  familyComposition: `Familia ${secret}`,
  agreement: true,
};

describe.skipIf(!testDb)("adoptions HTTP API", () => {
  let handle: DatabaseHandle;
  let app: ReturnType<typeof createApp>;
  const sender = new MemoryEmailSender();

  beforeAll(() => {
    handle = createDatabase(testDb as DatabaseConfig);
    const config = loadAuthConfig({ AUTH_SECRET: "api-test-secret-api-test-secret-123456", AUTH_BASE_URL: ORIGIN, WEB_APP_URL: ORIGIN, MAIL_TRANSPORT: "memory" });
    app = createApp({ database: handle, services: createServices(handle, config, { sender, retryBaseDelayMs: 0, signUpMinDurationMs: 0, mediaRoot: "/nonexistent" }) });
  });
  afterAll(async () => handle?.close());

  const request = (path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) =>
    app.request(path, {
      method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
      headers: {
        [CLIENT_IP_HEADER]: `10.${octet()}.${octet()}.${octet()}`,
        origin: ORIGIN,
        ...(init.cookie ? { cookie: init.cookie } : {}),
        ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  const codeOf = async (res: Response) => `${res.status} ${apiErrorSchema.parse(await res.json()).error.code}`;

  async function newUser({ verified = true, name = "Usuario" } = {}) {
    const email = `adoptions-api-${run}-${++seq}@example.test`;
    expect((await request("/api/auth/sign-up/email", { body: { name, email, password: PASSWORD } })).status).toBe(200);
    const [row] = await handle.db.update(users).set({ emailVerified: verified }).where(eq(users.email, email)).returning();
    const signIn = await request("/api/auth/sign-in/email", { body: { email, password: PASSWORD } });
    return { id: row.id, email, cookie: signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  }
  async function newOrg() {
    const owner = await newUser({ name: "Dueña" });
    const { organization } = await (await request("/api/v1/organizations", { cookie: owner.cookie, body: { name: `Refugio ${run} ${++seq}` } })).json();
    const base = `/api/v1/organizations/${organization.id}`;
    return { ...owner, id: organization.id as string, name: organization.name as string, base, adoptions: `${base}/adoptions` };
  }
  const joinAs = async (organizationId: string, role: OrganizationRole) => {
    const user = await newUser();
    await handle.db.insert(organizationMemberships).values({ organizationId, userId: user.id, role });
    return user;
  };
  const newPet = async (org: { cookie: string; base: string }) =>
    (await (await request(`${org.base}/pets`, { cookie: org.cookie, body: { name: `Luna ${run} ${++seq}`, species: "dog", size: "medium" } })).json()).pet as { id: string; slug: string; name: string };
  const apply = async (cookie: string, petId: string) => {
    const res = await request(MINE, { cookie, body: { ...answers, petId } });
    expect(res.status).toBe(201);
    return myAdoptionDetailSchema.parse((await res.json()).adoption);
  };
  const decide = (org: { adoptions: string }, cookie: string, id: string, step: string, body: object = {}) => request(`${org.adoptions}/${id}/${step}`, { cookie, body });
  const petStatus = async (org: { base: string; cookie: string }, id: string) => (await (await request(`${org.base}/pets/${id}`, { cookie: org.cookie })).json()).pet.status as string;
  /** Deliveries happen in the background. */
  const subjects = async (to: string, expected: number) => {
    const found = () => sender.messages.filter((message) => message.to === to && message.kind === "adoption");
    for (let i = 0; i < 100 && found().length < expected; i++) await Bun.sleep(10);
    return found().map((message) => message.subject);
  };

  test("applying requires a session, a verified email, valid answers and a published pet", async () => {
    const org = await newOrg();
    const pet = await newPet(org);
    const body = { ...answers, petId: pet.id };
    expect(await codeOf(await request(MINE, { body }))).toBe("401 UNAUTHENTICATED");
    expect(await codeOf(await request(MINE))).toBe("401 UNAUTHENTICATED");
    const unverified = await newUser({ verified: false });
    expect(await codeOf(await request(MINE, { cookie: unverified.cookie, body }))).toBe("403 EMAIL_NOT_VERIFIED");
    const user = await newUser();
    const invalid = await request(MINE, { cookie: user.cookie, body: { ...body, motivation: "corta", agreement: false } });
    expect(apiErrorSchema.parse(await invalid.json()).error.issues?.map((issue) => issue.path)).toEqual(["motivation", "agreement"]);
    // The form asks first, and the server decides again when it is sent.
    const check = async (cookie: string) => (await request(`${MINE}/check/${pet.id}`, { cookie })).json();
    expect(await check(user.cookie)).toEqual({ blocked: null, adoptionId: null });
    expect(await check(org.cookie)).toEqual({ blocked: "own_team", adoptionId: null });
    const applied = await newUser();
    const { id } = await apply(applied.cookie, pet.id);
    expect(await check(applied.cookie)).toEqual({ blocked: "already_applied", adoptionId: id });
    expect(await codeOf(await request(`${MINE}/check/${crypto.randomUUID()}`, { cookie: user.cookie }))).toBe("404 NOT_FOUND");
    expect(await codeOf(await request(MINE, { cookie: org.cookie, body }))).toBe("409 CONFLICT");
    await request(`${org.base}/pets/${pet.id}/status`, { method: "PUT", cookie: org.cookie, body: { status: "withheld" } });
    expect(await check(user.cookie)).toEqual({ blocked: "not_available", adoptionId: null });
    expect(await codeOf(await request(MINE, { cookie: user.cookie, body }))).toBe("409 CONFLICT");
  });

  test("whole process: apply, approve, hand over; with its emails and its effect on the pet", async () => {
    const org = await newOrg();
    const pet = await newPet(org);
    const [ana, luis] = [await newUser({ name: "Ana" }), await newUser({ name: "Luis" })];
    const mine = await apply(ana.cookie, pet.id);
    expect(mine).toMatchObject({ status: "pending", petPublished: true, publisher: org.name, pet: { slug: pet.slug } });
    const other = await apply(luis.cookie, pet.id);
    expect(await subjects(org.email, 2)).toEqual(Array(2).fill(`Nueva solicitud de adopción para ${pet.name}`));

    const list = organizationAdoptionsResponseSchema.parse(await (await request(`${org.adoptions}?status=pending&petId=${pet.id}`, { cookie: org.cookie })).json());
    expect(list).toMatchObject({ adoptions: [{ applicant: { name: "Luis" } }, { applicant: { name: "Ana" } }], pagination: { total: 2 }, statusCounts: { pending: 2 } });

    const approved = organizationAdoptionDetailSchema.parse((await (await decide(org, org.cookie, mine.id, "approve", { note: `nota ${secret}` })).json()).adoption);
    expect(approved).toMatchObject({ status: "approved", applicant: { email: ana.email }, history: [{ action: "submitted" }, { action: "approved", by: "Dueña", note: `nota ${secret}` }] });
    expect(await petStatus(org, pet.id)).toBe("in_process");
    expect(await subjects(ana.email, 1)).toEqual([`¡Solicitud aprobada para ${pet.name}!`]);
    // The applicant never receives the internal note.
    expect(await (await request(`${MINE}/${mine.id}`, { cookie: ana.cookie })).text()).not.toContain("nota ");

    expect((await decide(org, org.cookie, mine.id, "complete")).status).toBe(200);
    expect(await petStatus(org, pet.id)).toBe("adopted");
    expect(await subjects(luis.email, 1)).toEqual([`${pet.name} ya encontró un hogar`]);
    const closed = myAdoptionsResponseSchema.parse(await (await request(MINE, { cookie: luis.cookie })).json());
    expect(closed.adoptions).toMatchObject([{ id: other.id, status: "rejected", closure: "pet_adopted" }]);
    // No email carries the answers or the internal note.
    for (const message of sender.messages) expect(`${message.subject}${message.text}${message.html}`).not.toContain(secret);
  });

  test("RBAC: following adoptions never reveals who applies; only some roles decide", async () => {
    const org = await newOrg();
    const pet = await newPet(org);
    const applicant = await newUser({ name: `Solicitante ${run}` });
    const { id } = await apply(applicant.cookie, pet.id);
    const expected: Record<Exclude<OrganizationRole, "owner">, [list: number, detail: number]> = {
      admin: [200, 200], organization_manager: [200, 200], adoptions_coordinator: [200, 200],
      pet_manager: [200, 403], member: [200, 403], viewer: [200, 403], blog_editor: [403, 403],
    };
    for (const role of organizationRoles.filter((name) => name !== "owner")) {
      const { cookie } = await joinAs(org.id, role);
      const [list, detail] = [await request(org.adoptions, { cookie }), await request(`${org.adoptions}/${id}`, { cookie })];
      expect([role, list.status, detail.status]).toEqual([role, ...expected[role]]);
      const listed = await list.text();
      for (const text of [secret, applicant.email]) expect(listed).not.toContain(text);
      expect([role, listed.includes(`Solicitante ${run}`)]).toEqual([role, detail.status === 200]);
      if (detail.status !== 200) {
        expect(await detail.text()).not.toContain(secret);
        for (const step of ["approve", "reject", "cancel", "complete"]) expect([role, step, await codeOf(await decide(org, cookie, id, step))]).toEqual([role, step, "403 FORBIDDEN"]);
      }
    }
    const coordinator = await joinAs(org.id, "adoptions_coordinator");
    expect((await decide(org, coordinator.cookie, id, "reject")).status).toBe(200);
  });

  test("isolation: other organizations and other applicants reach nothing", async () => {
    const [org, other] = [await newOrg(), await newOrg()];
    const pet = await newPet(org);
    const applicant = await newUser();
    const { id } = await apply(applicant.cookie, pet.id);
    expect(await codeOf(await request(org.adoptions, { cookie: other.cookie }))).toBe("404 NOT_FOUND");
    for (const base of [org, other]) {
      expect(await codeOf(await request(`${base.adoptions}/${id}`, { cookie: other.cookie }))).toBe("404 NOT_FOUND");
      expect(await codeOf(await decide(base, other.cookie, id, "approve"))).toBe("404 NOT_FOUND");
    }
    expect(await codeOf(await request(`${MINE}/${id}`, { cookie: other.cookie }))).toBe("404 NOT_FOUND");
    expect(await codeOf(await request(`${MINE}/${id}/withdraw`, { method: "POST", cookie: other.cookie }))).toBe("404 NOT_FOUND");
    expect(await codeOf(await request(`${MINE}/no-es-un-id`, { cookie: applicant.cookie }))).toBe("404 NOT_FOUND");
    expect((await request(`${MINE}/${id}`, { cookie: applicant.cookie })).headers.get("cache-control")).toBe("no-store");
  });

  test("open applications protect the pet and the organization until they are closed", async () => {
    const org = await newOrg();
    const pet = await newPet(org);
    const applicant = await newUser();
    const { id } = await apply(applicant.cookie, pet.id);
    const archivePet = () => request(`${org.base}/pets/${pet.id}/archive`, { method: "POST", cookie: org.cookie });
    const archiveOrg = () => request(org.base, { method: "DELETE", cookie: org.cookie, body: { confirmName: org.name } });
    expect(await codeOf(await archivePet())).toBe("409 CONFLICT");
    expect(await codeOf(await request(`${org.base}/pets/${pet.id}`, { method: "DELETE", cookie: org.cookie }))).toBe("409 CONFLICT");
    expect(await codeOf(await archiveOrg())).toBe("409 CONFLICT");
    // Refused as a whole: the owner is still a member.
    expect((await request(org.base, { cookie: org.cookie })).status).toBe(200);

    expect((await request(`${MINE}/${id}/withdraw`, { method: "POST", cookie: applicant.cookie })).status).toBe(200);
    expect((await archivePet()).status).toBe(200);
    expect((await archiveOrg()).status).toBe(204);
    // The applicant keeps the record, without a photo or a link that no longer work.
    expect((await (await request(`${MINE}/${id}`, { cookie: applicant.cookie })).json()).adoption).toMatchObject({ status: "cancelled", closure: "applicant", petPublished: false, pet: { cover: null } });
  });

  test("a private person who publishes is never named to applicants", async () => {
    const owner = await newUser({ name: `Particular ${run}` });
    const { memberships } = await (await request("/api/v1/organizations", { cookie: owner.cookie })).json();
    const base = `/api/v1/organizations/${memberships[0].organizationId}`;
    const pet = await newPet({ cookie: owner.cookie, base });
    const applicant = await newUser();
    const { id } = await apply(applicant.cookie, pet.id);
    await decide({ adoptions: `${base}/adoptions` }, owner.cookie, id, "approve");
    expect(await subjects(applicant.email, 1)).toHaveLength(1);
    const text = await (await request(`${MINE}/${id}`, { cookie: applicant.cookie })).text();
    expect(JSON.parse(text).adoption.publisher).toBe("Particular");
    for (const seen of [text, ...sender.messages.filter((message) => message.to === applicant.email).map((message) => message.text)]) expect(seen).not.toContain(`Particular ${run}`);
  });
});
