import { z } from "zod";
import {
  adminUserSchema,
  adoptionCheckSchema,
  apiErrorSchema,
  currentUserSchema,
  invitationPreviewSchema,
  invitationSchema,
  meResponseSchema,
  myAdoptionDetailSchema,
  myAdoptionsResponseSchema,
  organizationAdoptionDetailSchema,
  organizationAdoptionsResponseSchema,
  memberSchema,
  membershipSummarySchema,
  organizationDetailSchema,
  organizationPermissionSchema,
  organizationRoleSchema,
  organizationPetsResponseSchema,
  organizationSchema,
  petHealthNotesSchema,
  petImageSchema,
  petSchema,
  publicPetPageSchema,
  publicPetsResponseSchema,
  sessionSummarySchema,
  type AccountStatus,
  type AdoptionsQuery,
  type ApiErrorCode,
  type CreateInvitationRequest,
  type CreatePetRequest,
  type ManualPetStatus,
  type OrganizationPetsQuery,
  type OrganizationRole,
  type PublicPetsQuery,
  type SubmitAdoptionRequest,
  type UpdateOrganizationRequest,
  type UpdatePetRequest,
  type UpdateProfileRequest,
} from "@wasiyuq/validation";

/** Error returned by /api/v1 (or a transport failure, code INTERNAL_ERROR). */
export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly issues: { path: string; message: string }[] = [],
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export interface ApiClientOptions {
  /** Origin serving /api (empty string = same origin). */
  baseUrl?: string;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
}

const roleCatalogSchema = z.object({
  roles: z.array(
    z.object({
      role: organizationRoleSchema,
      label: z.string(),
      description: z.string(),
      assignable: z.boolean(),
      level: z.number().int(),
      permissions: z.array(organizationPermissionSchema),
    }),
  ),
});
export type RoleCatalog = z.infer<typeof roleCatalogSchema>["roles"];

const authProvidersSchema = z.object({ emailPassword: z.boolean(), google: z.boolean() });
export type AuthProviders = z.infer<typeof authProvidersSchema>;

function queryString(query: Record<string, unknown>): string {
  const entries = Object.entries(query).filter(([, value]) => value !== undefined && value !== "" && value !== null);
  return entries.length ? `?${new URLSearchParams(entries.map(([key, value]) => [key, String(value)]))}` : "";
}

