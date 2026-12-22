import { randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { email as emailField, lockUser } from "./accounts.js";
import { tokenHash } from "./auth.js";
import { fail } from "./http.js";
import { cardOrder } from "./order.js";

const columnNames = ["Por hacer", "En progreso", "Hecho"];
const uuid = z.uuid();
const boardBody = z.object({
  title: z.string().trim().min(1, "Ponle un nombre al tablero.").max(100),
  objective: z.string().trim().max(280).optional(),
});
const cardFields = {
  title: z
    .string()
    .trim()
    .min(1, "Escribe qué hay que hacer.")
    .max(120, "Usa un máximo de 120 caracteres."),
  description: z
    .string()
    .trim()
    .max(3000, "Usa un máximo de 3.000 caracteres."),
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]),
  dueAt: z.iso
    .date("Usa una fecha real, por ejemplo 2026-12-31.")
    .refine((value) => value >= "1900-01-01", "Usa una fecha desde 1900.")
    .nullish(),
  labels: z
    .array(
      z.string().trim().min(1).max(24, "Cada una admite hasta 24 caracteres."),
    )
    .max(8, "Usa hasta 8 por tarjeta."),
  columnId: uuid,
  assigneeId: uuid.nullish(),
  slaHours: z
    .number()
    .int("Usa horas enteras.")
    .min(1, "Usa entre 1 y 8.760 horas.")
    .max(8760, "Usa entre 1 y 8.760 horas.")
    .nullish(),
};
const cardBody = z.object({
  ...cardFields,
  description: cardFields.description.default(""),
  priority: cardFields.priority.default("MEDIUM"),
  labels: cardFields.labels.default([]),
});
// Al editar solo cambia lo que viene en la solicitud: así dos personas pueden
// modificar campos distintos de la misma tarjeta sin pisarse.
const cardPatch = z.object(cardFields).partial();
const limits = { boards: 50, sandboxBoards: 5, cards: 500, comments: 1000 };
const changeNames = {
  title: "título",
  description: "descripción",
  priority: "prioridad",
  dueAt: "fecha límite",
  labels: "etiquetas",
  assigneeId: "responsable",
  slaDueAt: "SLA",
};

async function membership(tx, boardId, userId, roles) {
  const relation = await tx.membership.findUnique({
    where: { boardId_userId: { boardId, userId } },
  });
  if (!relation) fail(404, "No encontramos ese tablero.");
  if (roles && !roles.includes(relation.role))
    fail(403, "Tu rol no permite realizar este cambio.");
  return relation;
}

// A board row is the single concurrency gate for changes to positions, roles and invitations.
function locked(db, boardId, userId, roles, action) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Board" WHERE id = ${boardId}::uuid FOR UPDATE`;
    await membership(tx, boardId, userId, roles);
    return action(tx);
  });
}

function reading(db, boardId, userId, action) {
  return db.$transaction(async (tx) => {
    await membership(tx, boardId, userId);
    return action(tx);
  });
}

async function columnOnBoard(tx, id, boardId) {
  const column = await tx.column.findFirst({ where: { id, boardId } });
  if (!column) fail(404, "No encontramos esa columna.");
  return column;
}

async function cardOnBoard(tx, id, boardId) {
  const card = await tx.card.findFirst({ where: { id, column: { boardId } } });
  if (!card) fail(404, "No encontramos esa tarjeta.");
  return card;
}

async function checkAssignee(tx, boardId, assigneeId) {
  if (assigneeId) {
    const member = await tx.membership.findUnique({
      where: { boardId_userId: { boardId, userId: assigneeId } },
    });
    if (!member) fail(400, "El responsable debe pertenecer al tablero.");
  }
}

async function checkCapacity(tx, column) {
  if (column.wipLimit !== null) {
    const count = await tx.card.count({ where: { columnId: column.id } });
    if (count >= column.wipLimit)
      fail(
        409,
        `«${column.title}» ya tiene ${count} de ${column.wipLimit} tarjetas permitidas. Termina o mueve una antes de sumar otra.`,
      );
  }
}

