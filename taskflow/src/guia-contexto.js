import { createContext } from "react";

// Lo que las pantallas necesitan de la guía: contarle qué hizo la persona y,
// en los diálogos, mostrar el paso en curso (la bandeja queda detrás de ellos).
export const ContextoGuia = createContext({
  anotar: () => {},
  enDialogo: null,
});
