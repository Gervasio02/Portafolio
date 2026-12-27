import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .email("Escribe un correo válido, como nombre@empresa.cl.")
  .max(254);
export const password = z
  .string()
  .min(8, "Usa al menos 8 caracteres.")
  .refine(
    (value) => Buffer.byteLength(value) <= 72,
    "Usa un máximo de 72 bytes.",
  );
export const personName = z
  .string()
  .trim()
  .min(2, "Usa al menos 2 caracteres.")
  .max(80, "Usa un máximo de 80 caracteres.");

export const hashPassword = (value) => bcrypt.hash(value, 12);

// Se compara también cuando el correo no existe, para que el tiempo de
// respuesta no revele qué correos tienen cuenta.
const decoy = bcrypt.hashSync(randomBytes(16).toString("hex"), 12);
export const matchesPassword = (value, hash) =>
  bcrypt.compare(value, hash ?? decoy);

// Lo que el cliente puede saber de su propia cuenta.
export const sessionUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  admin: user.accountRole === "ADMIN",
  demo: user.isDemo,
  readOnly: user.readOnly,
  expiresAt: user.expiresAt,
  mustChangePassword: user.mustChangePassword,
});

// Bloquea la fila de la cuenta: ordena ingresos, renovaciones, cambios de
// contraseña y borrados que ocurren al mismo tiempo.
export async function lockUser(tx, id) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id}::uuid FOR UPDATE`;
  return tx.user.findUnique({ where: { id } });
}

// Un solo cambio de administradores a la vez: así siempre queda alguno.
export const adminLock = (tx) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(71012604)`;
export const otherAdmins = (tx, id) =>
  tx.user.count({
    where: {
      accountRole: "ADMIN",
      isDemo: false,
      disabledAt: null,
      id: { not: id },
    },
  });

// Reservado para las personas ficticias: nadie puede registrarse con él.
export const reservedEmail = (value) =>
  /@(([\w-]+\.)*taskflow\.example)$|^(admin|equipo)@taskflow\.test$/.test(
    value,
  );

export const isActive = (user) =>
  Boolean(user) &&
  !user.disabledAt &&
  (!user.expiresAt || user.expiresAt > new Date());
