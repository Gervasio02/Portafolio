import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "./accounts.js";
import { fail } from "./http.js";

const HOUR = 3_600_000;
export const sandboxHours = 24;
const maxSandboxes = 300;
const unavailable =
  "La demostración está completa en este momento. Prueba más tarde o crea una cuenta gratis.";

// Personas ficticias: nadie conoce su contraseña y no pueden iniciar sesión.
const people = [
  { key: "ana", name: "Ana Fuentes", accountRole: "ADMIN" },
  { key: "bruno", name: "Bruno Salas", accountRole: "USER" },
  { key: "carla", name: "Carla Muñoz", accountRole: "USER" },
];

// [título, descripción, prioridad, etiquetas, días hasta el plazo, responsable, extra]
// `sla` son horas desde la creación y `age` las horas que lleva creada.
export const demoBoards = [
  {
    key: "launch",
    title: "Lanzamiento de producto",
    objective:
      "Cerrar las tareas críticas de calidad y soporte antes de publicar la próxima versión.",
    wip: 3,
    cards: [
      [
        [
          "Revisar accesibilidad en móvil",
          "Comprobar contraste, foco y tamaño de los controles en 390 y 320 px.",
          "HIGH",
          ["Calidad"],
          -2,
          "carla",
          {
            sla: 72,
            age: 96,
            comments: [
              [
                "bruno",
                "Falta revisar el formulario de pago en pantallas de 320 px.",
              ],
            ],
          },
        ],
        [
          "Redactar guía de inicio",
          "Un recorrido corto para una persona nueva en el equipo.",
          "MEDIUM",
          ["Contenido"],
          2,
          "ana",
        ],
        [
          "Avisar a clientes del cambio de versión",
          "Correo con fecha, novedades y contacto de soporte.",
          "MEDIUM",
          ["Contenido", "Soporte"],
          6,
        ],
      ],
      [
        [
          "Preparar demostración",
          "Grabar el flujo de creación y movimiento de tareas.",
          "HIGH",
          ["Demo", "Producto"],
          0,
          "bruno",
          {
            sla: 48,
            age: 20,
            comments: [
              ["ana", "La reunión con el cliente es a las 16:00."],
              ["bruno", "Listo el guion, falta grabar."],
            ],
          },
        ],
        [
          "Definir métricas de adopción",
          "Acordar el primer conjunto de indicadores.",
          "LOW",
          ["Producto"],
          4,
          "ana",
        ],
      ],
      [
        [
          "Definir el alcance inicial",
          "",
          "MEDIUM",
          ["Planificación"],
          -3,
          "ana",
          { sla: 120, age: 110, closed: 80 },
        ],
        ["Diseñar el flujo de registro", "", "LOW", ["Diseño"], -5, "carla"],
        [
          "Configurar el repositorio",
          "",
          "LOW",
          ["DevOps"],
          undefined,
          "bruno",
        ],
      ],
    ],
  },
  {
    key: "support",
    title: "Operación y soporte",
    objective:
      "Resolver incidencias del servicio y documentar las soluciones que eviten su repetición.",
    wip: 2,
    cards: [
      [
        [
          "Revisar alertas sin responsable",
          "Asignar un responsable y validar los canales de aviso.",
          "HIGH",
          ["Incidencia"],
          -1,
          undefined,
          { sla: 24, age: 50 },
        ],
        [
          "Actualizar artículo de soporte",
          "Documentar cómo recuperar el acceso al portal.",
          "LOW",
          ["Soporte"],
          3,
          "carla",
        ],
      ],
      [
        [
          "Reproducir error de sincronización",
          "Confirmar si se repite luego de volver a iniciar sesión.",
          "HIGH",
          ["Incidencia"],
          0,
          "bruno",
          { sla: 36, age: 10 },
        ],
      ],
      [
        [
          "Restablecer tablero de monitoreo",
          "",
          "MEDIUM",
          ["Operaciones"],
          -4,
          "bruno",
          { sla: 24, age: 100, closed: 60 },
        ],
      ],
    ],
  },
];

