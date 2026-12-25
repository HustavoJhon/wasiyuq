import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ADOPTION_NOTE_MAX, adoptionStatuses, adoptionStatusLabels, type AdoptionAction, type OrganizationAdoptionDetail } from "@wasiyuq/validation";
import { ChevronLeft, Mail, MessageCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AdoptionRow, Answers, LoadingRows, PetHeading } from "../components/adoptions/adoption-parts";
import { AdoptionStatusLabel } from "../components/adoptions/adoption-status";
import { ConfirmDialog } from "../components/confirm-dialog";
import { PageMessage } from "../components/page-message";
import { Pagination } from "../components/pagination";
import { TextField } from "../components/pets/pet-form";
import { FilterPill, ScrollRow } from "../components/scroll-row";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { adoptionKeys, adoptionQuery, adoptionsQuery, formatDay, formatMoment, formatShortDay, internationalNumber, type AdoptionsSearch } from "../lib/adoptions";
import { api, errorMessage, queryKeys } from "../lib/api";
import { petKeys } from "../lib/pets";
import { cn, formText } from "../lib/utils";

const listRoute = getRouteApi("/app/organizations/$orgId/adoptions");
const detailRoute = getRouteApi("/app/organizations/$orgId/adoptions/$adoptionId");

const Home = () => (
  <Button asChild variant="secondary">
    <Link to="/app">Ir al inicio</Link>
  </Button>
);

