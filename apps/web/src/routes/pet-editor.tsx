import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { petSizeLabels, type Pet } from "@wasiyuq/validation";
import { Archive, ArchiveRestore, ChevronLeft, ExternalLink, Lock } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "../components/confirm-dialog";
import { PageMessage } from "../components/page-message";
import { Group, PetForm, TextField, type PetFormValues } from "../components/pets/pet-form";
import { PetPhoto } from "../components/pets/pet-photo";
import { PetStateLabel, PetStatusLabel } from "../components/pets/pet-status";
import { PhotoManager, type ManagedPhoto } from "../components/pets/photo-manager";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { ChoiceGroup } from "../components/ui/choice-group";
import { Skeleton } from "../components/ui/skeleton";
import { useUnsavedChanges } from "../components/unsaved-changes";
import { api, errorMessage, fieldErrors, queryKeys } from "../lib/api";
import { preparePhoto } from "../lib/image-upload";
import { petHealthNotesQuery, petKeys, petQuery, summarize } from "../lib/pets";
import { photoUrl } from "../lib/photos";
import { cn, formText } from "../lib/utils";
import { usePublication } from "./organization-pets";

const newRoute = getRouteApi("/app/organizations/$orgId/pets/new");
const archivedSizes = [[null, "96px"]] as const;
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
const SaveBar = ({ dirty, invalid, children }: { dirty: boolean; invalid: number; children: ReactNode }) => (
  <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/85 backdrop-blur-xl">
    <div className="container py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Same column as the form (see AppShell). */}
      <div className="flex max-w-2xl items-center justify-end gap-2 md:ml-[238px]">
        <p role="status" className={cn("mr-auto text-sm", invalid ? "font-medium text-destructive" : "text-muted-foreground")}>
          {invalid ? (invalid === 1 ? "Revisa 1 campo" : `Revisa ${invalid} campos`) : dirty ? "Cambios sin guardar" : ""}
        </p>
        {children}
      </div>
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
  const [invalid, setInvalid] = useState(0);
  const unsaved = useUnsavedChanges();

  // Release the previews when leaving the page.
  const previews = useRef(queue);
  useEffect(() => {
    previews.current = queue;
  }, [queue]);
  useEffect(() => () => previews.current.forEach((photo) => URL.revokeObjectURL(photo.url)), []);

  const addPhotos = async (files: File[]) => {
    setPreparing(files.length);
    unsaved.setDirty(true);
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
      unsaved.setDirty(false);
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
      <PetForm id="pet-form" serverErrors={fieldErrors(create.error)} onSubmit={create.mutate} onEdit={() => (unsaved.setDirty(true), setInvalid(0))} onInvalid={setInvalid}>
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
      {unsaved.dialog}
      <SaveBar dirty={false} invalid={invalid}>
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
      <PageMessage
        alert
        heading="h1"
        title="No pudimos abrir esta mascota"
        text={errorMessage(error)}
        action={
          <Button asChild variant="secondary">
            <Link to="/app">Ir al inicio</Link>
          </Button>
        }
      />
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
  if (pet.archive) return <ArchivedPet orgId={orgId} pet={pet} permissions={detail.permissions} />;
  if (!detail.permissions.includes("pets:update")) {
    return (
      <EditorFrame orgId={orgId} title={pet.name}>
        <p className="mb-5 text-muted-foreground">Tu rol puede consultar esta mascota, pero no editarla.</p>
        <Button asChild variant="secondary">
          <Link to="/mascotas/$slug" params={{ slug: pet.slug }}>
            Ver ficha pública
          </Link>
        </Button>
        {detail.permissions.includes("pets:view-health-notes") && <HealthNotes orgId={orgId} petId={pet.id} />}
      </EditorFrame>
    );
  }
  return <Editor key={pet.id} orgId={orgId} pet={pet} permissions={detail.permissions} />;
}

function Editor({ orgId, pet, permissions }: { orgId: string; pet: Pet; permissions: readonly string[] }) {
  const refresh = useRefreshPets(orgId);
  const unsaved = useUnsavedChanges();
  const [invalid, setInvalid] = useState(0);
  const save = useMutation({
    mutationFn: (values: PetFormValues) => api.updatePet(orgId, pet.id, values),
    // Cleared when sending, so anything typed while saving counts as a new change.
    onMutate: () => unsaved.setDirty(false),
    onError: () => unsaved.setDirty(true),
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
            Ver ficha <ExternalLink aria-hidden /> <span className="sr-only">(se abre en otra pestaña)</span>
          </Link>
        </Button>
      }
    >
      <Publication orgId={orgId} pet={pet} adoptions={permissions.includes("adoptions:view")} />
      <Photos orgId={orgId} pet={pet} />
      <PetForm id="pet-form" pet={pet} serverErrors={fieldErrors(save.error)} onSubmit={save.mutate} onEdit={() => (unsaved.setDirty(true), setInvalid(0))} onInvalid={setInvalid}>
        <FormError error={save.error} />
      </PetForm>
      {permissions.includes("pets:view-health-notes") && (
        <HealthNotes orgId={orgId} petId={pet.id} onDirty={permissions.includes("pets:update-health-notes") ? (dirty) => unsaved.setDirty(dirty, "health-notes") : undefined} />
      )}
      {permissions.includes("pets:delete") && <ArchivePet orgId={orgId} pet={pet} onArchived={unsaved.discard} />}
      {unsaved.dialog}
      <SaveBar dirty={unsaved.dirty} invalid={invalid}>
        <Button type="submit" form="pet-form" disabled={save.isPending}>
          {save.isPending ? "Guardando…" : "Guardar cambios"}
        </Button>
      </SaveBar>
    </EditorFrame>
  );
}

const publicationHint: Record<Pet["status"], string> = {
  available: "Aparece en el catálogo público.",
  withheld: "No aparece en el catálogo. Quien tenga el enlace solo verá su nombre, su portada y que está reservada.",
  in_process: "Tiene una adopción en curso: el proceso de adopción actualizará su estado.",
  adopted: "Ya encontró un hogar.",
};

function Publication({ orgId, pet, adoptions }: { orgId: string; pet: Pet; adoptions: boolean }) {
  const publication = usePublication(orgId);
  const next = pet.status === "available" ? "withheld" : pet.status === "withheld" ? "available" : null;
  return (
    <section aria-label="Publicación" className="mb-12 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-muted p-5">
      <div className="min-w-0 flex-1 basis-56">
        <PetStatusLabel status={pet.status} />
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{publicationHint[pet.status]}</p>
        {adoptions && (
          <Link to="/app/organizations/$orgId/adoptions" params={{ orgId }} search={{ pet: pet.id }} className="mt-1 inline-flex min-h-6 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">
            Ver sus solicitudes
          </Link>
        )}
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
  const [removing, setRemoving] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: ({ run }: { run: () => Promise<unknown>; done: string }) => run(),
    onSuccess: (_, { done }) => toast.success(done),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: refresh,
  });

  const add = async (files: File[]) => {
    setUploading(files.length);
    let added = 0;
    for (const file of files) {
      try {
        await api.addPetImage(orgId, pet.id, await preparePhoto(file));
        added++;
        await refresh();
      } catch (error) {
        toast.error(errorMessage(error));
      }
      setUploading((n) => n - 1);
    }
    if (added > 0) toast.success(added === 1 ? "Foto añadida" : `${added} fotos añadidas`);
  };
  const ids = pet.images.map((image) => image.id);

  return (
    <div className="mb-12">
      <Group title="Fotos">
        <PhotoManager
          photos={pet.images.map((image) => ({ id: image.id, url: photoUrl(image, 480) }))}
          uploading={uploading}
          busy={change.isPending || uploading > 0}
          onAdd={add}
          onRemove={setRemoving}
          onMakeCover={(id) => change.mutate({ run: () => api.reorderPetImages(orgId, pet.id, [id, ...ids.filter((other) => other !== id)]), done: "Portada actualizada" })}
        />
      </Group>
      <ConfirmDialog
        open={removing !== null}
        title="¿Eliminar esta foto?"
        description="Se borrará definitivamente. No se puede deshacer."
        confirmLabel="Eliminar foto"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const id = removing!;
          setRemoving(null);
          change.mutate({ run: () => api.removePetImage(orgId, pet.id, id), done: "Foto eliminada" });
        }}
      />
    </div>
  );
}

