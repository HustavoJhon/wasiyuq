export type AdoptionErrorCode = "NOT_FOUND" | "CONFLICT" | "FORBIDDEN";

/** Business-rule violation raised by the adoptions module. Messages are safe to show to users. */
export class AdoptionError extends Error {
  constructor(
    readonly code: AdoptionErrorCode,
    message: string,
    readonly reason?: string,
  ) {
    super(message);
    this.name = "AdoptionError";
  }
}

export const adoptionNotFound = () => new AdoptionError("NOT_FOUND", "Solicitud no encontrada");
export const petUnavailable = () => new AdoptionError("NOT_FOUND", "Esta mascota ya no está publicada");
export const conflict = (message: string, reason: string) => new AdoptionError("CONFLICT", message, reason);
export const forbidden = (message: string, reason: string) => new AdoptionError("FORBIDDEN", message, reason);
