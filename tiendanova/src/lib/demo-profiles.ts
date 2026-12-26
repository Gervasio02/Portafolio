/**
 * Usuarios públicos de la demostración. No son cuentas guardadas: cada ingreso
 * crea una cuenta temporal con ese rol, distinta para cada visitante.
 */
export const demoProfiles = {
  dueno: {
    name: "Dueño de la tienda",
    short: "dueño",
    email: "dueno@tiendanova.test",
    password: "Dueno.Demo2026",
    can: "Despacha pedidos, responde devoluciones, repone stock, crea productos y mira las ventas.",
  },
  cliente: {
    name: "Cliente",
    short: "cliente",
    email: "cliente@tiendanova.test",
    password: "Cliente.Demo2026",
    can: "Arma su escritorio, usa un cupón, paga en simulado, sigue su pedido y puede cancelarlo o devolverlo.",
  },
} as const;

export type DemoRole = keyof typeof demoProfiles;
export const demoRoles = Object.keys(demoProfiles) as DemoRole[];

export const isDemoRole = (value: unknown): value is DemoRole =>
  typeof value === "string" && Object.hasOwn(demoProfiles, value);

export const isDemoEmail = (email: string) =>
  demoRoles.some((role) => demoProfiles[role].email === email.toLowerCase());

export const demoRoleOf = (email: string, password: string) =>
  demoRoles.find(
    (role) =>
      demoProfiles[role].email === email.toLowerCase() &&
      demoProfiles[role].password === password,
  );
