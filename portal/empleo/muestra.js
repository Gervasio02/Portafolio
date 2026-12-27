// La muestra: cambia cada pieza por la de su etapa. Todo ocurre en esta página y nada se envía.
const P = window.PIEZAS;
const CLAVE = "muestra-empleo:";
const $ = (s, raiz = document) => raiz.querySelector(s);
const $$ = (s, raiz = document) => [...raiz.querySelectorAll(s)];

function leer(nombre) {
  try { return JSON.parse(localStorage.getItem(CLAVE + nombre)); } catch { return null; }
}
function guardar(nombre, valor) {
  try { localStorage.setItem(CLAVE + nombre, JSON.stringify(valor)); } catch { /* sin almacenamiento, dura lo que dura la página */ }
}

const nuevo = () => ({ version: P.version, etapas: { ...P.inicial }, hecho: [] });
let muestra = leer("estado");
const sirve = muestra?.version === P.version && Array.isArray(muestra.hecho) && Object.keys(P.inicial).every((id) => Object.hasOwn(P.avisos[id].etapas, muestra.etapas?.[id]));
if (!sirve) muestra = nuevo();
let guia = { paso: 0, abierta: false, hechos: {} };
const guiaVieja = leer("guia");
if (sirve && Number.isInteger(guiaVieja?.paso) && guiaVieja.hechos) guia = guiaVieja;

const ids = Object.keys(P.avisos);
const etapa = (id) => muestra.etapas[id];
const pieza = (id) => P.avisos[id].etapas[etapa(id)];
const enEtapa = (e) => ids.filter((id) => etapa(id) === e).sort((a, b) => P.avisos[b].nota - P.avisos[a].nota);
const cuantos = (n, uno, varios) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);
const enumerar = (c) => (c.length < 2 ? c.join("") : `${c.slice(0, -1).join(", ")} y ${c.at(-1)}`);
const anunciar = (texto) => ($("#anuncio").textContent = texto);
let abierta = "";

// --- Lo que se ve ---

function pintarHoy() {
  const items = ids.filter((id) => pieza(id).pendiente)
    .sort((a, b) => (pieza(b).cita ? 1 : 0) - (pieza(a).cita ? 1 : 0) || P.avisos[a].inicio.localeCompare(P.avisos[b].inicio)).map((id) => pieza(id).pendiente);
  const cartas = enEtapa("preparado");
  if (cartas.length) {
    const li = document.createElement("li");
    li.className = "carta";
    li.innerHTML = '<h2></h2><p></p><a href="#carpeta-carta">Abrir la carpeta</a>';
    $("h2", li).textContent = cartas.length === 1 ? "Decide una carta" : `Decide ${cartas.length} cartas`;
    $("p", li).textContent = `${enumerar(cartas.map((id) => P.avisos[id].empresa))}. Ninguna sale mientras no la apruebes.`;
    items.push(li.outerHTML);
  }
  $(".tareas").innerHTML = items.join("") || '<li class="cerrados"><h2>Estás al día</h2><p>No hay cartas, correos ni entrevistas pendientes.</p></li>';
  $(".cuenta").textContent = items.length ? cuantos(items.length, "cosa te espera", "cosas te esperan") : "Nada te espera";
}

function pintarSemana() {
  const citas = ids.filter((id) => pieza(id).cita).sort((a, b) => P.avisos[a].inicio.localeCompare(P.avisos[b].inicio));
  $$(".dia").forEach((dia, i) => {
    $("ul, .libre", dia)?.remove();
    const suyas = citas.filter((id) => pieza(id).cita.dia === i).map((id) => pieza(id).cita.html).join("");
    dia.insertAdjacentHTML("beforeend", suyas ? `<ul>${suyas}</ul>` : '<p class="libre">Libre</p>');
  });
}

