import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import type { Pet } from "@wasiyuq/validation";
import { ChevronLeft, ExternalLink } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Group, PetForm, type PetFormValues } from "../components/pets/pet-form";
import { PetStatusLabel } from "../components/pets/pet-status";
import { PhotoManager, type ManagedPhoto } from "../components/pets/photo-manager";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { ChoiceGroup } from "../components/ui/choice-group";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from "../components/ui/dialog";
import { Skeleton } from "../components/ui/skeleton";
import { api, errorMessage, fieldErrors, queryKeys } from "../lib/api";
import { preparePhoto } from "../lib/image-upload";
import { petKeys, petQuery } from "../lib/pets";
import { usePublication } from "./organization-pets";

const newRoute = getRouteApi("/app/organizations/$orgId/pets/new");
const editRoute = getRouteApi("/app/organizations/$orgId/pets/$petId");

function useRefreshPets(orgId: string) {
  const queryClient = useQueryClient();
  return () => Promise.all([queryClient.invalidateQueries({ queryKey: petKeys.organization(orgId) }), queryClient.invalidateQueries({ queryKey: petKeys.catalog })]);
}

function EditorFrame({ orgId, title, aside, children }: { orgId: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="max-w-2xl pb-28">
      <title>{`${title} · WASIYUQ`}</title>
      <Link to="/app/organizations/$orgId/pets" params={{ orgId }} className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ChevronLeft aria-hidden className="h-4 w-4" /> Mascotas
      </Link>
      <header className="mb-10 mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 break-words text-title">{title}</h1>
        {aside}
      </header>
      {children}
    </div>
  );
}

/** Always within reach on long forms, on any screen. */
const SaveBar = ({ children }: { children: ReactNode }) => (
  <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/85 backdrop-blur-xl">
    <div className="container py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Same column as the form (see AppShell). */}
      <div className="flex max-w-2xl items-center justify-end gap-2 md:ml-[238px]">{children}</div>
    </div>
  </div>
);

/** API errors not tied to a visible field. */
function FormError({ error }: { error: unknown }) {
  if (!error || Object.keys(fieldErrors(error)).length > 0) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{errorMessage(error)}</AlertDescription>
    </Alert>
  );
}

