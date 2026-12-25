import { PET_MAX_IMAGES } from "@wasiyuq/validation";
import { ImagePlus, LoaderCircle, Star, Trash2 } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "../../lib/utils";

export interface ManagedPhoto {
  id: string;
  url: string;
}

interface PhotoManagerProps {
  photos: ManagedPhoto[];
  /** Photos being uploaded right now: shown as placeholders. */
  uploading?: number;
  busy?: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
  onMakeCover: (id: string) => void;
}

/** Presentation only: the parent decides whether photos are uploaded immediately or queued until the pet exists. */
export function PhotoManager({ photos, uploading = 0, busy, onAdd, onRemove, onMakeCover }: PhotoManagerProps) {
  const id = useId();
  const [dragging, setDragging] = useState(false);
  const room = PET_MAX_IMAGES - photos.length - uploading;

  const add = (list: FileList | null) => {
    const files = [...(list ?? [])].filter((file) => file.type.startsWith("image/")).slice(0, room);
    if (files.length > 0) onAdd(files);
  };

  return (
    <div>
      <ul
        className="grid grid-cols-2 gap-3 min-[480px]:grid-cols-3 sm:grid-cols-4"
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          add(event.dataTransfer.files);
        }}
      >
        {photos.map((photo, index) => (
          <li key={photo.id} className="relative aspect-square overflow-hidden rounded-2xl bg-secondary">
            <img src={photo.url} alt={index === 0 ? "Foto de portada" : `Foto ${index + 1}`} className="h-full w-full animate-fade-in object-cover" />
            <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
              {index === 0 ? (
                <span className="rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">Portada</span>
              ) : (
                <PhotoAction label={`Usar la foto ${index + 1} como portada`} disabled={busy} onClick={() => onMakeCover(photo.id)}>
                  <Star aria-hidden className="h-4 w-4" />
                </PhotoAction>
              )}
              <PhotoAction label={`Eliminar foto ${index + 1}`} disabled={busy} onClick={() => onRemove(photo.id)}>
                <Trash2 aria-hidden className="h-4 w-4" />
              </PhotoAction>
            </div>
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <li key={`uploading-${i}`} className="grid aspect-square place-items-center rounded-2xl bg-secondary text-muted-foreground">
            <LoaderCircle role="img" aria-label="Subiendo foto" className="h-6 w-6 animate-spin" />
          </li>
        ))}
        {room > 0 && (
          <li className="aspect-square">
            <input
              id={id}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="peer sr-only"
              onChange={(event) => {
                add(event.target.files);
                // Allow choosing the same file again.
                event.target.value = "";
              }}
            />
            <label
              htmlFor={id}
              className={cn(
                "flex h-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-input text-sm font-medium text-muted-foreground transition-colors duration-200",
                "hover:border-primary hover:text-primary peer-focus-visible:border-primary peer-focus-visible:ring-4 peer-focus-visible:ring-ring/20",
                dragging && "border-primary bg-primary/5 text-primary",
              )}
            >
              <ImagePlus aria-hidden className="h-6 w-6" strokeWidth={1.5} />
              Añadir fotos
            </label>
          </li>
        )}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">Hasta {PET_MAX_IMAGES} fotos JPEG, PNG o WebP. La primera es la portada. La ubicación guardada en las fotos se elimina.</p>
    </div>
  );
}

const PhotoAction = ({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={onClick}
    className="grid h-11 w-11 shrink-0 place-items-center sm:h-9 sm:w-9 rounded-full bg-black/60 text-white backdrop-blur transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
  >
    {children}
  </button>
);
