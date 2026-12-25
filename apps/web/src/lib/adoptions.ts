import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { adoptionStatuses, isUuid, type AdoptionsQuery, type AdoptionStatus, type MyAdoption } from "@wasiyuq/validation";
import { api } from "./api";

export const adoptionKeys = {
  mine: ["my-adoptions"] as const,
  organization: (orgId: string) => ["organization", orgId, "adoptions"] as const,
};

export const myAdoptionsQuery = (query: AdoptionsQuery) =>
  queryOptions({ queryKey: [...adoptionKeys.mine, "list", query], queryFn: () => api.myAdoptions(query), placeholderData: keepPreviousData });
export const myAdoptionQuery = (id: string) => queryOptions({ queryKey: [...adoptionKeys.mine, "detail", id], queryFn: () => api.myAdoption(id), select: (data) => data.adoption });
export const adoptionCheckQuery = (petId: string) => queryOptions({ queryKey: [...adoptionKeys.mine, "check", petId], queryFn: () => api.checkAdoption(petId), retry: false });
export const adoptionsQuery = (orgId: string, query: AdoptionsQuery) =>
  queryOptions({ queryKey: [...adoptionKeys.organization(orgId), "list", query], queryFn: () => api.adoptions(orgId, query), placeholderData: keepPreviousData });
/** Personal data of the applicant: never kept once nobody is looking at it. */
export const adoptionQuery = (orgId: string, id: string) =>
  queryOptions({ queryKey: [...adoptionKeys.organization(orgId), "detail", id], queryFn: () => api.adoption(orgId, id), select: (data) => data.adoption, gcTime: 0 });

export interface AdoptionsSearch {
  status?: AdoptionStatus;
  pet?: string;
  page?: number;
}
/** URL search params are user input: anything unknown is dropped instead of failing the page. */
export const parseAdoptionsSearch = (s: Record<string, unknown>): AdoptionsSearch => {
  const page = Math.floor(Number(s.page));
  return {
    status: adoptionStatuses.find((status) => status === s.status),
    pet: typeof s.pet === "string" && isUuid(s.pet) ? s.pet : undefined,
    page: page > 1 && page <= 10_000 ? page : undefined,
  };
};

/** What the current state means for the person who applied. */
export function explainMyAdoption({ status, closure, pet, publisher }: MyAdoption): string {
  switch (status) {
    case "pending":
      return "Tu solicitud llegó y está en revisión. Te avisaremos por correo cuando haya una respuesta.";
    case "approved":
      return `Buenas noticias: ${publisher === "Particular" ? "quien publica" : publisher} aprobó tu solicitud. Pronto te contactarán para coordinar la entrega.`;
    case "completed":
      return `${pet.name} ya es parte de tu familia. Gracias por adoptar.`;
    case "rejected":
      return closure === "pet_adopted" ? `${pet.name} se fue con otra familia. Gracias por querer darle un hogar.` : "Esta vez el equipo no aceptó tu solicitud. Hay más mascotas esperando una familia.";
    case "cancelled":
      return closure === "applicant" ? "Cancelaste esta solicitud." : "El equipo canceló la adopción antes de la entrega.";
  }
}

const day = new Intl.DateTimeFormat("es-PE", { dateStyle: "long" });
const shortDay = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium" });
const moment = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short" });
export const formatDay = (iso: string) => day.format(new Date(iso));
/** For lists, where a long date would be cut off on phones. */
export const formatShortDay = (iso: string) => shortDay.format(new Date(iso));
export const formatMoment = (iso: string) => moment.format(new Date(iso));

/** Peruvian mobile numbers are usually written without the country code, which WhatsApp links need. */
export const internationalNumber = (number: string) => {
  const digits = number.replace(/\D/g, "");
  return !number.startsWith("+") && /^9\d{8}$/.test(digits) ? `51${digits}` : digits;
};
