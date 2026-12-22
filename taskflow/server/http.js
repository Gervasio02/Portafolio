import { z } from "zod";

// Los mensajes de validación salen en español y se muestran tal cual.
z.config(z.locales.es());

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function fail(status, message, code) {
  throw new HttpError(status, message, code);
}

const fieldNames = {
  title: "Título",
  name: "Nombre",
  email: "Correo",
  password: "Contraseña",
  currentPassword: "Contraseña actual",
  newPassword: "Contraseña nueva",
  objective: "Objetivo",
  description: "Descripción",
  dueAt: "Fecha límite",
  labels: "Etiquetas",
  slaHours: "SLA",
  wipLimit: "Límite de trabajo en curso",
  body: "Comentario",
  role: "Rol",
  token: "Invitación",
  ownerEmail: "Correo del nuevo dueño",
};

export function validationMessage(issues) {
  const [first] = issues;
  const name = fieldNames[first?.path[0]];
  return name
    ? `${name}: ${first.message.charAt(0).toLowerCase()}${first.message.slice(1)}`
    : "Revisa los datos ingresados.";
}
