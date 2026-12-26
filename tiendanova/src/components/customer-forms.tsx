"use client";

import Link from "next/link";
import { useState } from "react";
import {
  cancelMyOrder,
  checkout,
  deleteMyAccount,
  login,
  register,
  requestMyReturn,
  saveAddress,
  startDemo,
} from "@/app/actions";
import { regions } from "@/lib/regions";
import type { Address } from "@prisma/client";
import {
  AreaField,
  ConfirmForm,
  Feedback,
  PasswordField,
  SelectField,
  TextField,
  useServerForm,
} from "./fields";

export function AuthForm({
  mode,
  returnTo,
}: {
  mode: "login" | "register";
  returnTo?: string;
}) {
  const creating = mode === "register";
  const { state, pending, form } = useServerForm(creating ? register : login);
  return (
    <form {...form} className="stack">
      <input type="hidden" name="returnTo" value={returnTo || ""} />
      {creating && (
        <TextField
          label="Nombre"
          name="name"
          state={state}
          required
          maxLength={80}
          autoComplete="name"
        />
      )}
      <TextField
        label="Correo electrónico"
        name="email"
        type="email"
        state={state}
        required
        maxLength={254}
        autoComplete="email"
        hint={creating && "Puede ser inventado: no enviamos correos."}
      />
      <PasswordField
        label="Contraseña"
        name="password"
        state={state}
        required
        maxLength={72}
        autoComplete={creating ? "new-password" : "current-password"}
        hint={
          creating &&
          "Al menos 10 caracteres. No repitas una que uses en otro sitio."
        }
      />
      <Feedback state={state} />
      <button className="button main" disabled={pending}>
        {pending
          ? creating
            ? "Creando tu cuenta…"
            : "Entrando…"
          : creating
            ? "Crear cuenta"
            : "Entrar"}
      </button>
    </form>
  );
}

export function AccountSwitch({
  mode,
  back,
}: {
  mode: "login" | "register";
  back?: string;
}) {
  const query = back ? `?volver=${encodeURIComponent(back)}` : "";
  return mode === "login" ? (
    <p className="muted">
      ¿Aún sin cuenta? <Link href={`/registro${query}`}>Regístrate</Link>
    </p>
  ) : (
    <p className="muted">
      ¿Ya tienes una cuenta? <Link href={`/entrar${query}`}>Entra aquí</Link>
    </p>
  );
}

export function DemoForm({ label }: { label: string }) {
  const { state, pending, form } = useServerForm(startDemo);
  return (
    <form {...form} className="stack">
      <button className="button main" disabled={pending}>
        {pending ? "Preparando tu panel…" : label}
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function AddressForm() {
  const { state, pending, form } = useServerForm(saveAddress, {
    resetOnSuccess: true,
  });
  return (
    <form {...form} className="stack">
      <TextField
        label="Nombre de la dirección"
        name="label"
        state={state}
        required
        maxLength={50}
        placeholder="Casa"
      />
      <TextField
        label="Calle y número"
        name="street"
        state={state}
        required
        maxLength={130}
        autoComplete="off"
        hint="Usa una inventada: no hay despachos reales."
      />
      <div className="pair">
        <TextField
          label="Comuna"
          name="city"
          state={state}
          required
          maxLength={90}
          autoComplete="off"
        />
        <SelectField
          label="Región"
          name="region"
          state={state}
          required
          defaultValue=""
        >
          <option value="" disabled>
            Selecciona
          </option>
          {regions.map((region) => (
            <option key={region}>{region}</option>
          ))}
        </SelectField>
      </div>
      <Feedback state={state} />
      <button className="button" disabled={pending}>
        {pending ? "Guardando…" : "Guardar dirección"}
      </button>
    </form>
  );
}

export function CheckoutForm({
  checkoutKey,
  addresses,
  subtotal,
  disabled,
}: {
  checkoutKey: string;
  addresses: Pick<Address, "id" | "label" | "street">[];
  subtotal: number;
  disabled: boolean;
}) {
  const { state, pending, form } = useServerForm(checkout);
  const [coupon, setCoupon] = useState("");
  return (
    <form {...form} className="stack">
      <input type="hidden" name="key" value={checkoutKey} />
      <input type="hidden" name="seen" value={subtotal} />
      <SelectField
        label="Dirección de entrega"
        name="addressId"
        state={state}
        required
        defaultValue={addresses[0]?.id}
      >
        {addresses.map((address) => (
          <option key={address.id} value={address.id}>
            {address.label}: {address.street}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Cupón (opcional)"
        name="coupon"
        state={state}
        maxLength={30}
        autoComplete="off"
        autoCapitalize="characters"
        hint="DEMO10 descuenta un 10 % al confirmar."
        data-guia="cupon"
        onChange={(event) => setCoupon(event.target.value)}
      />
      {coupon.trim().toUpperCase() === "DEMO10" && (
        <span hidden data-hecho="cupon-escrito" />
      )}
      <fieldset className="choice">
        <legend>Resultado del pago simulado</legend>
        <label>
          <input type="radio" name="payment" value="approve" defaultChecked />
          Aprobar el pago
        </label>
        <label>
          <input type="radio" name="payment" value="decline" />
          Rechazar el pago
        </label>
      </fieldset>
      <Feedback state={state} />
      <button
        className="button main wide"
        disabled={disabled || pending}
        data-guia="pagar"
      >
        {pending ? "Confirmando…" : "Pagar (simulado)"}
      </button>
      {disabled && (
        <p className="field-error">
          Corrige lo marcado en tu carrito para continuar.
        </p>
      )}
      <p className="small muted">
        No pedimos tarjeta ni cobramos. Al aprobar se crea un pedido de prueba y
        nada se despacha de verdad.
      </p>
    </form>
  );
}

export function CancelOrder({ id }: { id: string }) {
  return (
    <ConfirmForm
      action={cancelMyOrder}
      fields={{ id }}
      label="Cancelar pedido"
      question="¿Cancelar este pedido? No se puede deshacer."
      confirm="Sí, cancelar pedido"
    />
  );
}

export function ReturnRequestForm({
  orderId,
  deadline,
}: {
  orderId: string;
  deadline: string;
}) {
  const { state, pending, form } = useServerForm(requestMyReturn);
  return (
    <details className="fold">
      <summary>Solicitar una devolución</summary>
      <form {...form} className="stack">
        <input type="hidden" name="orderId" value={orderId} />
        <p className="muted">
          Tienes plazo hasta el {deadline}. La tienda revisa el motivo antes de
          aprobarla.
        </p>
        <AreaField
          label="Motivo"
          name="reason"
          state={state}
          required
          maxLength={500}
          rows={3}
        />
        <Feedback state={state} />
        <button className="button" disabled={pending}>
          {pending ? "Enviando…" : "Enviar solicitud"}
        </button>
      </form>
    </details>
  );
}

export function DeleteAccount({ temporary }: { temporary: boolean }) {
  return (
    <ConfirmForm
      action={deleteMyAccount}
      label="Eliminar mi cuenta"
      question="Se borrarán tu cuenta, tus direcciones, tus pedidos y los productos que creaste. No se puede deshacer."
      confirm="Sí, eliminar todo"
    >
      {(state) =>
        temporary ? null : (
          <PasswordField
            label="Tu contraseña"
            name="password"
            state={state}
            autoComplete="current-password"
          />
        )
      }
    </ConfirmForm>
  );
}
