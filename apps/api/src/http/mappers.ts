import type { Adoption, AdoptionEvent, Applicant, PetSummary } from "@wasiyuq/module-adoptions";
import type { IdentityUser, SessionRecord } from "@wasiyuq/module-identity";
import type { InvitationView, MemberRecord, OrganizationRecord } from "@wasiyuq/module-organizations";
import type { Pet, PetImage, PublicPet as PublishedPetPage, PublishedPet, ReservedPet } from "@wasiyuq/module-pets";
import type {
  AdminUser,
  AdoptionAnswers,
  CurrentUser,
  Invitation,
  Member,
  MyAdoption,
  MyAdoptionDetail,
  Organization,
  OrganizationAdoption,
  OrganizationAdoptionDetail,
  Pagination,
  Pet as PetDto,
  PetImage as PetImageDto,
  PublicPetPage,
  PublicPetSummary,
  SessionSummary,
} from "@wasiyuq/validation";

export const toCurrentUser = (user: IdentityUser): CurrentUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  emailVerified: user.emailVerified,
  image: user.image,
  dni: user.dni,
  whatsapp: user.whatsapp,
  platformRole: user.platformRole,
  status: user.status,
  createdAt: user.createdAt.toISOString(),
});

export const toAdminUser = (user: IdentityUser): AdminUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  emailVerified: user.emailVerified,
  platformRole: user.platformRole,
  status: user.status,
  createdAt: user.createdAt.toISOString(),
});

export const toSession = (session: SessionRecord, currentId: string): SessionSummary => ({
  id: session.id,
  current: session.id === currentId,
  userAgent: session.userAgent,
  ipAddress: session.ipAddress,
  createdAt: session.createdAt.toISOString(),
  expiresAt: session.expiresAt.toISOString(),
});

export const toOrganization = (org: OrganizationRecord): Organization => ({
  id: org.id,
  name: org.name,
  slug: org.slug,
  kind: org.kind,
  bio: org.bio,
  website: org.website,
  phone: org.phone,
  address: org.address,
  city: org.city,
  region: org.region,
  createdAt: org.createdAt.toISOString(),
});

export const toMember = (member: MemberRecord): Member => ({
  userId: member.userId,
  name: member.name,
  email: member.email,
  role: member.role,
  joinedAt: member.joinedAt.toISOString(),
});

export const toInvitation = (invitation: InvitationView): Invitation => ({
  id: invitation.id,
  email: invitation.email,
  role: invitation.role,
  status: invitation.status,
  invitedBy: invitation.invitedBy,
  expiresAt: invitation.expiresAt.toISOString(),
  createdAt: invitation.createdAt.toISOString(),
});

export const toPagination = ({ page, perPage }: { page: number; perPage: number }, total: number): Pagination => ({
  page,
  perPage,
  total,
  totalPages: Math.max(1, Math.ceil(total / perPage)),
});

/** The storage key stays internal: clients only ever see the image id. */
const petImage = (folder: string) => (image: PetImage): PetImageDto => ({
  id: image.id,
  url: `${folder}/${image.id}`,
  contentType: image.contentType,
  byteSize: image.byteSize,
  width: image.width,
  height: image.height,
});

const toPublicImage = petImage("/api/v1/public/pet-images");
/** Members use their own address: the public one hides photos that are not published. */
export const toPetImage = (pet: Pick<Pet, "id" | "organizationId">, image: PetImage) => petImage(`/api/v1/organizations/${pet.organizationId}/pets/${pet.id}/images`)(image);

const petCore = (pet: Pet) => ({
  id: pet.id,
  slug: pet.slug,
  name: pet.name,
  species: pet.species,
  breed: pet.breed,
  ageYears: pet.ageYears,
  ageMonths: pet.ageMonths,
  gender: pet.gender,
  size: pet.size,
  status: pet.status,
  createdAt: pet.createdAt.toISOString(),
});
const petDetails = (pet: Pet) => ({
  color: pet.color,
  description: pet.description,
  healthSummary: pet.healthSummary,
});

export const toPet = (pet: Pet): PetDto => ({
  ...petCore(pet),
  ...petDetails(pet),
  images: pet.images.map((image) => toPetImage(pet, image)),
  organizationId: pet.organizationId,
  archive: pet.archive && { at: pet.archive.at.toISOString(), by: pet.archive.by },
  updatedAt: pet.updatedAt.toISOString(),
});

export const toPublicPetSummary = (pet: PublishedPet): PublicPetSummary => {
  const { kind, name, city, region } = pet.publisher;
  return { ...petCore(pet), cover: pet.images[0] ? toPublicImage(pet.images[0]) : null, publisher: { kind, name, city, region } };
};

/** Reserved pets arrive already reduced to what the public may see; nothing is added here. */
export const toPublicPetPage = (pet: PublishedPetPage | ReservedPet): PublicPetPage =>
  pet.status === "withheld"
    ? { slug: pet.slug, name: pet.name, species: pet.species, status: pet.status, cover: pet.cover && toPublicImage(pet.cover) }
    : { ...petCore(pet), status: pet.status, ...petDetails(pet), images: pet.images.map(toPublicImage), publisher: pet.publisher };

type WithPet = Adoption & { pet: PetSummary<PetImage> };
const adoptionCore = ({ id, status, closure, pet, createdAt, updatedAt }: WithPet, cover: PetImageDto | null) => ({
  id,
  status,
  closure,
  pet: { id: pet.id, name: pet.name, slug: pet.slug, species: pet.species, cover },
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});

/** Applicants see the pet as the public does: no photo once its page is gone. */
export const toMyAdoption = (adoption: WithPet): MyAdoption => ({
  ...adoptionCore(adoption, adoption.pet.published && adoption.pet.cover ? toPublicImage(adoption.pet.cover) : null),
  petPublished: adoption.pet.published,
  publisher: adoption.pet.publisher,
});
export const toMyAdoptionDetail = (adoption: WithPet & { answers: AdoptionAnswers }): MyAdoptionDetail => ({ ...toMyAdoption(adoption), answers: adoption.answers });

const teamCore = (adoption: WithPet) => adoptionCore(adoption, adoption.pet.cover && toPetImage(adoption.pet, adoption.pet.cover));
/** The list only needs a name; contact details stay in the detail, which has its own permission. */
export const toOrganizationAdoption = (adoption: WithPet & { applicant: Applicant | null }): OrganizationAdoption => ({
  ...teamCore(adoption),
  applicant: adoption.applicant && { name: adoption.applicant.name },
});
export const toOrganizationAdoptionDetail = (
  adoption: WithPet & { answers: AdoptionAnswers; applicant: Applicant; history: AdoptionEvent[]; onHold: boolean },
): OrganizationAdoptionDetail => ({
  ...teamCore(adoption),
  applicant: { name: adoption.applicant.name, email: adoption.applicant.email, whatsapp: adoption.applicant.whatsapp },
  answers: adoption.answers,
  history: adoption.history.map(({ action, by, note, at }) => ({ action, by, note, at: at.toISOString() })),
  onHold: adoption.onHold,
});
