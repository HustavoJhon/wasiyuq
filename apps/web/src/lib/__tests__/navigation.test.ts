import { describe, expect, test } from "bun:test";
import { navigationFor, visibleModules } from "../navigation";

const labels = (items: { label: string }[]) => items.map((i) => i.label);

describe("permission-aware navigation", () => {
  test("personal context shows no organization management", () => {
    const items = navigationFor({ platformRole: "user", activeOrganization: { id: "p", kind: "personal" }, permissions: ["team:update"] });
    expect(labels(items)).toEqual(["Inicio", "Mis solicitudes", "Organizaciones", "Mi perfil"]);
  });

  test("managers see the management entry, viewers a read-only one", () => {
    const org = { id: "o", kind: "organization" as const };
    expect(labels(navigationFor({ platformRole: "user", activeOrganization: org, permissions: ["member:add"] }))).toContain("Gestionar organización");
    expect(labels(navigationFor({ platformRole: "user", activeOrganization: org, permissions: ["pets:view"] }))).toContain("Mi organización");
  });

  test("pets are reachable in any context, but only with permission to see them", () => {
    for (const kind of ["organization", "personal"] as const) {
      const pets = navigationFor({ platformRole: "user", activeOrganization: { id: "o", kind }, permissions: ["pets:view"] }).find((i) => i.label === "Mascotas");
      expect(pets).toMatchObject({ to: "/app/organizations/$orgId/pets", params: { orgId: "o" } });
      expect(labels(navigationFor({ platformRole: "user", activeOrganization: { id: "o", kind }, permissions: ["blog:view"] }))).not.toContain("Mascotas");
    }
    expect(labels(navigationFor({ platformRole: "platform_admin", activeOrganization: null, permissions: [] }))).not.toContain("Mascotas");
  });

  test("received applications need permission; sent ones belong to everybody", () => {
    const org = { id: "o", kind: "organization" as const };
    expect(labels(navigationFor({ platformRole: "user", activeOrganization: org, permissions: ["pets:view", "adoptions:view"] }))).toEqual(["Inicio", "Mascotas", "Adopciones", "Mis solicitudes", "Organizaciones", "Mi organización", "Mi perfil"]);
    expect(labels(navigationFor({ platformRole: "user", activeOrganization: org, permissions: ["blog:view"] }))).not.toContain("Adopciones");
  });

  test("administration only for platform admins", () => {
    expect(labels(navigationFor({ platformRole: "platform_admin", activeOrganization: null, permissions: [] }))).toContain("Administración");
    expect(labels(navigationFor({ platformRole: "user", activeOrganization: null, permissions: [] }))).not.toContain("Administración");
  });

  test("modules follow view permissions", () => {
    expect(visibleModules(["pets:view", "blog:view"]).map((m) => m.key)).toEqual(["pets", "blog"]);
    expect(visibleModules([])).toEqual([]);
  });
});