function pintarCajon() {
  const de = (estados) => ids.filter((id) => estados.includes(pieza(id).estado))
    .sort((a, b) => (pieza(a).estado === "candidato" ? P.avisos[b].puntaje - P.avisos[a].puntaje : P.avisos[b].nota - P.avisos[a].nota));
  for (const [clave, { grupos }] of Object.entries(P.carpetas)) {
    const enlace = $(`.pestanas .${clave} a`);
    $("b", enlace).textContent = grupos.reduce((n, [, estados]) => n + de(estados).length, 0);
    if (clave === abierta) enlace.setAttribute("aria-current", "true");
    else enlace.removeAttribute("aria-current");
  }
  const carpeta = $("#cajon .carpeta");
  const { nombre, grupos } = P.carpetas[abierta];
  const dentro = grupos.map(([titulo, estados, vacio]) => {
    const suyos = de(estados);
    if (!suyos.length) return vacio ? `<p class="vacio">${vacio}</p>` : "";
    return `<section class="grupo"><h3>${titulo} <span>${suyos.length}</span></h3><ul class="hojas">${suyos.map((id) => pieza(id).hoja).join("")}</ul></section>`;
  }).join("");
  carpeta.className = `carpeta ${abierta}`;
  carpeta.innerHTML = `<h3 class="lector">Carpeta ${nombre}</h3>${dentro}${dentro.includes('class="hoja"') ? '<p class="nota-pie">La nota y sus razones son la opinión del agente, no del portal.</p>' : ""}`;
}

function pintarCorrida() {
  const n = (e) => enEtapa(e).length;
  const hara = [];
  const envios = n("aprobado") + n("contestada");
  if (envios) hara.push(`enviar ${cuantos(envios, "texto que aprobaste", "textos que aprobaste")}`);
  if (n("interesante")) hara.push(`escribir ${cuantos(n("interesante"), "carta", "cartas")}`);
  if (n("candidato")) hara.push(`leer ${cuantos(n("candidato"), "aviso", "avisos")}`);
  hara.push("revisar el correo");
  const quietas = n("preparado");
  $("#corrida-plan").textContent = `Va a ${enumerar(hara)}.${quietas ? ` ${quietas === 1 ? "La carta que no has aprobado se queda" : `Las ${quietas} cartas que no has aprobado se quedan`} donde ${quietas === 1 ? "está" : "están"}.` : ""}`;
  $("#corrida-hecho").hidden = !muestra.hecho.length;
  $("#corrida-hecho ol").replaceChildren(...muestra.hecho.map((texto) => Object.assign(document.createElement("li"), { textContent: texto })));
}

function pintar() {
  const casa = $("main");
  const tarjeta = $("#guia");
  casa.insertBefore(tarjeta, $("#inicio")); // la guía sale antes de rehacer lo que la rodea
  const id = /^#aviso-(\d+)$/.exec(location.hash)?.[1];
  const aviso = id && P.avisos[id] ? id : null;
  const carpeta = /^#carpeta-(\w+)$/.exec(location.hash)?.[1];
  if (Object.hasOwn(P.carpetas, carpeta ?? "")) abierta = carpeta;
  if (!abierta) abierta = enEtapa("preparado").length + enEtapa("aprobado").length ? "carta" : "encontrados";
  $("#inicio").hidden = Boolean(aviso);
  $("#ficha").hidden = !aviso;
  $("#lugar").hidden = $("#empezar").hidden = Boolean(aviso);
  $("#ficha").innerHTML = aviso ? pieza(aviso).ficha : "";
  document.title = `${aviso ? P.avisos[aviso].titulo : "Agente de empleo"}: muestra del archivador`;
  if (aviso) {
    $("#ficha h1").tabIndex = -1;
  } else {
    pintarHoy();
    pintarSemana();
    pintarCajon();
    pintarCorrida();
  }
  pintarGuia();
  return aviso;
}

const irA = (elemento) => {
  elemento.focus({ preventScroll: true });
  elemento.scrollIntoView({ block: "start" });
};

// --- El recorrido ---

const tarjeta = $("#guia");
const pasos = $$("[data-paso]", tarjeta);
const botonGuia = $(".abrir-guia");

