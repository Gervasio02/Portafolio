import { z } from "zod";

export const categories = ["DESK", "LIGHTING", "ACCESSORIES"] as const;
export const categoryNames = {
  DESK: "Escritorio",
  LIGHTING: "Iluminación",
  ACCESSORIES: "Accesorios",
};
export const statusNames = {
  PAID: "Pagado",
  SHIPPED: "Enviado",
  DELIVERED: "Entregado",
  CANCELLED: "Cancelado",
  RETURN_REQUESTED: "Devolución solicitada",
  RETURNED: "Devuelto",
};
export const stockReasonNames = {
  INITIAL: "Stock inicial",
  SALE: "Venta",
  CANCELLATION: "Pedido cancelado",
  RETURN: "Devolución aprobada",
  RESTOCK: "Reposición",
  ADJUSTMENT: "Ajuste de inventario",
};

/** Un precio base puede llegar a 1.000.000 y su variante sumar otro tanto. */
export const maxUnitPrice = 2_000_000;

const text = (min: number, max: number, short: string) =>
  z
    .string(short)
    .trim()
    .min(min, short)
    .max(max, `Usa como máximo ${max} caracteres.`);
const wholeNumber = (min: number, max: number, message: string) =>
  z.preprocess(
    // Number("") y Number(null) son 0: un campo vacío no debe convertirse en precio o stock cero.
    (value) =>
      value === null || (typeof value === "string" && !value.trim())
        ? undefined
        : value,
    z.coerce
      .number(message)
      .int("Usa un número entero, sin decimales.")
      .min(min, message)
      .max(max, message),
  );

export const email = z
  .string("Escribe tu correo.")
  .trim()
  .toLowerCase()
  .max(254, "El correo es demasiado largo.")
  .pipe(z.email("Escribe un correo con el formato nombre@dominio.cl."));
const password = z
  .string("Escribe una contraseña.")
  .min(10, "Usa al menos 10 caracteres.")
  .max(72, "Usa como máximo 72 caracteres.")
  .refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    "La contraseña es demasiado larga. Usa menos emojis o tildes.",
  );
// Al entrar no se explican las reglas de una contraseña nueva: solo se compara.
export const signInSchema = z.object({
  email,
  password: z
    .string("Escribe tu contraseña.")
    .min(1, "Escribe tu contraseña.")
    .max(72, "Esa contraseña es más larga de lo que permite una cuenta."),
});
export const registerSchema = z.object({
  email,
  password,
  name: text(2, 80, "Escribe tu nombre, con al menos 2 letras."),
});
export const addressSchema = z.object({
  label: text(2, 50, "Ponle un nombre a la dirección, por ejemplo Casa."),
  street: text(5, 130, "Escribe la calle y el número."),
  city: text(2, 90, "Escribe la comuna."),
  region: text(2, 90, "Selecciona la región."),
});
export const lineSchema = z.object({
  productId: z.string().min(1).max(40),
  variantId: z.string().min(1).max(40).optional().default("base"),
  quantity: z.number().int().min(1).max(25),
});
export const linesSchema = z
  .array(lineSchema)
  .max(20)
  .refine(
    (items) =>
      new Set(items.map((item) => `${item.productId}:${item.variantId}`))
        .size === items.length,
  );
export const checkoutSchema = z.object({
  key: z.uuid(),
  addressId: z.string().min(1).max(40),
  payment: z.enum(["approve", "decline"]),
  coupon: z.string().trim().max(30).optional().default(""),
  // Subtotal que vio el cliente. Nunca define el cobro: solo detecta cambios.
  seen: z.coerce.number().int().min(0).optional(),
});

const slug = z
  .string()
  .trim()
  .max(80, "Usa como máximo 80 caracteres.")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Usa solo minúsculas, números y guiones, por ejemplo lampara-aura.",
  );
