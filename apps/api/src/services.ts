import type { DatabaseHandle } from "@wasiyuq/db";
import { AdoptionService, DrizzleAdoptionRepository, openAdoptions } from "@wasiyuq/module-adoptions";
import {
  createAuthentication,
  createEmailSender,
  DrizzleSessionRepository,
  DrizzleUserRepository,
  EmailDispatcher,
  emailTemplates,
  IdentityService,
  type AuthConfig,
  type EmailSender,
} from "@wasiyuq/module-identity";
import { DrizzleOrganizationRepository, OrganizationService } from "@wasiyuq/module-organizations";
import { BunImageResizer, DrizzlePetRepository, LocalImageStorage, PetAdoptionGateway, PetService } from "@wasiyuq/module-pets";
import { organizationRoleLabels } from "@wasiyuq/validation";
import { adoptionEmails } from "./adoption-notices";
import type { ApiServices } from "./http/context";
import { safeErrorMeta } from "./http/errors";
import { log } from "./logger";
import { loadMediaRoot } from "./media";

export interface ServiceOverrides {
  /** Replace the configured transport (tests use MemoryEmailSender or a failing sender). */
  sender?: EmailSender;
  /** Delay before the first email retry (tests use 0). */
  retryBaseDelayMs?: number;
  /** Sign-up response floor (timing equalization); tests not about timing lower it. */
  signUpMinDurationMs?: number;
  /** Folder for uploaded images. Default: `loadMediaRoot(process.env)`. */
  mediaRoot?: string;
}

/** Composition root: wires modules together. Modules never import each other's internals. */
export function createServices(database: DatabaseHandle, config: AuthConfig, overrides: ServiceOverrides = {}): ApiServices {
  const email = new EmailDispatcher(overrides.sender ?? createEmailSender(config.mail), {
    maxAttempts: config.mail.maxAttempts,
    baseDelayMs: overrides.retryBaseDelayMs ?? config.mail.retryBaseDelayMs,
    log: (level, message, meta) => log(level, message, meta),
  });

  const organizations = new OrganizationService(new DrizzleOrganizationRepository(database.db, openAdoptions), {
    sendInvitation({ email: to, organizationName, role, token }) {
      const url = `${config.webAppUrl}/invitations/${encodeURIComponent(token)}`;
      // Background delivery: the invitation exists either way; failures are logged (without the link) and the
      // inviter can cancel and re-invite.
      email.dispatch(emailTemplates.invitation(to, organizationName, organizationRoleLabels[role].label, url));
      return Promise.resolve();
    },
  });

  const auth = createAuthentication(database.db, config, email, {
    onUserCreated: async (user) => {
      await organizations.ensurePersonalOrganization(user);
    },
    log: (level, message, meta) => log(level, message, meta),
    signUpMinDurationMs: overrides.signUpMinDurationMs,
  });

  const pets = new PetService(
    new DrizzlePetRepository(database.db, openAdoptions),
    new LocalImageStorage(overrides.mediaRoot ?? loadMediaRoot(process.env)),
    new BunImageResizer(),
    organizations,
    (message, error) => log("warn", message, safeErrorMeta(error)),
  );

  const users = new DrizzleUserRepository(database.db);
  const adoptions = new AdoptionService(
    new DrizzleAdoptionRepository(database.db, new PetAdoptionGateway()),
    pets,
    organizations,
    {
      async notify(notice) {
        const messages = await adoptionEmails(notice, {
          webAppUrl: config.webAppUrl,
          applicant: (userId) => users.findById(userId),
          deciders: (organizationId) => organizations.membersWith(organizationId, "adoptions:update-status"),
          publisher: async (adoptionId, applicantId) => (await adoptions.getMine(applicantId, adoptionId)).pet.publisher,
        });
        for (const message of messages) email.dispatch(message);
      },
    },
    (message, error) => log("warn", message, safeErrorMeta(error)),
  );

  return {
    auth,
    organizations,
    pets,
    adoptions,
    identity: new IdentityService(users, new DrizzleSessionRepository(database.db)),
    email,
    trustedOrigins: config.trustedOrigins,
    providers: { emailPassword: true, google: Boolean(config.google) },
  };
}
