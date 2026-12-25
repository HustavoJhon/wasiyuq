import type { PetImage } from "@wasiyuq/validation";
import { PawPrint } from "lucide-react";
import { cn } from "../../lib/utils";

interface PetPhotoProps {
  image: PetImage | null | undefined;
  alt: string;
  className?: string;
  /** Above the fold: load right away. */
  priority?: boolean;
}

/** Fills its container. Keep the container's aspect ratio fixed so nothing moves while photos load. */
export function PetPhoto({ image, alt, className, priority }: PetPhotoProps) {
  if (!image) {
    return (
      <div role="img" aria-label={`${alt}: sin foto`} className={cn("grid h-full w-full place-items-center bg-secondary text-muted-foreground/50", className)}>
        <PawPrint aria-hidden className="h-1/4 max-h-16 w-1/4 max-w-16" strokeWidth={1.25} />
      </div>
    );
  }
  return (
    <img
      src={image.url}
      alt={alt}
      width={image.width}
      height={image.height}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      className={cn("h-full w-full bg-secondary object-cover", className)}
    />
  );
}
