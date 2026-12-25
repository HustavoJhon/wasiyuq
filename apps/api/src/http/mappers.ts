import type { IdentityUser, SessionRecord } from "@wasiyuq/module-identity";
import type { InvitationView, MemberRecord, OrganizationRecord } from "@wasiyuq/module-organizations";
import type { Pet, PetImage, PublishedPet } from "@wasiyuq/module-pets";
import type {
  AdminUser,
  CurrentUser,
  Invitation,
  Member,
  Organization,
  Pagination,
  Pet as PetDto,
  PetImage as PetImageDto,
  PublicPet,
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
export const toPetImage = (image: PetImage): PetImageDto => ({
  id: image.id,
  url: `/api/v1/public/pet-images/${image.id}`,
  contentType: image.contentType,
  byteSize: image.byteSize,
  width: image.width,
  height: image.height,
});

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
  images: pet.images.map(toPetImage),
});

export const toPet = (pet: Pet): PetDto => ({
  ...petCore(pet),
  ...petDetails(pet),
  organizationId: pet.organizationId,
  updatedAt: pet.updatedAt.toISOString(),
});

export const toPublicPetSummary = (pet: PublishedPet): PublicPetSummary => {
  const { kind, name, city, region } = pet.publisher;
  return { ...petCore(pet), cover: pet.images[0] ? toPetImage(pet.images[0]) : null, publisher: { kind, name, city, region } };
};

export const toPublicPet = (pet: PublishedPet): PublicPet => ({ ...petCore(pet), ...petDetails(pet), publisher: pet.publisher });
