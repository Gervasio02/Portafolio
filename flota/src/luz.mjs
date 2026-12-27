import {
  Scene, OrthographicCamera, WebGLRenderer, BufferGeometry, Vector3,
  CatmullRomCurve3, LineBasicMaterial, Line
} from 'three';

const road = document.querySelector('.road-art');
const motion = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
if (road && !motion.matches) {
  const canvas = document.querySelector('#goldLight') || document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha:true, antialias:true });
  if (context) illuminate(canvas, context);
}

function illuminate(canvas, context) {
  const renderer = new WebGLRenderer({canvas, context, alpha:true, antialias:true});
  const scene = new Scene();
  const camera = new OrthographicCamera(-1,1,1,-1,.1,10);
  camera.position.z = 3;
  const hero = canvas.parentElement;
  const curve = points => new BufferGeometry().setFromPoints(
    new CatmullRomCurve3(points.map(([x,y]) => new Vector3(x,y,0))).getPoints(240)
  );
  const opening = curve([[-1,-.88],[-.38,-.82],[.46,-.55],[1.15,.16]]);
  // Coordenadas de la línea superior de fondo-carretera.webp.
  const route = curve([[0,638],[210,615],[440,629],[740,657],[930,658],[1190,636],[1480,582]]
    .map(([x,y]) => [x/740-1,1-y/415]));
  const lines = Array.from({length:4}, () => {
    const line = new Line(opening, new LineBasicMaterial({transparent:true,depthWrite:false}));
    scene.add(line);
    return line;
  });
  let frame, last = -Infinity;
  function shine(intro) {
    cancelAnimationFrame(frame);
    if (motion.matches || document.hidden) return;
    const target = intro ? hero : road;
    if (!intro) canvas.removeAttribute('id');
    if (canvas.parentElement !== target) target.append(canvas);
    const geometry = intro ? opening : route;
    const light = document.documentElement.dataset.theme === 'light' && !intro;
    lines.forEach((line,i) => {
      line.geometry = geometry;
      line.material.color.set(light ? '#996517' : '#e5c893');
      line.position.y = -i*(intro ? .012 : .004);
    });
    renderer.setSize(Math.min(target.clientWidth,1800),Math.min(target.clientHeight,1050),false);
    last = performance.now();
    function draw(now) {
      const t = Math.max(0,Math.min(1,(now-last)/1750));
      if (t === 1 || motion.matches || document.hidden) return renderer.clear();
      const k = Math.floor(t*282);
      geometry.setDrawRange(Math.max(0,k-42),Math.min(k,42));
      lines.forEach((line,i) => {
        line.material.opacity = (intro ? .48 : .34)*Math.sin(t*Math.PI)/(i+1);
      });
      renderer.render(scene,camera);
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  }
  const introVisible = () => hero && hero.getBoundingClientRect().bottom > innerHeight*.35;
  shine(Boolean(introVisible()));
  let previous = scrollY;
  let pending;
  function onScroll() {
    clearTimeout(pending);
    if (motion.matches || Math.abs(scrollY-previous) < innerHeight*.32 || introVisible()) return;
    const wait = last + 2300 - performance.now();
    if (wait > 0) {
      pending = setTimeout(onScroll, Math.ceil(wait));
      return;
    }
    previous = scrollY;
    shine(false);
  }
  window.addEventListener('scroll', onScroll, {passive:true});
  motion.addEventListener('change', () => {cancelAnimationFrame(frame);renderer.clear()});
}

// Efectos animados de temporada (comparten este mismo paquete de Three.js).
import './temporada/montaje.mjs';
