'use strict';
// STUDIO ECLIPSE — ambiente visual y sonido: fondo animado, portadas con relieve, avisos.
// Todo se detiene al jugar, al minimizar o con "Efectos visuales" en Reducidos.

const fxOn = () => localStorage.getItem('fx') !== '0' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const soundOn = () => localStorage.getItem('sound') !== '0';

// ======================= FONDO =======================
const scene = (() => {
  const neb = $('skyNebula'), sky = $('skyStars'), g2 = sky.getContext('2d');
  const gl = neb.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
  const tint = [0.78, 0.6, 0.27], want = [...tint], mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let uni = null, stars = [], embers = [], meteor = null, W = 0, H = 0, raf = 0, last = 0, frame = 0, nextMeteor = 6;

  // Nebulosa: ruido suave en varias capas, calculado a baja resolución (pesa muy poco).
  function initGl() {
    if (!gl) return;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `precision mediump float;
      uniform vec2 r;uniform float t;uniform vec3 c;uniform vec2 m;
      float h(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float a=.5,v=0.;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return v;}
      void main(){
        vec2 u=gl_FragCoord.xy/r;vec2 p=u*vec2(r.x/r.y,1.)*2.2+m*.06;
        vec2 q=vec2(fbm(p+t*.012),fbm(p+vec2(5.2,1.3)-t*.009));
        float f=fbm(p+2.1*q+t*.006);
        float band=smoothstep(.95,.1,abs(u.y-.62+.35*(u.x-.5)));
        vec3 col=vec3(.040,.036,.034);
        col+=c*pow(f,2.2)*band*.62;
        col+=vec3(.16,.17,.30)*pow(q.x,2.)*.55*(1.-band*.4);
        col+=c*smoothstep(.62,.92,f)*.28*band;
        col*=1.-.45*length(u-vec2(.6,.6));
        gl_FragColor=vec4(col+(h(gl_FragCoord.xy+t)-.5)*.012,1.);}`));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    uni = Object.fromEntries(['r', 't', 'c', 'm'].map((k) => [k, gl.getUniformLocation(pr, k)]));
  }
  function resize() {
    W = innerWidth; H = innerHeight;
    sky.width = W; sky.height = H;
    neb.width = Math.ceil(W / 4); neb.height = Math.ceil(H / 4);
    const R = Math.random;
    stars = Array.from({ length: Math.round(W * H / 5200) }, () => { const z = R(); return { x: R(), y: R(), z, r: 0.35 + z * z * 1.25, p: R() * 6.3, s: 0.4 + R() * 1.4 }; });
    embers = Array.from({ length: 26 }, () => ({ x: R(), y: R(), v: 0.006 + R() * 0.014, a: R() * 6.3, r: 0.6 + R() * 1.5 }));
    draw(performance.now() / 1000, 0);
  }
  function draw(t, dt) {
    for (let i = 0; i < 3; i++) tint[i] += (want[i] - tint[i]) * Math.min(1, dt * 1.2);
    mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 2.5); mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 2.5);
    if (uni) {
      gl.viewport(0, 0, neb.width, neb.height);
      gl.uniform2f(uni.r, neb.width, neb.height); gl.uniform1f(uni.t, t % 5000); gl.uniform3fv(uni.c, tint); gl.uniform2f(uni.m, mouse.x, -mouse.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    g2.clearRect(0, 0, W, H);
    for (const s of stars) {
      const x = ((s.x * W - mouse.x * 26 * s.z - t * 1.4 * s.z) % W + W) % W, y = ((s.y * H - mouse.y * 18 * s.z) % H + H) % H;
      g2.globalAlpha = (0.25 + 0.6 * s.z) * (0.62 + 0.38 * Math.sin(t * s.s + s.p));
      g2.fillStyle = s.z > 0.8 ? '#fff4da' : '#cfd3e6';
      g2.beginPath(); g2.arc(x, y, s.r, 0, 6.3); g2.fill();
    }
    g2.fillStyle = `rgb(${tint.map((c) => Math.min(255, Math.round(c * 290 + 30))).join()})`;
    for (const e of embers) {
      e.y -= e.v * dt; if (e.y < -0.02) { e.y = 1.02; e.x = Math.random(); }
      g2.globalAlpha = 0.5 * Math.sin(Math.min(1, Math.max(0, e.y)) * 3.14) * (0.6 + 0.4 * Math.sin(t * 2 + e.a));
      g2.beginPath(); g2.arc(e.x * W + Math.sin(t * 0.5 + e.a) * 16, e.y * H, e.r, 0, 6.3); g2.fill();
    }
    // Una estrella fugaz de vez en cuando, no una lluvia constante.
    nextMeteor -= dt;
    if (nextMeteor <= 0) { meteor = { x: (0.3 + Math.random() * 0.7) * W, y: Math.random() * H * 0.35, life: 0 }; nextMeteor = 9 + Math.random() * 14; }
    if (meteor) {
      meteor.life += dt / 0.9;
      if (meteor.life >= 1) meteor = null;
      else {
        const k = meteor.life, x = meteor.x - k * 420, y = meteor.y + k * 150, gr = g2.createLinearGradient(x, y, x + 130, y - 46);
        gr.addColorStop(0, '#fff6df'); gr.addColorStop(1, 'rgba(255,246,223,0)');
        g2.globalAlpha = Math.sin(k * 3.14) * 0.85; g2.strokeStyle = gr; g2.lineWidth = 1.5;
        g2.beginPath(); g2.moveTo(x, y); g2.lineTo(x + 130, y - 46); g2.stroke();
      }
    }
    g2.globalAlpha = 1;
  }
  function loop(ms) {
    raf = requestAnimationFrame(loop);
    measureFrame(ms - frame); frame = ms;
    if (ms - last < 32) return; // ~30 imágenes por segundo bastan
    const dt = Math.min(0.1, (ms - last) / 1000); last = ms;
    draw(ms / 1000, dt); efx.tick(ms / 1000, dt);
  }
  function update() {
    const go = fxOn() && !document.hidden && document.hasFocus() && !running.length;
    document.documentElement.classList.toggle('fx-off', !fxOn());
    document.documentElement.classList.toggle('fx-idle', !go);
    if (go && !raf) { last = frame = performance.now(); raf = requestAnimationFrame(loop); }
    if (!go && raf) { cancelAnimationFrame(raf); raf = 0; }
    document.querySelectorAll('video.art-img').forEach((v) => (go ? v.play().catch(() => {}) : v.pause()));
  }
  const hsl = (h, s, l) => [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });
  initGl(); addEventListener('resize', resize);
  ['focus', 'blur'].forEach((e) => addEventListener(e, () => setTimeout(update, 50)));
  document.addEventListener('visibilitychange', update);
  document.addEventListener('mousemove', (e) => { mouse.tx = e.clientX / W * 2 - 1; mouse.ty = e.clientY / H * 2 - 1; }, { passive: true });
  return {
    start() { resize(); update(); }, update,
    /** El fondo toma el color del juego que se está viendo. */
    game(g) {
      const c = !g || g.slug === 'eclipse' ? themeTint() : hsl(hueOf(g.slug), 0.5, 0.5);
      c.forEach((v, i) => { want[i] = v; });
      const url = g && g.hero && !isVideo(g.hero) ? g.hero : '';
      const a = $('ambient');
      if (a.dataset.url === url) return;
      a.dataset.url = url;
      a.innerHTML = url ? `<img class="art-img" src="${esc(url)}" alt="">` : '';
    },
  };
})();

