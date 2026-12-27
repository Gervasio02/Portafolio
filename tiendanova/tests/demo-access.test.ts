import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  signIn: vi.fn(),
  findUnique: vi.fn(),
  createTemporary: vi.fn(),
  deleteUser: vi.fn(),
  AuthError: class AuthError extends Error {
    type = "CredentialsSignin";
  },
}));
vi.mock("next-auth", () => ({
  AuthError: mocks.AuthError,
  CredentialsSignin: class extends mocks.AuthError {},
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/auth", () => ({
  auth: mocks.auth,
  signIn: mocks.signIn,
  signOut: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: { user: { findUnique: mocks.findUnique } } }));
vi.mock("@/lib/samples", async (original) => ({
  ...(await original<typeof import("../src/lib/samples")>()),
  createTemporary: mocks.createTemporary,
  deleteUser: mocks.deleteUser,
  purgeTemporary: vi.fn(),
}));
import { startDemo } from "../src/app/actions";
import { forget } from "../src/lib/limits";
import { currentUser, requirePanel, requireUser } from "../src/lib/session";

const account = (days: number, temporary = true) => ({
  id: "ana",
  role: "DEMO",
  temporary,
  createdAt: new Date(Date.now() - days * 86_400_000),
});
const asClient = () => {
  const form = new FormData();
  form.set("perfil", "cliente");
  return startDemo({}, form);
};

beforeEach(() => {
  vi.resetAllMocks();
  forget("demo:sin-proxy");
  forget("demo-dia:sin-proxy");
});

describe("sesión de una cuenta temporal", () => {
  beforeEach(() => mocks.auth.mockResolvedValue({ user: { id: "ana" } }));
  it("sirve durante dos días", async () => {
    mocks.findUnique.mockResolvedValue(account(1.9));
    expect((await currentUser())?.id).toBe("ana");
  });
  it("vencida deja de servir aunque nadie la haya borrado", async () => {
    mocks.findUnique.mockResolvedValue(account(2.1));
    expect(await currentUser()).toBeNull();
    await expect(requireUser()).rejects.toThrow("NEXT_REDIRECT");
    await expect(requirePanel()).rejects.toThrow("NEXT_REDIRECT");
  });
  it("una cuenta normal no vence", async () => {
    mocks.findUnique.mockResolvedValue(account(400, false));
    expect((await currentUser())?.id).toBe("ana");
  });
});

describe("ingreso a la demostración", () => {
  it("explica que no quedan cupos y no inicia sesión", async () => {
    mocks.createTemporary.mockResolvedValue(null);
    expect((await asClient()).error).toContain("están ocupadas");
    expect(mocks.signIn).not.toHaveBeenCalled();
  });
  it("con la conexión bloqueada avisa y libera el cupo", async () => {
    mocks.createTemporary.mockResolvedValue({ id: "nueva" });
    mocks.signIn.mockRejectedValue(new mocks.AuthError());
    expect((await asClient()).error).toContain("intentos fallidos");
    expect(mocks.deleteUser).toHaveBeenCalledWith(expect.anything(), "nueva");
  });
  it("una conexión no puede abrir más de 15 por hora", async () => {
    mocks.createTemporary.mockResolvedValue({ id: "nueva" });
    for (let i = 0; i < 15; i++)
      expect((await asClient()).error).toBeUndefined();
    expect((await asClient()).error).toContain("muchas demostraciones");
    expect(mocks.createTemporary).toHaveBeenCalledTimes(15);
  });
  it("ni más de 30 al día", async () => {
    mocks.createTemporary.mockResolvedValue({ id: "nueva" });
    for (let i = 0; i < 30; i++) {
      forget("demo:sin-proxy");
      expect((await asClient()).error).toBeUndefined();
    }
    forget("demo:sin-proxy");
    expect((await asClient()).error).toContain("muchas demostraciones");
  });
});
