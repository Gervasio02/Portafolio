import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../server/accounts.js";
import {
  createDemoBoard,
  demoBoards,
  ensureDemoPeople,
} from "../server/demo.js";

const db = new PrismaClient({ transactionOptions: { timeout: 30_000 } });
const production = process.env.NODE_ENV === "production";
const boardIds = {
  launch: "d27caeb2-1add-4fcf-afe8-c8ca2b3749c4",
  support: "2175743f-1785-40ca-ad2e-f71dc5c3aba0",
};
const demoOwner = process.env.DEMO_OWNER_PASSWORD;
if (
  production &&
  (!demoOwner ||
    Buffer.byteLength(demoOwner) < 16 ||
    Buffer.byteLength(demoOwner) > 72)
) {
  throw new Error(
    "Configura DEMO_OWNER_PASSWORD para sembrar una demo pública.",
  );
}

try {
  const viewerHash = await hashPassword("TaskFlow-demo-2026");
  const ownerHash = await hashPassword(
    demoOwner || "TaskFlow-local-owner-2026",
  );
  const team = await ensureDemoPeople(db);
  if (!production) {
    // Solo en local: en producción el administrador se nombra con admin:grant.
    const email = "admin@taskflow.example";
    const passwordHash = await hashPassword("TaskFlow-local-admin-2026");
    await db.user.upsert({
      where: { email },
      create: {
        email,
        name: "Administración local",
        passwordHash,
        accountRole: "ADMIN",
      },
      update: {},
    });
  }
  await db.$transaction(async (tx) => {
    const email = "demo@taskflow.example";
    const viewer = await tx.user.upsert({
      where: { email },
      create: {
        email,
        name: "Invitado de demo",
        passwordHash: viewerHash,
        isDemo: true,
        readOnly: true,
      },
      update: { passwordHash: viewerHash, isDemo: true, readOnly: true },
    });
    const ownerEmail = "equipo@taskflow.example";
    const owner = await tx.user.upsert({
      where: { email: ownerEmail },
      create: {
        email: ownerEmail,
        name: "Equipo TaskFlow",
        passwordHash: ownerHash,
        isDemo: true,
      },
      update: demoOwner ? { passwordHash: ownerHash } : {},
    });
    for (const template of demoBoards) {
      const id = boardIds[template.key];
      if (await tx.board.findUnique({ where: { id } })) {
        // Completa el objetivo de tableros antiguos sin tocar lo ya editado.
        await tx.board.updateMany({
          where: { id, objective: "" },
          data: { objective: template.objective },
        });
        continue;
      }
      await createDemoBoard(tx, template, {
        id,
        team,
        members: [
          [owner.id, "OWNER"],
          [viewer.id, "VIEWER"],
          [team.ana, "EDITOR"],
          [team.bruno, "EDITOR"],
          [team.carla, "EDITOR"],
        ],
      });
    }
  });
  console.log("Tableros de operaciones disponibles.");
} finally {
  await db.$disconnect();
}
