// PostgreSQL temporal para desarrollar sin Docker ni instalar nada en el equipo.
// Usa el paquete npm `embedded-postgres`, instalado en una carpeta aparte:
//   node scripts/postgres-local.mjs <carpeta-con-embedded-postgres> [puerto]
// Los datos quedan en esa misma carpeta. Se detiene con Ctrl+C.
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const folder = process.argv[2];
const port = Number(process.argv[3] || 5444);
if (!folder) {
  console.error(
    "Indica la carpeta donde instalaste embedded-postgres (fuera del repositorio).",
  );
  process.exit(1);
}
const root = resolve(folder);
const entry = createRequire(join(root, "package.json")).resolve(
  "embedded-postgres",
);
const { default: EmbeddedPostgres } = await import(pathToFileURL(entry).href);
const databaseDir = join(root, "datos-snake");
const pg = new EmbeddedPostgres({
  databaseDir,
  port,
  user: "snake",
  password: "snake",
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => {},
});
// La marca se escribe al final: si la preparación se interrumpió, se repite.
const ready = join(root, "datos-snake.listo");
if (!existsSync(ready)) {
  rmSync(databaseDir, { recursive: true, force: true });
  await pg.initialise();
  writeFileSync(ready, "");
}
await pg.start();
for (const name of ["snake", "snake_pruebas"])
  await pg.createDatabase(name).catch((error) => {
    if (error?.code !== "42P04") throw error; // ya existe
  });
console.log(
  `PostgreSQL listo en postgresql://snake:snake@localhost:${port}/snake (Ctrl+C para detener)`,
);
const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
