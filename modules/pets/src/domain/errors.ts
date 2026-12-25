export type PetErrorCode = "NOT_FOUND" | "CONFLICT" | "VALIDATION_FAILED" | "PAYLOAD_TOO_LARGE" | "UNSUPPORTED_MEDIA_TYPE";

/** Business-rule violation raised by the pets module. Messages are safe to show to users. */
export class PetError extends Error {
  constructor(
    readonly code: PetErrorCode,
    message: string,
    readonly reason?: string,
  ) {
    super(message);
    this.name = "PetError";
  }
}

export const petNotFound = () => new PetError("NOT_FOUND", "Mascota no encontrada");
export const imageNotFound = () => new PetError("NOT_FOUND", "Imagen no encontrada");
export const conflict = (message: string, reason: string) => new PetError("CONFLICT", message, reason);
export const invalid = (message: string, reason: string) => new PetError("VALIDATION_FAILED", message, reason);
