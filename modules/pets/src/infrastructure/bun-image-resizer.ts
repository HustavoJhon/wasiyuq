import type { PetImageResizer } from "../application/ports";

/** Decoding a large photo can take ~200 MB: only a few at once, the rest wait. */
const MAX_CONCURRENT = 2;

/** Uses the image codecs built into Bun, so there is no native dependency to install. */
export class BunImageResizer implements PetImageResizer {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  async toWebp(bytes: Uint8Array, width: number): Promise<Uint8Array> {
    if (this.active >= MAX_CONCURRENT) await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.active++;
    try {
      return await new Bun.Image(bytes, { maxPixels: 50_000_000 }).resize(width).webp({ quality: 78 }).bytes();
    } finally {
      // Hand the slot to the next in line, or free it.
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }
}
