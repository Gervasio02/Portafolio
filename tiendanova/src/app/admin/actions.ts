"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { editableOrders, editableProducts, type Panel } from "@/lib/access";
import { problems, type FormState } from "@/lib/form-state";
import { requirePanel } from "@/lib/session";
import {
  CommerceError,
  advanceOrder,
  cancelOrder,
  isPrismaError,
  moveStock,
  resolveReturn,
  variantPrice,
} from "@/lib/commerce";
import {
  initialStock,
  productSchema,
  returnDecisionSchema,
  shipmentSchema,
  slugify,
  statusNames,
  stockSchema,
  variantSchema,
} from "@/lib/validation";

// Cada acción empieza por requirePanel() y busca lo que va a modificar con
// editableProducts/editableOrders: así un id ajeno se comporta como inexistente.

const object = (form: FormData) => Object.fromEntries(form);
const maxDemoProducts = 8;
const maxVariants = 12;
const readOnly = (panel: Panel) =>
  panel.demo
    ? "En el panel de demostración solo puedes modificar lo que creaste tú."
    : "No encontramos ese registro. Puede que otra persona lo haya cambiado.";

function refresh() {
  revalidatePath("/", "layout");
}

const findProduct = (panel: Panel, id: string) =>
  db.product.findFirst({
    where: { id, ...editableProducts(panel) },
    include: { variants: true },
  });

