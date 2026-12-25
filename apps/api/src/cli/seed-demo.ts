/**
 * Fictional demo data for the DEVELOPMENT database.
 *
 *   bun run --filter @wasiyuq/api seed:demo
 *
 * Safe to repeat: only what is missing is created or completed; nothing is deleted. It goes through the same use cases
 * as the API and refuses to run on any database that migrations could not target (remote, production, legacy).
 */
import { join, resolve } from "node:path";
import { adoptionEvents, adoptions, assertMigrationTargetAllowed, createDatabase, describeDatabase, loadDatabaseConfig, organizationMemberships, users } from "@wasiyuq/db";
import { CLIENT_IP_HEADER, DrizzleUserRepository, loadAuthConfig, MemoryEmailSender } from "@wasiyuq/module-identity";
import { assertTransition, DrizzlePetRepository } from "@wasiyuq/module-pets";
import { and, eq } from "drizzle-orm";
import { createServices } from "../services";
import { DEMO_PASSWORD, demoAccounts, demoApplications, demoOrganizations, type DemoPet } from "./demo-data";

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
  // Its adoption is recorded afterwards by `recordAdoption`.
  const path = status === "in_process" ? (["in_process"] as const) : status === "adopted" ? (["in_process", "adopted"] as const) : [];
  let current: "available" | "in_process" | "adopted" = "available";
  for (const next of path) {
    assertTransition(current, next, "adoption");
    await pets.changeStatus(organizationId, pet.id, current, next);
    current = next;
  }
}

/** An adoption under way, or already finished, for a demo pet that is no longer in the catalog. */
async function recordAdoption(pet: { id: string; organizationId: string; status: string }, applicantId: string, deciderId: string) {
  const approved = pet.status === "in_process";
  await database.db.transaction(async (tx) => {
    const [adoption] = await tx
      .insert(adoptions)
      .values({
        ...demoApplications[0].answers,
        whyThisPet: null,
        petId: pet.id,
        organizationId: pet.organizationId,
        applicantId,
        status: approved ? "approved" : "completed",
        agreementAcceptedAt: new Date(),
      })
      .returning({ id: adoptions.id });
    // Events are read by date: one second apart, as they would have happened.
    const steps = [["submitted", applicantId], ["approved", deciderId], ...(approved ? [] : [["completed", deciderId]])];
    const now = Date.now();
    await tx.insert(adoptionEvents).values(steps.map(([action, actorId], i) => ({ adoptionId: adoption.id, action, actorId, createdAt: new Date(now + i * 1000) })));
  });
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
  // Adoptions: only for pets without any, so repeating the command never adds a second one.
  let applications = 0;
  for (const { owner, profile } of demoOrganizations) {
    const decider = actors.get(owner)!.userId;
    const { memberships } = await services.organizations.listMemberships(decider);
    const organizationId = memberships.find((m) => (profile ? m.name === profile.name : m.kind === "personal"))!.organizationId;
    const { pets: current } = await pets.list(organizationId, { page: 1, perPage: 1000, sort: "recent" });
    const untouched = async (petId: string) => (await database.db.select({ id: adoptions.id }).from(adoptions).where(eq(adoptions.petId, petId)).limit(1)).length === 0;
    for (const pet of current.filter((candidate) => candidate.status === "in_process" || candidate.status === "adopted")) {
      if (!(await untouched(pet.id))) continue;
      const applicant = demoAccounts.find(({ email, memberOf }) => email !== owner && !memberOf)!;
      await recordAdoption(pet, actors.get(applicant.email)!.userId, decider);
      applications++;
    }
    if (profile?.name !== demoOrganizations[0].profile?.name) continue;
    for (const { applicant, pet: name, answers } of demoApplications) {
      const pet = current.find((candidate) => candidate.name === name && candidate.status === "available");
      const applicantId = actors.get(applicant)!.userId;
      if (!pet) continue;
      const sent = await database.db.select({ id: adoptions.id }).from(adoptions).where(and(eq(adoptions.petId, pet.id), eq(adoptions.applicantId, applicantId))).limit(1);
      if (sent.length > 0) continue;
      await services.adoptions.submit(applicantId, pet.id, answers);
      applications++;
    }
  }
  console.log(`${created} pets and ${applications} adoption applications created. Demo accounts (password: ${DEMO_PASSWORD}):`);
  for (const { email } of demoAccounts) console.log(`  ${email}`);
} finally {
  await database.close();
}
