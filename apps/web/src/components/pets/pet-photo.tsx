import type { PetImage } from "@wasiyuq/validation";
import { PawPrint } from "lucide-react";
import { coverSizes, photoSrcSet, photoUrl, type BoxSizes } from "../../lib/photos";
import { cn } from "../../lib/utils";

interface PetPhotoProps {
  image: PetImage | null | undefined;
  alt: string;
  /** Shape of the box the photo covers (width / height), and its width at each breakpoint. */
  ratio?: number;
  boxSizes: BoxSizes;
  className?: string;
  /** Above the fold: load right away. */
  priority?: boolean;
}

/** Fills its container. Keep the container's aspect ratio fixed so nothing moves while photos load. */
export function PetPhoto({ image, alt, ratio = 1, boxSizes, className, priority }: PetPhotoProps) {
  if (!image) {
    const icon = <PawPrint aria-hidden className="h-1/4 max-h-16 w-1/4 max-w-16" strokeWidth={1.25} />;
    const box = cn("grid h-full w-full place-items-center bg-secondary text-muted-foreground/50", className);
    return alt ? (
      <div role="img" aria-label={`${alt}: sin foto`} className={box}>
        {icon}
      </div>
    ) : (
      <div className={box}>{icon}</div>
    );
  }
  return (
    <img
      // `sizes` before `srcSet` and `src`: some browsers start downloading as soon as they see them.
      sizes={coverSizes(image, ratio, boxSizes)}
      srcSet={photoSrcSet(image)}
      src={photoUrl(image, 960)}
      alt={alt}
      width={image.width}
      height={image.height}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={cn("h-full w-full bg-secondary object-cover", className)}
    />
  );
}
