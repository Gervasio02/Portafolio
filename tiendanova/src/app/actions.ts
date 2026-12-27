"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { AuthError, CredentialsSignin } from "next-auth";
import { compare, hash } from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { signIn, signOut } from "@/auth";
import { db } from "@/lib/db";
import { visibleTo } from "@/lib/access";
import { allow, clientIp } from "@/lib/limits";
import { currentUser, requireUser } from "@/lib/session";
import {
  demoRoleOf,
  isDemoEmail,
  isDemoRole,
  type DemoRole,
} from "@/lib/demo-profiles";
import { problems, returnPath, type FormState } from "@/lib/form-state";
import {
  CommerceError,
  cancelOrder,
  isPrismaError,
  placeOrder,
  requestReturn as requestOrderReturn,
} from "@/lib/commerce";
import {
  createPractice,
  createTemporary,
  deleteUser,
  ensureSamples,
  purgeTemporary,
} from "@/lib/samples";
import {
  addressSchema,
  linesSchema,
  lineSchema,
  registerSchema,
  returnRequestSchema,
  signInSchema,
} from "@/lib/validation";

const object = (form: FormData) => Object.fromEntries(form);
const hour = 3_600_000;

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse(object(form));
  if (!parsed.success) return problems(parsed.error);
  const profile = demoRoleOf(parsed.data.email, parsed.data.password);
  if (profile) return enterDemo(profile, returnPath(form.get("returnTo")));
  try {
    await signIn("credentials", {
      ...parsed.data,
      redirectTo: returnPath(form.get("returnTo")),
    });
  } catch (error) {
    if (error instanceof CredentialsSignin && error.code === "intentos")
      return {
        error:
          "Demasiados intentos fallidos. Espera 15 minutos antes de probar otra vez.",
      };
    if (error instanceof AuthError && error.type === "CredentialsSignin")
      return { error: "El correo o la contraseña no coinciden." };
    throw error;
  }
  return {};
}

export async function logout() {
  await signOut({ redirectTo: "/" });
}

export async function register(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const registration = registerSchema.safeParse(object(form));
  if (!registration.success) return problems(registration.error);
  if (!allow(`registro:${clientIp(await headers())}`, 20, hour))
    return {
      error:
        "Se crearon muchas cuentas desde tu conexión. Inténtalo en una hora.",
    };
  const { name, email, password } = registration.data;
  if (isDemoEmail(email))
    return {
      error: "Hay un campo por corregir.",
      fields: { email: "Ese correo es de la demostración. Usa otro." },
    };
  try {
    await db.user.create({
      data: { name, email, passwordHash: await hash(password, 12) },
    });
  } catch (error) {
    if (isPrismaError(error, "P2002"))
      return {
        error: "Hay un campo por corregir.",
        fields: { email: "Este correo ya tiene una cuenta. Entra con ella." },
      };
    throw error;
  }
  await signIn("credentials", {
    email,
    password,
    redirectTo: returnPath(form.get("returnTo")),
  });
  return {};
}

/**
 * Entra a la demostración como dueño o como cliente. Quien ya tiene cuenta la
 * conserva y solo se le agrega el panel; un visitante anónimo recibe una cuenta
 * temporal. El rol DEMO solo permite modificar lo propio.
 */
export async function startDemo(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const role = form.get("perfil");
  return enterDemo(
    isDemoRole(role) ? role : "dueno",
    returnPath(form.get("returnTo")),
  );
}

