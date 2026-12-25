import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import {
  housingOwnershipLabels,
  housingOwnerships,
  housingTypeLabels,
  housingTypes,
  MOTIVATION_MAX,
  MOTIVATION_MIN,
  submitAdoptionRequestSchema,
  type AdoptionCheck,
  type CurrentUser,
  type PublicPet,
  type SubmitAdoptionRequest,
} from "@wasiyuq/validation";
import { ChevronLeft, Lock } from "lucide-react";
import { useId, useState, type ChangeEvent, type FormEvent } from "react";
import { FormField } from "../components/form-field";
import { PageMessage } from "../components/page-message";
import { Group, TextField } from "../components/pets/pet-form";
import { PetPhoto } from "../components/pets/pet-photo";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { ChoiceGroup } from "../components/ui/choice-group";
import { Skeleton } from "../components/ui/skeleton";
import { useUnsavedChanges } from "../components/unsaved-changes";
import { adoptionCheckQuery, adoptionKeys } from "../lib/adoptions";
import { api, errorMessage, fieldErrors, meQuery } from "../lib/api";
import { publicPetQuery } from "../lib/pets";
import { formText } from "../lib/utils";

const route = getRouteApi("/public/mascotas/$slug/postular");
const yesNo = [
  { value: "yes", label: "Sí" },
  { value: "no", label: "No" },
];
const unanswered = { value: "", label: "Prefiero no decirlo" };

const toBoolean = (value: string) => (value === "yes" ? true : value === "no" ? false : undefined);
function readForm(form: HTMLFormElement, petId: string) {
  const data = new FormData(form);
  const text = (name: string) => formText(data, name);
  return submitAdoptionRequestSchema.safeParse({
    petId,
    motivation: text("motivation"),
    whyThisPet: text("whyThisPet"),
    housingType: text("housingType") || undefined,
    housingOwnership: text("housingOwnership") || null,
    hasYard: toBoolean(text("hasYard")),
    familyComposition: text("familyComposition"),
    hasChildren: toBoolean(text("hasChildren")) ?? null,
    otherPets: text("otherPets"),
    hoursAlone: text("hoursAlone") ? Number(text("hoursAlone")) : null,
    experienceWithPets: toBoolean(text("experienceWithPets")),
    veterinaryPlan: text("veterinaryPlan"),
    agreement: data.get("agreement") === "on",
  });
}