function pintarGuia() {
  $$(".senalado").forEach((e) => e.classList.remove("senalado"));
  tarjeta.hidden = !guia.abierta;
  botonGuia.setAttribute("aria-expanded", String(guia.abierta));
  botonGuia.textContent = !guia.abierta && guia.paso > 0 && guia.paso < pasos.length ? "Seguir el recorrido" : "Guía";
  if (!guia.abierta) return;
  const terminada = guia.paso >= pasos.length;
  const paso = pasos[guia.paso];
  pasos.forEach((p) => (p.hidden = p !== paso));
  $("#guia-seguir").hidden = terminada;
  $("#guia-seguir").textContent = guia.hechos[paso?.dataset.paso] ? "Seguir" : "Saltar este paso";
  $("#guia-seguir").classList.toggle("principal", Boolean(guia.hechos[paso?.dataset.paso]));
  $("#guia-atras").hidden = guia.paso === 0;
  $("#guia-cuenta").textContent = terminada ? "Terminaste. Puedes seguir probando o reiniciar la muestra." : `Paso ${guia.paso + 1} de ${pasos.length}.${guia.hechos[paso.dataset.paso] ? " Este ya está hecho." : ""}`;
  if (terminada) return;
  const visible = (id) => { const e = document.getElementById(id); return e && !e.closest("[hidden]") ? e : null; };
  const senala = visible(paso.dataset.senala) || (paso.dataset.paso === "corrida" ? visible("decision") : null) || (paso.dataset.paso === "decidir" ? visible("cajon") : null);
  if (senala) {
    if (senala.closest(".mesa")) senala.prepend(tarjeta);
    else (senala.id === "decision" && paso.dataset.paso === "decidir" && $("#ficha .carta-escrita") || senala).before(tarjeta); // antes de la carta: primero se lee
    senala.classList.add("senalado");
  }
  const enlace = $(".ir", paso);
  const carpeta = /^#carpeta-(\w+)$/.exec(enlace.getAttribute("href"))?.[1];
  enlace.hidden = Boolean(senala && (senala.id !== "cajon" || carpeta === abierta));
}

function moverGuia(paso) {
  guia = { ...guia, paso, abierta: true };
  guardar("guia", guia);
  pintar();
  irA(guia.paso >= pasos.length ? $("#guia-cerrar") : $("h3", pasos[guia.paso]));
  tarjeta.scrollIntoView({ block: "start" });
  anunciar($("#guia-cuenta").textContent);
}

/** Marca un paso hecho. Si era el que estaba a la vista, avanza y devuelve true. */
function cumplir(...claves) {
  for (const c of claves) guia.hechos[c] = true;
  guardar("guia", guia);
  if (!guia.abierta || !claves.includes(pasos[guia.paso]?.dataset.paso)) return false;
  const sigue = pasos.findIndex((p, i) => i > guia.paso && !guia.hechos[p.dataset.paso]);
  moverGuia(sigue === -1 ? pasos.length : sigue);
  return true;
}

function cerrarGuia() {
  guia.abierta = false;
  guardar("guia", guia);
  pintar();
  botonGuia.focus();
}

function abrirGuia() {
  if (guia.paso >= pasos.length) return moverGuia(0);
  const falta = pasos.findIndex((p, i) => i >= guia.paso && !guia.hechos[p.dataset.paso]);
  moverGuia(falta === -1 ? 0 : falta);
}

botonGuia.addEventListener("click", () => (guia.abierta ? cerrarGuia() : abrirGuia()));
$("#empezar").addEventListener("click", abrirGuia);
$("#guia-cerrar").addEventListener("click", cerrarGuia);
$("#guia-repetir").addEventListener("click", () => { guia.hechos = {}; moverGuia(0); });
$("#guia-atras").addEventListener("click", () => moverGuia(Math.max(0, guia.paso - 1)));
$("#guia-seguir").addEventListener("click", () => moverGuia(guia.paso + 1));
tarjeta.addEventListener("keydown", (e) => e.key === "Escape" && cerrarGuia());

// --- Lo que hace la persona, y lo que hace el agente ---

function decidir(id, destino) {
  if (!Object.hasOwn(P.avisos[id].etapas, destino)) return;
  const antes = etapa(id);
  muestra.etapas[id] = destino;
  guardar("estado", muestra);
  const enSemana = !$("#inicio").hidden;
  pintar();
  const quien = P.avisos[id].empresa;
  const dicho = { aprobado: `Aprobaste la carta a ${quien}.`, no: `Rechazaste la carta a ${quien}.`, preparado: `Quitaste la aprobación de la carta a ${quien}.`,
    interesante: `El agente va a escribir la carta para ${quien}.`, contestada: `Aprobaste la respuesta a ${quien}.`, confirmada: `Confirmaste la hora con ${quien}.` }[destino];
  const avanza = cumplir(...(antes === "preparado" ? ["decidir"] : destino === "confirmada" ? ["semana"] : []));
  if (!avanza) {
    if (enSemana) $(`#semana a[href="#aviso-${id}"]`)?.focus();
    else irA($("#decision h2") || $("#ficha h1"));
  }
  anunciar(`Simulación. ${dicho}${avanza ? ` ${$("#guia-cuenta").textContent}` : ""}`);
}

