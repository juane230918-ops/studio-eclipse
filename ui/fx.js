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
  let uni = null, stars = [], embers = [], meteor = null, W = 0, H = 0, raf = 0, last = 0, nextMeteor = 6;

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
    if (ms - last < 32) return; // ~30 imágenes por segundo bastan
    const dt = Math.min(0.1, (ms - last) / 1000); last = ms;
    draw(ms / 1000, dt);
  }
  function update() {
    const go = fxOn() && !document.hidden && document.hasFocus() && !running.length;
    document.documentElement.classList.toggle('fx-off', !fxOn());
    document.documentElement.classList.toggle('fx-idle', !go);
    if (go && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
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
      const c = !g || g.slug === 'eclipse' ? [0.78, 0.6, 0.27] : hsl(hueOf(g.slug), 0.5, 0.5);
      c.forEach((v, i) => { want[i] = v; });
      const url = g && g.hero && !isVideo(g.hero) ? g.hero : '';
      const a = $('ambient');
      if (a.dataset.url === url) return;
      a.dataset.url = url;
      a.innerHTML = url ? `<img class="art-img" src="${esc(url)}" alt="">` : '';
    },
  };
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
const TUNES = { msg: [[660, 0], [880, 0.08]], friend: [[523, 0], [784, 0.1]], ach: [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.32]], done: [[587, 0], [880, 0.14]] };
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
function popup({ icon, title, text, cls = '', sound, go }) {
  const el = document.createElement('button');
  el.className = 'pop ' + cls;
  el.innerHTML = `<span class="pop-ico">${icon}</span><span class="pop-t"><b>${esc(title)}</b><span>${esc(text)}</span></span>`;
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 350); };
  el.addEventListener('click', () => { close(); if (go) go(); });
  $('pops').appendChild(el);
  while ($('pops').children.length > 3) $('pops').firstChild.remove();
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
  setTimeout(close, 5500);
  if (sound) play(sound);
}
function achPopup(code, coins) {
  const a = ACHS.find((x) => x.code === code) || { icon: '🏆' }, t = ACH_TEXT[code] || { t: code, d: '' };
  popup({ icon: a.icon, title: trf('Logro desbloqueado: {a}', { a: tr(t.t) }), text: `${tr(t.d)} · +${coins} ${tr('monedas')}`, cls: 'ach-pop', sound: 'ach', go: () => openPlayer(me) });
}

$('setFx').addEventListener('change', () => { localStorage.setItem('fx', $('setFx').checked ? '1' : '0'); scene.update(); });
$('setSound').addEventListener('change', () => { localStorage.setItem('sound', $('setSound').checked ? '1' : '0'); if ($('setSound').checked) play('friend'); });