async function enterDemo(role: DemoRole, shopPath: string): Promise<FormState> {
  const user = await currentUser();
  // «volver=panel» no sirve para un cliente: lo dejaría en una página sin acceso.
  if (role === "cliente" && shopPath === "/admin") shopPath = "/";
  const path = role === "dueno" ? "/admin" : shopPath;
  if (user && role === "cliente") redirect(shopPath);
  if (user?.role === "ADMIN" || user?.role === "DEMO") redirect("/admin");
  const ip = clientIp(await headers());
  // El tope diario impide que una sola conexión ocupe los cupos de todos.
  if (!allow(`demo:${ip}`, 15, hour) || !allow(`demo-dia:${ip}`, 30, 24 * hour))
    return {
      error:
        "Se abrieron muchas demostraciones desde tu conexión. Inténtalo más tarde.",
    };
  if (user) {
    await openPanel(user.id);
    redirect("/admin");
  }
  await purgeTemporary(db);
  const password = randomBytes(24).toString("base64url");
  const email = `visita-${randomUUID()}@demo.invalid`;
  const visitor = await createTemporary(db, {
    email,
    // La clave es de 192 bits al azar: un costo bajo basta y evita la espera.
    passwordHash: await hash(password, 6),
  });
  if (!visitor)
    return {
      error:
        "Todas las cuentas de demostración están ocupadas. Vuelve a intentarlo más tarde o regístrate con datos inventados para comprar ahora.",
    };
  if (role === "dueno") await openPanel(visitor.id);
  try {
    await signIn("credentials", { email, password, redirectTo: path });
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    // El tope de intentos fallidos de la conexión también frena este ingreso.
    await deleteUser(db, visitor.id);
    return {
      error:
        "Hubo demasiados intentos fallidos desde tu conexión. Espera 15 minutos y vuelve a entrar.",
    };
  }
  return {};
}

/** Agrega el panel de demostración a una cuenta de cliente. */
async function openPanel(userId: string) {
  await ensureSamples(db);
  await db.user.updateMany({
    where: { id: userId, role: "CUSTOMER" },
    data: { role: "DEMO" },
  });
  await createPractice(db, userId);
  revalidatePath("/", "layout");
}

/** Cambia entre dueño y cliente dentro de la misma cuenta temporal. */
export async function switchDemo(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const role = form.get("perfil");
  if (!user.temporary || !isDemoRole(role))
    return { error: "Solo se cambia de rol en una demostración." };
  if (role === "dueno") {
    await openPanel(user.id);
    redirect("/admin");
  }
  await db.user.updateMany({
    where: { id: user.id, role: "DEMO", temporary: true },
    data: { role: "CUSTOMER" },
  });
  revalidatePath("/", "layout");
  redirect("/");
}

export async function deleteMyAccount(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  if (user.role === "ADMIN")
    return { error: "La cuenta administradora no se elimina desde aquí." };
  if (!user.temporary) {
    if (!allow(`borrar:${user.id}`, 8, hour / 4))
      return { error: "Demasiados intentos. Espera 15 minutos." };
    const { passwordHash } = await db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { passwordHash: true },
    });
    const password = form.get("password");
    if (
      typeof password !== "string" ||
      password.length > 72 ||
      !(await compare(password, passwordHash))
    )
      return {
        error: "Hay un campo por corregir.",
        fields: { password: "La contraseña no coincide con la de tu cuenta." },
      };
  }
  await deleteUser(db, user.id);
  await signOut({ redirectTo: "/" });
  return {};
}

/** Precio y stock vigentes para el carrito de un visitante sin cuenta. */
export async function quoteCart(input: unknown) {
  const parsed = linesSchema.safeParse(input);
  if (!parsed.success) return [];
  const products = await db.product.findMany({
    where: {
      id: { in: parsed.data.map((line) => line.productId) },
      ...visibleTo((await currentUser())?.id ?? null),
    },
    include: { variants: { where: { active: true } } },
  });
  return parsed.data.map(({ productId, variantId }) => {
    const product = products.find(({ id }) => id === productId);
    const variant = product?.variants.find(({ id }) => id === variantId);
    const found = product && (variantId === "base" || variant);
    return {
      productId,
      variantId,
      price: found ? product.price + (variant?.priceAdjustment ?? 0) : null,
      stock: found ? (variant ?? product).stock : 0,
    };
  });
}