export const slugify = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/, "");
export const productSchema = z.object({
  name: text(2, 80, "Escribe el nombre del producto."),
  slug,
  description: text(
    10,
    500,
    "Describe el producto con al menos 10 caracteres.",
  ),
  category: z.enum(categories, "Selecciona una categoría."),
  price: wholeNumber(1, 1_000_000, "El precio va de $1 a $1.000.000."),
  images: z
    .array(
      z
        .string()
        .regex(
          /^\/products\/[\w.-]+\.(?:png|jpe?g|webp)$/i,
          "Selecciona fotos de la galería.",
        ),
    )
    .min(1, "Selecciona al menos una foto.")
    .max(5, "Selecciona hasta 5 fotos."),
  minStock: wholeNumber(0, 1000, "El aviso va de 0 a 1.000 unidades."),
  restockTo: z.preprocess(
    (value) => (value === "" || value === undefined ? null : value),
    z.coerce
      .number()
      .int()
      .min(1, "Escribe entre 1 y 1.000 unidades, o déjalo vacío.")
      .max(1000, "Escribe entre 1 y 1.000 unidades, o déjalo vacío.")
      .nullable(),
  ),
  active: z.boolean(),
});
export const initialStock = wholeNumber(
  0,
  100_000,
  "El stock va de 0 a 100.000 unidades.",
);

export const variantSchema = z.object({
  productId: z.string().min(1).max(40),
  name: text(1, 60, "Escribe el nombre de la variante, por ejemplo Negro."),
  sku: z
    .string("Escribe un código SKU.")
    .trim()
    .toUpperCase()
    .min(2, "El SKU necesita al menos 2 caracteres.")
    .max(40, "Usa como máximo 40 caracteres.")
    .regex(
      /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/,
      "Usa letras sin tilde, números y guiones, por ejemplo LAMP-NEGRA.",
    ),
  priceAdjustment: wholeNumber(
    -1_000_000,
    1_000_000,
    "Escribe cuánto sube o baja el precio. Usa 0 si no cambia.",
  ),
  active: z.boolean(),
});

export const stockSchema = z.object({
  productId: z.string().min(1).max(40),
  variantId: z.string().min(1).max(40),
  delta: wholeNumber(
    -100_000,
    100_000,
    "Escribe cuántas unidades entran, o salen con signo menos.",
  ).refine((value) => value !== 0, "Escribe un número distinto de 0."),
  reason: z.enum(["RESTOCK", "ADJUSTMENT"]),
  note: z
    .string()
    .trim()
    .max(200, "Usa como máximo 200 caracteres.")
    .optional(),
});

export const shipmentSchema = z.object({
  id: z.string().min(1).max(40),
  expected: z.enum(["PAID", "SHIPPED"]),
  carrier: z
    .string()
    .trim()
    .max(60, "Usa como máximo 60 caracteres.")
    .optional(),
  trackingCode: z
    .string()
    .trim()
    .max(60, "Usa como máximo 60 caracteres.")
    .optional(),
});

export const returnRequestSchema = z.object({
  orderId: z.string().min(1).max(40),
  reason: text(10, 500, "Cuéntanos el motivo con al menos 10 caracteres."),
});

export const returnDecisionSchema = z
  .object({
    requestId: z.string().min(1).max(40),
    decision: z.enum(["APPROVED", "REJECTED"], "Elige aprobar o rechazar."),
    adminNote: z
      .string()
      .trim()
      .max(500, "Usa como máximo 500 caracteres.")
      .optional()
      .default(""),
  })
  .refine((value) => value.decision === "APPROVED" || value.adminNote, {
    path: ["adminNote"],
    message: "Explica al cliente por qué rechazas la devolución.",
  });

const optionalPrice = z.preprocess(
  (value) => (value === "" || value === undefined ? undefined : value),
  z.coerce.number().int().min(0).max(maxUnitPrice).optional(),
);
export const filterSchema = z.object({
  q: z.string().trim().max(100).catch(""),
  category: z.enum(categories).optional().catch(undefined),
  min: optionalPrice.catch(undefined),
  max: optionalPrice.catch(undefined),
  sort: z.enum(["recent", "price-asc", "price-desc", "name"]).catch("recent"),
  page: z.coerce.number().int().min(1).max(10000).catch(1),
});

export type Line = z.infer<typeof lineSchema>;
export type AddressInput = z.infer<typeof addressSchema>;