// ======================= EFECTOS DE PERFIL =======================
// Cada <canvas class="efx" data-fx="..."> visible se anima solo, con el mismo reloj que el fondo.
const efx = (() => {
  const live = document.getElementsByClassName('efx'), R = Math.random, TAU = 6.2832, cache = {};
  const rnd = (a, b) => a + (b - a) * R();
  /** Dibujos hechos una vez y reutilizados. */
  const sprite = (key, size, paint) => cache[key] || (cache[key] = (() => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.translate(size / 2, size / 2); paint(g, size / 2); return c; })());
  const glow = (col) => sprite('g' + col, 48, (g, r) => { const l = g.createRadialGradient(0, 0, 0, 0, 0, r); l.addColorStop(0, '#fff'); l.addColorStop(0.18, col); l.addColorStop(0.45, col + '55'); l.addColorStop(1, col + '00'); g.fillStyle = l; g.fillRect(-r, -r, r * 2, r * 2); });
  const petal = (col) => sprite('p' + col, 40, (g) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, 16); g.bezierCurveTo(-15, 6, -12, -13, -3, -15); g.lineTo(0, -11); g.lineTo(3, -15); g.bezierCurveTo(12, -13, 15, 6, 0, 16); g.fill(); });
  const flake = () => sprite('flake', 48, (g) => { g.strokeStyle = '#eaf6ff'; g.lineWidth = 2.4; g.lineCap = 'round'; for (let i = 0; i < 6; i++) { g.rotate(TAU / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -20); g.moveTo(0, -11); g.lineTo(-6, -17); g.moveTo(0, -11); g.lineTo(6, -17); g.stroke(); } });
  const bubble = () => sprite('bub', 48, (g) => { g.strokeStyle = 'rgba(200,255,250,.85)'; g.fillStyle = 'rgba(150,240,240,.14)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 20, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(-7, -8, 3.5, 0, TAU); g.fill(); });
  const star = (col) => sprite('s' + col, 48, (g) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8, r = i % 2 ? 4 : 22; g.lineTo(Math.sin(a) * r, -Math.cos(a) * r); } g.fill(); });
  const bat = () => sprite('bat', 64, (g) => { g.fillStyle = '#1a0306'; g.strokeStyle = '#ff3b3b88'; g.lineWidth = 1; g.beginPath(); [[-28, -8], [-17, -13], [-6, -3], [-3, -8], [0, -4], [3, -8], [6, -3], [17, -13], [28, -8], [19, 0], [12, 0], [7, 5], [0, 11], [-7, 5], [-12, 0], [-19, 0]].forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fill(); g.stroke(); });
  const RUNES = [[-4, -8, -4, 8, -4, -8, 5, -3, -4, 1], [0, 8, 0, -8, -5, -3, 0, 1, 5, -3], [-5, -8, 5, 0, -5, 8], [0, -8, -5, 0, 0, 8, 5, 0, 0, -8], [-4, 8, -4, -8, 5, 8, 5, -8]];
  const rune = (i) => sprite('r' + i, 48, (g) => { g.scale(1.8, 1.8); g.shadowColor = '#b06bff'; g.shadowBlur = 9; g.strokeStyle = '#ecd6ff'; g.lineWidth = 1.7; g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let k = 0; k < RUNES[i].length; k += 2) g.lineTo(RUNES[i][k], RUNES[i][k + 1]); g.stroke(); g.stroke(); });
  // n: cuántas por cada 100.000 px². vx, vy: px/s. s: tamaño. life: aparece y se apaga en su sitio.
  const T = {
    forest: [{ n: 11, img: () => glow('#b8ff7a'), s: [7, 17], vx: [-9, 9], vy: [-9, 6], sway: 14, life: [3, 7], add: 1 }, { n: 2.2, img: () => petal('#5fae58'), s: [9, 15], vx: [-22, -6], vy: [16, 32], sway: 20, spin: 1.2 }],
    embers: [{ n: 16, img: () => glow('#ff7a26'), s: [4, 14], vx: [-6, 18], vy: [-70, -24], sway: 12, add: 1 }, { n: 5, img: () => glow('#ffc15a'), s: [3, 7], vx: [0, 26], vy: [-105, -55], sway: 8, add: 1 }],
    frost: [{ n: 13, img: () => glow('#cfeaff'), s: [4, 9], vx: [-12, 4], vy: [20, 46], sway: 12 }, { n: 4.5, img: flake, s: [10, 21], vx: [-14, 2], vy: [14, 30], sway: 16, spin: 0.5 }],
    sakura: [{ n: 8, img: () => petal('#ffb7cc'), s: [9, 17], vx: [-42, -14], vy: [22, 44], sway: 22, spin: 1.6 }, { n: 4, img: () => petal('#ffe3ea'), s: [7, 13], vx: [-52, -18], vy: [26, 50], sway: 18, spin: 2 }],
    abyss: [{ n: 8, img: bubble, s: [5, 19], vx: [-3, 3], vy: [-46, -16], sway: 9 }, { n: 5, img: () => glow('#5ff0e0'), s: [5, 11], vx: [-5, 5], vy: [-8, 4], sway: 10, life: [3, 6], add: 1 }],
    storm: [{ n: 38, line: 1, s: [14, 30], vx: [-120, -95], vy: [430, 620], col: '#b9c9f2' }],
    arcane: [{ n: 4.5, img: (p) => rune(p.k % 5), s: [18, 30], vx: [-3, 3], vy: [-20, -8], sway: 5, life: [3, 6], add: 1 }, { n: 10, img: () => glow('#b46bff'), s: [4, 11], vx: [-6, 6], vy: [-26, -8], sway: 9, life: [2, 5], add: 1 }],
    cosmos: [{ n: 9, img: () => star('#ffffff'), s: [6, 18], vx: [-3, 0], vy: [0, 1], life: [1.6, 4.5], add: 1 }, { n: 5, img: () => glow('#8ab0ff'), s: [5, 12], vx: [-6, 0], vy: [-2, 2], life: [3, 6], add: 1 }, { n: 0.7, line: 2, s: [70, 120], vx: [-330, -240], vy: [110, 150], col: '#dfe8ff', wait: 1 }],
    blood: [{ n: 2.6, img: bat, s: [18, 38], vx: [-80, -40], vy: [-14, 8], sway: 14, flap: 1 }, { n: 10, img: () => glow('#ff3a3a'), s: [4, 11], vx: [-6, 8], vy: [-30, -10], sway: 10, add: 1 }],
    royal: [{ n: 10, img: () => glow('#ffcf6a'), s: [4, 10], vx: [-5, 5], vy: [8, 24], sway: 10, add: 1 }, { n: 5, img: () => star('#fff0c0'), s: [7, 19], vx: [-2, 2], vy: [4, 12], life: [1.2, 3], add: 1 }],
    dust: [{ n: 13, img: () => glow('#e8c879'), s: [3, 8], vx: [-8, 8], vy: [-10, 5], sway: 12, life: [3, 7], add: 1 }],
  };
  function born(d, W, H, first) {
    const p = { d, x: R() * W, y: R() * H, s: rnd(...d.s), vx: rnd(...d.vx), vy: rnd(...d.vy), a: R() * TAU, k: Math.floor(R() * 60), t: 0, L: d.life ? rnd(...d.life) : 0 };
    if (first) p.t = p.L * R();
    else if (!d.life) { if (Math.abs(p.vy) > Math.abs(p.vx) * 0.6) { p.y = p.vy > 0 ? -p.s : H + p.s; p.x = R() * (W + H * 0.25); } else p.x = p.vx > 0 ? -p.s : W + p.s; }
    if (d.wait) p.t = -rnd(first ? 0 : 1.5, 7);
    return p;
  }
  function draw(c, t, dt) {
    const w = c.clientWidth, h = c.clientHeight, def = T[c.dataset.fx];
    if (!def || !w || !h) return;
    if (c._w !== w || c._h !== h) { c._w = c.width = w; c._h = c.height = h; const area = Math.min(w * h, 9e5) / 1e5, few = w * h < 6e4 ? 4.2 : 1; c._p = def.flatMap((d) => Array.from({ length: Math.max(2, Math.round(d.n * area * few)) }, () => born(d, w, h, true))); c._f = 3; }
    const g = c.getContext('2d'), z = h < 170 ? 0.72 : 1; g.clearRect(0, 0, w, h);
    c._p.forEach((p, i) => {
      const d = p.d; p.t += dt;
      if (p.t < 0) return;
      p.x += p.vx * dt * z; p.y += p.vy * dt * z;
      if ((p.L && p.t > p.L) || p.x < -p.s * 2 || p.x > w * 1.25 + p.s * 2 || p.y < -p.s * 2 || p.y > h + p.s * 2) { c._p[i] = born(d, w, h, false); return; }
      const x = p.x + (d.sway ? Math.sin(t * 0.9 + p.a) * d.sway * z : 0), s = p.s * z;
      g.globalAlpha = p.L ? Math.sin(p.t / p.L * 3.1416) : 0.85;
      g.globalCompositeOperation = d.add ? 'lighter' : 'source-over';
      if (d.line) {
        const q = Math.hypot(p.vx, p.vy), x2 = p.x - p.vx / q * s, y2 = p.y - p.vy / q * s, l = g.createLinearGradient(p.x, p.y, x2, y2);
        l.addColorStop(0, d.col); l.addColorStop(1, d.col + '00'); g.globalAlpha = d.line === 1 ? 0.5 : 0.95; g.strokeStyle = l; g.lineWidth = d.line === 1 ? 1.2 : 1.8; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(x2, y2); g.stroke(); return;
      }
      g.save(); g.translate(x, p.y); if (d.spin) { g.rotate(p.a + t * d.spin * (p.k % 2 ? 1 : -1)); g.scale(1, 0.45 + 0.55 * Math.abs(Math.cos(t * 1.3 + p.a))); }
      if (d.flap) g.scale(1, 0.55 + 0.45 * Math.sin(t * 13 + p.a));
      g.drawImage(d.img(p), -s / 2 * 1.4, -s / 2 * 1.4, s * 1.4, s * 1.4); g.restore();
    });
    if (c.dataset.fx === 'storm') { // relámpagos espaciados y suaves: nunca un parpadeo rápido
      c._f -= dt; if (c._f < 0) { g.globalAlpha = Math.max(0, 0.2 * (1 + c._f / 0.7)); g.fillStyle = '#dfe6ff'; g.fillRect(0, 0, w, h); if (c._f < -0.7) c._f = rnd(5, 11); }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  const seen = (c) => { const r = c.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight; };
  const tick = (t, dt) => { for (const c of live) if (seen(c)) draw(c, t, dt); };
  setInterval(() => { for (const c of live) if (!c._p && seen(c)) draw(c, 1, 0); }, 500); // imagen fija si los efectos están parados
  return { tick, kinds: Object.keys(T) };
})();

