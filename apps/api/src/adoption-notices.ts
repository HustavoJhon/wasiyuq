import type { AdoptionNotice } from "@wasiyuq/module-adoptions";
import { emailTemplates, type EmailMessage } from "@wasiyuq/module-identity";

interface Person {
  name: string;
  email: string;
}
export interface NoticeSources {
  webAppUrl: string;
  /** null when the account no longer exists. */
  applicant(userId: string): Promise<Person | null>;
  /** Members who can decide on adoptions. */
  deciders(organizationId: string): Promise<Person[]>;
  /** Public name of who published the pet. */
  publisher(adoptionId: string, applicantId: string): Promise<string>;
}

/** Which emails follow each step of an adoption. A completed one needs none: they were just together at the handover. */
export async function adoptionEmails(notice: AdoptionNotice, sources: NoticeSources): Promise<EmailMessage[]> {
  const { adoptionId, organizationId, petName, applicantId } = notice;
  const applicant = await sources.applicant(applicantId);
  if (!applicant) return [];
  const own = `${sources.webAppUrl}/app/applications/${adoptionId}`;
  const review = `${sources.webAppUrl}/app/organizations/${organizationId}/adoptions/${adoptionId}`;
  switch (notice.type) {
    case "submitted":
      return (await sources.deciders(organizationId)).map(({ email }) => emailTemplates.adoptionSubmitted(email, petName, applicant.name, review));
    case "withdrawn":
      if (!notice.wasApproved) return [];
      return (await sources.deciders(organizationId)).map(({ email }) => emailTemplates.adoptionWithdrawn(email, petName, applicant.name, review));
    case "approved":
      return [emailTemplates.adoptionApproved(applicant.email, petName, await sources.publisher(adoptionId, applicantId), own)];
    case "rejected":
      return [emailTemplates.adoptionRejected(applicant.email, petName, own)];
    case "cancelled":
      return [emailTemplates.adoptionCancelled(applicant.email, petName, own)];
    case "closed":
      return [emailTemplates.adoptionClosed(applicant.email, petName, own)];
    case "completed":
      return [];
  }
}
