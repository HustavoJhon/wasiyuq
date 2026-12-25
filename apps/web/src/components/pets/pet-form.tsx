import {
  createPetRequestSchema,
  petGenderLabels,
  petGenders,
  petSizeLabels,
  petSizes,
  petSpecies,
  petSpeciesLabels,
  type CreatePetRequest,
  type Pet,
} from "@wasiyuq/validation";
import { useId, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { FormField } from "../form-field";
import { ChoiceGroup } from "../ui/choice-group";
import { Textarea } from "../ui/input";
import { Label } from "../ui/label";

export type PetFormValues = Omit<CreatePetRequest, "status" | "slug">;

const fields = createPetRequestSchema.omit({ status: true, slug: true });
const optional = (value: FormDataEntryValue | null) => (typeof value === "string" ? value.trim() : "") || null;
const wholeNumber = (value: FormDataEntryValue | null) => (optional(value) === null ? null : Number(value));

export function readPetForm(form: HTMLFormElement) {
  const data = new FormData(form);
  return fields.safeParse({
    name: data.get("name"),
    species: data.get("species") ?? undefined,
    breed: optional(data.get("breed")),
    ageYears: wholeNumber(data.get("ageYears")),
    ageMonths: wholeNumber(data.get("ageMonths")),
    gender: optional(data.get("gender")),
    size: data.get("size") ?? undefined,
    color: optional(data.get("color")),
    description: optional(data.get("description")),
    healthSummary: optional(data.get("healthSummary")),
  });
}

interface PetFormProps {
  id: string;
  pet?: Pet;
  /** Field errors reported by the API. */
  serverErrors?: Record<string, string>;
  onSubmit: (values: PetFormValues) => void;
  /** Any change made by the user. */
  onEdit?: () => void;
  /** The form was not sent because this many fields need attention. */
  onInvalid?: (fields: number) => void;
  children?: ReactNode;
}

/** Fields shared by "new" and "edit". Validates with the same schema as the API before sending anything. */
export function PetForm({ id, pet, serverErrors = {}, onSubmit, onEdit, onInvalid, children }: PetFormProps) {
  const [invalid, setInvalid] = useState<Record<string, string>>({});
  /** Fields changed since the last attempt: their old error no longer applies. */
  const [corrected, setCorrected] = useState<ReadonlySet<string>>(new Set());
  const errors = Object.fromEntries(Object.entries({ ...serverErrors, ...invalid }).filter(([name]) => !corrected.has(name)));

  const edit = (event: ChangeEvent<HTMLFormElement>) => {
    const { name } = event.target as unknown as HTMLInputElement;
    if (name && errors[name]) setCorrected((names) => new Set(names).add(name));
    onEdit?.();
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setCorrected(new Set());
    const result = readPetForm(form);
    // Browsers report "2e" in a number field as empty: without this it would be silently dropped.
    const unreadable = ["ageYears", "ageMonths"].filter((name) => (form.elements.namedItem(name) as HTMLInputElement).validity?.badInput);
    if (result.success && unreadable.length === 0) {
      setInvalid({});
      return onSubmit(result.data);
    }
    const found = {
      ...Object.fromEntries((result.error?.issues ?? []).map((issue) => [String(issue.path[0]), issue.message])),
      ...Object.fromEntries(unreadable.map((name) => [name, "Escribe un número entero"])),
    };
    setInvalid(found);
    onInvalid?.(Object.keys(found).length);
    const first = form.elements.namedItem(Object.keys(found)[0]);
    (first instanceof RadioNodeList ? (first[0] as HTMLElement) : (first as HTMLElement | null))?.focus();
  };

  return (
    <form id={id} noValidate onSubmit={submit} onChange={edit} className="grid gap-12">
      <Group title="Lo esencial">
        <FormField label="Nombre" name="name" defaultValue={pet?.name} maxLength={255} autoComplete="off" error={errors.name} />
        <ChoiceGroup legend="Especie" name="species" defaultValue={pet?.species} error={errors.species} options={petSpecies.map((value) => ({ value, label: petSpeciesLabels[value].one }))} />
        <ChoiceGroup legend="Tamaño" name="size" defaultValue={pet?.size} error={errors.size} options={petSizes.map((value) => ({ value, label: petSizeLabels[value] }))} />
        <ChoiceGroup
          legend="Sexo"
          name="gender"
          defaultValue={pet?.gender ?? ""}
          error={errors.gender}
          options={[...petGenders.map((value) => ({ value, label: petGenderLabels[value] })), { value: "", label: "No lo sé" }]}
        />
      </Group>

      <Group title="Características" note="Opcional">
        <div className="grid gap-6 sm:grid-cols-2">
          <FormField label="Raza" name="breed" defaultValue={pet?.breed ?? ""} maxLength={255} placeholder="Mestizo" error={errors.breed} />
          <FormField label="Color" name="color" defaultValue={pet?.color ?? ""} maxLength={255} placeholder="Negro y canela" error={errors.color} />
        </div>
        <fieldset>
          <legend className="sr-only">Edad aproximada</legend>
          <div className="grid grid-cols-2 gap-4 sm:gap-6">
            <FormField label="Años" name="ageYears" type="number" inputMode="numeric" min={0} max={50} defaultValue={pet?.ageYears ?? ""} error={errors.ageYears} />
            <FormField label="Meses" name="ageMonths" type="number" inputMode="numeric" min={0} max={11} defaultValue={pet?.ageMonths ?? ""} error={errors.ageMonths} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Edad aproximada. Déjala vacía si no la conoces.</p>
        </fieldset>
      </Group>

      <Group title="Su historia" note="Opcional">
        <TextField label="Descripción" name="description" rows={6} defaultValue={pet?.description} hint="Su carácter, cómo llegó y qué hogar necesita." error={errors.description} />
        <TextField label="Resumen de salud" name="healthSummary" rows={4} defaultValue={pet?.healthSummary} hint="Público: vacunas, esterilización, cuidados que debe conocer quien adopte." error={errors.healthSummary} />
      </Group>
      {children}
    </form>
  );
}

export const Group = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => (
  <section className="grid gap-6">
    <h2 className="flex items-baseline gap-2.5 text-lg font-semibold tracking-tight">
      {title} {note && <span className="text-sm font-normal tracking-normal text-muted-foreground">{note}</span>}
    </h2>
    {children}
  </section>
);

interface TextFieldProps {
  label: string;
  name: string;
  rows: number;
  defaultValue?: string | null;
  hint?: ReactNode;
  error?: string;
  readOnly?: boolean;
  maxLength?: number;
}

export function TextField({ label, name, rows, defaultValue, hint, error, readOnly, maxLength = 5000 }: TextFieldProps) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} name={name} rows={rows} maxLength={maxLength} readOnly={readOnly} defaultValue={defaultValue ?? ""} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-help` : undefined} />
      {(error || hint) && (
        <p id={`${id}-help`} className={error ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