export function NewPetPage() {
  const { orgId } = newRoute.useParams();
  const navigate = newRoute.useNavigate();
  const refresh = useRefreshPets(orgId);
  const [queue, setQueue] = useState<(ManagedPhoto & { blob: Blob })[]>([]);
  const [preparing, setPreparing] = useState(0);

  // Release the previews when leaving the page.
  const previews = useRef(queue);
  previews.current = queue;
  useEffect(() => () => previews.current.forEach((photo) => URL.revokeObjectURL(photo.url)), []);

  const addPhotos = async (files: File[]) => {
    setPreparing(files.length);
    for (const file of files) {
      try {
        const blob = await preparePhoto(file);
        setQueue((photos) => [...photos, { id: crypto.randomUUID(), url: URL.createObjectURL(blob), blob }]);
      } catch (error) {
        toast.error(errorMessage(error));
      }
      setPreparing((n) => n - 1);
    }
  };

  const create = useMutation({
    mutationFn: async (values: PetFormValues) => {
      const status = new FormData(document.getElementById("pet-form") as HTMLFormElement).get("status") === "withheld" ? "withheld" : "available";
      const { pet } = await api.createPet(orgId, { ...values, status });
      let failed = 0;
      // One at a time: the upload order is the gallery order.
      for (const photo of queue) await api.addPetImage(orgId, pet.id, photo.blob).catch(() => failed++);
      return { pet, failed };
    },
    onSuccess: async ({ pet, failed }) => {
      await refresh();
      if (failed > 0) {
        toast.error(`${pet.name} se guardó, pero ${failed === 1 ? "una foto no se pudo subir" : `${failed} fotos no se pudieron subir`}. Vuelve a intentarlo aquí.`);
        return navigate({ to: "/app/organizations/$orgId/pets/$petId", params: { orgId, petId: pet.id } });
      }
      toast.success(pet.status === "available" ? `${pet.name} ya aparece en el catálogo` : `${pet.name} se guardó sin publicar`);
      return navigate({ to: "/app/organizations/$orgId/pets", params: { orgId } });
    },
  });

  return (
    <EditorFrame orgId={orgId} title="Nueva mascota">
      <div className="mb-12">
        <Group title="Fotos">
          <PhotoManager
            photos={queue}
            uploading={preparing}
            busy={create.isPending}
            onAdd={addPhotos}
            onRemove={(id) =>
              setQueue((photos) => {
                const removed = photos.find((photo) => photo.id === id);
                if (removed) URL.revokeObjectURL(removed.url);
                return photos.filter((photo) => photo.id !== id);
              })
            }
            onMakeCover={(id) => setQueue((photos) => [...photos.filter((photo) => photo.id === id), ...photos.filter((photo) => photo.id !== id)])}
          />
        </Group>
      </div>
      <PetForm id="pet-form" serverErrors={fieldErrors(create.error)} onSubmit={create.mutate}>
        <Group title="Publicación">
          <ChoiceGroup
            legend="¿Mostrarla en el catálogo?"
            name="status"
            defaultValue="available"
            options={[
              { value: "available", label: "Sí, publicarla" },
              { value: "withheld", label: "No, reservarla" },
            ]}
          />
        </Group>
        <FormError error={create.error} />
      </PetForm>
      <SaveBar>
        <Button asChild variant="ghost">
          <Link to="/app/organizations/$orgId/pets" params={{ orgId }}>
            Cancelar
          </Link>
        </Button>
        <Button type="submit" form="pet-form" disabled={create.isPending || preparing > 0}>
          {create.isPending ? "Guardando…" : "Guardar mascota"}
        </Button>
      </SaveBar>
    </EditorFrame>
  );
}

export function EditPetPage() {
  const { orgId, petId } = editRoute.useParams();
  const { data: pet, error } = useQuery(petQuery(orgId, petId));
  const { data: detail } = useQuery({ queryKey: queryKeys.organization(orgId), queryFn: () => api.organization(orgId) });

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{errorMessage(error)}</AlertDescription>
      </Alert>
    );
  }
  if (!pet || !detail) {
    return (
      <div className="max-w-2xl" aria-busy="true">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="mt-10 h-40 w-full" />
        <Skeleton className="mt-8 h-72 w-full" />
      </div>
    );
  }
  if (!detail.permissions.includes("pets:update")) {
    return (
      <EditorFrame orgId={orgId} title={pet.name}>
        <p className="mb-5 text-muted-foreground">Tu rol puede consultar esta mascota, pero no editarla.</p>
        <Button asChild variant="secondary">
          <Link to="/mascotas/$slug" params={{ slug: pet.slug }}>
            Ver ficha pública
          </Link>
        </Button>
      </EditorFrame>
    );
  }
  return <Editor key={pet.id} orgId={orgId} pet={pet} canDelete={detail.permissions.includes("pets:delete")} />;
}

function Editor({ orgId, pet, canDelete }: { orgId: string; pet: Pet; canDelete: boolean }) {
  const refresh = useRefreshPets(orgId);
  const save = useMutation({
    mutationFn: (values: PetFormValues) => api.updatePet(orgId, pet.id, values),
    onSuccess: async () => {
      await refresh();
      toast.success("Cambios guardados");
    },
  });

  return (
    <EditorFrame
      orgId={orgId}
      title={pet.name}
      aside={
        <Button asChild variant="ghost" size="sm">
          <Link to="/mascotas/$slug" params={{ slug: pet.slug }} target="_blank">
            Ver ficha <ExternalLink aria-hidden />
          </Link>
        </Button>
      }
    >
      <Publication orgId={orgId} pet={pet} />
      <Photos orgId={orgId} pet={pet} />
      <PetForm id="pet-form" pet={pet} serverErrors={fieldErrors(save.error)} onSubmit={save.mutate}>
        <FormError error={save.error} />
      </PetForm>
      {canDelete && <DeletePet orgId={orgId} pet={pet} />}
      <SaveBar>
        <Button type="submit" form="pet-form" disabled={save.isPending}>
          {save.isPending ? "Guardando…" : "Guardar cambios"}
        </Button>
      </SaveBar>
    </EditorFrame>
  );
}

