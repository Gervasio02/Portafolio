'use strict';
(() => {
  const catalogo = {
  "navidad": {
    "fiesta": "Navidad",
    "nombre": "Bosque de luces",
    "titulo": "Esta Navidad,",
    "remate": "más cerca.",
    "fechas": "1 al 25 de diciembre",
    "inicio": 1201,
    "fin": 1225,
    "colores": { "acento": "#edce89", "secundario": "#2f7a5a", "luz": "#fff1d6" }
  },
  "ano-nuevo": {
    "fiesta": "Año Nuevo",
    "nombre": "Gala de plata",
    "titulo": "El primer viaje",
    "remate": "del año.",
    "fechas": "26 de diciembre al 15 de enero",
    "inicio": 1226,
    "fin": 115,
    "colores": { "acento": "#e5c893", "secundario": "#cfd6e2", "luz": "#f4f1ea" }
  },
  "enamorados": {
    "fiesta": "Día de los Enamorados",
    "nombre": "Jardín de rosas",
    "titulo": "Un viaje",
    "remate": "para dos.",
    "fechas": "1 al 14 de febrero",
    "inicio": 201,
    "fin": 214,
    "colores": { "acento": "#f2b8b5", "secundario": "#b3263e", "luz": "#ffe3e0" }
  },
  "patrimonios": {
    "fiesta": "Día de los Patrimonios",
    "nombre": "Bellas Artes",
    "titulo": "Santiago,",
    "remate": "a otro ritmo.",
    "fechas": "Últimos dos fines de semana completos de mayo",
    "inicio": 0,
    "fin": 0,
    "colores": { "acento": "#ebc798", "secundario": "#8a5a3a", "luz": "#fff0d8" }
  },
  "patrias": {
    "fiesta": "Fiestas Patrias",
    "nombre": "Chile en ruta",
    "titulo": "De cordillera",
    "remate": "a mar.",
    "fechas": "1 al 25 de septiembre",
    "inicio": 901,
    "fin": 925,
    "colores": { "acento": "#ffe1ab", "secundario": "#d52b1e", "luz": "#2f5fbf" }
  },
  "halloween": {
    "fiesta": "Halloween",
    "nombre": "Bosque de ámbar",
    "titulo": "Una ruta",
    "remate": "con misterio.",
    "fechas": "1 al 31 de octubre",
    "inicio": 1001,
    "fin": 1031,
    "colores": { "acento": "#ffb765", "secundario": "#6b3fa0", "luz": "#ffd9a8" }
  }
};
  if (typeof module !== 'undefined') module.exports = catalogo;
  else globalThis.TEMPORADAS = catalogo;
})();
