import { petImageWidths, type PetImage, type PetImageWidth } from "@wasiyuq/validation";

/** URL of a copy at most `width` px wide (the original when it is already smaller). */
export const photoUrl = (image: Pick<PetImage, "url" | "width">, width: PetImageWidth) => (width < image.width ? `${image.url}?w=${width}` : image.url);

export const photoSrcSet = (image: Pick<PetImage, "url" | "width">) =>
  [...petImageWidths.filter((width) => width < image.width).map((width) => `${image.url}?w=${width} ${width}w`), `${image.url} ${image.width}w`].join(", ");

/** Width of the box at each breakpoint; the last one (null) is the default. */
export type BoxSizes = readonly (readonly [media: string | null, width: string])[];

/**
 * `sizes` for a photo that covers a box: a landscape photo in a portrait box is drawn wider than the box, so the
 * browser must pick a wider copy or it would look soft.
 */
export function coverSizes(image: Pick<PetImage, "width" | "height">, ratio: number, boxSizes: BoxSizes): string {
  const scale = Math.max(1, image.width / image.height / ratio).toFixed(2);
  return boxSizes.map(([media, width]) => `${media ? `${media} ` : ""}calc(${width} * ${scale})`).join(", ");
}
