import type { PetImage } from "@wasiyuq/validation";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { cn } from "../../lib/utils";
import { Dialog, DialogOverlay, DialogPrimitive, DialogTitle, DialogTrigger } from "../ui/dialog";
import { PetPhoto } from "./pet-photo";

const arrow =
  "absolute top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";

export function PetGallery({ name, images }: { name: string; images: PetImage[] }) {
  const [index, setIndex] = useState(0);
  const current = images[Math.min(index, images.length - 1)];
  const several = images.length > 1;
  const altOf = (i: number) => (several ? `${name}, foto ${i + 1} de ${images.length}` : `Foto de ${name}`);

  if (!current) {
    return (
      <div className="aspect-[4/3] overflow-hidden rounded-3xl">
        <PetPhoto image={null} alt={name} />
      </div>
    );
  }
  const step = (by: number) => setIndex((i) => (i + by + images.length) % images.length);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") step(1);
    else if (event.key === "ArrowLeft") step(-1);
  };

  return (
    <div className="grid gap-3">
      <Dialog>
        <DialogTrigger asChild>
          <button
            type="button"
            aria-label={`Ampliar foto de ${name}`}
            className="block aspect-square w-full cursor-zoom-in overflow-hidden rounded-3xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 sm:aspect-[5/4]"
          >
            <PetPhoto key={current.id} image={current} alt={altOf(index)} priority className="animate-fade-in" />
          </button>
        </DialogTrigger>
        <DialogPrimitive.Portal>
          <DialogOverlay className="bg-black/90" />
          <DialogPrimitive.Content aria-describedby={undefined} onKeyDown={several ? onKeyDown : undefined} className="fixed inset-0 z-50 grid place-items-center p-4 focus:outline-none sm:p-10">
            <DialogTitle className="sr-only">Fotos de {name}</DialogTitle>
            {/* Tapping outside the photo closes the viewer. */}
            <DialogPrimitive.Close tabIndex={-1} aria-hidden className="absolute inset-0 cursor-zoom-out" />
            <img key={current.id} src={current.url} alt={altOf(index)} width={current.width} height={current.height} className="relative max-h-[calc(100dvh-5rem)] w-auto max-w-full animate-fade-in rounded-lg object-contain" />
            {several && (
              <>
                <button type="button" aria-label="Foto anterior" onClick={() => step(-1)} className={cn(arrow, "left-3 sm:left-6")}>
                  <ChevronLeft aria-hidden />
                </button>
                <button type="button" aria-label="Foto siguiente" onClick={() => step(1)} className={cn(arrow, "right-3 sm:right-6")}>
                  <ChevronRight aria-hidden />
                </button>
              </>
            )}
            <DialogPrimitive.Close aria-label="Cerrar" className={cn(arrow, "right-3 top-10 sm:right-6 sm:top-12")}>
              <X aria-hidden />
            </DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </Dialog>

      {several && (
        <ul className="scrollbar-none -mx-1 flex gap-2.5 overflow-x-auto p-1" aria-label={`Fotos de ${name}`}>
          {images.map((image, i) => (
            <li key={image.id} className="shrink-0">
              <button
                type="button"
                aria-label={`Ver foto ${i + 1}`}
                aria-current={i === index}
                onClick={() => setIndex(i)}
                className={cn(
                  "block h-16 w-16 overflow-hidden rounded-xl transition duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 sm:h-20 sm:w-20",
                  i === index ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : "opacity-70 hover:opacity-100",
                )}
              >
                <PetPhoto image={image} alt="" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
