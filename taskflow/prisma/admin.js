// Nombra o retira administradores desde el servidor:
//   npm run admin:grant -- persona@empresa.cl
//   npm run admin:grant -- persona@empresa.cl --quitar
import { PrismaClient } from "@prisma/client";

const [address, flag] = process.argv.slice(2);
const email = address?.trim().toLowerCase();
const db = new PrismaClient();
try {
  if (!email) throw new Error("Indica el correo de una cuenta ya registrada.");
  const user = await db.user.findUnique({ where: { email } });
  if (!user || user.isDemo)
    throw new Error("No hay una cuenta real registrada con ese correo.");
  const accountRole = flag === "--quitar" ? "USER" : "ADMIN";
  await db.$transaction([
    db.user.update({ where: { email }, data: { accountRole } }),
    db.adminEvent.create({
      data: {
        action: "USER_ROLE",
        detail: `Desde el servidor: ${user.name} quedó como ${accountRole === "ADMIN" ? "administrador" : "usuario"}.`,
      },
    }),
  ]);
  console.log(`${email}: ${accountRole}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