export async function addToCart(input: unknown): Promise<FormState> {
  const user = await currentUser();
  if (!user)
    return { error: "Inicia sesión otra vez para actualizar tu carrito." };
  const parsed = lineSchema.safeParse(input);
  if (!parsed.success) return { error: "Elige entre 1 y 25 unidades." };
  const { productId, variantId, quantity } = parsed.data;
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    const key = {
      userId_productId_variantId: { userId: user.id, productId, variantId },
    };
    const [product, existing, variant] = await Promise.all([
      tx.product.findFirst({
        where: { id: productId, ...visibleTo(user.id) },
      }),
      tx.cartItem.findUnique({ where: key }),
      variantId === "base"
        ? null
        : tx.productVariant.findFirst({
            where: { id: variantId, productId, active: true },
          }),
    ]);
    const total = (existing?.quantity ?? 0) + quantity;
    const stock = variantId === "base" ? product?.stock : variant?.stock;
    if (!product || stock === undefined)
      return { error: "Este producto ya no está a la venta." };
    if (total > 25)
      return { error: "Puedes llevar hasta 25 unidades de cada producto." };
    if (total > stock)
      return {
        error: existing
          ? `Quedan ${stock} y ya tienes ${existing.quantity} en tu carrito.`
          : `Solo quedan ${stock} unidades.`,
      };
    if (
      !existing &&
      (await tx.cartItem.count({ where: { userId: user.id } })) >= 20
    )
      return {
        error: "Puedes tener hasta 20 productos diferentes en tu carrito.",
      };
    await tx.cartItem.upsert({
      where: key,
      create: { userId: user.id, productId, variantId, quantity },
      update: { quantity: total },
    });
    return { success: "Agregado al carrito." };
  });
  revalidatePath("/", "layout");
  return result;
}

export async function updateCart(
  productId: string,
  variantId: string,
  quantity: number,
): Promise<FormState> {
  const user = await requireUser();
  if (
    typeof productId !== "string" ||
    !productId ||
    productId.length > 40 ||
    typeof variantId !== "string" ||
    !variantId ||
    variantId.length > 40 ||
    !Number.isInteger(quantity) ||
    quantity < 0 ||
    quantity > 25
  )
    return { error: "Cantidad no válida." };
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    if (!quantity) {
      await tx.cartItem.deleteMany({
        where: { userId: user.id, productId, variantId },
      });
      return { success: "Producto eliminado." };
    }
    const [product, variant] = await Promise.all([
      tx.product.findFirst({
        where: { id: productId, ...visibleTo(user.id) },
      }),
      variantId === "base"
        ? null
        : tx.productVariant.findFirst({
            where: { id: variantId, productId, active: true },
          }),
    ]);
    const stock = variantId === "base" ? product?.stock : variant?.stock;
    if (!product || stock === undefined)
      return { error: "Este producto ya no está a la venta. Quítalo." };
    if (quantity > stock) return { error: `Solo quedan ${stock} unidades.` };
    await tx.cartItem.updateMany({
      where: { userId: user.id, productId, variantId },
      data: { quantity },
    });
    return { success: "Cantidad actualizada." };
  });
  revalidatePath("/", "layout");
  return result;
}

/**
 * Lleva líneas al carrito de la cuenta y devuelve cuántas hubo que ajustar.
 * «sumar» agrega a lo que había; «completar» solo agrega lo que falte.
 */
async function mergeCart(
  input: unknown,
  mode: "sumar" | "completar",
): Promise<number | null> {
  const user = await requireUser();
  const parsed = linesSchema.safeParse(input);
  if (!parsed.success || !parsed.data.length) return null;
  const ignored = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    const products = await tx.product.findMany({
      where: {
        ...visibleTo(user.id),
        id: { in: parsed.data.map((line) => line.productId) },
      },
    });
    const variants = await tx.productVariant.findMany({
      where: {
        active: true,
        id: {
          in: parsed.data
            .map((line) => line.variantId)
            .filter((id) => id !== "base"),
        },
      },
    });
    const current = await tx.cartItem.findMany({ where: { userId: user.id } });
    let remaining = 20 - current.length;
    let ignored = 0;
    for (const line of parsed.data) {
      const product = products.find((product) => product.id === line.productId);
      const variant =
        line.variantId === "base"
          ? null
          : variants.find(
              (candidate) =>
                candidate.id === line.variantId &&
                candidate.productId === line.productId,
            );
      const previous = current.find(
        (item) =>
          item.productId === line.productId &&
          item.variantId === line.variantId,
      );
      const stock = line.variantId === "base" ? product?.stock : variant?.stock;
      if (
        !product ||
        stock === undefined ||
        stock < 1 ||
        (!previous && remaining <= 0)
      ) {
        ignored++;
        continue;
      }
      const before = previous?.quantity ?? 0;
      const wanted =
        mode === "sumar"
          ? before + line.quantity
          : Math.max(before, line.quantity);
      const quantity = Math.min(wanted, stock, 25);
      if (quantity !== wanted) ignored++;
      const key = {
        userId_productId_variantId: {
          userId: user.id,
          productId: line.productId,
          variantId: line.variantId,
        },
      };
      await tx.cartItem.upsert({
        where: key,
        create: {
          userId: user.id,
          productId: line.productId,
          variantId: line.variantId,
          quantity,
        },
        update: { quantity },
      });
      if (!previous) remaining--;
    }
    return ignored;
  });
  revalidatePath("/", "layout");
  return ignored;
}