const publicationHint: Record<Pet["status"], string> = {
  available: "Aparece en el catálogo público.",
  withheld: "No aparece en el catálogo. Su ficha sigue abierta para quien tenga el enlace.",
  in_process: "Tiene una adopción en curso: el proceso de adopción actualizará su estado.",
  adopted: "Ya encontró un hogar.",
};

function Publication({ orgId, pet }: { orgId: string; pet: Pet }) {
  const publication = usePublication(orgId);
  const next = pet.status === "available" ? "withheld" : pet.status === "withheld" ? "available" : null;
  return (
    <section aria-label="Publicación" className="mb-12 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-muted p-5">
      <div className="min-w-0 flex-1 basis-56">
        <PetStatusLabel status={pet.status} />
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{publicationHint[pet.status]}</p>
      </div>
      {next && (
        <Button variant={next === "available" ? "default" : "outline"} size="sm" disabled={publication.isPending} onClick={() => publication.mutate({ pet, status: next })}>
          {next === "available" ? "Publicar" : "Reservar"}
        </Button>
      )}
    </section>
  );
}

function Photos({ orgId, pet }: { orgId: string; pet: Pet }) {
  const refresh = useRefreshPets(orgId);
  const [uploading, setUploading] = useState(0);
  const change = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: refresh,
  });

  const add = async (files: File[]) => {
    setUploading(files.length);
    for (const file of files) {
      try {
        await api.addPetImage(orgId, pet.id, await preparePhoto(file));
        await refresh();
      } catch (error) {
        toast.error(errorMessage(error));
      }
      setUploading((n) => n - 1);
    }
  };
  const ids = pet.images.map((image) => image.id);

  return (
    <div className="mb-12">
      <Group title="Fotos">
        <PhotoManager
          photos={pet.images}
          uploading={uploading}
          busy={change.isPending || uploading > 0}
          onAdd={add}
          onRemove={(id) => change.mutate(() => api.removePetImage(orgId, pet.id, id))}
          onMakeCover={(id) => change.mutate(() => api.reorderPetImages(orgId, pet.id, [id, ...ids.filter((other) => other !== id)]))}
        />
      </Group>
    </div>
  );
}

function DeletePet({ orgId, pet }: { orgId: string; pet: Pet }) {
  const navigate = editRoute.useNavigate();
  const queryClient = useQueryClient();
  const refresh = useRefreshPets(orgId);
  const remove = useMutation({
    mutationFn: () => api.deletePet(orgId, pet.id),
    onSuccess: async () => {
      toast.success(`${pet.name} se eliminó`);
      await navigate({ to: "/app/organizations/$orgId/pets", params: { orgId } });
      queryClient.removeQueries({ queryKey: petQuery(orgId, pet.id).queryKey });
      await refresh();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <div className="mt-14 border-t pt-8">
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="ghost" className="-ml-5 text-destructive hover:bg-destructive/10 hover:text-destructive">
            Eliminar mascota
          </Button>
        </DialogTrigger>
        <DialogContent>
          <div className="grid gap-2">
            <DialogTitle>¿Eliminar a {pet.name}?</DialogTitle>
            <DialogDescription>Dejará de verse en el catálogo y en esta lista. Si solo quieres ocultarla un tiempo, puedes reservarla.</DialogDescription>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancelar</Button>
            </DialogClose>
            <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
              {remove.isPending ? "Eliminando…" : "Eliminar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
