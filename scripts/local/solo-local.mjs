// Se carga con `node --import` antes de TaskFlow y Snake, que no permiten elegir
// la interfaz de red: hace que escuchen solo en 127.0.0.1 y no en la red Wi-Fi.
// Lo usa levantar.mjs; no cambia el código de las apps.
import net from "node:net";

const escuchar = net.Server.prototype.listen;
net.Server.prototype.listen = function (puerto, ...resto) {
  const sinDireccion = typeof puerto === "number" && typeof resto[0] !== "string";
  return escuchar.call(this, puerto, ...(sinDireccion ? ["127.0.0.1"] : []), ...resto);
};