export async function saveProduct(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const panel = await requirePanel();
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "");
  const parsed = productSchema.safeParse({
    ...object(form),
    slug: String(form.get("slug") ?? "").trim() || slugify(name),
    images: form.getAll("images"),
    active: form.get("active") === "on",
  });
  const stock = id ? null : initialStock.safeParse(form.get("stock"));
  if (!parsed.success || (stock && !stock.success)) {
    const state: FormState = parsed.success ? {} : problems(parsed.error);
    const fields = { ...state.fields };
    if (stock && !stock.success) fields.stock = stock.error.issues[0].message;
    // Sin nombre tampoco hay dirección web: basta con marcar el nombre.
    if (fields.name) delete fields.slug;
    const count = Object.keys(fields).length;
    return {
      error:
        count === 1
          ? "Hay un campo por corregir."
          : `Hay ${count} campos por corregir.`,
      fields,
    };
  }
  // La reposición automática es de la tienda; un visitante no la necesita.
  const data = {
    ...parsed.data,
    restockTo: panel.demo ? null : parsed.data.restockTo,
  };
  let created: string | undefined;
  try {
    if (id) {
      const product = await findProduct(panel, id);
      if (!product) return { error: readOnly(panel) };
      for (const variant of product.variants)
        if (variant.active && data.price + variant.priceAdjustment < 1)
          return {
            error: "Hay un campo por corregir.",
            fields: {
              price: `Con este precio, la variante ${variant.name} quedaría en $0 o menos.`,
            },
          };
      await db.product.update({ where: { id }, data });
    } else {
      const units = stock!.data!;
      const result = await db.$transaction(async (tx) => {
        if (panel.demo) {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${panel.userId} FOR UPDATE`;
          const own = await tx.product.count({
            where: { ownerId: panel.userId },
          });
          if (own >= maxDemoProducts) return null;
        }
        return tx.product.create({
          data: {
            ...data,
            // Sufijo: dos visitantes pueden inventar el mismo nombre.
            slug: panel.demo
              ? `${data.slug.slice(0, 70)}-${randomUUID().slice(0, 8)}`
              : data.slug,
            ownerId: panel.demo ? panel.userId : null,
            stock: units,
            movements: {
              create: { delta: units, balance: units, reason: "INITIAL" },
            },
          },
        });
      });
      if (!result)
        return {
          error: `El panel de demostración permite hasta ${maxDemoProducts} productos propios.`,
        };
      created = result.id;
    }
  } catch (error) {
    if (isPrismaError(error, "P2002"))
      return {
        error: "Hay un campo por corregir.",
        fields: { slug: "Otro producto ya usa esta dirección web." },
      };
    throw error;
  }
  refresh();
  if (created) redirect(`/admin/productos/${created}?creado=1`);
  return { success: "Cambios guardados." };
}

export async function setProductActive(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const panel = await requirePanel();
  const active = form.get("active") === "1";
  const changed = await db.product.updateMany({
    where: { id: String(form.get("id")), ...editableProducts(panel) },
    data: { active },
  });
  if (!changed.count) return { error: readOnly(panel) };
  refresh();
  return {
    success: active
      ? "El producto volvió a la tienda."
      : "El producto ya no aparece en la tienda.",
  };
}

export async function saveVariant(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const panel = await requirePanel();
  const id = String(form.get("id") ?? "");
  const parsed = variantSchema.safeParse({
    ...object(form),
    active: form.get("active") === "on",
  });
  if (!parsed.success) return problems(parsed.error);
  const stock = id ? null : initialStock.safeParse(form.get("stock"));
  if (stock && !stock.success)
    return {
      error: "Hay un campo por corregir.",
      fields: { stock: stock.error.issues[0].message },
    };
  const { productId, ...data } = parsed.data;
  const product = await findProduct(panel, productId);
  if (!product) return { error: readOnly(panel) };
  try {
    variantPrice(product.price, data.priceAdjustment);
  } catch (error) {
    if (!(error instanceof CommerceError)) throw error;
    return {
      error: "Hay un campo por corregir.",
      fields: { priceAdjustment: "Con este ajuste el precio queda en $0 o menos." },
    };
  }
  try {
    if (id) {
      const changed = await db.productVariant.updateMany({
        where: { id, productId },
        data,
      });
      if (!changed.count) return { error: "La variante no existe." };
    } else {
      if (product.variants.length >= maxVariants)
        return { error: `Cada producto admite hasta ${maxVariants} variantes.` };
      const units = stock!.data!;
      await db.$transaction(async (tx) => {
        const variant = await tx.productVariant.create({
          data: { ...data, productId, stock: units },
        });
        await tx.stockMovement.create({
          data: {
            productId,
            variantId: variant.id,
            delta: units,
            balance: units,
            reason: "INITIAL",
          },
        });
      });
    }
  } catch (error) {
    if (isPrismaError(error, "P2002"))
      return {
        error: "Hay un campo por corregir.",
        fields: { sku: "Otra variante ya usa este SKU." },
      };
    throw error;
  }
  refresh();
  return {
    success: id ? "Variante actualizada." : `Agregaste la variante ${data.name}.`,
  };
}

export async function adjustStock(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const panel = await requirePanel();
  const parsed = stockSchema.safeParse(object(form));
  if (!parsed.success) return problems(parsed.error);
  const { productId, variantId, delta, reason, note } = parsed.data;
  if (reason === "RESTOCK" && delta < 0)
    return {
      error: "Hay un campo por corregir.",
      fields: {
        delta:
          "Una reposición suma unidades. Para descontar, elige «Ajuste de inventario».",
      },
    };
  const product = await findProduct(panel, productId);
  if (!product) return { error: readOnly(panel) };
  const target =
    variantId === "base"
      ? product
      : product.variants.find((variant) => variant.id === variantId);
  if (!target) return { error: "La variante no existe." };
  if (target.stock + delta > 100_000)
    return {
      error: "Hay un campo por corregir.",
      fields: { delta: "El stock no puede superar las 100.000 unidades." },
    };
  const moved = await db.$transaction((tx) =>
    moveStock(tx, {
      productId,
      variantId: variantId === "base" ? null : variantId,
      delta,
      reason,
      note,
    }),
  );
  if (!moved)
    return {
      error: "Hay un campo por corregir.",
      fields: { delta: "No puedes descontar más unidades de las que quedan." },
    };
  refresh();
  return {
    success: `${delta > 0 ? "Sumaste" : "Descontaste"} ${Math.abs(delta)} ${Math.abs(delta) === 1 ? "unidad" : "unidades"}.`,
  };
}

export async function progressOrder(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const panel = await requirePanel();
  const parsed = shipmentSchema.safeParse(object(form));
  if (!parsed.success) return problems(parsed.error);
  try {
    const status = await advanceOrder(db, editableOrders(panel), parsed.data);
    refresh();
    return {
      success: `Pedido marcado como ${statusNames[status].toLowerCase()}.`,
    };
  } catch (error) {
    if (error instanceof CommerceError) return { error: error.message };
    throw error;
  }
}

export async function cancelStoreOrder(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const panel = await requirePanel();
  const note = String(form.get("note") ?? "").trim();
  if (note.length < 5 || note.length > 200)
    return {
      error: "Hay un campo por corregir.",
      fields: {
        note: "Escribe el motivo, entre 5 y 200 caracteres. El cliente lo verá.",
      },
    };
  try {
    await cancelOrder(
      db,
      editableOrders(panel),
      String(form.get("id")),
      "STORE",
      note,
    );
  } catch (error) {
    if (error instanceof CommerceError) return { error: error.message };
    throw error;
  }
  refresh();
  return { success: "Pedido cancelado. Las unidades volvieron al inventario." };
}

export async function decideReturn(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const panel = await requirePanel();
  const parsed = returnDecisionSchema.safeParse(object(form));
  if (!parsed.success) return problems(parsed.error);
  try {
    await resolveReturn(
      db,
      editableOrders(panel),
      parsed.data.requestId,
      parsed.data.decision,
      parsed.data.adminNote,
    );
  } catch (error) {
    if (error instanceof CommerceError) return { error: error.message };
    throw error;
  }
  refresh();
  return {
    success:
      parsed.data.decision === "APPROVED"
        ? "Devolución aprobada. Las unidades volvieron al inventario."
        : "Devolución rechazada. El cliente verá tu explicación.",
  };
}
