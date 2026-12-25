import { describe, expect, mock, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PetImage } from "@wasiyuq/validation";
import { PetForm, type PetFormValues } from "../pets/pet-form";
import { PetGallery } from "../pets/pet-gallery";
import { PetStatusLabel } from "../pets/pet-status";
import { PhotoManager } from "../pets/photo-manager";
import { SearchField } from "../search-field";

const image = (n: number): PetImage => ({ id: `00000000-0000-4000-8000-00000000000${n}`, url: `/img/${n}`, contentType: "image/webp", byteSize: 1, width: 800, height: 600 });

describe("PetForm", () => {
  test("an error disappears when its field is corrected, and the page is told about edits and problems", async () => {
    const onEdit = mock(() => {});
    const onInvalid = mock((_: number) => {});
    const { user } = setup({ onEdit, onInvalid });
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onInvalid.mock.calls).toEqual([[3]]);
    expect(onEdit).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Nombre"), "K");
    expect(screen.getByLabelText("Nombre").getAttribute("aria-invalid")).not.toBe("true");
    expect(screen.getByRole("group", { name: "Especie" }).getAttribute("aria-describedby")).toBeTruthy();
    expect(onEdit).toHaveBeenCalled();
  });

  test("a number the browser cannot read is reported, not dropped", async () => {
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText("Nombre"), "Kusi");
    await user.click(screen.getByRole("radio", { name: "Perro" }));
    await user.click(screen.getByRole("radio", { name: "Mediano" }));
    Object.defineProperty(screen.getByLabelText("Años"), "validity", { value: { badInput: true } });
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Escribe un número entero")).toBeTruthy();
  });

  const setup = (props: Partial<Parameters<typeof PetForm>[0]> = {}) => {
    const onSubmit = mock((_: PetFormValues) => {});
    render(
      <PetForm id="f" onSubmit={onSubmit} {...props}>
        <button type="submit">Enviar</button>
      </PetForm>,
    );
    return { onSubmit, user: userEvent.setup() };
  };

  test("explains what is missing, focuses the first problem and sends nothing", async () => {
    const { onSubmit, user } = setup();
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onSubmit).not.toHaveBeenCalled();
    const name = screen.getByLabelText("Nombre");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(name);
    for (const group of ["Especie", "Tamaño"]) {
      expect(screen.getByRole("group", { name: group }).getAttribute("aria-describedby")).toBeTruthy();
    }
  });

  test("sends normalized values: empty optional fields become null", async () => {
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText("Nombre"), "  Kusi ");
    await user.click(screen.getByRole("radio", { name: "Perro" }));
    await user.click(screen.getByRole("radio", { name: "Mediano" }));
    await user.type(screen.getByLabelText("Años"), "2");
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onSubmit.mock.calls[0]![0]).toEqual({
      name: "Kusi",
      species: "dog",
      size: "medium",
      gender: null,
      breed: null,
      color: null,
      description: null,
      medicalNotes: null,
      ageYears: 2,
      ageMonths: null,
    });
  });

  test("rejects an impossible age and shows errors reported by the API", async () => {
    const { onSubmit, user } = setup({ serverErrors: { breed: "Raza no válida" } });
    expect(screen.getByText("Raza no válida")).toBeTruthy();
    await user.type(screen.getByLabelText("Nombre"), "Kusi");
    await user.click(screen.getByRole("radio", { name: "Perro" }));
    await user.click(screen.getByRole("radio", { name: "Grande" }));
    await user.type(screen.getByLabelText("Meses"), "12");
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Meses").getAttribute("aria-invalid")).toBe("true");
  });
});

describe("PetGallery", () => {
  test("thumbnails change the main photo and the viewer works with the keyboard", async () => {
    const user = userEvent.setup();
    render(<PetGallery name="Nieve" images={[image(1), image(2)]} />);
    await user.click(screen.getByRole("button", { name: "Ver foto 2" }));
    expect(screen.getByRole("img", { name: "Nieve, foto 2 de 2" }).getAttribute("src")).toBe("/img/2");
    await user.click(screen.getByRole("button", { name: "Ampliar foto de Nieve" }));
    const viewer = await screen.findByRole("dialog", { name: "Fotos de Nieve" });
    fireEvent.keyDown(viewer, { key: "ArrowRight" });
    expect(within(viewer).getByRole("img").getAttribute("alt")).toBe("Nieve, foto 1 de 2");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  test("a pet without photos gets a described placeholder", () => {
    render(<PetGallery name="Trufa" images={[]} />);
    expect(screen.getByRole("img", { name: "Trufa: sin foto" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("PhotoManager", () => {
  const photos = Array.from({ length: 9 }, (_, i) => ({ id: `p${i + 1}`, url: `/img/${i + 1}` }));
  const file = (name: string, type = "image/png") => new File(["x"], name, { type });

  test("only accepts images and never more than fit", () => {
    const onAdd = mock((_: File[]) => {});
    render(<PhotoManager photos={photos} onAdd={onAdd} onRemove={() => {}} onMakeCover={() => {}} />);
    fireEvent.change(screen.getByLabelText("Añadir fotos"), { target: { files: [file("a.txt", "text/plain"), file("b.png"), file("c.png")] } });
    expect(onAdd.mock.calls[0]![0].map((f) => f.name)).toEqual(["b.png"]);
  });

  test("marks the cover and offers actions for each photo; a full gallery hides the picker", async () => {
    const user = userEvent.setup();
    const onMakeCover = mock((_: string) => {});
    const onRemove = mock((_: string) => {});
    render(<PhotoManager photos={[...photos, { id: "p10", url: "/img/10" }]} onAdd={() => {}} onRemove={onRemove} onMakeCover={onMakeCover} />);
    expect(screen.queryByLabelText("Añadir fotos")).toBeNull();
    expect(screen.queryByRole("button", { name: "Usar la foto 1 como portada" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Usar la foto 2 como portada" }));
    await user.click(screen.getByRole("button", { name: "Eliminar foto 1" }));
    expect(onMakeCover).toHaveBeenCalledWith("p2");
    expect(onRemove).toHaveBeenCalledWith("p1");
  });
});

test("SearchField waits for a pause, reacts to Enter at once and can be cleared", async () => {
  const user = userEvent.setup();
  const onChange = mock((_: string | undefined) => {});
  render(<SearchField label="Buscar" placeholder="" value={undefined} onChange={onChange} />);
  await user.type(screen.getByLabelText("Buscar"), "luna");
  expect(onChange).not.toHaveBeenCalled();
  await waitFor(() => expect(onChange.mock.calls).toEqual([["luna"]]));
  await user.type(screen.getByLabelText("Buscar"), "s{Enter}");
  expect(onChange.mock.calls.at(-1)).toEqual(["lunas"]);
  await user.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
  expect(onChange.mock.calls.at(-1)).toEqual([undefined]);
});

test("the status is always written, not only colored", () => {
  render(<PetStatusLabel status="in_process" />);
  expect(screen.getByText("En proceso")).toBeTruthy();
});