async function nextPosition(tx, columnId) {
  const result = await tx.card.aggregate({
    where: { columnId },
    _max: { position: true },
  });
  return (result._max.position ?? -1) + 1;
}

function properties({ slaHours: _slaHours, ...fields }) {
  if (fields.dueAt !== undefined)
    fields.dueAt = fields.dueAt ? new Date(fields.dueAt) : null;
  if (fields.labels) fields.labels = [...new Set(fields.labels)];
  return fields;
}

const comparable = (value) =>
  value instanceof Date ? value.getTime() : JSON.stringify(value ?? null);

export function boardRoutes(db) {
  const router = Router();
  const editors = ["OWNER", "EDITOR"];
  const owner = ["OWNER"];

  router.get("/boards", async (req, res) => {
    const links = await db.membership.findMany({
      where: { userId: req.userId },
      include: { board: true },
      orderBy: [{ board: { createdAt: "desc" } }, { boardId: "asc" }],
    });
    res.json(
      links.map(({ board, role }) => ({
        id: board.id,
        title: board.title,
        role,
      })),
    );
  });

  router.post("/boards", async (req, res) => {
    const fields = boardBody.parse(req.body);
    const sandbox = Boolean(req.user?.expiresAt);
    const allowed = sandbox ? limits.sandboxBoards : limits.boards;
    const board = await db.$transaction(async (tx) => {
      if (!(await lockUser(tx, req.userId)))
        fail(401, "Tu sesión expiró. Vuelve a ingresar.");
      const owned = await tx.membership.count({
        where: { userId: req.userId, role: "OWNER" },
      });
      if (owned >= allowed)
        fail(
          409,
          sandbox
            ? `El espacio de demostración admite ${allowed} tableros. Crea una cuenta para tener más.`
            : `Puedes ser dueño de hasta ${allowed} tableros. Elimina uno que ya no uses.`,
        );
      return tx.board.create({
        data: {
          ...fields,
          memberships: { create: { userId: req.userId, role: "OWNER" } },
          columns: {
            create: columnNames.map((title, position) => ({ title, position })),
          },
        },
      });
    });
    res.status(201).json({ id: board.id, title: board.title, role: "OWNER" });
  });

  router.get("/boards/:id", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const relation = await db.membership.findUnique({
      where: { boardId_userId: { boardId: id, userId: req.userId } },
      include: {
        board: {
          include: {
            columns: {
              orderBy: { position: "asc" },
              include: {
                cards: { orderBy: [{ position: "asc" }, { id: "asc" }] },
              },
            },
            memberships: {
              include: { user: { select: { id: true, name: true } } },
              orderBy: { role: "asc" },
            },
          },
        },
      },
    });
    if (!relation) fail(404, "No encontramos ese tablero.");
    const {
      memberships,
      columns,
      title,
      objective,
      id: boardId,
    } = relation.board;
    res.json({
      id: boardId,
      title,
      objective,
      columns,
      role: relation.role,
      members: memberships.map(({ user, role }) => ({ ...user, role })),
    });
  });

  router.patch("/boards/:id", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const fields = boardBody.parse(req.body);
    res.json(
      await locked(db, id, req.userId, owner, (tx) =>
        tx.board.update({ where: { id }, data: fields }),
      ),
    );
  });

  router.delete("/boards/:id", async (req, res) => {
    const id = uuid.parse(req.params.id);
    await locked(db, id, req.userId, owner, (tx) =>
      tx.board.delete({ where: { id } }),
    );
    res.status(204).end();
  });

  router.patch("/boards/:id/columns/:columnId", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const columnId = uuid.parse(req.params.columnId);
    const { wipLimit } = z
      .object({ wipLimit: z.number().int().min(1).max(10000).nullable() })
      .parse(req.body);
    const column = await locked(db, boardId, req.userId, owner, async (tx) => {
      await columnOnBoard(tx, columnId, boardId);
      if (
        wipLimit !== null &&
        (await tx.card.count({ where: { columnId } })) > wipLimit
      )
        fail(
          409,
          "El límite no puede ser menor que las tarjetas que ya hay en la columna.",
        );
      return tx.column.update({ where: { id: columnId }, data: { wipLimit } });
    });
    res.json(column);
  });

  router.get("/boards/:id/cards/:cardId/activity", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const cardId = uuid.parse(req.params.cardId);
    const rows = await reading(db, boardId, req.userId, async (tx) => {
      await cardOnBoard(tx, cardId, boardId);
      return tx.activity.findMany({
        where: { boardId, cardId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 100,
        include: { actor: { select: { name: true } } },
      });
    });
    res.set("Cache-Control", "no-store").json(rows);
  });

  router.get("/boards/:id/activity", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const rows = await reading(db, boardId, req.userId, async (tx) => {
      const activity = await tx.activity.findMany({
        where: { boardId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 200,
        include: { actor: { select: { name: true } } },
      });
      const cards = await tx.card.findMany({
        where: {
          id: { in: [...new Set(activity.map((item) => item.cardId))] },
        },
        select: { id: true, title: true },
      });
      const titles = new Map(cards.map((card) => [card.id, card.title]));
      return activity.map((item) => ({
        ...item,
        cardTitle: titles.get(item.cardId) || "Tarjeta eliminada",
      }));
    });
    res.set("Cache-Control", "no-store").json(rows);
  });

  router.post("/boards/:id/cards/:cardId/comments", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const cardId = uuid.parse(req.params.cardId);
    const { body } = z
      .object({ body: z.string().trim().min(1).max(2000) })
      .parse(req.body);
    const result = await locked(
      db,
      boardId,
      req.userId,
      editors,
      async (tx) => {
        await cardOnBoard(tx, cardId, boardId);
        const written = await tx.activity.count({
          where: { boardId, action: "COMMENT" },
        });
        if (written >= limits.comments)
          fail(
            409,
            `Este tablero llegó a ${limits.comments} comentarios y no admite más.`,
          );
        return tx.activity.create({
          data: {
            boardId,
            cardId,
            actorId: req.userId,
            action: "COMMENT",
            body,
          },
        });
      },
    );
    res.status(201).json(result);
  });

  router.post("/boards/:id/cards", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const data = cardBody.parse(req.body);
    const card = await locked(db, id, req.userId, editors, async (tx) => {
      const column = await columnOnBoard(tx, data.columnId, id);
      if (
        (await tx.card.count({ where: { column: { boardId: id } } })) >=
        limits.cards
      )
        fail(
          409,
          `Este tablero llegó a ${limits.cards} tarjetas. Elimina las que ya no sirvan.`,
        );
      await checkCapacity(tx, column);
      await checkAssignee(tx, id, data.assigneeId);
      const created = await tx.card.create({
        data: {
          ...properties(data),
          slaDueAt: data.slaHours
            ? new Date(Date.now() + data.slaHours * 3600000)
            : null,
          completedAt: column.position === 2 ? new Date() : null,
          position: await nextPosition(tx, data.columnId),
        },
      });
      await tx.activity.create({
        data: {
          boardId: id,
          cardId: created.id,
          actorId: req.userId,
          action: "CREATED",
          body: `Creó la tarjeta en ${column.title}.`,
        },
      });
      return created;
    });
    res.status(201).json(card);
  });

  router.patch("/boards/:id/cards/:cardId", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const id = uuid.parse(req.params.cardId);
    const { columnId, ...data } = cardPatch.parse(req.body);
    res.json(
      await locked(db, boardId, req.userId, editors, async (tx) => {
        const card = await cardOnBoard(tx, id, boardId);
        const fields = properties(data);
        if (data.slaHours !== undefined)
          fields.slaDueAt =
            data.slaHours === null
              ? null
              : new Date(card.createdAt.getTime() + data.slaHours * 3600000);
        await checkAssignee(tx, boardId, data.assigneeId);
        const changed = Object.keys(fields).filter(
          (key) => comparable(fields[key]) !== comparable(card[key]),
        );
        const notes = [];
        if (changed.length)
          notes.push([
            "UPDATED",
            `Cambió ${changed.map((key) => changeNames[key]).join(", ")}.`,
          ]);
        if (columnId && card.columnId !== columnId) {
          const destination = await columnOnBoard(tx, columnId, boardId);
          await checkCapacity(tx, destination);
          Object.assign(fields, {
            columnId,
            completedAt: destination.position === 2 ? new Date() : null,
            position: await nextPosition(tx, columnId),
          });
          notes.push(["MOVED", `Movió la tarjeta a ${destination.title}.`]);
        }
        if (!notes.length) return card;
        const updated = await tx.card.update({ where: { id }, data: fields });
        await tx.activity.createMany({
          data: notes.map(([action, body]) => ({
            boardId,
            cardId: id,
            actorId: req.userId,
            action,
            body,
          })),
        });
        return updated;
      }),
    );
  });

  router.delete("/boards/:id/cards/:cardId", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const id = uuid.parse(req.params.cardId);
    await locked(db, boardId, req.userId, editors, async (tx) => {
      const card = await cardOnBoard(tx, id, boardId);
      await tx.card.delete({ where: { id } });
      await tx.activity.create({
        data: {
          boardId,
          cardId: id,
          actorId: req.userId,
          action: "DELETED",
          body: `Eliminó la tarjeta «${card.title}».`,
        },
      });
    });
    res.status(204).end();
  });

  router.post("/boards/:id/cards/:cardId/move", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const id = uuid.parse(req.params.cardId);
    const { columnId, beforeId } = z
      .object({ columnId: uuid, beforeId: uuid.nullish() })
      .parse(req.body);
    await locked(db, boardId, req.userId, editors, async (tx) => {
      const card = await cardOnBoard(tx, id, boardId);
      const destination = await columnOnBoard(tx, columnId, boardId);
      if (card.columnId !== columnId) await checkCapacity(tx, destination);
      if (card.columnId !== columnId)
        await tx.card.update({
          where: { id },
          data: { completedAt: destination.position === 2 ? new Date() : null },
        });
      const cards = await tx.card.findMany({
        where: { columnId, id: { not: id } },
        orderBy: [{ position: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      // Use parameterized SQL to persist the reorder in one round trip.
      const order = JSON.stringify(cardOrder(cards, id, beforeId));
      // Reordenar dentro de la misma columna no deja registro en el historial.
      if (card.columnId !== columnId)
        await tx.activity.create({
          data: {
            boardId,
            cardId: id,
            actorId: req.userId,
            action: "MOVED",
            body: `Movió la tarjeta a ${destination.title}.`,
          },
        });
      await tx.$executeRaw`
        UPDATE "Card" AS card
        SET "position" = sequence.position, "columnId" = ${columnId}::uuid
        FROM jsonb_to_recordset(${order}::jsonb) AS sequence (id uuid, position int)
        WHERE card.id = sequence.id
      `;
    });
    res.status(204).end();
  });

  router.post("/boards/:id/invitations", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const { email, role } = z
      .object({
        email: emailField,
        role: z.enum(["EDITOR", "VIEWER"]),
      })
      .parse(req.body);
    if (req.user?.isDemo)
      fail(
        403,
        "En la demostración no se envían invitaciones. Crea una cuenta para invitar a tu equipo.",
      );
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await locked(db, boardId, req.userId, owner, async (tx) => {
      const user = await tx.user.findUnique({
        where: { email },
        select: { id: true },
      });
      if (user) {
        const existing = await tx.membership.findUnique({
          where: { boardId_userId: { boardId, userId: user.id } },
        });
        if (existing) fail(409, "La persona ya pertenece al tablero.");
      }
      const data = { role, tokenHash: tokenHash(token), expiresAt };
      await tx.invitation.upsert({
        where: { boardId_email: { boardId, email } },
        create: { boardId, email, ...data },
        update: data,
      });
    });
    res.status(201).json({ email, role, expiresAt, token });
  });

  router.get("/boards/:id/invitations", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const { role } = await membership(db, boardId, req.userId);
    if (role !== "OWNER") fail(403, "Solo el dueño ve las invitaciones.");
    res.set("Cache-Control", "no-store").json(
      await db.invitation.findMany({
        where: { boardId, expiresAt: { gt: new Date() } },
        orderBy: { expiresAt: "desc" },
        select: { id: true, email: true, role: true, expiresAt: true },
      }),
    );
  });

  router.delete("/boards/:id/invitations/:invitationId", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const id = uuid.parse(req.params.invitationId);
    await locked(db, boardId, req.userId, owner, async (tx) => {
      const { count } = await tx.invitation.deleteMany({
        where: { id, boardId },
      });
      if (!count) fail(404, "Esa invitación ya se usó o se anuló.");
    });
    res.status(204).end();
  });

  router.post("/invitations/accept", async (req, res) => {
    if (req.user?.isDemo)
      fail(
        403,
        "Cierra la demostración e ingresa con el correo que recibió la invitación.",
      );
    const { token } = z
      .object({ token: z.string().regex(/^[a-zA-Z0-9_-]{43}$/) })
      .parse(req.body);
    const hash = tokenHash(token);
    const boardId = await db.$transaction(async (tx) => {
      const invitation = await tx.invitation.findUnique({
        where: { tokenHash: hash },
      });
      if (!invitation || invitation.expiresAt < new Date())
        fail(
          404,
          "La invitación expiró, se anuló o ya se usó. Pide un enlace nuevo a quien te invitó.",
        );
      await tx.$queryRaw`SELECT id FROM "Board" WHERE id = ${invitation.boardId}::uuid FOR UPDATE`;
      const user = await tx.user.findUniqueOrThrow({
        where: { id: req.userId },
        select: { email: true },
      });
      if (user.email !== invitation.email)
        fail(
          403,
          "Esta invitación es para otro correo. Cierra sesión e ingresa con el correo que la recibió.",
        );
      const deleted = await tx.invitation.deleteMany({
        where: {
          id: invitation.id,
          tokenHash: hash,
          expiresAt: { gt: new Date() },
        },
      });
      if (!deleted.count)
        fail(
          404,
          "La invitación expiró, se anuló o ya se usó. Pide un enlace nuevo a quien te invitó.",
        );
      const { boardId, role } = invitation;
      await tx.membership.upsert({
        where: { boardId_userId: { boardId, userId: req.userId } },
        create: { boardId, userId: req.userId, role },
        update: {},
      });
      return boardId;
    });
    res.json({ boardId });
  });

  router.patch("/boards/:id/members/:userId", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const userId = uuid.parse(req.params.userId);
    const { role } = z
      .object({ role: z.enum(["EDITOR", "VIEWER"]) })
      .parse(req.body);
    await locked(db, boardId, req.userId, owner, async (tx) => {
      const member = await membership(tx, boardId, userId);
      if (member.role === "OWNER") fail(403, "El dueño conserva su rol.");
      await tx.membership.update({
        where: { boardId_userId: { boardId, userId } },
        data: { role },
      });
    });
    res.status(204).end();
  });

  router.delete("/boards/:id/members/:userId", async (req, res) => {
    const boardId = uuid.parse(req.params.id);
    const userId = uuid.parse(req.params.userId);
    // El dueño retira a cualquiera; los demás solo pueden salir por su cuenta.
    const roles = userId === req.userId ? null : owner;
    if (userId === req.userId && req.user?.expiresAt)
      fail(403, "En la demostración no puedes salir de los tableros.");
    await locked(db, boardId, req.userId, roles, async (tx) => {
      const member = await membership(tx, boardId, userId);
      if (member.role === "OWNER")
        fail(403, "El dueño conserva acceso al tablero.");
      await tx.card.updateMany({
        where: { column: { boardId }, assigneeId: userId },
        data: { assigneeId: null },
      });
      await tx.membership.delete({
        where: { boardId_userId: { boardId, userId } },
      });
    });
    res.status(204).end();
  });

  return router;
}
