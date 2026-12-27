// Motor liviano de efectos de temporada para Rentacar.
// Un solo lienzo WebGL por portada. Las partículas se animan en la GPU:
// la CPU solo actualiza el reloj, así el costo por cuadro es mínimo.
import * as THREE from 'three';

const RUIDO = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x), u.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
`;

const SPRITE = `
uniform sampler2D uAtlas;
vec4 sprite(float shape, vec2 pc, float rot, float flip){
  vec2 uv = pc - .5;
  uv.x /= max(abs(flip), .12);
  float c = cos(rot), s = sin(rot);
  uv = mat2(c,-s,s,c) * uv + .5;
  if(uv.x<0. || uv.y<0. || uv.x>1. || uv.y>1.) return vec4(0.);
  float col = mod(shape,4.), row = floor(shape/4.);
  return texture2D(uAtlas, vec2((col+uv.x)/4., 1.-(row+uv.y)/4.));
}
`;

// ---------- Atlas de formas (se dibuja una vez, 512×512) ----------
export const FORMA = {
  punto:0, copo:1, corazon:2, petalo:3, hoja:4, confeti:5, destello:6, bokeh:7,
  burbuja:8, copihue:9, brasa:10, disco:11, estrella:12, roble:13, ojos:14, serpentina:15
};

let atlasCache;
function atlas() {
  if (atlasCache) return atlasCache;
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S * 4;
  const g = c.getContext('2d');
  const celda = (i, fn) => { g.save(); g.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2); fn(g); g.restore(); };
  const radial = (r, paradas) => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); paradas.forEach(([o, a]) => gr.addColorStop(o, `rgba(255,255,255,${a})`)); return gr; };
  const corazon = (s) => { g.beginPath(); g.moveTo(0, 40 * s); g.bezierCurveTo(-62 * s, -2 * s, -36 * s, -50 * s, 0, -22 * s); g.bezierCurveTo(36 * s, -50 * s, 62 * s, -2 * s, 0, 40 * s); g.closePath(); };

  celda(0, () => { g.fillStyle = radial(54, [[0, 1], [.3, .6], [1, 0]]); g.beginPath(); g.arc(0, 0, 54, 0, 7); g.fill(); });
  celda(1, () => {
    g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = 6;
    for (let k = 0; k < 6; k++) {
      g.save(); g.rotate(k * Math.PI / 3); g.beginPath();
      g.moveTo(0, 0); g.lineTo(0, -46);
      g.moveTo(0, -18); g.lineTo(-12, -30); g.moveTo(0, -18); g.lineTo(12, -30);
      g.moveTo(0, -32); g.lineTo(-8, -41); g.moveTo(0, -32); g.lineTo(8, -41);
      g.stroke(); g.restore();
    }
    g.fillStyle = radial(20, [[0, .95], [1, 0]]); g.beginPath(); g.arc(0, 0, 20, 0, 7); g.fill();
  });
  celda(2, () => { corazon(1); const gr = g.createRadialGradient(-16, -18, 2, 0, 0, 60); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#c9c9c9'); g.fillStyle = gr; g.fill(); });
  celda(3, () => {
    g.beginPath(); g.moveTo(0, -46); g.bezierCurveTo(36, -36, 40, 26, 0, 46); g.bezierCurveTo(-40, 26, -36, -36, 0, -46);
    const gr = g.createRadialGradient(-6, 4, 4, 0, 0, 50); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#bdbdbd'); g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -38); g.quadraticCurveTo(6, 0, 0, 40); g.stroke();
  });
  celda(4, () => {
    const p = [[0,-50],[8,-28],[24,-36],[18,-14],[44,-18],[30,0],[42,8],[18,10],[22,30],[4,20],[2,46],[-2,46],[-4,20],[-22,30],[-18,10],[-42,8],[-30,0],[-44,-18],[-18,-14],[-24,-36],[-8,-28]];
    g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
    g.fillStyle = '#e8e8e8'; g.fill();
    g.strokeStyle = '#9d9d9d'; g.lineWidth = 2.4; g.beginPath();
    [[0,-44],[36,-14],[-36,-14],[18,24],[-18,24]].forEach(([x, y]) => { g.moveTo(0, 38); g.lineTo(x * .8, y * .8); }); g.stroke();
  });
  celda(5, () => { const gr = g.createLinearGradient(-16, 0, 16, 0); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#b8b8b8'); g.fillStyle = gr; g.beginPath(); g.roundRect(-14, -30, 28, 60, 4); g.fill(); });
  celda(6, () => {
    g.fillStyle = radial(30, [[0, .9], [1, 0]]); g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -52);
    g.quadraticCurveTo(5, -5, 52, 0); g.quadraticCurveTo(5, 5, 0, 52); g.quadraticCurveTo(-5, 5, -52, 0); g.quadraticCurveTo(-5, -5, 0, -52); g.fill();
  });
  celda(7, () => {
    g.filter = 'blur(2px)';
    g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.arc(0, 0, 44, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 44, 0, 7); g.stroke();
    g.filter = 'none';
  });
  celda(8, () => {
    g.fillStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.arc(0, 0, 42, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 42, 0, 7); g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.arc(0, 0, 30, 3.6, 4.4); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(14, -20, 4, 0, 7); g.fill();
  });
  celda(9, () => {
    g.beginPath(); g.moveTo(0, -48);
    g.bezierCurveTo(-22, -40, -24, 8, -34, 40); g.lineTo(-20, 33); g.lineTo(-11, 45); g.lineTo(0, 35); g.lineTo(11, 45); g.lineTo(20, 33); g.lineTo(34, 40);
    g.bezierCurveTo(24, 8, 22, -40, 0, -48);
    const gr = g.createLinearGradient(0, -48, 0, 45); gr.addColorStop(0, '#a8a8a8'); gr.addColorStop(.55, '#fff'); gr.addColorStop(1, '#ececec'); g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-8, -30); g.quadraticCurveTo(-14, 10, -18, 34); g.moveTo(8, -30); g.quadraticCurveTo(14, 10, 18, 34); g.stroke();
  });
  celda(10, () => { g.fillStyle = radial(50, [[0, 1], [.14, .95], [.4, .3], [1, 0]]); g.beginPath(); g.arc(0, 0, 50, 0, 7); g.fill(); });
  celda(11, () => { const gr = g.createRadialGradient(-6, -6, 2, 0, 0, 26); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#c4c4c4'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 24, 0, 7); g.fill(); });
  celda(12, () => {
    g.fillStyle = radial(34, [[0, .6], [1, 0]]); g.beginPath(); g.arc(0, 0, 34, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 17 : 42, a = -Math.PI / 2 + k * Math.PI / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill();
  });
  celda(13, () => {
    g.beginPath();
    for (let k = 0; k <= 40; k++) { const t = k / 40, y = -46 + t * 88, w = Math.sin(t * Math.PI) * (26 + 6 * Math.sin(t * Math.PI * 7)); g.lineTo(w, y); }
    for (let k = 40; k >= 0; k--) { const t = k / 40, y = -46 + t * 88, w = Math.sin(t * Math.PI) * (26 + 6 * Math.sin(t * Math.PI * 7)); g.lineTo(-w, y); }
    g.fillStyle = '#e4e4e4'; g.fill();
    g.strokeStyle = '#9a9a9a'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, -42); g.lineTo(0, 48); g.stroke();
  });
  celda(14, () => {
    for (const x of [-22, 22]) {
      g.save(); g.translate(x, 0);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 24); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 24, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0, 13, 7, x < 0 ? .25 : -.25, 0, 7); g.fill();
      g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.ellipse(0, 0, 2.4, 6.5, 0, 0, 7); g.fill();
      g.restore();
    }
  });
  celda(15, () => {
    g.strokeStyle = '#fff'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath();
    for (let y = -46; y <= 46; y += 2) g.lineTo(16 * Math.sin(y * .16), y);
    g.stroke();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  atlasCache = tex;
  return tex;
}

// SVG → textura (para figuras: trineo, cupido, murciélagos…)
export function texturaSVG(svg, ancho, alto) {
  const c = document.createElement('canvas');
  c.width = Math.round(ancho * 2); c.height = Math.round(alto * 2);
  const tex = new THREE.CanvasTexture(c);
  const img = new Image();
  img.onload = () => { c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); tex.needsUpdate = true; };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return tex;
}

const colores = new Map();
// Los colores se tratan como sRGB crudo (salida lineal): se ven igual que en CSS sin apagar la
// gestión de color global, que también usa el destello dorado de luz.mjs.
const color = (v) => { if (!colores.has(v)) colores.set(v, new THREE.Color().setStyle(v, THREE.LinearSRGBColorSpace)); return colores.get(v); };
const elegir = (lista) => lista[(Math.random() * lista.length) | 0];

// ---------- Escena ----------
export class Escena {
  // suave: intensidad reducida elegida en Apariencia (menos partículas y estallidos).
  constructor(host, { suave = false } = {}) {
    this.host = host; this.suave = suave;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'efectos';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.append(this.canvas);
    this.reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
    this.u = { uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uDpr: { value: 1 }, uMouse: { value: new THREE.Vector2(-1e4, -1e4) } };
    this.sistemas = []; this.t = 0; this.calidad = 1; this.enVista = true;
    this.stats = { fps: 60, llamadas: 0, particulas: 0, ms: 0 };
    this.punteros = new Set();
    this._cuadros = 0; this._desde = performance.now(); this._msAcum = 0;
    this.medir();
    this.ro = new ResizeObserver(() => this.medir()); this.ro.observe(host);
    this.io = new IntersectionObserver(([e]) => { this.enVista = e.isIntersecting; }); this.io.observe(host);
    this._mover = (e) => {
      const r = host.getBoundingClientRect(), x = e.clientX - r.left, y = r.height - (e.clientY - r.top);
      this.u.uMouse.value.set(x, y); this.punteros.forEach(fn => fn(x, y));
    };
    this._salir = () => this.u.uMouse.value.set(-1e4, -1e4);
    host.addEventListener('pointermove', this._mover); host.addEventListener('pointerleave', this._salir);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }
  get w() { return this.u.uRes.value.x; }
  get h() { return this.u.uRes.value.y; }
  medir() {
    const r = this.host.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    this.movil = w < 700;
    this.factor = (this.movil ? .55 : 1) * (this.suave ? .45 : 1);
    const dpr = Math.min(devicePixelRatio || 1, this.movil ? 1.25 : 1.5);
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    this.camera.right = w; this.camera.top = h; this.camera.updateProjectionMatrix();
    this.u.uRes.value.set(w, h); this.u.uDpr.value = dpr;
    this.sistemas.forEach(s => s.resize?.(w, h));
  }
  agregar(sistema, ...objetos) { this.sistemas.push(sistema); objetos.forEach(o => this.scene.add(o)); return sistema; }
  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    if (!this.enVista || document.hidden || this.pausado) { this.ultimo = null; return; }
    if (this.reducido && this.t > 0) return; // un solo cuadro quieto
    const dt = this.ultimo == null ? 1 / 60 : Math.min(.05, (now - this.ultimo) / 1000);
    this.ultimo = now;
    this.t += this.reducido ? 6 : dt;
    this.u.uTime.value = this.t;
    const t0 = performance.now();
    for (const s of this.sistemas) s.update?.(this.t, dt);
    this.renderer.render(this.scene, this.camera);
    this._msAcum += performance.now() - t0;
    this.stats.llamadas = this.renderer.info.render.calls;
    this._cuadros++;
    if (now - this._desde > 1000) {
      this.stats.fps = Math.round(this._cuadros * 1000 / (now - this._desde));
      this.stats.ms = this._msAcum / this._cuadros;
      this._cuadros = 0; this._desde = now; this._msAcum = 0;
      // Calidad adaptativa: compara con la tasa estable del propio equipo (60, 120 o 30 Hz en ahorro de
      // batería) y solo recorta si cae bajo el 75 % de ella durante dos segundos seguidos. Piso: 50 %.
      this._mejor = Math.max(this._mejor || 0, this.stats.fps);
      const sufre = this.stats.fps < this._mejor * .75 && this.stats.fps < 50;
      this._malos = sufre ? (this._malos || 0) + 1 : 0;
      if (this._malos >= 2 && this.calidad > .5) { this.calidad = Math.max(.5, this.calidad * .8); this._malos = 0; this.sistemas.forEach(s => s.calidad?.(this.calidad)); }
    }
    this.stats.particulas = this.sistemas.reduce((n, s) => n + (s.activas?.() || 0), 0);
  }
  limpiar() {
    this.sistemas.forEach(s => s.dispose?.());
    this.sistemas = []; this.punteros.clear(); this.scene.clear(); this.calidad = 1;
  }
  destruir() {
    cancelAnimationFrame(this.raf); this.limpiar(); this.ro.disconnect(); this.io.disconnect();
    this.host.removeEventListener('pointermove', this._mover); this.host.removeEventListener('pointerleave', this._salir);
    this.renderer.dispose(); this.canvas.remove();
  }
}

// ---------- Campo de partículas (nieve, pétalos, burbujas, brasas…) ----------
const VS_CAMPO = `
uniform float uTime,uDpr,uDir,uSway,uSwayFreq,uSpin,uTwinkle,uTwinklePow,uOpacity,uRepel,uDrift,uFlip,uMorph,uMorphSize,uStatic;
uniform vec2 uRes,uSize,uSpeed,uMouse,uMorphCenter;
uniform vec4 uArea;
attribute vec4 aSeed; attribute vec3 aColor; attribute float aShape;
varying vec3 vColor; varying float vAlpha,vRot,vFlip,vShape;
void main(){
  float z=position.z;
  float size=mix(uSize.x,uSize.y,aSeed.y)*mix(.45,1.,z);
  vec2 a0=uArea.xy*uRes, a1=uArea.zw*uRes, span=a1-a0;
  float speed=mix(uSpeed.x,uSpeed.y,aSeed.x)*mix(.4,1.,z);
  float travel=span.y+size*2.;
  float y=position.y*travel+uDir*speed*uTime;
  y = uStatic>.5 ? a0.y+position.y*span.y : mod(y,travel)+a0.y-size;
  float x=position.x*(span.x+size*2.)+uDrift*mix(.45,1.,z);
  x+=sin(uTime*uSwayFreq*mix(.6,1.4,aSeed.z)+aSeed.w*6.2831)*uSway*mix(.4,1.,z);
  x = uStatic>.5 ? a0.x+position.x*span.x : mod(x,span.x+size*2.)+a0.x-size;
  vec2 p=vec2(x,y);
  if(uRepel>0.){ vec2 d=p-uMouse; float l=length(d); if(l<uRepel) p+=d/max(l,1.)*(uRepel-l)*.7; }
  if(uMorph>0.){
    float t=aSeed.x*6.28318;
    vec2 h=vec2(16.*pow(sin(t),3.),13.*cos(t)-5.*cos(2.*t)-2.*cos(3.*t)-cos(4.*t))/17.;
    vec2 tgt=uMorphCenter*uRes+h*uMorphSize+(aSeed.zw-.5)*uMorphSize*.12;
    p=mix(p,tgt,uMorph*smoothstep(0.,.5,z+.15));
    size=mix(size,mix(uSize.x,uSize.y,aSeed.y)*1.15,uMorph);
  }
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,0.,1.);
  gl_PointSize=size*uDpr;
  vRot=aSeed.w*6.2831+uTime*uSpin*(aSeed.z-.5)*2.;
  vFlip=uFlip>.5?cos(uTime*1.6*mix(.5,1.5,aSeed.y)+aSeed.x*9.):1.;
  float tw=1.;
  if(uTwinkle>0.){ float s=.5+.5*sin(uTime*mix(1.2,3.5,aSeed.y)+aSeed.z*40.); tw=mix(1.-uTwinkle,1.,pow(s,uTwinklePow)); }
  float ef=uStatic>.5?1.:smoothstep(a0.y-size,a0.y+size*2.,p.y)*(1.-smoothstep(a1.y-size*2.,a1.y+size,p.y));
  vAlpha=uOpacity*mix(mix(.3,1.,z),1.,uMorph)*tw*mix(ef,1.,uMorph);
  vColor=aColor; vShape=aShape;
}`;
const FS_CAMPO = `
varying vec3 vColor; varying float vAlpha,vRot,vFlip,vShape;
${SPRITE}
void main(){
  vec4 t=sprite(vShape,gl_PointCoord,vRot,vFlip);
  float a=t.a*vAlpha; if(a<.004) discard;
  gl_FragColor=vec4(t.rgb*vColor*(vFlip<0.?.72:1.),a);
}`;

export class Campo {
  constructor(esc, o) {
    this.esc = esc; this.o = o;
    const n = this.n = Math.max(1, Math.round(o.cantidad * (o.fijo ? 1 : esc.factor)));
    const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4), col = new Float32Array(n * 3), shp = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const z = o.plano ? 1 : Math.random();
      pos.set([Math.random(), Math.random(), z], i * 3);
      seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
      const e = o.elegir ? o.elegir(z, i) : {};
      const c = color(e.color ?? elegir(o.colores || ['#ffffff']));
      col.set([c.r, c.g, c.b], i * 3);
      shp[i] = e.forma ?? elegir(o.formas || [0]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aShape', new THREE.BufferAttribute(shp, 1));
    const U = esc.u, v2 = (a) => new THREE.Vector2(a[0], a[1]);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: U.uTime, uRes: U.uRes, uDpr: U.uDpr, uMouse: U.uMouse, uAtlas: { value: atlas() },
        uSize: { value: v2(o.tam || [6, 12]) }, uSpeed: { value: v2(o.velocidad || [0, 0]) },
        uDir: { value: o.sube ? 1 : -1 }, uSway: { value: o.vaiven ?? 0 }, uSwayFreq: { value: o.frecuencia ?? .8 },
        uSpin: { value: o.giro ?? 0 }, uTwinkle: { value: o.titilar ?? 0 }, uTwinklePow: { value: o.titilarPotencia ?? 1 },
        uOpacity: { value: o.opacidad ?? 1 }, uRepel: { value: o.repeler ?? 0 }, uDrift: { value: 0 },
        uFlip: { value: o.voltear ? 1 : 0 }, uMorph: { value: 0 }, uMorphSize: { value: 120 },
        uMorphCenter: { value: v2(o.centroForma || [.65, .6]) }, uStatic: { value: o.quieto ? 1 : 0 },
        uArea: { value: new THREE.Vector4(...(o.area || [0, 0, 1, 1])) }
      },
      vertexShader: VS_CAMPO, fragmentShader: FS_CAMPO,
      transparent: true, depthTest: false, depthWrite: false,
      blending: o.brillo ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.obj = new THREE.Points(geo, this.mat);
    this.obj.frustumCulled = false; this.obj.renderOrder = o.capa ?? 1;
    this.deriva = 0; this.q = 1;
    esc.agregar(this, this.obj);
  }
  get u() { return this.mat.uniforms; }
  update(t, dt) {
    const v = typeof this.o.viento === 'function' ? this.o.viento(t) : (this.o.viento || 0);
    this.deriva += v * dt; this.u.uDrift.value = this.deriva;
    this.o.cada?.(t, dt, this);
  }
  calidad(q) { this.q = q; this.obj.geometry.setDrawRange(0, Math.max(1, Math.round(this.n * q))); }
  activas() { return Math.round(this.n * this.q); }
  dispose() { this.obj.geometry.dispose(); this.mat.dispose(); }
}

// ---------- Chispas: estallidos, estelas y fuegos artificiales ----------
const VS_CHISPAS = `
uniform float uTime,uDpr,uGravity,uDrag,uFlicker;
attribute vec2 aVel; attribute float aBirth,aLife,aSize,aShape,aSpin; attribute vec3 aColor;
varying vec3 vColor; varying float vAlpha,vRot,vShape;
void main(){
  float age=uTime-aBirth;
  vColor=aColor; vShape=aShape; vRot=aSpin*age;
  if(age<0.||age>aLife){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; vAlpha=0.; return; }
  float k=uDrag>0.?(1.-exp(-uDrag*age))/uDrag:age;
  vec2 p=position.xy+aVel*k-vec2(0.,.5*uGravity*age*age);
  float l=age/aLife;
  vAlpha=pow(1.-l,1.3);
  if(uFlicker>0.){ float f=step(.45,fract(sin(aBirth*91.7+floor(age*24.)*13.1)*43758.5)); vAlpha*=mix(1.,f,uFlicker*smoothstep(.35,.6,l)); }
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,0.,1.);
  gl_PointSize=aSize*uDpr*mix(1.,.45,l);
}`;
const FS_CHISPAS = `
varying vec3 vColor; varying float vAlpha,vRot,vShape;
${SPRITE}
void main(){ vec4 t=sprite(vShape,gl_PointCoord,vRot,1.); float a=t.a*vAlpha; if(a<.004) discard; gl_FragColor=vec4(t.rgb*vColor,a); }`;

export class Chispas {
  constructor(esc, o = {}) {
    this.esc = esc; this.max = Math.round((o.max || 600) * (esc.movil ? .7 : 1) * (esc.suave ? .6 : 1)); this.i = 0;
    const m = this.max, geo = new THREE.BufferGeometry();
    const at = (k, n) => { const a = new THREE.BufferAttribute(new Float32Array(m * n), n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); return a; };
    this.a = { pos: at('position', 3), vel: at('aVel', 2), birth: at('aBirth', 1), life: at('aLife', 1), col: at('aColor', 3), size: at('aSize', 1), shape: at('aShape', 1), spin: at('aSpin', 1) };
    this.a.birth.array.fill(-1e4); this.a.life.array.fill(1);
    const U = esc.u;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uDpr: U.uDpr, uAtlas: { value: atlas() }, uGravity: { value: o.gravedad ?? 0 }, uDrag: { value: o.arrastre ?? 0 }, uFlicker: { value: o.parpadeo ?? 0 } },
      vertexShader: VS_CHISPAS, fragmentShader: FS_CHISPAS, transparent: true, depthTest: false, depthWrite: false,
      blending: o.brillo === false ? THREE.NormalBlending : THREE.AdditiveBlending
    });
    this.obj = new THREE.Points(geo, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = o.capa ?? 3;
    esc.agregar(this, this.obj);
  }
  emitir(x, y, o = {}) {
    const i = this.i, A = this.a, c = color(o.color || '#ffffff');
    this.i = (i + 1) % this.max;
    A.pos.array[i * 3] = x; A.pos.array[i * 3 + 1] = y;
    A.vel.array[i * 2] = o.vx || 0; A.vel.array[i * 2 + 1] = o.vy || 0;
    A.birth.array[i] = this.esc.t + (o.retraso || 0); A.life.array[i] = o.vida || 1;
    A.col.array[i * 3] = c.r; A.col.array[i * 3 + 1] = c.g; A.col.array[i * 3 + 2] = c.b;
    A.size.array[i] = o.tam || 8; A.shape.array[i] = o.forma || 0; A.spin.array[i] = o.giro || 0;
    this.sucio = true;
  }
  // Estallido radial: fuegos artificiales, corazones, confeti
  estallido(x, y, n, o) {
    const k = Math.round(n * (this.esc.movil ? .65 : 1) * (this.esc.suave ? .55 : 1));
    for (let j = 0; j < k; j++) {
      const a = (j / k) * Math.PI * 2 + Math.random() * .2, v = (o.velocidad || 160) * (o.anillo ? .92 + Math.random() * .08 : .35 + Math.random() * .65);
      this.emitir(x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v + (o.empuje || 0), vida: (o.vida || 1.4) * (.7 + Math.random() * .5),
        color: Array.isArray(o.color) ? elegir(o.color) : o.color, tam: (o.tam || 7) * (.7 + Math.random() * .6),
        forma: Array.isArray(o.forma) ? elegir(o.forma) : (o.forma || 0), giro: (Math.random() - .5) * (o.giro || 0), retraso: o.retraso });
    }
  }
  update() { if (this.sucio) { Object.values(this.a).forEach(a => { a.needsUpdate = true; }); this.sucio = false; } }
  activas() { const t = this.esc.t, b = this.a.birth.array, l = this.a.life.array; let n = 0; for (let i = 0; i < this.max; i++) if (t >= b[i] && t - b[i] < l[i]) n++; return n; }
  dispose() { this.obj.geometry.dispose(); this.mat.dispose(); }
}

// ---------- Volador: figura que cruza la portada (trineo, cupido, bruja…) ----------
export class Volador {
  constructor(esc, o) {
    this.esc = esc; this.o = o;
    const objetos = [];
    if (o.cuadros) {
      this.tex = o.texturas || o.cuadros.map(svg => texturaSVG(svg, o.ancho, o.alto));
      this.mat = new THREE.MeshBasicMaterial({ map: this.tex[0], transparent: true, depthTest: false, depthWrite: false, opacity: o.opacidad ?? 1 });
      this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(o.ancho, o.alto), this.mat);
      this.mesh.renderOrder = o.capa ?? 2; this.mesh.visible = false; objetos.push(this.mesh);
    }
    esc.agregar(this, ...objetos);
  }
  update(t, dt) {
    const o = this.o; let u = 0, activo = false;
    if (this.manual) {
      u = (t - this.manual.t0) / o.duracion; activo = u >= 0 && u <= 1;
      if (u > 1) { const fin = this.manual.fin; this.manual = null; fin?.(); }
    } else if (!o.soloManual && t >= (o.retraso ?? 0)) {
      const ciclo = o.duracion + (o.intervalo ?? 0), local = (t - (o.retraso ?? 0)) % ciclo;
      u = local / o.duracion; activo = u <= 1;
    }
    if (this.mesh) this.mesh.visible = activo;
    if (!activo) { this.prev = null; return; }
    const r = o.ruta(Math.min(1, u), t);
    let x = r[0] * this.esc.w, y = r[1] * this.esc.h;
    y += Math.sin(t * (o.bobFrecuencia ?? 3) + (o.fase ?? 0)) * (o.bob ?? 0);
    if (this.mesh) {
      this.mesh.position.set(x, y, 0);
      if (this.tex.length > 1) this.mat.map = this.tex[Math.floor(t / (o.aleteo ?? .14) + (o.fase ?? 0)) % this.tex.length];
      // Las figuras crecen con la portada: nunca más grandes que su tamaño de diseño.
      const esc = (o.escala ?? 1) * (this.esc.movil ? (o.escalaMovil ?? .7) : Math.min(1, Math.max(.5, this.esc.w / 1150)));
      this.mesh.scale.set(o.espejo ? -esc : esc, esc, 1);
      if (o.inclinar && this.prev) {
        const dx = x - this.prev[0], dy = y - this.prev[1];
        if (Math.abs(dx) + Math.abs(dy) > .01) { const a = o.espejo ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx); this.mesh.rotation.z = a * o.inclinar; }
      }
      if (o.balanceo) this.mesh.rotation.z = Math.sin(t * (o.balanceoFrecuencia ?? 1.3) + (o.fase ?? 0)) * o.balanceo;
    }
    o.alMover?.(x, y, t, dt, u, this);
    this.prev = [x, y];
  }
  lanzar(ruta, fin) { this.o.ruta = ruta; this.manual = { t0: this.esc.t, fin }; this.prev = null; }
  dispose() { this.mesh?.geometry.dispose(); this.mat?.dispose(); if (!this.o.texturas) this.tex?.forEach(t => t.dispose()); }
}

// ---------- Trazo de luz: dibuja líneas doradas como con una bengala ----------
const VS_TRAZO = `
uniform float uTime,uDpr,uProg,uFade,uSize,uShimmer;
attribute float aOrder;
varying float vA,vHead;
void main(){
  float shown=step(aOrder,uProg);
  vHead=smoothstep(uProg-.02,uProg,aOrder)*shown*step(uProg,.999);
  vA=shown*uFade*(1.-uShimmer+uShimmer*(.6+.4*sin(uTime*2.2+aOrder*90.)));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position.xy,0.,1.);
  gl_PointSize=uSize*uDpr*(1.+vHead*1.6);
}`;
const FS_TRAZO = `
uniform vec3 uColor; varying float vA,vHead;
void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.0,d)*vA*(.45+.55*vHead); if(a<.004) discard; gl_FragColor=vec4(mix(uColor,vec3(1.),vHead*.75),a); }`;

export class Trazo {
  constructor(esc, o) {
    this.esc = esc; this.o = o;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: esc.u.uTime, uDpr: esc.u.uDpr, uProg: { value: 0 }, uFade: { value: 1 }, uSize: { value: o.tam || 4 }, uShimmer: { value: o.brillar ?? .35 }, uColor: { value: color(o.color || '#f2d08b').clone() } },
      vertexShader: VS_TRAZO, fragmentShader: FS_TRAZO, transparent: true, depthTest: false, depthWrite: false, blending: o.brillo === false ? THREE.NormalBlending : THREE.AdditiveBlending
    });
    this.obj = new THREE.Points(new THREE.BufferGeometry(), this.mat);
    this.obj.frustumCulled = false; this.obj.renderOrder = o.capa ?? 2;
    this.construir();
    esc.agregar(this, this.obj);
  }
  construir() {
    const { w, h } = this.esc, paso = this.o.paso || 2.2;
    const lineas = typeof this.o.trazos === 'function' ? this.o.trazos() : this.o.trazos;
    const pts = [];
    let largo = 0;
    for (const l of lineas) {
      for (let i = 1; i < l.length; i++) {
        const ax = l[i - 1][0] * w, ay = l[i - 1][1] * h, bx = l[i][0] * w, by = l[i][1] * h;
        const d = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(d / paso));
        for (let k = 0; k < n; k++) { pts.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n, largo + d * k / n]); }
        largo += d;
      }
    }
    const pos = new Float32Array(pts.length * 3), ord = new Float32Array(pts.length);
    pts.forEach(([x, y, l], i) => { pos[i * 3] = x; pos[i * 3 + 1] = y; ord[i] = l / largo; });
    this.camino = pts.map(([x, y, l]) => [x, y, l / largo]);
    const geo = this.obj.geometry;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aOrder', new THREE.BufferAttribute(ord, 1));
    geo.setDrawRange(0, pts.length);
  }
  resize() { this.construir(); }
  punto(p) { // posición de la "bengala" para el progreso p
    const c = this.camino; let lo = 0, hi = c.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (c[m][2] < p) lo = m + 1; else hi = m; }
    return c[lo];
  }
  update(t, dt) {
    const o = this.o, dib = o.dibujar || 4, man = o.mantener || 3, apa = o.apagar || 1.2, pau = o.pausa || 1.5;
    const local = (t - (o.retraso || 0)) % (dib + man + apa + pau);
    if (t < (o.retraso || 0)) { this.mat.uniforms.uProg.value = 0; return; }
    const prog = Math.min(1, local / dib), suave = prog < 1 ? prog * prog * (3 - 2 * prog) * .25 + prog * .75 : 1;
    this.mat.uniforms.uProg.value = suave;
    this.mat.uniforms.uFade.value = local < dib + man ? 1 : Math.max(0, 1 - (local - dib - man) / apa);
    if (prog < 1 && this.camino.length) { const [x, y] = this.punto(suave); o.alDibujar?.(x, y, t, dt); }
    if (prog >= 1 && !this.listo) { this.listo = true; o.alTerminar?.(t); }
    if (prog < 1) this.listo = false;
  }
  activas() { return Math.round(this.camino.length * this.mat.uniforms.uProg.value); }
  dispose() { this.obj.geometry.dispose(); this.mat.dispose(); }
}

// ---------- Velo: capa de sombreado a pantalla completa (aurora, niebla, haces, luna) ----------
export class Velo {
  constructor(esc, o) {
    this.esc = esc;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: esc.u.uTime, uRes: esc.u.uRes, uMouse: esc.u.uMouse, ...(o.uniformes || {}) },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float uTime; uniform vec2 uRes,uMouse; varying vec2 vUv;\n${RUIDO}\n${o.frag}`,
      transparent: true, depthTest: false, depthWrite: false,
      blending: o.brillo ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.obj = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.obj.frustumCulled = false; this.obj.renderOrder = o.capa ?? 0;
    this.resize(esc.w, esc.h);
    esc.agregar(this, this.obj);
  }
  resize(w, h) { this.obj.scale.set(w, h, 1); this.obj.position.set(w / 2, h / 2, 0); }
  dispose() { this.obj.geometry.dispose(); this.mat.dispose(); }
}

// Línea simple que se actualiza cada cuadro (hilos de volantín, de globos, de araña)
export class Hilo {
  constructor(esc, o) {
    this.esc = esc; this.o = o; this.n = o.puntos || 14;
    const geo = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(new Float32Array(this.n * 3), 3); this.attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.attr);
    this.mat = new THREE.LineBasicMaterial({ color: color(o.color || '#ffffff'), transparent: true, opacity: o.opacidad ?? .5, depthTest: false });
    this.obj = new THREE.Line(geo, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = o.capa ?? 1;
    esc.agregar(this, this.obj);
  }
  fijar(ax, ay, bx, by, caida = 30) {
    const A = this.attr.array;
    for (let i = 0; i < this.n; i++) {
      const k = i / (this.n - 1);
      A[i * 3] = ax + (bx - ax) * k; A[i * 3 + 1] = ay + (by - ay) * k - Math.sin(k * Math.PI) * caida;
    }
    this.attr.needsUpdate = true;
  }
  visible(v) { this.obj.visible = v; }
  dispose() { this.obj.geometry.dispose(); this.mat.dispose(); }
}

export { THREE };
