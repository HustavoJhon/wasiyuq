import { PET_IMAGE_MAX_BYTES } from "@wasiyuq/validation";

const MAX_SIDE = 2000;

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Prepares a photo in the browser: applies its orientation, limits it to 2000 px and re-encodes it. Uploads get much
 * smaller and the original metadata (including location) never leaves the device.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`No se pudo leer «${file.name}». Usa una foto JPEG, PNG o WebP.`);
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // Browsers without a WebP encoder silently return PNG: fall back to JPEG there.
  const webp = await encode(canvas, "image/webp", 0.86);
  const blob = webp?.type === "image/webp" ? webp : await encode(canvas, "image/jpeg", 0.88);
  if (!blob || blob.size > PET_IMAGE_MAX_BYTES) throw new Error(`No se pudo preparar «${file.name}».`);
  return blob;
}
