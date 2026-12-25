import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AdoptionRow, Answers, LoadingRows, PetHeading } from "../components/adoptions/adoption-parts";
import { AdoptionStatusLabel } from "../components/adoptions/adoption-status";
import { ConfirmDialog } from "../components/confirm-dialog";
import { PageMessage } from "../components/page-message";
import { Pagination } from "../components/pagination";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { adoptionKeys, explainMyAdoption, formatDay, formatShortDay, myAdoptionQuery, myAdoptionsQuery } from "../lib/adoptions";
import { api, errorMessage } from "../lib/api";
import { petKeys } from "../lib/pets";

const listRoute = getRouteApi("/app/applications");
const detailRoute = getRouteApi("/app/applications/$adoptionId");

export function MyApplicationsPage() {
  const { page } = listRoute.useSearch();
  const navigate = listRoute.useNavigate();
  const { data, error, isPending } = useQuery(myAdoptionsQuery({ page }));
  if (error && !data) return <PageMessage alert heading="h1" title="No pudimos cargar tus solicitudes" text={errorMessage(error)} />;
  return (
    <div>
      <title>Mis solicitudes · WASIYUQ</title>
      <h1 className="text-title">Mis solicitudes</h1>
      <p className="mt-1 text-muted-foreground">Las mascotas a las que postulaste.</p>
      {data?.pagination.total === 0 ? (
        <PageMessage
          title="Aún no has postulado"
          text="Cuando encuentres a tu próxima mascota, podrás seguir aquí tu solicitud."
          action={
            <Button asChild>
              <Link to="/mascotas">Ver mascotas en adopción</Link>
            </Button>
          }
        />
      ) : (
        <ul aria-label="Solicitudes" aria-busy={isPending} className="mt-6 divide-y">
          {isPending && <LoadingRows />}
          {data?.adoptions.map((adoption) => (
            <AdoptionRow
              key={adoption.id}
              pet={adoption.pet}
              status={adoption.status}
              detail={`${adoption.publisher} · ${formatShortDay(adoption.createdAt)}`}
              link={(props) => <Link to="/app/applications/$adoptionId" params={{ adoptionId: adoption.id }} {...props} />}
            />
          ))}
        </ul>
      )}
      {data && (
        <div className="mt-8">
          <Pagination info={data.pagination} onChange={(next) => void navigate({ search: { page: next > 1 ? next : undefined } })} />
        </div>
      )}
    </div>
  );
}

export function MyApplicationPage() {
  const { adoptionId } = detailRoute.useParams();
  const queryClient = useQueryClient();
  const { data: adoption, error } = useQuery(myAdoptionQuery(adoptionId));
  const [confirming, setConfirming] = useState(false);
  const withdraw = useMutation({
    mutationFn: () => api.withdrawAdoption(adoptionId),
    onSuccess: () => toast.success("Cancelaste tu solicitud"),
    onError: (failure) => toast.error(errorMessage(failure)),
    onSettled: () => {
      setConfirming(false);
      return Promise.all([adoptionKeys.mine, petKeys.catalog].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
  if (error) {
    return (
      <PageMessage
        alert
        heading="h1"
        title="No pudimos abrir esta solicitud"
        text={errorMessage(error)}
        action={
          <Button asChild variant="secondary">
            <Link to="/app/applications">Ver mis solicitudes</Link>
          </Button>
        }
      />
    );
  }
  const open = adoption?.status === "pending" || adoption?.status === "approved";
  return (
    <div className="max-w-2xl">
      <title>{adoption ? `Solicitud para ${adoption.pet.name} · WASIYUQ` : "Solicitud · WASIYUQ"}</title>
      <Link to="/app/applications" className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ChevronLeft aria-hidden className="h-4 w-4" /> Mis solicitudes
      </Link>
      {!adoption ? (
        <div className="mt-4 grid gap-8" aria-busy="true">
          <Skeleton className="h-20 w-2/3" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <>
          <header className="mt-2">
            <PetHeading pet={adoption.pet} published={adoption.petPublished}>
              <p className="mt-1 text-muted-foreground">
                {adoption.publisher} · enviada el <time dateTime={adoption.createdAt}>{formatDay(adoption.createdAt)}</time>
              </p>
            </PetHeading>
          </header>
          <section aria-label="Estado" className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-muted p-5">
            <div className="min-w-0 flex-1 basis-56">
              <AdoptionStatusLabel status={adoption.status} />
              <p className="mt-1 break-words text-sm leading-relaxed text-foreground/80">{explainMyAdoption(adoption)}</p>
            </div>
            {open && (
              <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
                Cancelar solicitud
              </Button>
            )}
          </section>
          <section className="mt-10">
            <h2 className="mb-5 text-lg font-semibold tracking-tight">Tus respuestas</h2>
            <Answers answers={adoption.answers} own />
          </section>
          <ConfirmDialog
            open={confirming}
            title={`¿Cancelar tu solicitud para ${adoption.pet.name}?`}
            description={adoption.status === "approved" ? "Ya estaba aprobada: el equipo dejará de contar contigo y podrá elegir a otra familia." : "Perderás tu lugar. Podrás volver a postular mientras siga en adopción."}
            confirmLabel="Cancelar solicitud"
            cancelLabel="Volver"
            pendingLabel="Cancelando…"
            pending={withdraw.isPending}
            onCancel={() => setConfirming(false)}
            onConfirm={() => withdraw.mutate()}
          />
        </>
      )}
    </div>
  );
}
