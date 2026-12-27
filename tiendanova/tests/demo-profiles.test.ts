import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { demoRoleOf, isDemoEmail, isDemoRole } from "../src/lib/demo-profiles";

it("reconoce los usuarios de demostración solo con su clave", () => {
  expect(demoRoleOf("DUENO@tiendanova.test", "Dueno.Demo2026")).toBe("dueno");
  expect(demoRoleOf("cliente@tiendanova.test", "Cliente.Demo2026")).toBe(
    "cliente",
  );
  expect(demoRoleOf("cliente@tiendanova.test", "Dueno.Demo2026")).toBe(
    undefined,
  );
  expect(isDemoEmail("Cliente@TiendaNova.test")).toBe(true);
  expect(isDemoEmail("ana@example.test")).toBe(false);
});

it("no acepta roles que vengan inventados del navegador", () => {
  for (const value of ["ADMIN", "toString", "__proto__", null, 1])
    expect(isDemoRole(value)).toBe(false);
  expect(isDemoRole("dueno")).toBe(true);
});

it("no publica como acción nada que cambie el rol de una cuenta cualquiera", () => {
  // Todo lo que exporta un archivo «use server» se puede llamar desde afuera.
  const source = readFileSync("src/app/actions.ts", "utf8");
  expect(source).toMatch(/^"use server"/);
  for (const name of ["enterDemo", "openPanel"]) {
    expect(source).toContain(`async function ${name}(`);
    expect(source).not.toContain(`export async function ${name}(`);
  }
  expect(source).not.toMatch(/role: "ADMIN"/);
});