export async function importCart(input: unknown): Promise<FormState> {
  const ignored = await mergeCart(input, "sumar");
  if (ignored === null)
    return { error: "No pudimos leer el carrito guardado en este navegador." };
  return {
    success: ignored
      ? "Sumamos lo que habías elegido antes de entrar. Ajustamos algunas cantidades al stock disponible."
      : "Sumamos lo que habías elegido antes de entrar.",
  };
}

export async function addDeskToCart(input: unknown): Promise<FormState> {
  const ignored = await mergeCart(input, "completar");
  if (ignored === null)
    return { error: "No pudimos leer tu mesa. Recarga la página." };
  return {
    success: ignored
      ? "Tu mesa ya está en la hoja de pedido. Ajustamos algunas cantidades al stock disponible."
      : "Tu mesa ya está en la hoja de pedido.",
  };
}

export async function saveAddress(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const parsed = addressSchema.safeParse(object(form));
  if (!parsed.success) return problems(parsed.error);
  const count = await db.address.count({ where: { userId: user.id } });
  if (count >= 12)
    return {
      error:
        "Puedes guardar hasta 12 direcciones. Elimina una para agregar otra.",
    };
  await db.address.create({ data: { userId: user.id, ...parsed.data } });
  revalidatePath("/cuenta");
  revalidatePath("/carrito");
  return { success: `Guardamos la dirección «${parsed.data.label}».` };
}

export async function removeAddress(form: FormData) {
  const user = await requireUser();
  const id = form.get("id");
  if (typeof id !== "string") return;
  await db.address.deleteMany({ where: { id, userId: user.id } });
  revalidatePath("/cuenta");
  revalidatePath("/carrito");
}

export async function checkout(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser("carrito");
  let order;
  try {
    order = await placeOrder(db, user.id, object(form));
  } catch (error) {
    if (error instanceof CommerceError) {
      // Trae precios y stock vigentes, que pueden ser la causa del rechazo.
      revalidatePath("/carrito");
      return { error: error.message };
    }
    console.error("checkout.error", {
      code: error instanceof Error ? error.name : "unknown",
    });
    return {
      error:
        "No pudimos confirmar la compra por un problema del servidor. Vuelve a intentarlo: no se duplicará.",
    };
  }
  revalidatePath("/", "layout");
  redirect(`/cuenta/pedidos/${order.id}?confirmado=1`);
}

export async function cancelMyOrder(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const id = form.get("id");
  if (typeof id !== "string" || id.length > 40)
    return { error: "Pedido no encontrado." };
  try {
    await cancelOrder(db, { userId: user.id }, id);
  } catch (error) {
    if (!(error instanceof CommerceError)) throw error;
    revalidatePath(`/cuenta/pedidos/${id}`);
    return { error: error.message };
  }
  revalidatePath("/", "layout");
  return { success: "Pedido cancelado." };
}

export async function requestMyReturn(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const parsed = returnRequestSchema.safeParse(object(form));
  if (!parsed.success) return problems(parsed.error);
  try {
    await requestOrderReturn(
      db,
      user.id,
      parsed.data.orderId,
      parsed.data.reason,
    );
  } catch (error) {
    if (error instanceof CommerceError) return { error: error.message };
    throw error;
  }
  revalidatePath("/", "layout");
  return { success: "Solicitud enviada. La tienda la revisará." };
}
