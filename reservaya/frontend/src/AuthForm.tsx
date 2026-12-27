import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type Account } from "./api";
import { demoRole } from "./perfiles";
import { signedIn, useDemo } from "./session";
import { ErrorNote, formData } from "./ui";

export function AuthForm({ done }: { done: (account: Account) => void }) {
  const [signUp, setSignUp] = useState(false);
  const [visible, setVisible] = useState(false);
  const cache = useQueryClient();
  const demo = useDemo();
  const session = useMutation({
    mutationFn: (fields: object) =>
      api<Account>(signUp ? "/auth/register" : "/auth/login", "POST", fields),
    onSuccess: (account) => {
      signedIn(cache, account);
      done(account);
    },
  });

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        const fields = Object.fromEntries(formData(event).entries());
        // Un usuario de demostración nunca llega al ingreso ni al registro
        // reales. Si la demo está apagada, lo dice el servidor.
        const role = demoRole(fields.email, fields.password);
        session.reset();
        demo.reset();
        if (role) demo.mutate(role);
        else session.mutate(fields);
      }}
    >
      <h2>{signUp ? "Crea tu cuenta" : "Entra con tu cuenta"}</h2>
      {signUp && (
        <label>
          Nombre
          <input
            name="name"
            minLength={2}
            maxLength={80}
            autoComplete="name"
            required
          />
        </label>
      )}
      <label>
        Correo electrónico
        <input
          name="email"
          type="email"
          maxLength={254}
          autoComplete="email"
          required
        />
      </label>
      <label>
        Contraseña
        <input
          name="password"
          type={visible ? "text" : "password"}
          minLength={signUp ? 10 : 1}
          maxLength={128}
          autoComplete={signUp ? "new-password" : "current-password"}
          aria-describedby={signUp ? "password-help" : undefined}
          required
        />
      </label>
      {signUp && (
        <p id="password-help" className="hint">
          Mínimo 10 caracteres.
        </p>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={visible}
          onChange={(event) => setVisible(event.target.checked)}
        />
        Mostrar contraseña
      </label>
      <ErrorNote error={session.error ?? demo.error} />
      <button className="button" disabled={session.isPending || demo.isPending}>
        {session.isPending || demo.isPending
          ? "Un momento…"
          : signUp
            ? "Crear cuenta"
            : "Ingresar"}
      </button>
      <button
        type="button"
        className="link"
        onClick={() => {
          setSignUp(!signUp);
          session.reset();
          demo.reset();
        }}
      >
        {signUp ? "Ya tengo cuenta" : "Crear una cuenta"}
      </button>
    </form>
  );
}