/** Private to the team, with its own permissions and its own request: it never travels with the rest of the pet. */
function HealthNotes({ orgId, petId, onDirty }: { orgId: string; petId: string; /** Absent: read only. */ onDirty?: (dirty: boolean) => void }) {
  const queryClient = useQueryClient();
  const query = petHealthNotesQuery(orgId, petId);
  const { data: notes, error, isPending } = useQuery({ ...query, refetchOnWindowFocus: false });
  const [edited, setEdited] = useState(false);
  const mark = (value: boolean) => {
    setEdited(value);
    onDirty?.(value);
  };
  const save = useMutation({
    mutationFn: (value: string) => api.updatePetHealthNotes(orgId, petId, value),
    onMutate: () => mark(false),
    onError: () => mark(true),
    onSuccess: (saved) => {
      queryClient.setQueryData(query.queryKey, saved);
      toast.success("Notas internas guardadas");
    },
  });

  return (
    <section aria-labelledby="health-notes" className="mt-12 rounded-2xl border bg-card p-5 sm:p-6">
      <h2 id="health-notes" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <Lock aria-hidden className="h-4 w-4 text-muted-foreground" /> Notas internas de salud
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Solo las ve el equipo autorizado. Nunca aparecen en la ficha pública.</p>
      {error ? (
        <p role="alert" className="mt-5 text-sm text-destructive">
          {errorMessage(error)}
        </p>
      ) : isPending ? (
        <Skeleton className="mt-5 h-28 w-full" />
      ) : onDirty ? (
        <form
          className="mt-5 grid gap-4"
          onChange={() => mark(true)}
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(formText(new FormData(event.currentTarget), "healthNotes"));
          }}
        >
          <TextField label="Observaciones, evaluaciones y cuidados" name="healthNotes" rows={5} defaultValue={notes} hint="Se guardan aparte del resto de la mascota." error={save.error ? errorMessage(save.error) : undefined} />
          <Button type="submit" variant="secondary" size="sm" className="justify-self-start" disabled={!edited || save.isPending}>
            {save.isPending ? "Guardando…" : "Guardar notas"}
          </Button>
        </form>
      ) : (
        <p className="mt-5 max-w-prose whitespace-pre-line break-words leading-relaxed">{notes ?? <span className="text-muted-foreground">El equipo todavía no registró notas.</span>}</p>
      )}
    </section>
  );
}

