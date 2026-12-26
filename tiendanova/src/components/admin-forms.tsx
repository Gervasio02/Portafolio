"use client";

import {
  adjustStock,
  cancelStoreOrder,
  decideReturn,
  progressOrder,
  saveProduct,
  saveVariant,
  setProductActive,
} from "@/app/admin/actions";
import { defaultDrawing, drawings } from "@/lib/pieces";
import { categories, categoryNames } from "@/lib/validation";
import type { Product, ProductVariant } from "@prisma/client";
import {
  AreaField,
  ConfirmForm,
  Feedback,
  SelectField,
  TextField,
  useServerForm,
} from "./fields";
import { Piece } from "./piece";

export function ProductForm({
  product,
  demo,
}: {
  product?: Product;
  demo: boolean;
}) {
  const { state, pending, form } = useServerForm(saveProduct);
  const drawing = product
    ? (drawings.find(({ src }) => src === product.images[0])?.src ??
      defaultDrawing)
    : undefined;
  return (
    <form {...form} className="stack">
      <input type="hidden" name="id" value={product?.id ?? ""} />
      <TextField
        label="Nombre"
        name="name"
        state={state}
        required
        maxLength={80}
        defaultValue={product?.name}
      />
      <AreaField
        label="Descripción"
        name="description"
        state={state}
        required
        maxLength={500}
        rows={3}
        defaultValue={product?.description}
      />
      <div className="pair">
        <SelectField
          label="Categoría"
          name="category"
          state={state}
          defaultValue={product?.category ?? "DESK"}
        >
          {categories.map((category) => (
            <option key={category} value={category}>
              {categoryNames[category]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Precio en pesos"
          name="price"
          type="number"
          inputMode="numeric"
          state={state}
          required
          defaultValue={product?.price}
        />
      </div>
      <fieldset
        className="photos"
        aria-describedby={state.fields?.images ? "images-error" : undefined}
      >
        <legend>Dibujo del catálogo</legend>
        {drawings.map(({ src, label, art }) => (
          <label key={src}>
            <input
              type="radio"
              name="images"
              value={src}
              defaultChecked={src === drawing}
            />
            <span className="thumb" aria-hidden>
              <Piece art={art} />
            </span>
            <span>{label}</span>
          </label>
        ))}
        {state.fields?.images && (
          <p id="images-error" className="field-error">
            {state.fields.images}
          </p>
        )}
      </fieldset>
      <div className="pair">
        {!product && (
          <TextField
            label="Stock inicial"
            name="stock"
            type="number"
            inputMode="numeric"
            state={state}
            required
            hint="Usa 0 si solo venderás variantes."
          />
        )}
        <TextField
          label="Avisar con stock de"
          name="minStock"
          type="number"
          inputMode="numeric"
          state={state}
          required
          defaultValue={product?.minStock ?? 3}
          hint="Aparece en «Stock bajo» al llegar a esta cantidad."
        />
        {!demo && (
          <TextField
            label="Reponer cada día hasta (opcional)"
            name="restockTo"
            type="number"
            inputMode="numeric"
            state={state}
            defaultValue={product?.restockTo ?? ""}
            hint="Solo para la demo: evita que las compras de prueba lo agoten."
          />
        )}
      </div>
      <TextField
        label="Dirección web (opcional)"
        name="slug"
        state={state}
        maxLength={80}
        defaultValue={product?.slug}
        autoCapitalize="none"
        spellCheck={false}
        hint={
          product
            ? "Si la cambias, los enlaces antiguos al producto dejan de funcionar."
            : "Si la dejas vacía, la creamos a partir del nombre."
        }
      />
      <label className="check">
        <input
          name="active"
          type="checkbox"
          defaultChecked={product?.active ?? true}
        />
        Visible en la tienda
      </label>
      <Feedback state={state} />
      <button className="button main" disabled={pending}>
        {pending
          ? "Guardando…"
          : product
            ? "Guardar cambios"
            : "Crear producto"}
      </button>
    </form>
  );
}

export function VisibilityForm({
  id,
  active,
}: {
  id: string;
  active: boolean;
}) {
  const { state, pending, form } = useServerForm(setProductActive);
  return (
    <form {...form} className="stack">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value={active ? "0" : "1"} />
      <button className="button" disabled={pending}>
        {active ? "Archivar producto" : "Volver a publicar"}
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function VariantForm({
  productId,
  variant,
}: {
  productId: string;
  variant?: ProductVariant;
}) {
  const { state, pending, form } = useServerForm(saveVariant, {
    resetOnSuccess: !variant,
  });
  return (
    <form {...form} className="stack">
      <input type="hidden" name="id" value={variant?.id ?? ""} />
      <input type="hidden" name="productId" value={productId} />
      <div className="pair">
        <TextField
          label="Nombre de la variante"
          name="name"
          state={state}
          required
          maxLength={60}
          placeholder="Negro"
          defaultValue={variant?.name}
        />
        <TextField
          label="SKU"
          name="sku"
          state={state}
          required
          maxLength={40}
          placeholder="LAMP-NEGRA"
          autoCapitalize="characters"
          spellCheck={false}
          defaultValue={variant?.sku}
        />
        <TextField
          label="Diferencia de precio"
          name="priceAdjustment"
          type="number"
          state={state}
          required
          defaultValue={variant?.priceAdjustment ?? 0}
          hint="Se suma al precio base. Usa un signo menos para rebajar."
        />
        {!variant && (
          <TextField
            label="Stock inicial"
            name="stock"
            type="number"
            inputMode="numeric"
            state={state}
            required
          />
        )}
      </div>
      <label className="check">
        <input
          name="active"
          type="checkbox"
          defaultChecked={variant?.active ?? true}
        />
        A la venta
      </label>
      <Feedback state={state} />
      <button className="button" disabled={pending}>
        {pending
          ? "Guardando…"
          : variant
            ? "Guardar variante"
            : "Agregar variante"}
      </button>
    </form>
  );
}

export function StockForm({
  productId,
  places,
}: {
  productId: string;
  places: { id: string; name: string; stock: number }[];
}) {
  const { state, pending, form } = useServerForm(adjustStock, {
    resetOnSuccess: true,
  });
  return (
    <form {...form} className="stack">
      <input type="hidden" name="productId" value={productId} />
      {places.length > 1 ? (
        <SelectField label="Artículo" name="variantId" state={state}>
          {places.map((place) => (
            <option key={place.id} value={place.id}>
              {place.name}: quedan {place.stock}
            </option>
          ))}
        </SelectField>
      ) : (
        <input type="hidden" name="variantId" value={places[0].id} />
      )}
      <div className="pair">
        <TextField
          label="Unidades"
          name="delta"
          type="number"
          state={state}
          required
          placeholder="10 o -2"
          hint="Positivo si entran, negativo si salen."
        />
        <SelectField label="Motivo" name="reason" state={state}>
          <option value="RESTOCK">Reposición</option>
          <option value="ADJUSTMENT">Ajuste de inventario</option>
        </SelectField>
      </div>
      <TextField
        label="Nota (opcional)"
        name="note"
        state={state}
        maxLength={200}
      />
      <Feedback state={state} />
      <button className="button" disabled={pending} data-guia="reponer">
        {pending ? "Actualizando…" : "Actualizar stock"}
      </button>
    </form>
  );
}

export function ShipmentForm({
  id,
  status,
}: {
  id: string;
  status: "PAID" | "SHIPPED";
}) {
  const { state, pending, form } = useServerForm(progressOrder);
  return (
    <form {...form} className="stack">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="expected" value={status} />
      {status === "PAID" && (
        <div className="pair">
          <TextField
            label="Transporte (opcional)"
            name="carrier"
            state={state}
            maxLength={60}
          />
          <TextField
            label="Código de seguimiento (opcional)"
            name="trackingCode"
            state={state}
            maxLength={60}
            hint="El cliente lo verá en su pedido."
          />
        </div>
      )}
      <Feedback state={state} />
      <button
        className="button main"
        disabled={pending}
        data-guia={status === "PAID" ? "marcar-enviado" : "marcar-entregado"}
      >
        {pending
          ? "Actualizando…"
          : status === "PAID"
            ? "Marcar como enviado"
            : "Marcar como entregado"}
      </button>
    </form>
  );
}

export function StoreCancel({ id }: { id: string }) {
  return (
    <ConfirmForm
      action={cancelStoreOrder}
      fields={{ id }}
      label="Cancelar pedido"
      question="¿Cancelar este pedido? Las unidades vuelven al inventario y no se puede deshacer."
      confirm="Sí, cancelar pedido"
    >
      {(state) => (
        <TextField
          label="Motivo para el cliente"
          name="note"
          state={state}
          required
          maxLength={200}
        />
      )}
    </ConfirmForm>
  );
}

export function ReturnDecisionForm({ requestId }: { requestId: string }) {
  const { state, pending, form } = useServerForm(decideReturn);
  return (
    <form {...form} className="stack">
      <input type="hidden" name="requestId" value={requestId} />
      <fieldset className="choice">
        <legend>Decisión</legend>
        <label>
          <input type="radio" name="decision" value="APPROVED" defaultChecked />
          Aprobar y reponer el stock
        </label>
        <label>
          <input type="radio" name="decision" value="REJECTED" />
          Rechazar
        </label>
      </fieldset>
      <TextField
        label="Respuesta para el cliente"
        name="adminNote"
        state={state}
        maxLength={500}
        hint="Obligatoria si la rechazas."
      />
      <Feedback state={state} />
      <button
        className="button main"
        disabled={pending}
        data-guia="responder-devolucion"
      >
        {pending ? "Guardando…" : "Responder solicitud"}
      </button>
    </form>
  );
}
