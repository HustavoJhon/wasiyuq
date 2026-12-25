/**
 * Fictional demo data for the DEVELOPMENT database.
 *
 *   bun run --filter @wasiyuq/api seed:demo
 *
 * Safe to repeat: only what is missing is created or completed; nothing is deleted. It goes through the same use cases
 * as the API and refuses to run on any database that migrations could not target (remote, production, legacy).
 */
import { join, resolve } from "node:path";
import { assertMigrationTargetAllowed, createDatabase, describeDatabase, loadDatabaseConfig, organizationMemberships, users } from "@wasiyuq/db";
import { CLIENT_IP_HEADER, DrizzleUserRepository, loadAuthConfig, MemoryEmailSender } from "@wasiyuq/module-identity";
import { assertTransition, DrizzlePetRepository } from "@wasiyuq/module-pets";
import { eq } from "drizzle-orm";
import { createServices } from "../services";
import { DEMO_PASSWORD, demoAccounts, demoOrganizations, type DemoPet } from "./demo-data";

const PHOTOS = resolve(import.meta.dir, "../../../../database/demo/photos");

const config = loadDatabaseConfig("development");
assertMigrationTargetAllowed(config);

const database = createDatabase(config);
const authConfig = loadAuthConfig(process.env);
// Emails stay in memory: demo addresses do not exist.
const services = createServices(database, authConfig, { sender: new MemoryEmailSender(), signUpMinDurationMs: 0 });
const accounts = new DrizzleUserRepository(database.db);
const pets = new DrizzlePetRepository(database.db);

async function ensureAccount(name: string, email: string, index: number) {
  if (!(await accounts.findByEmail(email))) {
    const response = await services.auth.handler(
      new Request(`${authConfig.baseUrl}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: authConfig.webAppUrl, [CLIENT_IP_HEADER]: `127.0.0.${index + 10}` },
        body: JSON.stringify({ name, email, password: DEMO_PASSWORD }),
      }),
    );
    if (!response.ok) throw new Error(`could not create ${email}: ${response.status} ${await response.text()}`);
    await database.db.update(users).set({ emailVerified: true }).where(eq(users.email, email));
  }
  const user = await accounts.findByEmail(email);
  if (!user) throw new Error(`account ${email} was not created`);
  return { userId: user.id, email, name };
}

async function createPet(userId: string, organizationId: string, { photos, healthNotes, status = "available", ...input }: DemoPet) {
  const pet = await services.pets.create(userId, organizationId, { ...input, status: status === "withheld" ? "withheld" : "available" });
  if (healthNotes) await services.pets.updateHealthNotes(userId, organizationId, pet.id, healthNotes);
  for (const photo of photos) {
    await services.pets.addImage(userId, organizationId, pet.id, new Uint8Array(await Bun.file(join(PHOTOS, `${photo}.webp`)).arrayBuffer()));
  }
  // The adoptions module does not exist yet, so its transitions are applied here, under the same domain rule.
  const path = status === "in_process" ? (["in_process"] as const) : status === "adopted" ? (["in_process", "adopted"] as const) : [];
  let current: "available" | "in_process" | "adopted" = "available";
  for (const next of path) {
    assertTransition(current, next, "adoption");
    await pets.changeStatus(organizationId, pet.id, current, next);
    current = next;
  }
}

try {
  console.log("Demo data target:", describeDatabase(config));
  const actors = new Map<string, Awaited<ReturnType<typeof ensureAccount>>>();
  for (const [index, account] of demoAccounts.entries()) actors.set(account.email, await ensureAccount(account.name, account.email, index));

  const organizationIds = new Map<string, string>();
  let created = 0;
  for (const { owner, profile, pets: demoPets } of demoOrganizations) {
    const actor = actors.get(owner)!;
    const { memberships } = await services.organizations.listMemberships(actor.userId);
    let organizationId = memberships.find((m) => (profile ? m.name === profile.name : m.kind === "personal"))?.organizationId;
    if (!organizationId) {
      if (!profile) throw new Error(`${owner} has no personal space`);
      organizationId = (await services.organizations.createOrganization(actor, profile.name)).id;
      const { name: _, ...details } = profile;
      await services.organizations.updateOrganization(actor, organizationId, details);
    }
    if (profile) organizationIds.set(profile.name, organizationId);
    const existing = await pets.list(organizationId, { page: 1, perPage: 1000, sort: "recent" });
    const archived = await pets.list(organizationId, { page: 1, perPage: 1000, sort: "recent", archived: true });
    const names = new Set([...existing.pets, ...archived.pets].map((pet) => pet.name));
    // Demo pets from before health information was split: their text was the public one, and became internal.
    for (const pet of existing.pets) {
      const demo = demoPets.find((candidate) => candidate.name === pet.name);
      if (!demo?.healthSummary || pet.healthSummary) continue;
      const notes = await services.pets.getHealthNotes(actor.userId, organizationId, pet.id);
      if (notes !== demo.healthSummary) continue;
      await services.pets.update(actor.userId, organizationId, pet.id, { healthSummary: demo.healthSummary });
      await services.pets.updateHealthNotes(actor.userId, organizationId, pet.id, demo.healthNotes ?? null);
    }
    for (const pet of demoPets.filter((candidate) => !names.has(candidate.name))) {
      await createPet(actor.userId, organizationId, pet);
      created++;
    }
  }

  for (const { email, memberOf } of demoAccounts) {
    if (!memberOf) continue;
    const { userId } = actors.get(email)!;
    const organizationId = organizationIds.get(memberOf.organization)!;
    await database.db.insert(organizationMemberships).values({ organizationId, userId, role: memberOf.role }).onConflictDoNothing();
    if (created > 0) await services.organizations.switchOrganization(actors.get(email)!, organizationId);
  }
  console.log(`${created} pets created. Demo accounts (password: ${DEMO_PASSWORD}):`);
  for (const { email } of demoAccounts) console.log(`  ${email}`);
} finally {
  await database.close();
}