const santiago = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Santiago",
});
function due(days, now) {
  if (days === undefined) return null;
  const date = new Date(`${santiago.format(now)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

const unusable = () => hashPassword(randomBytes(32).toString("base64url"));

export async function ensureDemoPeople(db) {
  const result = {};
  for (const { key, name, accountRole } of people) {
    const email = `${key}@equipo.taskflow.example`;
    const found = await db.user.findUnique({ where: { email } });
    if (found) {
      if (!found.isDemo) fail(503, unavailable);
      result[key] = found.id;
      continue;
    }
    const passwordHash = await unusable();
    const { id } = await db.user.upsert({
      where: { email },
      create: { email, name, accountRole, passwordHash, isDemo: true },
      update: {},
    });
    result[key] = id;
    if (key === "carla")
      await db.adminEvent.createMany({
        data: [
          ["USER_ROLE", "Ana Fuentes pasó a administradora."],
          [
            "BOARD_OWNER",
            "«Operación y soporte» quedó a cargo de Ana Fuentes.",
          ],
          [
            "USER_PASSWORD",
            "Se generó una contraseña temporal para Bruno Salas.",
          ],
        ].map(([action, detail], index) => ({
          actorId: result.ana,
          actorName: "Ana Fuentes",
          action,
          detail,
          createdAt: new Date(Date.now() - (index + 1) * 26 * HOUR),
        })),
      });
  }
  return result;
}

export async function createDemoBoard(tx, template, { id, team, members }) {
  const now = new Date();
  const boardId = id ?? randomUUID();
  await tx.board.create({
    data: {
      id: boardId,
      title: template.title,
      objective: template.objective,
      memberships: {
        create: members.map(([userId, role]) => ({ userId, role })),
      },
    },
  });
  const columns = ["Por hacer", "En progreso", "Hecho"].map(
    (title, position) => ({
      id: randomUUID(),
      boardId,
      title,
      position,
      wipLimit: position === 1 ? template.wip : null,
    }),
  );
  const cards = [];
  const activities = [];
  template.cards.forEach((list, column) =>
    list.forEach(
      (
        [title, description, priority, labels, days, who, extra = {}],
        position,
      ) => {
        const cardId = randomUUID();
        const createdAt = new Date(now - (extra.age ?? 30) * HOUR);
        cards.push({
          id: cardId,
          columnId: columns[column].id,
          title,
          description,
          priority,
          labels,
          position,
          assigneeId: who ? team[who] : null,
          dueAt: due(days, now),
          createdAt,
          slaDueAt: extra.sla
            ? new Date(createdAt.getTime() + extra.sla * HOUR)
            : null,
          completedAt:
            column === 2 ? new Date(now - (extra.closed ?? 5) * HOUR) : null,
        });
        activities.push({
          boardId,
          cardId,
          actorId: team.ana,
          action: "CREATED",
          body: "Creó la tarjeta.",
          createdAt,
        });
        (extra.comments ?? []).forEach(([author, body], index) =>
          activities.push({
            boardId,
            cardId,
            actorId: team[author],
            action: "COMMENT",
            body,
            createdAt: new Date(now - (6 - index) * HOUR),
          }),
        );
      },
    ),
  );
  await tx.column.createMany({ data: columns });
  await tx.card.createMany({ data: cards });
  await tx.activity.createMany({ data: activities });
}

// Borra los espacios vencidos. Un tablero con alguna cuenta real nunca se
// borra aquí.
export async function purgeSandboxes(db) {
  const gone = { isDemo: true, expiresAt: { lt: new Date() } };
  await db.$transaction([
    db.board.deleteMany({
      where: {
        AND: [
          { memberships: { some: { user: gone } } },
          { memberships: { none: { user: { isDemo: false } } } },
        ],
      },
    }),
    db.user.deleteMany({ where: gone }),
  ]);
}

// Cada visitante recibe su propia copia: puede editar todo sin afectar a otros.
export async function createSandbox(db, { admin = false } = {}) {
  await purgeSandboxes(db);
  // Con el cupo lleno se rechaza al nuevo: nadie pierde un espacio vigente.
  if (
    (await db.user.count({ where: { expiresAt: { not: null } } })) >=
    maxSandboxes
  )
    fail(503, unavailable);
  const team = await ensureDemoPeople(db);
  const id = randomUUID();
  const passwordHash = await unusable();
  return db.$transaction(
    async (tx) => {
      const user = await tx.user.create({
        data: {
          id,
          name: admin ? "Administración (demo)" : "Invitado",
          email: `invitado-${id.slice(-12)}@demo.taskflow.example`,
          passwordHash,
          accountRole: admin ? "ADMIN" : "USER",
          isDemo: true,
          lastLoginAt: new Date(),
          expiresAt: new Date(Date.now() + sandboxHours * HOUR),
        },
      });
      const [launch, support] = demoBoards;
      await createDemoBoard(tx, support, {
        team,
        members: [
          [team.ana, "OWNER"],
          [id, "EDITOR"],
          [team.bruno, "EDITOR"],
          [team.carla, "VIEWER"],
        ],
      });
      await createDemoBoard(tx, launch, {
        team,
        members: [
          [id, "OWNER"],
          [team.ana, "EDITOR"],
          [team.bruno, "EDITOR"],
          [team.carla, "EDITOR"],
        ],
      });
      return user;
    },
    { timeout: 20_000 },
  );
}
