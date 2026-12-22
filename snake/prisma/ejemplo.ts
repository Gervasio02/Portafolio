// Datos ficticios para desarrollo: `npm run db:ejemplo`.
// Se puede ejecutar varias veces y se niega a correr en producción.
import bcrypt from "bcryptjs";
import { CURRENT_RULES, type Mode } from "../src/engine";
import { dailyChallenge } from "../src/progress";
import { prisma } from "../server/db";
import { playBot } from "../server/bot";
import { verifyReplay } from "../server/verify";

if (process.env.NODE_ENV === "production") {
  console.error("Los datos de ejemplo son solo para desarrollo.");
  process.exit(1);
}

const players = [
  "Quila_Norte",
  "MaquiVeloz",
  "Boldo77",
  "tenca_gris",
  "Chilla",
  "Huillin",
  "PeumoSur",
  "degu_andino",
  "Litre_9",
  "Ruta_Exacta",
];
const modes: Mode[] = ["classic", "wrap", "timed"];
const passwordHash = await bcrypt.hash("serpiente2026", 10);
const challenge = dailyChallenge();
let created = 0;

for (const [index, name] of players.entries()) {
  const user = await prisma.user.upsert({
    where: { name },
    update: {},
    create: { name, passwordHash },
  });
  const bot = name === "Ruta_Exacta";
  const plans = [
    ...modes.map((mode, i) => ({
      key: mode as string,
      mode,
      seed: 7919 * (index + 1) + i,
      daily: null as string | null,
    })),
    ...(index % 2
      ? [
          {
            key: `diario-${challenge.date}`,
            mode: challenge.mode,
            seed: challenge.seed,
            daily: challenge.date,
          },
        ]
      : []),
  ];
  for (const { key, mode, seed, daily } of plans) {
    const ticketId = `ejemplo-${name}-${key}`;
    if (await prisma.game.findUnique({ where: { ticketId } })) continue;
    const { duration: _duration, ...game } = playBot(
      mode,
      seed,
      bot ? 420 : 40 + ((index * 53) % 260),
      bot ? 0 : 0.12 + index / 60,
    );
    const check = verifyReplay(game);
    if (!check.valid) {
      console.warn(`Se omitió una partida de ${name}: ${check.reason}`);
      continue;
    }
    await prisma.game.create({
      data: {
        ...game,
        seed: BigInt(seed),
        userId: user.id,
        rules: CURRENT_RULES,
        ticketId,
        daily,
        flags: check.flags,
        createdAt: new Date(Date.now() - (index * 5 + 1) * 3_600_000),
      },
    });
    created++;
  }
}
console.log(
  `Listo: ${players.length} jugadores y ${created} partidas nuevas. Entra con ${players[0]} / serpiente2026.`,
);
await prisma.$disconnect();
