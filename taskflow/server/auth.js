import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import {
  adminLock,
  email,
  hashPassword,
  isActive,
  lockUser,
  matchesPassword,
  otherAdmins,
  password,
  personName,
  reservedEmail,
  sessionUser,
} from "./accounts.js";
import { changeDemoRole, createSandbox } from "./demo.js";
import { fail, HttpError } from "./http.js";

const cookie = "taskflow_refresh";
const refreshAge = 14 * 24 * 60 * 60 * 1000;
const credentials = z.object({
  email,
  password: z.string().min(1, "Escribe tu contraseña.").max(200),
});
const registration = z.object({ name: personName, email, password });
const demoRole = z.object({
  role: z.enum(["USER", "ADMIN"]).default("USER"),
});
const expired = "Tu sesión expiró. Vuelve a ingresar.";
const blocked =
  "Tu cuenta está bloqueada. Pide ayuda a quien administra TaskFlow.";

export function tokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function authentication(db, settings) {
  const routes = Router();
  const { accessSecret, refreshSecret, production } = settings;
  const cookieOptions = {
    httpOnly: true,
    secure: production,
    sameSite: "lax",
    path: "/api/auth",
  };
  const audience = "taskflow";
  const access = (id) =>
    jwt.sign({ purpose: "access" }, accessSecret, {
      subject: id,
      audience,
      expiresIn: "15m",
      algorithm: "HS256",
    });

  function read(token, secret, purpose) {
    try {
      const payload = jwt.verify(token, secret, {
        audience,
        algorithms: ["HS256"],
      });
      if (payload.purpose === purpose && typeof payload.sub === "string")
        return payload;
    } catch {
      // Expired or invalid tokens use the same response.
    }
    fail(401, expired);
  }

  async function session(tx, userId) {
    const id = randomUUID();
    const token = jwt.sign({ purpose: "refresh" }, refreshSecret, {
      subject: userId,
      jwtid: id,
      audience,
      expiresIn: "14d",
      algorithm: "HS256",
    });
    await tx.session.create({
      data: {
        id,
        userId,
        tokenHash: tokenHash(token),
        expiresAt: new Date(Date.now() + refreshAge),
      },
    });
    return token;
  }

  function issue(res, user, refresh, status = 200) {
    res.cookie(cookie, refresh, { ...cookieOptions, maxAge: refreshAge });
    return res
      .status(status)
      .set("Cache-Control", "no-store")
      .json({ user: sessionUser(user), accessToken: access(user.id) });
  }

  routes.post("/register", async (req, res) => {
    const { name, email, password } = registration.parse(req.body);
    if (reservedEmail(email))
      fail(400, "Correo: ese dominio es de la demostración. Usa el tuyo.");
    const passwordHash = await hashPassword(password);
    const { user, refresh } = await db
      .$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { name, email, passwordHash, lastLoginAt: new Date() },
        });
        return { user, refresh: await session(tx, user.id) };
      })
      .catch((error) => {
        if (error.code === "P2002")
          fail(409, "Ya existe una cuenta con ese correo. Inicia sesión.");
        throw error;
      });
    issue(res, user, refresh, 201);
  });

  routes.post("/login", async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const record = await db.user.findUnique({ where: { email } });
    const matches = await matchesPassword(password, record?.passwordHash);
    if (!record || !matches) fail(401, "Correo o contraseña incorrectos.");
    if (!isActive(record)) fail(403, blocked);
    // Aprovecha el ingreso para descartar sesiones que ya vencieron.
    await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    const { user, refresh } = await db.$transaction(async (tx) => {
      // La clave o el bloqueo pudieron cambiar mientras se comparaba.
      const current = await lockUser(tx, record.id);
      if (current?.passwordHash !== record.passwordHash)
        fail(401, "Correo o contraseña incorrectos.");
      if (!isActive(current)) fail(403, blocked);
      const user = await tx.user.update({
        where: { id: current.id },
        data: { lastLoginAt: new Date() },
      });
      return { user, refresh: await session(tx, user.id) };
    });
    issue(res, user, refresh);
  });

  // Espacio privado y temporal con datos ficticios para probar sin registro.
  routes.post("/demo", async (req, res) => {
    const { role } = demoRole.parse(req.body ?? {});
    const user = await createSandbox(db, { admin: role === "ADMIN" });
    issue(res, user, await session(db, user.id), 201);
  });

  routes.post("/refresh", async (req, res) => {
    const token = req.cookies[cookie];
    const payload = read(token, refreshSecret, "refresh");
    const { user, refresh } = await db.$transaction(async (tx) => {
      const user = await lockUser(tx, payload.sub);
      const result = await tx.session.deleteMany({
        where: {
          id: payload.jti,
          userId: payload.sub,
          tokenHash: tokenHash(token),
          expiresAt: { gt: new Date() },
        },
      });
      if (!result.count) fail(401, expired);
      if (!isActive(user)) fail(401, expired);
      return { user, refresh: await session(tx, user.id) };
    });
    issue(res, user, refresh);
  });

  routes.post("/logout", async (req, res) => {
    const token = req.cookies[cookie];
    if (token) {
      try {
        const payload = read(token, refreshSecret, "refresh");
        await db.session.deleteMany({
          where: {
            id: payload.jti,
            userId: payload.sub,
            tokenHash: tokenHash(token),
          },
        });
      } catch (error) {
        if (!(error instanceof HttpError && error.status === 401)) throw error;
      }
    }
    res.clearCookie(cookie, cookieOptions).status(204).end();
  });

  // Se consulta la cuenta en cada solicitud: un bloqueo o un cambio de rol
  // rige de inmediato y no cuando vence el token.
  async function requireUser(req, _res, next) {
    const token = req.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    const payload = read(token, accessSecret, "access");
    const user = await db.user.findUnique({ where: { id: payload.sub } });
    if (
      !isActive(user) ||
      (user.passwordChangedAt &&
        payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000))
    )
      fail(401, expired);
    req.user = user;
    req.userId = user.id;
    next();
  }

  const account = Router();
  account.patch("/account", async (req, res) => {
    const { name } = z.object({ name: personName }).parse(req.body);
    const user = await db.user.update({
      where: { id: req.userId },
      data: { name },
    });
    res.json(sessionUser(user));
  });

  account.post("/account/demo-role", async (req, res) => {
    const { role } = demoRole.parse(req.body ?? {});
    res.json(sessionUser(await changeDemoRole(db, req.user, role === "ADMIN")));
  });

  account.post("/account/password", async (req, res) => {
    // Salvo la temporal que generó la administración de la misma copia.
    if (req.user.isDemo && !req.user.mustChangePassword)
      fail(403, "Las cuentas de demostración no tienen contraseña propia.");
    const { currentPassword, newPassword } = z
      .object({ currentPassword: z.string().max(200), newPassword: password })
      .parse(req.body);
    if (!(await matchesPassword(currentPassword, req.user.passwordHash)))
      fail(400, "La contraseña actual no coincide.");
    if (currentPassword === newPassword)
      fail(400, "La contraseña nueva debe ser distinta de la actual.");
    const passwordHash = await hashPassword(newPassword);
    const { user, refresh } = await db.$transaction(async (tx) => {
      const current = await lockUser(tx, req.userId);
      if (current?.passwordHash !== req.user.passwordHash) fail(401, expired);
      await tx.session.deleteMany({ where: { userId: req.userId } });
      const user = await tx.user.update({
        where: { id: req.userId },
        data: {
          passwordHash,
          mustChangePassword: false,
          passwordChangedAt: new Date(),
        },
      });
      return { user, refresh: await session(tx, user.id) };
    });
    issue(res, user, refresh);
  });

  account.delete("/account", async (req, res) => {
    if (req.user.isDemo)
      fail(403, "El espacio de demostración se borra solo al vencer.");
    const { password } = z
      .object({ password: z.string().max(200) })
      .parse(req.body);
    if (!(await matchesPassword(password, req.user.passwordHash)))
      fail(400, "La contraseña no coincide.");
    await db.$transaction(async (tx) => {
      await adminLock(tx);
      const user = await lockUser(tx, req.userId);
      if (!user) fail(401, expired);
      // Con las filas bloqueadas nadie puede traspasar ni compartir un tablero
      // entre la comprobación y el borrado.
      const owned = await tx.$queryRaw`
        SELECT board.id, board.title,
               (SELECT COUNT(*)::int FROM "Membership" AS m WHERE m."boardId" = board.id) AS people
        FROM "Board" AS board
        JOIN "Membership" AS member ON member."boardId" = board.id
        WHERE member."userId" = ${user.id}::uuid AND member.role = 'OWNER'
        FOR UPDATE OF board`;
      const shared = owned.find(({ people }) => people > 1);
      if (shared)
        fail(
          409,
          `Otras personas usan tu tablero «${shared.title}». Elimínalo o quita a sus miembros antes de borrar la cuenta.`,
        );
      if (user.accountRole === "ADMIN") {
        if (!(await otherAdmins(tx, user.id)))
          fail(
            409,
            "Eres la única cuenta administradora. Nombra a otra antes.",
          );
        await tx.adminEvent.create({
          data: {
            actorName: user.name,
            action: "USER_DELETED",
            detail: `Eliminó su propia cuenta (${user.email}).`,
          },
        });
      }
      await tx.board.deleteMany({
        where: {
          id: { in: owned.map(({ id }) => id) },
          memberships: { every: { userId: user.id } },
        },
      });
      await tx.user.delete({ where: { id: user.id } });
    });
    res.clearCookie(cookie, cookieOptions).status(204).end();
  });

  return { routes, account, requireUser };
}