export function ApplyPage() {
  const { slug } = route.useParams();
  const { data: me } = useQuery(meQuery);
  const { data: pet, error: petError } = useQuery(publicPetQuery(slug));
  const petId = pet && pet.status !== "withheld" ? pet.id : null;
  const { data: check, error: checkError } = useQuery({ ...adoptionCheckQuery(petId ?? "none"), enabled: Boolean(petId && me?.user.emailVerified) });
  const error = petError ?? checkError;

  return (
    <div className="container max-w-2xl pt-4 sm:pt-8">
      <title>{pet ? `Postular a ${pet.name} · WASIYUQ` : "Postular · WASIYUQ"}</title>
      <Link to="/mascotas/$slug" params={{ slug }} className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ChevronLeft aria-hidden className="h-4 w-4" /> Volver a la ficha
      </Link>
      {error ? (
        <PageMessage alert heading="h1" title="No pudimos abrir la solicitud" text={errorMessage(error)} action={<SeePets />} />
      ) : me && !me.user.emailVerified ? (
        <PageMessage
          heading="h1"
          title="Primero verifica tu correo"
          text="Lo usaremos para avisarte de la respuesta. Desde tu panel puedes pedir que te reenviemos el mensaje."
          action={
            <Button asChild>
              <Link to="/app">Ir a mi panel</Link>
            </Button>
          }
        />
      ) : pet?.status === "withheld" ? (
        <Blocked reason="not_available" adoptionId={null} />
      ) : !pet || !me || !check ? (
        <div className="mt-6 grid gap-8" aria-busy="true">
          <Skeleton className="h-20 w-2/3" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : check.blocked ? (
        <Blocked reason={check.blocked} adoptionId={check.adoptionId} />
      ) : (
        <ApplicationForm pet={pet} user={me.user} />
      )}
    </div>
  );
}

const SeePets = () => (
  <Button asChild>
    <Link to="/mascotas">Ver mascotas en adopción</Link>
  </Button>
);

const blockedText: Record<NonNullable<AdoptionCheck["blocked"]>, { title: string; text: string }> = {
  not_available: { title: "Ahora no recibe solicitudes", text: "Esta mascota no está disponible para adopción en este momento." },
  already_applied: { title: "Ya enviaste tu solicitud", text: "Puedes ver en qué estado está o cancelarla desde tu panel." },
  own_team: { title: "Esta adopción la decide tu equipo", text: "Como puedes aprobar solicitudes de esta mascota, no puedes postular a ella." },
};
function Blocked({ reason, adoptionId }: { reason: NonNullable<AdoptionCheck["blocked"]>; adoptionId: string | null }) {
  return (
    <PageMessage
      heading="h1"
      {...blockedText[reason]}
      action={
        adoptionId ? (
          <Button asChild>
            <Link to="/app/applications/$adoptionId" params={{ adoptionId }}>
              Ver mi solicitud
            </Link>
          </Button>
        ) : (
          <SeePets />
        )
      }
    />
  );
}

function ApplicationForm({ pet, user }: { pet: PublicPet; user: CurrentUser }) {
  const navigate = route.useNavigate();
  const queryClient = useQueryClient();
  const unsaved = useUnsavedChanges();
  const [invalid, setInvalid] = useState<Record<string, string>>({});
  /** Fields changed since the last attempt: their old error no longer applies. */
  const [corrected, setCorrected] = useState<ReadonlySet<string>>(new Set());
  const [written, setWritten] = useState(0);
  const submit = useMutation({
    mutationFn: (values: SubmitAdoptionRequest) => api.submitAdoption(values),
    onSuccess: async ({ adoption }) => {
      unsaved.discard();
      await queryClient.invalidateQueries({ queryKey: adoptionKeys.mine });
      await navigate({ to: "/app/applications/$adoptionId", params: { adoptionId: adoption.id }, replace: true });
    },
  });
  const errors = Object.fromEntries(Object.entries({ ...fieldErrors(submit.error), ...invalid }).filter(([name]) => !corrected.has(name)));
  const pending = Object.keys(errors).length;

  const edit = (event: ChangeEvent<HTMLFormElement>) => {
    const { name, value } = event.target as unknown as HTMLInputElement;
    if (name === "motivation") setWritten(value.trim().length);
    if (name && errors[name]) setCorrected((names) => new Set(names).add(name));
    unsaved.setDirty(true);
  };
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setCorrected(new Set());
    const result = readForm(form, pet.id);
    // Browsers report "2e" in a number field as empty: without this it would be silently dropped.
    const unreadable = (form.elements.namedItem("hoursAlone") as HTMLInputElement).validity?.badInput;
    if (result.success && !unreadable) {
      setInvalid({});
      return submit.mutate(result.data);
    }
    const issues = [...(result.error?.issues ?? [])].reverse().map((issue) => [String(issue.path[0]), issue.message]);
    const found: Record<string, string> = { ...(Object.fromEntries(issues) as Record<string, string>), ...(unreadable ? { hoursAlone: "Escribe un número entero" } : {}) };
    setInvalid(found);
    // The first one as the page shows them.
    const first = [...form.elements].find((element) => (element as HTMLInputElement).name in found);
    (first as HTMLElement | undefined)?.focus();
  };

  const decider = pet.publisher.kind === "personal" ? "quien publica" : pet.publisher.name;
  const missing = MOTIVATION_MIN - written;
  return (
    <>
      <header className="mt-2 flex items-center gap-4">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl">
          <PetPhoto image={pet.images[0]} alt="" boxSizes={[[null, "80px"]]} />
        </div>
        <div className="min-w-0">
          <h1 className="break-words text-title">Postular a {pet.name}</h1>
          <p className="mt-1 text-muted-foreground">Cuéntanos cómo sería su nuevo hogar.</p>
        </div>
      </header>
      <p className="mt-6 flex gap-3 rounded-2xl bg-muted p-4 text-sm leading-relaxed">
        <Lock aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 break-words">
          Tus respuestas, tu nombre, tu correo ({user.email}){user.whatsapp && ` y tu WhatsApp (${user.whatsapp})`} solo los verá {pet.publisher.kind === "personal" ? decider : `el equipo de ${decider} que decide las adopciones`}.
        </span>
      </p>

      <form noValidate onSubmit={send} onChange={edit} className="mt-10 grid gap-12">
        <Group title="Tu motivación">
          <TextField
            label="¿Por qué quieres adoptar?"
            name="motivation"
            rows={6}
            maxLength={MOTIVATION_MAX}
            hint={missing > 0 ? `Mínimo ${MOTIVATION_MIN} caracteres. Faltan ${missing}.` : `${written} de ${MOTIVATION_MAX} caracteres`}
            error={errors.motivation}
          />
          <TextField label={`¿Qué te llamó la atención de ${pet.name}?`} name="whyThisPet" rows={3} maxLength={1000} hint="Opcional." error={errors.whyThisPet} />
        </Group>

        <Group title="Tu hogar">
          <ChoiceGroup legend="Tipo de vivienda" name="housingType" options={housingTypes.map((value) => ({ value, label: housingTypeLabels[value] }))} error={errors.housingType} />
          <ChoiceGroup legend="¿La vivienda es…?" name="housingOwnership" defaultValue="" options={[...housingOwnerships.map((value) => ({ value, label: housingOwnershipLabels[value] })), unanswered]} error={errors.housingOwnership} />
          <ChoiceGroup legend="¿Tienes patio o jardín?" name="hasYard" options={yesNo} error={errors.hasYard} />
          <TextField label="¿Con quién vives?" name="familyComposition" rows={2} maxLength={500} error={errors.familyComposition} />
          <ChoiceGroup legend="¿Hay niños en casa?" name="hasChildren" defaultValue="" options={[...yesNo, unanswered]} error={errors.hasChildren} />
          <TextField label="¿Tienes otras mascotas?" name="otherPets" rows={2} maxLength={500} hint="Opcional. Las que tienes ahora o has tenido antes." error={errors.otherPets} />
        </Group>

        <Group title="Sus cuidados">
          <ChoiceGroup legend="¿Tienes experiencia con mascotas?" name="experienceWithPets" options={yesNo} error={errors.experienceWithPets} />
          <div className="max-w-xs">
            <FormField label="¿Cuántas horas al día pasaría sin compañía?" name="hoursAlone" type="number" inputMode="numeric" min={0} max={24} hint="Opcional." error={errors.hoursAlone} />
          </div>
          <TextField label="¿Cómo cuidarías su salud?" name="veterinaryPlan" rows={3} maxLength={1000} hint="Opcional. Veterinario de confianza, vacunas, esterilización, emergencias." error={errors.veterinaryPlan} />
        </Group>

        <div className="grid gap-5 border-t pt-8">
          <Agreement error={errors.agreement} />
          {submit.error && Object.keys(fieldErrors(submit.error)).length === 0 && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(submit.error)}</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" size="lg" disabled={submit.isPending}>
              {submit.isPending ? "Enviando…" : "Enviar solicitud"}
            </Button>
            <p role="status" className="text-sm font-medium text-destructive">
              {pending > 0 && (pending === 1 ? "Revisa 1 campo" : `Revisa ${pending} campos`)}
            </p>
          </div>
        </div>
      </form>
      {unsaved.dialog}
    </>
  );
}

function Agreement({ error }: { error?: string }) {
  const id = useId();
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed">
        <input type="checkbox" name="agreement" aria-invalid={Boolean(error)} aria-describedby={error ? id : undefined} className="mt-0.5 h-5 w-5 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40" />
        <span>
          Confirmo que estoy comprometido a brindarle un hogar responsable, con los cuidados necesarios durante toda su vida, y que entiendo que la entidad realizará un seguimiento posterior a la adopción.
        </span>
      </label>
      {error && (
        <p id={id} className="mt-1.5 text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