/** Deleting is only offered from the archive: a first step that can be undone. */
function ArchivePet({ orgId, pet, onArchived }: { orgId: string; pet: Pet; onArchived: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const navigate = editRoute.useNavigate();
  const refresh = useRefreshPets(orgId);
  const archive = useMutation({
    mutationFn: () => api.archivePet(orgId, pet.id),
    onSuccess: async () => {
      onArchived();
      toast.success(`${pet.name} se archivó`);
      await navigate({ to: "/app/organizations/$orgId/pets", params: { orgId } });
      await refresh();
    },
    onError: (error) => {
      setConfirming(false);
      toast.error(errorMessage(error));
    },
  });
  const adopting = pet.status === "in_process";
  return (
    <section aria-labelledby="archive" className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t pt-8">
      <div className="min-w-0 flex-1 basis-56">
        <h2 id="archive" className="font-semibold tracking-tight">
          Archivar
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          {adopting ? "Tiene una adopción en curso: podrás archivarla cuando termine." : "La retira del catálogo y de esta lista sin borrar nada. Podrás restaurarla."}
        </p>
      </div>
      <Button variant="outline" size="sm" disabled={adopting} onClick={() => setConfirming(true)}>
        <Archive aria-hidden /> Archivar mascota
      </Button>
      <ConfirmDialog
        open={confirming}
        title={`¿Archivar a ${pet.name}?`}
        description="Su ficha pública y sus fotos dejarán de verse, también para quien tenga el enlace. Se conserva todo y podrás restaurarla cuando quieras."
        confirmLabel="Archivar"
        reversible
        pendingLabel="Archivando…"
        pending={archive.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => archive.mutate()}
      />
    </section>
  );
}

const longDate = new Intl.DateTimeFormat("es-PE", { dateStyle: "long" });

function ArchivedPet({ orgId, pet, permissions }: { orgId: string; pet: Pet; permissions: readonly string[] }) {
  const refresh = useRefreshPets(orgId);
  const restore = useMutation({
    mutationFn: () => api.restorePet(orgId, pet.id),
    onSuccess: async () => {
      await refresh();
      toast.success(pet.status === "adopted" ? `${pet.name} se restauró` : `${pet.name} se restauró como reservada`);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const archive = pet.archive!;
  return (
    <EditorFrame orgId={orgId} title={pet.name}>
      <section aria-label="Archivo" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-muted p-5">
        <div className="min-w-0 flex-1 basis-56">
          <PetStateLabel pet={pet} />
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {archive.by ? `${archive.by} la archivó` : "Se archivó"} el <time dateTime={archive.at}>{longDate.format(new Date(archive.at))}</time>. No es visible para el público.
            {pet.status !== "adopted" && " Al restaurarla quedará reservada hasta que la publiques."}
          </p>
        </div>
        {permissions.includes("pets:delete") && (
          <Button size="sm" disabled={restore.isPending} onClick={() => restore.mutate()}>
            <ArchiveRestore aria-hidden /> {restore.isPending ? "Restaurando…" : "Restaurar"}
          </Button>
        )}
      </section>
      <div className="mt-8 flex items-center gap-5">
        <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl">
          <PetPhoto image={pet.images[0]} alt="" boxSizes={archivedSizes} />
        </div>
        <div className="min-w-0">
          <p className="break-words font-medium">{summarize(pet)}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {petSizeLabels[pet.size]}
            {pet.images.length > 0 && ` · ${pet.images.length === 1 ? "1 foto" : `${pet.images.length} fotos`}`}
          </p>
        </div>
      </div>
      {permissions.includes("pets:view-health-notes") && <HealthNotes orgId={orgId} petId={pet.id} />}
      {permissions.includes("pets:delete") && pet.status !== "adopted" && <DeletePet orgId={orgId} pet={pet} />}
    </EditorFrame>
  );
}

function DeletePet({ orgId, pet }: { orgId: string; pet: Pet }) {
  const [confirming, setConfirming] = useState(false);
  const navigate = editRoute.useNavigate();
  const refresh = useRefreshPets(orgId);
  const remove = useMutation({
    mutationFn: () => api.deletePet(orgId, pet.id),
    onSuccess: async () => {
      toast.success(`${pet.name} se eliminó`);
      await navigate({ to: "/app/organizations/$orgId/pets", params: { orgId } });
      await refresh();
    },
    onError: (error) => {
      setConfirming(false);
      toast.error(errorMessage(error));
    },
  });
  return (
    <section aria-labelledby="delete" className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t pt-8">
      <div className="min-w-0 flex-1 basis-56">
        <h2 id="delete" className="font-semibold tracking-tight">
          Eliminar
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Solo si se registró por error. Dejará de aparecer también en el archivo.</p>
      </div>
      <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
        Eliminar mascota
      </Button>
      <ConfirmDialog
        open={confirming}
        title={`¿Eliminar a ${pet.name}?`}
        description="Tu equipo no podrá volver a verla ni restaurarla."
        confirmLabel="Eliminar"
        pendingLabel="Eliminando…"
        pending={remove.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => remove.mutate()}
      />
    </section>
  );
}