function correr() {
  const hecho = [];
  const orden = ["contestada", "aprobado", "postulado", "interesante", "candidato"];
  const antes = { ...muestra.etapas };
  for (const e of orden) {
    for (const id of ids.filter((x) => antes[x] === e)) {
      const paso = P.avisos[id].etapas[e].corrida;
      if (!paso) continue;
      muestra.etapas[id] = paso.a;
      hecho.push(paso.dice);
    }
  }
  if (!hecho.length) hecho.push("Revisó los portales y el correo. No había nada nuevo.");
  const quietas = ids.filter((id) => antes[id] === "preparado").length;
  if (quietas) hecho.push(quietas === 1 ? "No tocó 1 carta: todavía no la apruebas." : `No tocó ${quietas} cartas: todavía no las apruebas.`);
  muestra.hecho = hecho;
  guardar("estado", muestra);
  if (location.hash !== "#corrida") history.pushState(null, "", "#corrida");
  pintar();
  if (!cumplir("corrida")) irA($("#corrida-titulo"));
  anunciar(`Simulación. ${hecho.join(" ")}`);
}

function reiniciar() {
  muestra = nuevo();
  guia = { paso: 0, abierta: false, hechos: {} };
  guardar("estado", muestra);
  guardar("guia", guia);
  abierta = "";
  history.replaceState(null, "", location.pathname + location.search);
  pintar();
  $("#reiniciar").focus();
  anunciar("La muestra volvió al principio.");
}

document.addEventListener("click", async (e) => {
  const boton = e.target.closest("button");
  if (e.target.closest(".saltar")) {
    e.preventDefault();
    irA($("main"));
  } else if (boton?.dataset.accion) decidir(boton.dataset.aviso, boton.dataset.accion);
  else if (boton && "corrida" in boton.dataset) correr();
  else if (boton?.dataset.copiar && !boton.dataset.ocupado) {
    const texto = boton.textContent;
    boton.dataset.ocupado = "1";
    try {
      await navigator.clipboard.writeText(document.getElementById(boton.dataset.copiar).textContent);
      boton.textContent = "Copiado";
    } catch {
      boton.textContent = "No se pudo copiar";
    }
    anunciar(boton.textContent);
    setTimeout(() => { boton.textContent = texto; delete boton.dataset.ocupado; }, 2000);
  }
});
$("#reiniciar").addEventListener("click", reiniciar);

/** Al cambiar de lugar: el foco llega a lo que se abrió y la guía se entera. */
function llegar(alCargar) {
  const desdeCarpetas = document.activeElement?.closest(".pestanas");
  const antes = abierta;
  const aviso = pintar();
  let paso = [];
  if (aviso) {
    const estado = pieza(aviso).estado;
    paso = ["candidato", "interesante", "quizas"].includes(estado) ? ["leer"] : estado === "preparado" ? ["leer", "carta"] : [];
    if (estado === "preparado" && pasos[guia.paso]?.dataset.paso === "leer") paso = ["leer"];
  } else if (abierta === "cerrados" && location.hash === "#carpeta-cerrados") paso = ["cerrados"];
  if (paso.length && cumplir(...paso)) return;
  if (alCargar && !location.hash) return;
  if (aviso) irA($("#ficha h1"));
  else if (location.hash.startsWith("#carpeta-")) {
    if (!desdeCarpetas) irA($("#cajon-titulo"));
    else if (antes !== abierta) anunciar(`Carpeta ${P.carpetas[abierta].nombre}`);
  } else {
    const destino = location.hash && document.getElementById(location.hash.slice(1));
    if (destino && !destino.closest("[hidden]")) irA($("h1, h2", destino) || destino);
    else scrollTo(0, 0);
  }
}

$$("#hoy-titulo, #semana-titulo, #cajon-titulo, #fuentes-titulo").forEach((t) => (t.tabIndex = -1));
$$("#muestra .botones, .abrir-guia").forEach((e) => (e.hidden = false));
addEventListener("hashchange", () => llegar(false));
llegar(true);
