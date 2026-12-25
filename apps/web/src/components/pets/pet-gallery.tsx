import type { PetImage } from "@wasiyuq/validation";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
import { photoSrcSet, photoUrl } from "../../lib/photos";
import { cn } from "../../lib/utils";
import { Dialog, DialogOverlay, DialogPrimitive, DialogTitle, DialogTrigger } from "../ui/dialog";
import { PetPhoto } from "./pet-photo";

const control =
  "absolute grid h-12 w-12 place-items-center rounded-full bg-black/40 text-white backdrop-blur transition-colors hover:bg-black/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";
const stageSizes = [
  ["(min-width: 1024px)", "640px"],
  [null, "100vw"],
] as const;
const thumbSizes = [[null, "80px"]] as const;

/** Swipe between photos on touch screens, thumbnails everywhere, and a full-screen viewer with arrow keys. */
export function PetGallery({ name, images, transitionName }: { name: string; images: PetImage[]; transitionName?: string }) {
  const [selected, setSelected] = useState(0);
  const stage = useRef<HTMLUListElement>(null);
  const settled = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settled.current), []);

  const index = Math.min(selected, Math.max(images.length - 1, 0));
  const current = images[index];
  const several = images.length > 1;
  const altOf = (i: number) => (several ? `${name}, foto ${i + 1} de ${images.length}` : `Foto de ${name}`);
  const style = { viewTransitionName: transitionName };

  if (!current) {
    return (
      <div className="aspect-[4/3] overflow-hidden rounded-3xl" style={style}>
        <PetPhoto image={null} alt={name} boxSizes={stageSizes} />
      </div>
    );
  }

  const show = (i: number, behavior: ScrollBehavior = "smooth") => {
    setSelected(i);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    stage.current?.scrollTo({ left: i * stage.current.clientWidth, behavior: reduced ? "auto" : behavior });
  };
  const step = (by: number) => show((index + by + images.length) % images.length, "auto");
  /** After a swipe settles, the photo in view becomes the selected one. */
  const onScroll = () => {
    clearTimeout(settled.current);
    settled.current = setTimeout(() => {
      const box = stage.current;
      if (box?.clientWidth) setSelected(Math.round(box.scrollLeft / box.clientWidth));
    }, 90);
  };

  return (
    <div className="grid gap-3">
      <Dialog>
        <div className="relative">
          <ul
            ref={stage}
            onScroll={several ? onScroll : undefined}
            aria-label={`Fotos de ${name}`}
            style={style}
            className="scrollbar-none flex aspect-square snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-3xl bg-secondary sm:aspect-[5/4]"
          >
            {images.map((image, i) => (
              <li key={image.id} aria-hidden={i !== index} className="h-full w-full shrink-0 snap-center snap-always">
                <DialogTrigger asChild>
                  <button
                    type="button"
                    tabIndex={i === index ? undefined : -1}
                    aria-label={`Ampliar foto de ${name}`}
                    className="relative block h-full w-full cursor-zoom-in focus-visible:outline-none after:absolute after:inset-0 after:rounded-3xl after:ring-inset after:ring-white focus-visible:after:ring-4"
                  >
                    <PetPhoto image={image} alt={altOf(i)} ratio={1.25} boxSizes={stageSizes} priority={i === 0} />
                  </button>
                </DialogTrigger>
              </li>
            ))}
          </ul>
          {several && (
            <span aria-hidden className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium tabular-nums text-white backdrop-blur">
              {index + 1} / {images.length}
            </span>
          )}
        </div>
        <Viewer name={name} image={current} alt={altOf(index)} onStep={several ? step : undefined} />
      </Dialog>

      {several && (
        <ul className="scrollbar-none -mx-1 flex gap-2.5 overflow-x-auto p-1" aria-label="Elegir foto">
          {images.map((image, i) => (
            <li key={image.id} className="shrink-0">
              <button
                type="button"
                aria-label={`Ver foto ${i + 1}`}
                aria-current={i === index}
                onClick={() => show(i)}
                className={cn(
                  "block h-16 w-16 overflow-hidden rounded-xl transition duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/60 sm:h-20 sm:w-20",
                  i === index ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : "opacity-70 hover:opacity-100",
                )}
              >
                <PetPhoto image={image} alt="" boxSizes={thumbSizes} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Viewer({ name, image, alt, onStep }: { name: string; image: PetImage; alt: string; onStep?: (by: number) => void }) {
  const touchStart = useRef<number | null>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") onStep?.(1);
    else if (event.key === "ArrowLeft") onStep?.(-1);
  };
  const onTouchEnd = (event: TouchEvent) => {
    const moved = event.changedTouches[0]!.clientX - (touchStart.current ?? event.changedTouches[0]!.clientX);
    touchStart.current = null;
    if (Math.abs(moved) > 50) onStep?.(moved < 0 ? 1 : -1);
  };
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay className="bg-black/90" />
      <DialogPrimitive.Content
        aria-describedby={undefined}
        onKeyDown={onKeyDown}
        // Two fingers are a zoom, not a swipe.
        onTouchStart={(event) => (touchStart.current = event.touches.length === 1 ? event.touches[0]!.clientX : null)}
        onTouchEnd={onTouchEnd}
        className="fixed inset-0 z-50 grid place-items-center p-3 focus:outline-none sm:p-10"
      >
        <DialogTitle className="sr-only">Fotos de {name}</DialogTitle>
        {/* Tapping outside the photo closes the viewer. */}
        <DialogPrimitive.Close tabIndex={-1} aria-hidden className="absolute inset-0 cursor-zoom-out" />
        <img
          key={image.id}
          sizes="100vw"
          srcSet={photoSrcSet(image)}
          src={photoUrl(image, 960)}
          alt={alt}
          width={image.width}
          height={image.height}
          className="relative max-h-[calc(100dvh-5rem)] w-auto max-w-full animate-fade-in rounded-lg object-contain"
        />
        {onStep && (
          <>
            <button type="button" aria-label="Foto anterior" onClick={() => onStep(-1)} className={cn(control, "bottom-6 left-6 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2")}>
              <ChevronLeft aria-hidden />
            </button>
            <button type="button" aria-label="Foto siguiente" onClick={() => onStep(1)} className={cn(control, "bottom-6 right-6 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2")}>
              <ChevronRight aria-hidden />
            </button>
          </>
        )}
        <DialogPrimitive.Close aria-label="Cerrar" className={cn(control, "right-4 top-4 sm:right-6 sm:top-6")}>
          <X aria-hidden />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
