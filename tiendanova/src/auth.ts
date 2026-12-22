import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { db } from "@/lib/db";
import { clientIp, countAttempt, forget, limited } from "@/lib/limits";
import { signInSchema } from "@/lib/validation";

const failHash = "$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW";
const window = 15 * 60_000;

export class TooManyAttempts extends CredentialsSignin {
  code = "intentos";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  pages: { signIn: "/entrar" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  providers: [
    Credentials({
      credentials: { email: {}, password: { type: "password" } },
      async authorize(raw, request) {
        const parsed = signInSchema.safeParse(raw);
        if (!parsed.success) return null;
        // El límite vive aquí, y no en el formulario, porque /api/auth también
        // acepta credenciales.
        const ip = clientIp(request.headers);
        const account = `login:${ip}:${parsed.data.email}`;
        const origin = `login:${ip}`;
        if (limited(account, 8) || limited(origin, 40))
          throw new TooManyAttempts();
        const user = await db.user.findUnique({
          where: { email: parsed.data.email },
        });
        const correct = await compare(
          parsed.data.password,
          user?.passwordHash ?? failHash,
        );
        if (!user || !correct || user.sample) {
          countAttempt(account, window);
          countAttempt(origin, window);
          return null;
        }
        forget(account);
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
  ],
  callbacks: {
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
});
