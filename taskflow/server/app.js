import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { ZodError } from "zod";
import { adminRoutes } from "./admin.js";
import { authentication } from "./auth.js";
import { boardRoutes } from "./boards.js";
import { fail, HttpError, validationMessage } from "./http.js";
import { operationsRoutes } from "./operations.js";
import { dashboardRoutes } from "./dashboard.js";

function accountGuard(req, _res, next) {
  if (req.user.readOnly && req.method !== "GET")
    fail(
      403,
      "Esta cuenta compartida es de solo lectura. Entra como invitado o crea una cuenta para hacer cambios.",
      "READ_ONLY",
    );
  if (req.user.mustChangePassword && req.path !== "/account/password")
    fail(
      403,
      "Cambia tu contraseña temporal para continuar.",
      "PASSWORD_CHANGE",
    );
  next();
}

const dist = fileURLToPath(new URL("../dist", import.meta.url));

export function createApp(db, settings) {
  const app = express();
  app.disable("x-powered-by");
  if (settings.trustProxy) app.set("trust proxy", settings.trustProxy);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // dnd-kit posiciona la tarjeta arrastrada con estilos en línea.
          "style-src": ["'self'", "'unsafe-inline'"],
          "font-src": ["'self'"],
          "upgrade-insecure-requests": settings.production ? [] : null,
        },
      },
    }),
  );
  app.use(cors({ origin: settings.origin ?? false, credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: "32kb" }));
  app.use(cookieParser());
  app.use((req, res, next) => {
    const requestId = randomUUID();
    const started = Date.now();
    res.set("X-Request-Id", requestId);
    res.once("finish", () =>
      settings.log?.({
        requestId,
        method: req.method,
        status: res.statusCode,
        elapsedMs: Date.now() - started,
      }),
    );
    next();
  });
  // La portada (otro dominio) consulta esta ruta para despertar la app.
  app.get("/api/health", async (_req, res) => {
    // Pública y sin credenciales, para que la portada lea el código de estado
    // (también si falla). Ninguna otra ruta se abre a otros sitios.
    res.set({
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
    res.removeHeader("Access-Control-Allow-Credentials");
    await db.$queryRaw`SELECT 1`;
    res.json({ status: "ok" });
  });

  const auth = authentication(db, settings);
  const authLimit = rateLimit({
    windowMs: 60_000,
    limit: settings.authLimit ?? 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Demasiados intentos. Espera un minuto." },
  });
  app.use(["/api/auth/register", "/api/auth/login"], authLimit);
  app.use(
    "/api/auth/demo",
    rateLimit({
      windowMs: 3_600_000,
      limit: settings.demoLimit ?? 10,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        error:
          "Abriste muchas demostraciones seguidas. Espera una hora o crea una cuenta.",
      },
    }),
  );
  // Otro sitio no puede abrir, renovar ni cerrar sesiones en nombre de alguien.
  app.use("/api/auth", (req, _res, next) => {
    const site = req.get("sec-fetch-site");
    if (
      ["cross-site", "same-site"].includes(site) &&
      !(settings.origin && req.get("origin") === settings.origin)
    )
      fail(403, "Abre TaskFlow directamente para ingresar.");
    next();
  });
  // Comparar contraseñas ocupa mucho procesador.
  const passwordLimit = rateLimit({
    windowMs: 60_000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => req.userId,
    message: {
      error: "Demasiadas solicitudes de contraseña. Espera un minuto.",
    },
  });
  // En la demo cualquiera es administrador: sus claves temporales también cuentan.
  const checksPassword = ({ method, path, user }) =>
    (/^\/account(\/password)?\/?$/i.test(path) &&
      method !== "GET" &&
      method !== "PATCH") ||
    (user.isDemo && /^\/admin\/users\/[^/]+\/password\/?$/i.test(path));
  const writeLimit = rateLimit({
    windowMs: 60_000,
    limit: settings.writeLimit ?? 240,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => req.userId,
    skip: (req) => req.method === "GET",
    message: { error: "Hiciste muchos cambios seguidos. Espera un minuto." },
  });
  app.use("/api/auth", auth.routes);
  app.use(
    "/api",
    auth.requireUser,
    writeLimit,
    (req, res, next) =>
      checksPassword(req) ? passwordLimit(req, res, next) : next(),
    accountGuard,
    auth.account,
    adminRoutes(db),
    boardRoutes(db),
    dashboardRoutes(db),
    operationsRoutes(db),
  );
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "Ruta no encontrada." }),
  );

  if (existsSync(dist)) {
    // Los archivos de /assets llevan un hash en el nombre: pueden guardarse.
    app.use(
      "/assets",
      express.static(`${dist}/assets`, { immutable: true, maxAge: "1y" }),
    );
    app.use(express.static(dist, { index: false }));
    app.get("/", (_req, res) =>
      res
        .set("Cache-Control", "no-cache")
        .sendFile("index.html", { root: dist }),
    );
    // Una dirección desconocida vuelve al inicio en vez de un error en inglés.
    app.use((req, res, next) =>
      req.method === "GET" && req.accepts("html") && !/\.\w+$/.test(req.path)
        ? res.redirect(302, "/")
        : next(),
    );
  }

  app.use((error, _req, res, _next) => {
    if (error instanceof ZodError) {
      return res.status(400).json({
        error: validationMessage(error.issues),
        issues: error.issues.map(({ path, message }) => ({ path, message })),
      });
    }
    if (error instanceof HttpError)
      return res
        .status(error.status)
        .json({ error: error.message, code: error.code });
    if (error.code === "P2002")
      return res.status(409).json({ error: "Ese registro ya existe." });
    if (error.code === "P2025")
      return res
        .status(404)
        .json({ error: "Ese registro ya no existe. Actualiza la página." });
    if (error.status === 413)
      return res
        .status(413)
        .json({ error: "El texto es demasiado largo para guardarlo." });
    if (error.status >= 400 && error.status < 500)
      return res
        .status(error.status)
        .json({ error: "El cuerpo de la solicitud no es válido." });
    settings.log?.({ error: error.name, code: error.code });
    return res.status(500).json({
      error: "El servidor tuvo un problema. Tus datos no se modificaron.",
    });
  });

  return app;
}