/** Typed client for the WASIYUQ API. Cookies are sent automatically (same-origin credentials). */
export function createApiClient(options: ApiClientOptions = {}) {
  const baseUrl = options.baseUrl ?? "";
  const doFetch = options.fetch ?? ((input, init) => fetch(input, init));

  async function call<S extends z.ZodTypeAny>(method: string, path: string, schema: S | null, body?: unknown): Promise<z.output<S>> {
    let res: Response;
    try {
      res = await doFetch(`${baseUrl}${path}`, {
        method,
        credentials: "same-origin",
        // Files are sent as they are; everything else is JSON.
        headers: body === undefined ? undefined : { "content-type": body instanceof Blob ? body.type || "application/octet-stream" : "application/json" },
        body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
      });
    } catch {
      throw new ApiClientError(0, "INTERNAL_ERROR", "No se pudo conectar con el servidor");
    }
    if (!res.ok) {
      const parsed = apiErrorSchema.safeParse(await res.json().catch(() => null));
      if (parsed.success) {
        const { code, message, issues } = parsed.data.error;
        throw new ApiClientError(res.status, code, message, issues);
      }
      throw new ApiClientError(res.status, res.status === 401 ? "UNAUTHENTICATED" : "INTERNAL_ERROR", "Ocurrió un error inesperado");
    }
    if (!schema || res.status === 204) return undefined as z.output<S>;
    return schema.parse(await res.json());
  }

  const v1 = "/api/v1";
  const petsOf = (organizationId: string) => `${v1}/organizations/${organizationId}/pets`;
  const adoptionsOf = (organizationId: string) => `${v1}/organizations/${organizationId}/adoptions`;
  const petResponse = z.object({ pet: petSchema });
  return {
    authProviders: () => call("GET", "/api/public/auth-providers", authProvidersSchema),
    me: () => call("GET", `${v1}/me`, meResponseSchema),
    updateProfile: (changes: UpdateProfileRequest) => call("PATCH", `${v1}/me`, z.object({ user: currentUserSchema }), changes),
    sessions: () => call("GET", `${v1}/me/sessions`, z.object({ sessions: z.array(sessionSummarySchema) })),
    revokeSession: (id: string) => call("DELETE", `${v1}/me/sessions/${id}`, null),
    revokeOtherSessions: () => call("POST", `${v1}/me/sessions/revoke-others`, z.object({ revoked: z.number() }), {}),
    roles: () => call("GET", `${v1}/roles`, roleCatalogSchema),

    organizations: () =>
      call("GET", `${v1}/organizations`, z.object({ memberships: z.array(membershipSummarySchema), activeOrganizationId: z.string().nullable() })),
    createOrganization: (name: string) => call("POST", `${v1}/organizations`, z.object({ organization: organizationSchema }), { name }),
    organization: (id: string) => call("GET", `${v1}/organizations/${id}`, organizationDetailSchema),
    updateOrganization: (id: string, changes: UpdateOrganizationRequest) =>
      call("PATCH", `${v1}/organizations/${id}`, z.object({ organization: organizationSchema }), changes),
    archiveOrganization: (id: string, confirmName: string) => call("DELETE", `${v1}/organizations/${id}`, null, { confirmName }),
    switchOrganization: (id: string) => call("POST", `${v1}/organizations/${id}/switch`, z.object({ activeOrganizationId: z.string() }), {}),

    members: (id: string) => call("GET", `${v1}/organizations/${id}/members`, z.object({ members: z.array(memberSchema) })),
    changeMemberRole: (id: string, userId: string, role: OrganizationRole) =>
      call("PATCH", `${v1}/organizations/${id}/members/${userId}`, null, { role }),
    removeMember: (id: string, userId: string) => call("DELETE", `${v1}/organizations/${id}/members/${userId}`, null),

    invitations: (id: string) => call("GET", `${v1}/organizations/${id}/invitations`, z.object({ invitations: z.array(invitationSchema) })),
    invite: (id: string, input: CreateInvitationRequest) =>
      call("POST", `${v1}/organizations/${id}/invitations`, z.object({ invitation: invitationSchema }), input),
    cancelInvitation: (id: string, invitationId: string) => call("DELETE", `${v1}/organizations/${id}/invitations/${invitationId}`, null),
    previewInvitation: (token: string) => call("GET", `${v1}/invitations/${encodeURIComponent(token)}`, invitationPreviewSchema),
    acceptInvitation: (token: string) =>
      call("POST", `${v1}/invitations/${encodeURIComponent(token)}/accept`, z.object({ organizationId: z.string() }), {}),

    publicPets: (query: PublicPetsQuery = {}) => call("GET", `${v1}/public/pets${queryString(query)}`, publicPetsResponseSchema),
    publicPet: (slug: string) => call("GET", `${v1}/public/pets/${encodeURIComponent(slug)}`, z.object({ pet: publicPetPageSchema })),

    pets: (orgId: string, query: OrganizationPetsQuery = {}) => call("GET", `${petsOf(orgId)}${queryString(query)}`, organizationPetsResponseSchema),
    pet: (orgId: string, petId: string) => call("GET", `${petsOf(orgId)}/${petId}`, petResponse),
    createPet: (orgId: string, input: CreatePetRequest) => call("POST", petsOf(orgId), petResponse, input),
    updatePet: (orgId: string, petId: string, changes: UpdatePetRequest) => call("PATCH", `${petsOf(orgId)}/${petId}`, petResponse, changes),
    archivePet: (orgId: string, petId: string) => call("POST", `${petsOf(orgId)}/${petId}/archive`, petResponse),
    restorePet: (orgId: string, petId: string) => call("POST", `${petsOf(orgId)}/${petId}/restore`, petResponse),
    petHealthNotes: (orgId: string, petId: string) => call("GET", `${petsOf(orgId)}/${petId}/health-notes`, petHealthNotesSchema),
    updatePetHealthNotes: (orgId: string, petId: string, healthNotes: string | null) =>
      call("PUT", `${petsOf(orgId)}/${petId}/health-notes`, petHealthNotesSchema, { healthNotes }),
    changePetStatus: (orgId: string, petId: string, status: ManualPetStatus) => call("PUT", `${petsOf(orgId)}/${petId}/status`, petResponse, { status }),
    deletePet: (orgId: string, petId: string) => call("DELETE", `${petsOf(orgId)}/${petId}`, null),
    addPetImage: (orgId: string, petId: string, file: Blob) => call("POST", `${petsOf(orgId)}/${petId}/images`, z.object({ image: petImageSchema }), file),
    reorderPetImages: (orgId: string, petId: string, imageIds: string[]) =>
      call("PUT", `${petsOf(orgId)}/${petId}/images/order`, petResponse, { imageIds }),
    removePetImage: (orgId: string, petId: string, imageId: string) => call("DELETE", `${petsOf(orgId)}/${petId}/images/${imageId}`, null),

    myAdoptions: (query: AdoptionsQuery = {}) => call("GET", `${v1}/adoptions${queryString(query)}`, myAdoptionsResponseSchema),
    myAdoption: (id: string) => call("GET", `${v1}/adoptions/${id}`, z.object({ adoption: myAdoptionDetailSchema })),
    checkAdoption: (petId: string) => call("GET", `${v1}/adoptions/check/${petId}`, adoptionCheckSchema),
    submitAdoption: (input: SubmitAdoptionRequest) => call("POST", `${v1}/adoptions`, z.object({ adoption: myAdoptionDetailSchema }), input),
    withdrawAdoption: (id: string) => call("POST", `${v1}/adoptions/${id}/withdraw`, z.object({ adoption: myAdoptionDetailSchema })),

    adoptions: (orgId: string, query: AdoptionsQuery = {}) => call("GET", `${adoptionsOf(orgId)}${queryString(query)}`, organizationAdoptionsResponseSchema),
    adoption: (orgId: string, id: string) => call("GET", `${adoptionsOf(orgId)}/${id}`, z.object({ adoption: organizationAdoptionDetailSchema })),
    decideAdoption: (orgId: string, id: string, step: "approve" | "reject" | "cancel" | "complete", note: string | null = null) =>
      call("POST", `${adoptionsOf(orgId)}/${id}/${step}`, z.object({ adoption: organizationAdoptionDetailSchema }), { note }),

    adminUsers: (limit = 50, offset = 0) =>
      call("GET", `${v1}/admin/users?limit=${limit}&offset=${offset}`, z.object({ users: z.array(adminUserSchema), limit: z.number(), offset: z.number() })),
    setAccountStatus: (userId: string, status: AccountStatus) =>
      call("PATCH", `${v1}/admin/users/${userId}/status`, z.object({ user: adminUserSchema }), { status }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