// ======================= PORTADAS CON RELIEVE =======================
document.addEventListener('mousemove', (e) => {
  const art = e.target.closest && e.target.closest('.gc[data-open] .gc-art');
  document.querySelectorAll('.gc-art.tilt').forEach((x) => { if (x !== art) { x.classList.remove('tilt'); x.style.transform = ''; } });
  if (!art || !fxOn()) return;
  const r = art.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  art.classList.add('tilt');
  art.style.transform = `perspective(700px) rotateX(${((0.5 - y) * 11).toFixed(2)}deg) rotateY(${((x - 0.5) * 13).toFixed(2)}deg) translateY(-5px) scale(1.03)`;
  art.style.setProperty('--gx', (x * 100).toFixed(1) + '%'); art.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
}, { passive: true });

// ======================= SONIDO =======================
let audio = null; // se crea con el primer clic: antes, el navegador no deja sonar nada
document.addEventListener('pointerdown', () => { try { audio = new AudioContext(); } catch { /* sin salida de audio */ } }, { once: true });
const TUNES = { msg: [[660, 0], [880, 0.08]], friend: [[523, 0], [784, 0.1]], ach: [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.32]], done: [[587, 0], [880, 0.14]], gift: [[784, 0], [988, 0.09], [1175, 0.18], [988, 0.3]], coins: [[1568, 0], [2093, 0.06], [1760, 0.15], [2349, 0.22]] };
function play(name) {
  if (!audio || !soundOn() || running.length) return; // nunca suena encima de un juego
  try {
    TUNES[name].forEach(([f, at]) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.45);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.5);
    });
  } catch { /* sin salida de audio */ }
}

// ======================= AVISOS CON IMAGEN =======================
/** Aviso grande abajo a la derecha. `icon` es HTML ya seguro; `go` se ejecuta al pulsarlo. */
function popup({ icon, title, text, cls = '', sound, go, ms = 5500 }) {
  if (myMode === 'dnd') return; // no molestar: queda en la campana
  const el = document.createElement('button');
  el.className = 'pop ' + cls;
  el.innerHTML = `<span class="pop-ico">${icon}</span><span class="pop-t"><b>${esc(title)}</b><span>${esc(text)}</span></span>`;
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 350); };
  el.addEventListener('click', () => { close(); if (go) go(); });
  $('pops').appendChild(el);
  while ($('pops').children.length > 3) $('pops').firstChild.remove();
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
  setTimeout(close, ms);
  if (sound) play(sound);
}

$('setFx').addEventListener('change', () => { localStorage.setItem('fx', $('setFx').checked ? '1' : '0'); scene.update(); });
$('setSound').addEventListener('change', () => { localStorage.setItem('sound', $('setSound').checked ? '1' : '0'); if ($('setSound').checked) play('friend'); });
