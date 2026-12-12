"use strict";

const Partida = (() => {
  const $ = id => document.getElementById(id);
  const posiciones = [".........", "XX.OO....", "XX..O....", "XOXXOOOX.", "XOXXOOOXX", "XXXOO...."];
  const celdas = [];
  let t, turno, tarea = null;
  const numero = n => n.toLocaleString("es-CL");
  function pintar() {
    const fin = Gato.ganador(t);
    const ocupado = tarea !== null;
    celdas.forEach((c, i) => {
      c.textContent = t[i] || i + 1;
      c.dataset.v = t[i];
      c.disabled = !!fin || !!t[i] || ocupado;
      c.setAttribute("aria-label", `Casilla ${i + 1}, ${t[i] || "libre"}`);
    });
    $("g-estado").textContent = fin ? (fin === "empate" ? "Empate." : `Ganó ${fin}.`)
      : ocupado ? `Analizando para ${turno}…` : `Te toca. Juegas con ${turno}.`;
    $("comparar").disabled = $("ceder").disabled = !!fin || ocupado;
    $("cancelar").disabled = !ocupado;
    $("rival").disabled = $("semilla").disabled = $("total").disabled = ocupado;
    $("poda").hidden = $("rival").value !== "Minimax";
  }
  function cancelar() {
    if (tarea === null) return;
    clearTimeout(tarea);
    tarea = null;
    $("avance").textContent = "Simulación cancelada. Puedes mover o pulsar «Juega por mí».";
    pintar();
  }
  function reiniciar() {
    cancelar();
    t = [...posiciones[$("posicion").selectedIndex]].map(v => v === "." ? "" : v);
    turno = t.filter(v => v === "X").length > t.filter(v => v === "O").length ? "O" : "X";
    $("estadisticas").replaceChildren();
    $("avance").textContent = "";
    for (const id of ["g-sin", "g-con", "g-ahorro"]) $(id).textContent = "–";
    pintar();
  }
  function marcar(i) {
    if (!Gato.legales(t).includes(i)) return;
    t[i] = turno;
    turno = Gato.otro(turno);
    $("estadisticas").replaceChildren();
    $("avance").textContent = "";
    pintar();
  }
  function informe(nombre, resultado) {
    return `<div class="tabla" tabindex="0"><table>
      <caption>${nombre} · ${numero(resultado.total)} simulaciones · Elige ${resultado.jugada + 1}</caption>
      <thead><tr><th>Casilla</th><th>Visitas</th><th>Victorias</th><th>Empates</th><th>Derrotas</th><th>Media</th></tr></thead>
      <tbody>${resultado.filas.map(f => `<tr><th>${f.i + 1}</th><td>${f.visitas}</td><td>${f.victorias}</td>
        <td>${f.empates}</td><td>${f.derrotas}</td><td>${f.estimacion.toFixed(3)}</td></tr>`).join("")}</tbody>
      </table></div>`;
  }
  function valido(comparar = false) {
    const rival = $("rival").value;
    if (!comparar && rival === "Minimax") return true;
    return (comparar || rival !== "Azar" ? $("total").reportValidity() : true)
      && $("semilla").reportValidity();
  }
  function ejecutar(comparar) {
    if (tarea !== null || Gato.ganador(t) || !valido(comparar)) return;
    const rival = $("rival").value;
    const semilla = $("semilla").valueAsNumber, total = $("total").valueAsNumber;
    const azar = Gato.azar(t, semilla);
    if (!comparar && rival === "Azar") return marcar(azar);
    if (!comparar && rival === "Minimax") {
      const sin = Gato.minimax(t, turno, false);
      const con = Gato.minimax(t, turno, true);
      $("g-sin").textContent = numero(sin.nodos);
      $("g-con").textContent = numero(con.nodos);
      $("g-ahorro").textContent = Math.round(100 * (1 - con.nodos / sin.nodos)) + " %";
      return marcar(con.jugada);
    }

    const metodos = comparar ? ["Monte Carlo", "MCTS"] : [rival];
    const experimentos = metodos.map(m => Gato.experimento(t, turno, semilla, m === "MCTS"));
    let hechas = 0;
    $("estadisticas").replaceChildren();
    $("avance").textContent = "Iniciando simulaciones…";
    function lote() {
      if (document.hidden) return cancelar();
      const limite = performance.now() + 8;
      do {
        for (const experimento of experimentos) experimento.paso();
        hechas++;
      } while (hechas < total && performance.now() < limite);
      if (hechas < total) {
        $("avance").textContent = `${numero(hechas)} de ${numero(total)} por método`;
        tarea = setTimeout(lote, 0);
        return;
      }
      tarea = null;
      const resultados = experimentos.map(e => e.resultado());
      if (!comparar) return marcar(resultados[0].jugada);
      $("avance").textContent = `Turno de ${turno} · Azar elige ${azar + 1} · Monte Carlo elige ${resultados[0].jugada + 1} · MCTS elige ${resultados[1].jugada + 1}. Detalle por casilla debajo del tablero.`;
      $("estadisticas").innerHTML = `<p>Turno de ${turno} · Semilla ${semilla} · Azar elige ${azar + 1} con 0 simulaciones.</p>`
        + resultados.map((r, i) => informe(metodos[i], r)).join("");
      pintar();
    }
    tarea = setTimeout(lote, 0);
    pintar();
  }
  for (let i = 0; i < 9; i++) {
    const c = document.createElement("button");
    c.onclick = () => {
      if (!valido() || tarea !== null) return;
      marcar(i);
      if (!Gato.ganador(t)) ejecutar(false);
    };
    $("gato").append(c);
    celdas.push(c);
  }
  $("posicion").onchange = reiniciar;
  $("rival").onchange = pintar;
  $("g-reiniciar").onclick = () => { $("posicion").selectedIndex = 0; reiniciar(); };
  $("g-maquina").onclick = () => {
    if (!valido()) return;
    $("g-reiniciar").click();
    ejecutar(false);
  };
  $("ceder").onclick = () => ejecutar(false);
  $("comparar").onclick = () => ejecutar(true);
  $("cancelar").onclick = cancelar;
  window.addEventListener("pagehide", cancelar);
  document.addEventListener("visibilitychange", () => { if (document.hidden) cancelar(); });
  new IntersectionObserver(([entrada]) => {
    if (!entrada.isIntersecting) cancelar();
  }).observe($("juego"));
  reiniciar();
  return { cancelar };
})();
