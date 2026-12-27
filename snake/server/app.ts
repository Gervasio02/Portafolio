import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z, ZodError } from "zod";
import { CURRENT_RULES } from "../src/engine";
import { chileanDate, dailyChallenge } from "../src/progress";
import { admin, WITHHELD } from "./admin";
import { prisma } from "./db";
import { asyncRoute, byIpAndName, HttpError, limit } from "./http";
import { nameProblem } from "./names";
import { checkPassword, hashPassword } from "./password";
import {
  canSeeRemoved,
  clearSessionCookie,
  closeSession,
  hasSessionCookie,
  isSealed,
  openDemo,
  openSession,
  readTicket,
  requireUser,
  rotateSession,
  signTicket,
  unsealId,
} from "./session";
import { verifyReplay } from "./verify";

const app = express();
const production = process.env.NODE_ENV === "production";
app.disable("x-powered-by");
if (production) app.set("trust proxy", 1);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        styleSrc: ["'self'"],
        fontSrc: ["'self'", "data:"],
        // Todo es del mismo origen; así la imagen también se prueba sin HTTPS.
        upgradeInsecureRequests: null,
      },
    },
  }),
);
// La portada (otro dominio) consulta esta ruta para despertar la app y saber si
// responde bien: cualquier origen puede leerla, sin credenciales. Va antes de
// `cors` para que el resto de la API siga limitado a WEB_ORIGIN.
app.get("/api/health", (_req, res) => {
  res.set({
    "Access-Control-Allow-Origin": "*",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Cache-Control": "no-store",
  });
  res.json({ ok: true });
});
app.use(
  cors({
    origin: process.env.WEB_ORIGIN || "http://localhost:5173",
    credentials: true,
  }),
);
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
// Una partida larga lleva miles de giros; el resto de los envíos son mínimos.
app.use("/api/games", express.json({ limit: "600kb" }));
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

// ---------------------------------------------------------------- Cuentas

const credentials = z
  .object({
    name: z
      .string("Escribe un nombre.")
      .trim()
      .min(3, "El nombre necesita al menos 3 caracteres.")
      .max(24, "El nombre admite hasta 24 caracteres.")
      .regex(
        /^[a-zA-Z0-9_]+$/,
        "El nombre solo admite letras sin tilde, números y guion bajo.",
      ),
    password: z
      .string("Escribe una contraseña.")
      .min(8, "La contraseña necesita al menos 8 caracteres.")
      // bcrypt ignora lo que pasa de 72 bytes: mejor avisar que cortar.
      .refine(
        (value) => Buffer.byteLength(value) <= 72,
        "La contraseña es demasiado larga (hasta 72 caracteres).",
      ),
  })
  .strict();