export function OrganizationAdoptionsPage() {
  const { orgId } = listRoute.useParams();
  const search = listRoute.useSearch();
  const navigate = listRoute.useNavigate();
  const { data: detail } = useQuery({ queryKey: queryKeys.organization(orgId), queryFn: () => api.organization(orgId) });
  const { data, error, isPending, isPlaceholderData } = useQuery(adoptionsQuery(orgId, { status: search.status, petId: search.pet, page: search.page }));
  const filter = (changes: Partial<AdoptionsSearch>) => void navigate({ search: (prev) => ({ ...prev, page: undefined, ...changes }), replace: true });
  if (error && !data) return <PageMessage alert heading="h1" title="No pudimos cargar las adopciones" text={errorMessage(error)} action={<Home />} />;

  const counts = data?.statusCounts;
  const total = counts ? Object.values(counts).reduce((sum, amount) => sum + amount, 0) : undefined;
  const decides = detail?.permissions.includes("adoptions:update-status") ?? false;
  return (
    <div>
      <title>Adopciones · WASIYUQ</title>
      <h1 className="text-title">Adopciones</h1>
      {detail && <p className="mt-1 truncate text-muted-foreground">{detail.organization.kind === "personal" ? "Espacio personal" : detail.organization.name}</p>}
      {detail && !decides && <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Tu rol permite seguir las adopciones. Los datos de quien postula solo los ve quien decide.</p>}
      {search.pet && (
        <p className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <span>
            Solicitudes para <span className="font-medium">{data?.adoptions[0]?.pet.name ?? "una mascota"}</span>
          </span>
          <Button variant="secondary" size="sm" onClick={() => filter({ pet: undefined })}>
            Ver todas
          </Button>
        </p>
      )}
      {total === 0 && !isPlaceholderData ? (
        <PageMessage title="Aún no hay solicitudes" text={search.pet ? "Nadie ha postulado todavía a esta mascota." : "Cuando alguien quiera adoptar a una de tus mascotas, verás aquí su solicitud."} />
      ) : (
        <>
          <ScrollRow role="group" aria-label="Estado" active={search.status} className="mt-8 md:mx-0 md:px-0">
            {[undefined, ...adoptionStatuses].map((status) => (
              <FilterPill key={status ?? "all"} selected={search.status === status} amount={status ? counts?.[status] : total} onClick={() => filter({ status })}>
                {status ? adoptionStatusLabels[status] : "Todas"}
              </FilterPill>
            ))}
          </ScrollRow>
          <ul aria-label="Solicitudes" aria-busy={isPending || isPlaceholderData} className={cn("mt-4 divide-y transition-opacity", isPlaceholderData && "opacity-60")}>
            {isPending && <LoadingRows />}
            {data?.adoptions.map((adoption) => (
              <AdoptionRow
                key={adoption.id}
                pet={adoption.pet}
                status={adoption.status}
                detail={[adoption.applicant?.name, formatShortDay(adoption.createdAt)].filter(Boolean).join(" · ")}
                link={adoption.applicant ? (props) => <Link to="/app/organizations/$orgId/adoptions/$adoptionId" params={{ orgId, adoptionId: adoption.id }} {...props} /> : undefined}
              />
            ))}
          </ul>
          {data?.adoptions.length === 0 && (
            <PageMessage
              title="Sin coincidencias"
              text="No hay solicitudes en este estado."
              action={
                <Button variant="secondary" onClick={() => filter({ status: undefined })}>
                  Ver todas
                </Button>
              }
            />
          )}
          {data && (
            <div className="mt-8">
              <Pagination info={data.pagination} onChange={(page) => void navigate({ search: (prev) => ({ ...prev, page: page > 1 ? page : undefined }) })} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function OrganizationAdoptionPage() {
  const { orgId, adoptionId } = detailRoute.useParams();
  const { data: adoption, error } = useQuery({ ...adoptionQuery(orgId, adoptionId), retry: false });
  if (error) return <PageMessage alert heading="h1" title="No pudimos abrir esta solicitud" text={errorMessage(error)} action={<Home />} />;
  return (
    <div className="max-w-2xl">
      <title>{adoption ? `${adoption.applicant.name} y ${adoption.pet.name} · WASIYUQ` : "Solicitud · WASIYUQ"}</title>
      <Link to="/app/organizations/$orgId/adoptions" params={{ orgId }} className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ChevronLeft aria-hidden className="h-4 w-4" /> Adopciones
      </Link>
      {adoption ? (
        <Review orgId={orgId} adoption={adoption} />
      ) : (
        <div className="mt-4 grid gap-8" aria-busy="true">
          <Skeleton className="h-20 w-2/3" />
          <Skeleton className="h-64 w-full" />
        </div>
      )}
    </div>
  );
}

function Review({ orgId, adoption }: { orgId: string; adoption: OrganizationAdoptionDetail }) {
  const { applicant, pet } = adoption;
  return (
    <>
      <header className="mt-2">
        <PetHeading pet={pet} published={false}>
          <p className="mt-1 text-muted-foreground">
            Solicitud del <time dateTime={adoption.createdAt}>{formatDay(adoption.createdAt)}</time>
          </p>
          <Link to="/app/organizations/$orgId/adoptions" params={{ orgId }} search={{ pet: pet.id }} className="mt-1 inline-flex min-h-6 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">
            Todas sus solicitudes
          </Link>
        </PetHeading>
      </header>
      <Decision orgId={orgId} adoption={adoption} />

      <section className="mt-10" aria-labelledby="applicant">
        <h2 id="applicant" className="break-words text-lg font-semibold tracking-tight">
          {applicant.name}
        </h2>
        <div className="mb-6 mt-3 flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm" className="max-w-full">
            <a href={`mailto:${applicant.email}`}>
              <Mail aria-hidden /> <span className="truncate">{applicant.email}</span>
            </a>
          </Button>
          {applicant.whatsapp && (
            <Button asChild variant="outline" size="sm">
              <a href={`https://wa.me/${internationalNumber(applicant.whatsapp)}`} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden /> {applicant.whatsapp} <span className="sr-only">(WhatsApp, se abre en otra pestaña)</span>
              </a>
            </Button>
          )}
        </div>
        <Answers answers={adoption.answers} />
      </section>

      <section className="mt-10" aria-labelledby="history">
        <h2 id="history" className="text-lg font-semibold tracking-tight">
          Historial
        </h2>
        <ol className="mt-4 grid gap-4 border-l pl-5">
          {adoption.history.map((event, index) => (
            <li key={index}>
              <p className="text-sm font-medium">{actionLabels[event.action]}</p>
              <p className="text-sm text-muted-foreground">
                {event.by ?? "Cuenta eliminada"} · <time dateTime={event.at}>{formatMoment(event.at)}</time>
              </p>
              {event.note && <p className="mt-1.5 max-w-prose whitespace-pre-line break-words rounded-xl bg-muted px-3.5 py-2.5 text-sm leading-relaxed">{event.note}</p>}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

const actionLabels: Record<AdoptionAction, string> = {
  submitted: "Envió la solicitud",
  approved: "Aprobó la solicitud",
  rejected: "No aceptó la solicitud",
  cancelled: "Canceló la adopción",
  withdrawn: "Retiró su solicitud",
  completed: "Confirmó la entrega",
  closed: "Se cerró al entregar la mascota a otra familia",
};

type Step = "approve" | "reject" | "cancel" | "complete";
interface StepText {
  button: string;
  title: string;
  description: string;
  done: string;
  positive?: boolean;
}
const stepText = (step: Step, person: string, pet: string): StepText =>
  ({
    approve: {
      button: "Aprobar",
      title: `¿Aprobar a ${person}?`,
      description: `Le avisaremos por correo. ${pet} saldrá del catálogo como «En proceso» y las demás solicitudes quedarán en espera hasta la entrega.`,
      done: "Solicitud aprobada",
      positive: true,
    },
    reject: { button: "No aceptar", title: "¿No aceptar esta solicitud?", description: `Le avisaremos a ${person} por correo, sin tu nota. No se puede deshacer.`, done: "Solicitud cerrada" },
    complete: {
      button: "Confirmar entrega",
      title: `¿${pet} ya está con ${person}?`,
      description: `Quedará como «Adoptado» y cerraremos las demás solicitudes, avisando a cada persona. No se puede deshacer.`,
      done: `${pet} ya tiene un hogar`,
      positive: true,
    },
    cancel: {
      button: "Cancelar adopción",
      title: "¿Cancelar esta adopción?",
      description: `Le avisaremos a ${person} por correo, sin tu nota. ${pet} quedará como reservada: podrás aprobar otra solicitud o volver a publicarla.`,
      done: "Adopción cancelada",
    },
  })[step];

function Decision({ orgId, adoption }: { orgId: string; adoption: OrganizationAdoptionDetail }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<Step | null>(null);
  const { status, applicant, pet, onHold } = adoption;
  const text = (step: Step) => stepText(step, applicant.name, pet.name);
  const decide = useMutation({
    mutationFn: (step: Step) => api.decideAdoption(orgId, adoption.id, step, formText(new FormData(document.getElementById("decision") as HTMLFormElement), "note") || null),
    onSuccess: (_, step) => {
      (document.getElementById("decision") as HTMLFormElement | null)?.reset();
      toast.success(text(step).done);
    },
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: () => {
      setAsking(null);
      return Promise.all([adoptionKeys.organization(orgId), petKeys.organization(orgId), petKeys.catalog].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
  const steps: Step[] = status === "pending" ? (onHold ? ["reject"] : ["approve", "reject"]) : status === "approved" ? ["complete", "cancel"] : [];
  const explanation = {
    pending: onHold ? "En espera: ya aprobaste otra solicitud para esta mascota. Podrás aprobar esta si aquella se cancela." : "Conversa con la persona antes de decidir.",
    approved: "Coordina la entrega y confírmala cuando la mascota esté en su nuevo hogar.",
    completed: "La mascota ya está con su familia.",
    rejected: adoption.closure === "pet_adopted" ? "Se cerró porque la mascota se fue con otra familia." : "El equipo no aceptó esta solicitud.",
    cancelled: adoption.closure === "applicant" ? "La persona retiró su solicitud." : "El equipo canceló la adopción antes de la entrega.",
  }[status];

  return (
    <section aria-label="Decisión" className="mt-8 rounded-2xl bg-muted p-5 sm:p-6">
      <AdoptionStatusLabel status={status} />
      <p className="mt-1 text-sm leading-relaxed text-foreground/80">{explanation}</p>
      {steps.length > 0 && (
        <form id="decision" onSubmit={(event) => event.preventDefault()} className="mt-5 grid gap-4">
          <TextField label="Nota interna" name="note" rows={2} maxLength={ADOPTION_NOTE_MAX} hint="Opcional. Se guarda con tu decisión; quien postula no la verá." />
          <div className="flex flex-wrap gap-2">
            {steps.map((step) => (
              <Button key={step} type="button" variant={text(step).positive ? "default" : "outline"} disabled={decide.isPending} onClick={() => setAsking(step)}>
                {text(step).button}
              </Button>
            ))}
          </div>
        </form>
      )}
      <ConfirmDialog
        open={asking !== null}
        title={asking ? text(asking).title : ""}
        description={asking ? text(asking).description : ""}
        confirmLabel={asking ? text(asking).button : ""}
        cancelLabel="Volver"
        pendingLabel="Guardando…"
        reversible={asking ? text(asking).positive : undefined}
        pending={decide.isPending}
        onCancel={() => setAsking(null)}
        onConfirm={() => asking && decide.mutate(asking)}
      />
    </section>
  );
}
