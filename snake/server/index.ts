import app from "./app";
import { ensureAdmin } from "./admin";
import { prisma } from "./db";

const port = Number(process.env.PORT || 3001);
const server = app.listen(port, () =>
  console.log(`API escuchando en ${port}`),
);

// La app debe iniciar aunque la base todavía no responda.
void ensureAdmin().catch((error) =>
  console.error("No se pudo preparar la cuenta de administración:", error),
);

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    server.close(() => void prisma.$disconnect().then(() => process.exit(0)));
    setTimeout(() => process.exit(0), 8000).unref();
  });