const findByName = async (name: string) => {
  const exact = await prisma.user.findUnique({ where: { name } });
  if (exact) return exact;
  // Los teclados del teléfono suelen poner mayúscula inicial.
  const similar = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "User" WHERE lower("name") = lower(${name}) LIMIT 2`;
  return similar.length === 1
    ? prisma.user.findUnique({ where: { id: similar[0].id } })
    : null;
};

const takenName = () =>
  new HttpError(409, "Ese nombre ya está en uso. Prueba con otro.");

app.post(
  "/api/auth/register",
  // Corregir un nombre o una clave no debe gastar el cupo de cuentas nuevas.
  limit(15, 60, "Demasiados intentos de registro. Espera unos minutos."),
  limit(
    60,
    15,
    "Se crearon muchas cuentas desde tu conexión. Vuelve a intentarlo en una hora.",
    { skipFailedRequests: true },
  ),
  asyncRoute(async (req, res) => {
    const data = credentials.parse(req.body);
    const problem = nameProblem(data.name);
    if (problem) throw new HttpError(400, problem);
    const similar = await prisma.$queryRaw<unknown[]>`
      SELECT 1 FROM "User" WHERE lower("name") = lower(${data.name}) LIMIT 1`;
    if (similar.length || (await isSanctioned(data.name))) throw takenName();
    const passwordHash = await hashPassword(data.password);
    const user = await prisma.user
      .create({ data: { name: data.name, passwordHash } })
      .catch((error: unknown) => {
        // Dos registros simultáneos con el mismo nombre.
        if (isUniqueError(error)) throw takenName();
        throw error;
      });
    res.status(201).json(await openSession(user, res));
  }),
);

/** Impide recuperar un nombre sancionado borrando la cuenta y creando otra. */
const isSanctioned = async (name: string) => {
  const log = await prisma.$queryRaw<{ action: string }[]>`
    SELECT "action" FROM "ModerationLog"
    WHERE "targetType" = 'player' AND lower("targetName") = lower(${name})
    ORDER BY "createdAt" DESC`;
  const last = (...actions: string[]) =>
    log.find((row) => actions.includes(row.action))?.action;
  return (
    last("player.hide_name", "player.restore_name") === "player.hide_name" ||
    last("player.block", "player.unblock") === "player.block"
  );
};

const loginMessage =
  "Demasiados intentos fallidos. Espera 15 minutos antes de volver a probar.";
app.post(
  "/api/auth/login",
  // También cuenta los ingresos correctos: comparar claves cuesta CPU.
  limit(15, 60, "Demasiados ingresos seguidos. Espera unos minutos."),
  limit(15, 40, loginMessage, { skipSuccessfulRequests: true }),
  limit(15, 8, loginMessage, {
    skipSuccessfulRequests: true,
    keyGenerator: byIpAndName,
  }),
  asyncRoute(async (req, res) => {
    const data = z
      .object({ name: z.string().trim().max(100), password: z.string().max(200) })
      .parse(req.body);
    const user = await findByName(data.name);
    const ok = await checkPassword(data.password, user?.passwordHash);
    if (!user || !ok)
      throw new HttpError(401, "El nombre o la contraseña no coinciden.");
    res.json(await openSession(user, res));
  }),
);

app.post(
  "/api/auth/refresh",
  limit(15, 120, "Demasiadas renovaciones de sesión. Espera unos minutos."),
  asyncRoute(async (req, res) => {
    // Quien nunca inició sesión no tiene nada que renovar: no es un error.
    if (!hasSessionCookie(req)) {
      res.status(204).end();
      return;
    }
    try {
      res.json(await rotateSession(req, res));
    } catch (error) {
      if (error instanceof HttpError) clearSessionCookie(res);
      throw error;
    }
  }),
);

app.post(
  "/api/auth/logout",
  asyncRoute(async (req, res) => {
    await closeSession(req, res);
    res.status(204).end();
  }),
);

app.post(
  "/api/auth/demo",
  limit(15, 30, "Abriste la demostración muchas veces. Espera unos minutos."),
  (_req, res) => {
    res.json(openDemo());
  },
);

// ---------------------------------------------------------------- Partidas

const mode = z.enum(["classic", "wrap", "timed"]);

app.post(
  "/api/games/ticket",
  limit(1, 40, "Empezaste muchas partidas seguidas. Espera un minuto."),
  (req, res) => {
    const body = z
      .object({ mode, daily: z.boolean().default(false) })
      .strict()
      .parse(req.body);
    const challenge = body.daily ? dailyChallenge() : null;
    const ticket = {
      mode: challenge?.mode ?? body.mode,
      seed: challenge?.seed ?? randomInt(1, 2 ** 32),
      daily: challenge?.date ?? null,
    };
    res.status(201).json({ ...ticket, ticket: signTicket(ticket) });
  },
);

const result = z
  .object({
    ticket: z.string().max(1000),
    ticks: z.number().int().min(1).max(30_000),
    score: z.number().int().min(0).max(12_000),
    moves: z
      .array(
        z
          .object({
            tick: z.number().int().min(0),
            direction: z.enum(["up", "down", "left", "right"]),
          })
          .strict(),
      )
      .max(15_000),
  })
  .strict();

// Margen por diferencias de redondeo entre el reloj del navegador y el nuestro.
const CLOCK_MARGIN = 1500;
const DAILY_GAMES = 200;

app.post(
  "/api/games",
  limit(1, 20, "Enviaste muchas partidas seguidas. Espera un minuto."),
  asyncRoute(async (req, res) => {
    const user = await requireUser(req);
    if (user.blockedAt)
      throw new HttpError(
        403,
        "Moderación dejó tu cuenta fuera del ranking: esta partida no se guardó.",
      );
    const body = result.parse(req.body);
    const ticket = readTicket(body.ticket);

    // Reenviar la misma partida (por ejemplo, si se cortó la red) no la duplica.
    const saved = async () => {
      const previous = await prisma.game.findUnique({
        where: { ticketId: ticket.id },
        select: { id: true, score: true, userId: true },
      });
      if (!previous) return false;
      if (previous.userId !== user.id)
        throw new HttpError(409, "Esa partida ya se guardó en otra cuenta.");
      res.json({ id: previous.id, score: previous.score });
      return true;
    };
    if (await saved()) return;

    if (body.score === 0)
      throw new HttpError(422, "Las partidas sin puntos no se guardan.");
    // Dar vueltas en círculo produce partidas válidas, pero enormes.
    if (body.moves.length > 1000 + body.score * 3)
      throw new HttpError(422, "La partida tiene demasiados giros.");
    const today = await prisma.game.count({
      where: {
        userId: user.id,
        createdAt: { gt: new Date(Date.now() - 24 * 3_600_000) },
      },
    });
    if (today >= DAILY_GAMES)
      throw new HttpError(
        429,
        `Ya guardaste ${DAILY_GAMES} partidas en 24 horas. Puedes seguir jugando y guardar mañana.`,
      );

    const check = verifyReplay({ ...body, ...ticket });
    if (!check.valid) throw new HttpError(422, check.reason);
    if (Date.now() - ticket.issuedAt < check.duration - CLOCK_MARGIN)
      throw new HttpError(
        422,
        "La partida llegó antes de lo que se demora en jugarla.",
      );
    try {
      const game = await prisma.game.create({
        data: {
          userId: user.id,
          mode: ticket.mode,
          score: body.score,
          seed: BigInt(ticket.seed),
          ticks: body.ticks,
          moves: body.moves,
          rules: CURRENT_RULES,
          ticketId: ticket.id,
          daily: ticket.daily,
          flags: check.flags,
        },
        select: { id: true, score: true },
      });
      res.status(201).json(game);
    } catch (error) {
      if (isUniqueError(error) && (await saved())) return;
      throw error;
    }
  }),
);

app.get(
  "/api/games/:id/replay",
  limit(1, 60, "Abriste muchas repeticiones seguidas. Espera un minuto."),
  asyncRoute(async (req, res) => {
    const asked = z.string().min(1).max(200).parse(req.params.id);
    const missing = new HttpError(404, "Esa partida ya no está disponible.");
    const sealed = isSealed(asked);
    const id = sealed ? unsealId(req, asked) : asked;
    if (!id) throw missing;
    const game = await prisma.game.findUnique({
      where: { id },
      select: {
        mode: true,
        seed: true,
        ticks: true,
        moves: true,
        score: true,
        rules: true,
        userId: true,
        hiddenAt: true,
        user: { select: { name: true, alias: true, blockedAt: true } },
      },
    });
    if (!game) throw missing;
    const { user, userId, hiddenAt, ...replay } = game;
    const removed = hiddenAt !== null || user.blockedAt !== null;
    // Con el id del ranking, la demostración recibe lo mismo que cualquiera: una
    // respuesta distinta delataría qué partidas están marcadas.
    if (sealed ? !removed : removed && !(await canSeeRemoved(req, userId)))
      throw missing;
    res.json({
      ...replay,
      seed: Number(game.seed),
      player: sealed ? WITHHELD : (user.alias ?? user.name),
    });
  }),
);

// ---------------------------------------------------------------- Ranking

type RankingRow = {
  id: string;
  score: number;
  createdAt: Date;
  name: string;
};

/** Mejor partida visible de cada persona, de mayor a menor. */
const bestGames = (board: string) => {
  const filter =
    board === "daily"
      ? Prisma.sql`g."daily" = ${chileanDate()}`
      : Prisma.sql`g."mode" = ${board}`;
  return Prisma.sql`
    SELECT DISTINCT ON (g."userId")
      g."id", g."score", g."createdAt", g."userId",
      COALESCE(u."alias", u."name") AS "name"
    FROM "Game" g JOIN "User" u ON u."id" = g."userId"
    WHERE ${filter} AND g."hiddenAt" IS NULL AND u."blockedAt" IS NULL
    ORDER BY g."userId", g."score" DESC, g."createdAt" ASC`;
};
const board = z.enum(["classic", "wrap", "timed", "daily"]);

app.get(
  "/api/ranking",
  limit(1, 120, "Consultaste el ranking muchas veces. Espera un minuto."),
  asyncRoute(async (req, res) => {
    const selected = board.parse(req.query.mode);
    const rows = await prisma.$queryRaw<RankingRow[]>`
      SELECT "id", "score", "createdAt", "name"
      FROM (${bestGames(selected)}) best
      ORDER BY "score" DESC, "createdAt" ASC LIMIT 10`;
    res.json(
      rows.map(({ name, ...row }) => ({ ...row, user: { name } })),
    );
  }),
);

app.get(
  "/api/ranking/me",
  asyncRoute(async (req, res) => {
    const user = await requireUser(req);
    const selected = board.parse(req.query.mode);
    const [mine] = await prisma.$queryRaw<
      { id: string; score: number; position: bigint }[]
    >`
      SELECT "id", "score", "position" FROM (
        SELECT best.*, row_number() OVER (ORDER BY "score" DESC, "createdAt" ASC) AS "position"
        FROM (${bestGames(selected)}) best
      ) ranked WHERE "userId" = ${user.id}`;
    res.json(mine ? { ...mine, position: Number(mine.position) } : null);
  }),
);

// ---------------------------------------------------------------- Perfil

app.get(
  "/api/profile",
  asyncRoute(async (req, res) => {
    const user = await requireUser(req);
    const where = { userId: user.id };
    const [games, stats, modes] = await Promise.all([
      prisma.game.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          mode: true,
          score: true,
          daily: true,
          hiddenAt: true,
          createdAt: true,
        },
      }),
      prisma.game.aggregate({
        where,
        _max: { score: true },
        _avg: { score: true },
        _count: true,
      }),
      prisma.game.groupBy({
        by: ["mode"],
        where,
        _max: { score: true },
        _count: true,
      }),
    ]);
    res.json({
      publicName: user.alias ?? user.name,
      blocked: user.blockedAt !== null,
      games: games.map(({ hiddenAt, ...game }) => ({
        ...game,
        hidden: hiddenAt !== null,
      })),
      stats: {
        best: stats._max.score ?? 0,
        average: stats._avg.score ?? 0,
        played: stats._count,
      },
      modes: modes.map((row) => ({
        mode: row.mode,
        best: row._max.score ?? 0,
        played: row._count,
      })),
    });
  }),
);

app.delete(
  "/api/profile",
  limit(15, 8, loginMessage, { skipSuccessfulRequests: true }),
  asyncRoute(async (req, res) => {
    const user = await requireUser(req);
    if (user.role === "admin")
      throw new HttpError(403, "La cuenta de administración no se borra aquí.");
    const { password } = z
      .object({ password: z.string().max(200) })
      .parse(req.body);
    if (!(await checkPassword(password, user.passwordHash)))
      throw new HttpError(403, "La contraseña no coincide.");
    await prisma.user.delete({ where: { id: user.id } });
    clearSessionCookie(res);
    res.status(204).end();
  }),
);

app.use("/api/admin", admin);
app.use("/api", () => {
  throw new HttpError(404, "Esa ruta no existe.");
});

if (production)
  app.use(
    express.static("dist", {
      setHeaders: (res, path) => {
        // Los archivos de assets/ llevan su huella en el nombre; el resto debe
        // revisarse siempre para no mezclar versiones después de publicar.
        res.set(
          "Cache-Control",
          /[\\/]assets[\\/]/.test(path)
            ? "public, max-age=31536000, immutable"
            : "no-cache",
        );
      },
    }),
  );

const isUniqueError = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === "P2002";

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      const known = ["name", "password"].includes(String(issue?.path[0]));
      res.status(400).json({
        error: known ? issue.message : "Los datos enviados no son válidos.",
        ...(known ? { field: issue.path[0] } : {}),
      });
      return;
    }
    // Errores al leer el cuerpo: JSON mal escrito (400) o muy grande (413).
    const status = (error as { status?: number })?.status;
    if (status && status >= 400 && status < 500) {
      res.status(status).json({
        error:
          status === 413
            ? "El envío es demasiado grande."
            : "No se pudo leer el envío.",
      });
      return;
    }
    console.error(error);
    res.status(500).json({
      error: "El servidor tuvo un problema. Intenta de nuevo en un momento.",
    });
  },
);

export default app;
