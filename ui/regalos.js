'use strict';
// STUDIO ECLIPSE — regalos: aviso con la caja, abrirla y dar las gracias.
// Lo regalado ya está en la cuenta al llegar; la caja solo lo enseña.
Object.assign(EN, {
  'Has recibido un regalo': 'You received a gift', 'De {u}. Pulsa para abrirlo.': 'From {u}. Click to open it.', 'Regalos sin abrir': 'Unopened gifts', '{n} regalo(s) sin abrir': '{n} unopened gift(s)', 'el estudio': 'the studio',
  'Regalo de {u}': 'A gift from {u}', 'Toca la caja para abrirla': 'Click the box to open it', 'Abrir el regalo': 'Open the gift', 'Has recibido el pase de batalla': 'You received the battle pass', 'Has recibido {n} monedas': 'You received {n} coins', 'Has recibido {a}': 'You received {a}',
  'Premium desbloqueado en {s}. Los premios de los niveles que ya tienes te están esperando.': 'Premium unlocked in {s}. Rewards for the levels you already reached are waiting.', 'esta temporada': 'this season', 'Ya están en tu cuenta.': 'They are already in your account.',
  'Ir al pase': 'Go to the pass', 'Ir a la tienda': 'Go to the shop', 'Abrir el siguiente ({n})': 'Open the next one ({n})', '¿Le das las gracias a {u}?': 'Say thanks to {u}?', 'Dar las gracias con {e}': 'Say thanks with {e}', 'Gracias enviadas a {u}': 'Thanks sent to {u}', '{u} te da las gracias': '{u} says thank you',
  'Por el pase de batalla': 'For the battle pass', 'Por {n} monedas': 'For {n} coins', 'Por {a}': 'For {a}', 'Suena a monedas…': 'Sounds like coins…', 'Pesa mucho, y algo brilla dentro…': 'It is heavy, and something glows inside…', 'Algo se mueve dentro…': 'Something is moving inside…',
  'Una caja de eclipse. Solo sale una de cada diez.': 'An eclipse box. Only one in ten looks like this.', 'Mensaje para el regalo (opcional)': 'Message for the gift (optional)', 'Enviado. Le llegará una caja para abrir.': 'Sent. They will get a box to open.', 'Ver cómo llega un regalo': 'See how a gift arrives', 'Una prueba solo para ti: no regala nada a nadie.': 'A test just for you: nobody receives anything.',
  'Regala a tus amigos': 'Gift your friends', 'El pase de batalla, monedas o un artículo, pagando con tus monedas.': 'The battle pass, coins or an item, paid with your coins.',
  'Regalar a un amigo': 'Gift a friend', '¿Qué le regalas?': 'What are you sending?', 'Desbloquea el premium de esta temporada': 'Unlocks premium for this season', 'De 10 a 500. Como mucho 1000 al día.': 'From 10 to 500. Up to 1000 a day.', 'Un artículo de la tienda': 'An item from the shop', 'Elígelo en la tienda y pulsa Regalar': 'Pick it in the shop and press Gift', 'Cuántas monedas': 'How many coins', 'Elegir en la tienda': 'Choose in the shop',
  'Escribe una cantidad entre 10 y 500.': 'Enter an amount between 10 and 500.', 'Ya has regalado 1000 monedas hoy.': 'You already gifted 1000 coins today.', 'Ya tiene el pase premium.': 'They already have the premium pass.', 'No se pudo enviar.': 'Could not send it.',
  'Regalos que se abren': 'Gifts you can open', 'Cuando te regalen algo te llegará una caja. Ábrela y da las gracias.': 'When someone sends you something, a box arrives. Open it and say thanks.', '¡Que lo disfrutes!': 'Enjoy!',
});

const THANKS = ['❤️', '🎉', '🤩', '🙌', '🌘'];
let gifts = [], giftGone = new Set(), giftTold = new Set(), thanksIn = [], giftOpen = null;

/** La caja, dibujada: la tapa y el lazo van aparte para poder abrirla. */
const giftBox = (g) => `<svg class="gx gx-${g.kind === 'pass' ? 'pass' : g.kind === 'coins' ? 'coins' : 'item'}${isRareBox(g) ? ' gx-ecl' : ''}" viewBox="0 0 120 120" aria-hidden="true"><ellipse class="gx-sh" cx="60" cy="110" rx="42" ry="6"/><g><path class="gx-b" d="M22 52h76v50a5 5 0 0 1-5 5H27a5 5 0 0 1-5-5z"/><path class="gx-d" d="M22 52h76v8H22z"/><path class="gx-r" d="M52 52h16v55H52z"/></g><g class="gx-lid"><rect class="gx-b" x="16" y="36" width="88" height="18" rx="4"/><path class="gx-r" d="M52 36h16v18H52z"/><path class="gx-l" d="M20 38.500h80"/><path class="gx-bow" d="M60 36C44 36 30 30 32 20c2-9 18-8 28 16zM60 36c16 0 30-6 28-16-2-9-18-8-28 16z"/><circle class="gx-k" cx="60" cy="33" r="6"/></g></svg>`;
const isRareBox = (g) => Math.abs(g.id) % 10 === 7;
const giftFrom = (g) => g.username || tr('el estudio');
const giftName = (g) => (g.kind === 'pass' ? tr('Has recibido el pase de batalla') : g.kind === 'coins' ? trf('Has recibido {n} monedas', { n: g.amount }) : trf('Has recibido {a}', { a: tr(COSMETICS[g.code].name) }));
const thanksFor = (g) => (g.kind === 'pass' ? tr('Por el pase de batalla') : g.kind === 'coins' ? trf('Por {n} monedas', { n: g.amount }) : trf('Por {a}', { a: actName(g.code) }));
/** Buen momento para enseñar algo: nadie está jugando ni con otra ventana delante. */
const calm = () => me && !document.hidden && !running.length && !giftOpen && ['sheet', 'welcomeOverlay'].every((id) => $(id).classList.contains('hidden'));

function readGifts(r) {
  const before = Math.max(0, ...gifts.map((g) => g.id));
  gifts = [...gifts.filter((g) => g.id < 0), ...r.regalos.filter((g) => !giftGone.has(g.id) && (g.kind !== 'item' || COSMETICS[g.code]))];
  if (gifts.some((g) => g.id > before)) { loadProgress(); if (gifts.some((g) => g.id > before && g.kind === 'pass')) loadPass(); }
  (r.gracias || []).forEach((t) => { if (!thanksIn.some((x) => x.id === t.id) && !giftGone.has('t' + t.id)) thanksIn.push(t); });
  paintGiftBtn(); tellGifts();
}
function paintGiftBtn() {
  const n = gifts.length; $('giftBtn').classList.toggle('hidden', !n || !me); $('giftN').textContent = n > 9 ? '9+' : n;
  if (n) { const k = gifts[0].id + '|' + n; if ($('giftIco').dataset.k !== k) { $('giftIco').dataset.k = k; $('giftIco').innerHTML = giftBox(gifts[0]); } }
}
function tellGifts() {
  if (!calm() || myMode === 'dnd') return; // no molestar: la caja espera arriba
  const g = gifts.find((x) => !giftTold.has(x.id));
  if (g && !$('toasts').querySelector('.gc-in')) { giftTold.add(g.id); giftCard(g); }
  if (thanksIn.length) {
    const t = thanksIn.shift(); giftGone.add('t' + t.id); if (t.id > 0) social('gracias_vistas', { p_ids: [t.id] }).catch(() => {});
    popup({ icon: `<span class="pop-emo">${THANKS.includes(t.thanks) ? t.thanks : '❤️'}</span>`, title: trf('{u} te da las gracias', { u: t.username }), text: thanksFor(t), cls: 'th-pop', sound: 'friend', ms: 8000, go: () => t.id > 0 && openPlayer(t.username) });
    emojiRain(THANKS.includes(t.thanks) ? t.thanks : '❤️');
  }
}
setInterval(tellGifts, 1500);
/** Aviso arriba a la derecha. Si no se pulsa, la caja se guarda en el botón de la barra. */
function giftCard(g) {
  const el = document.createElement('button'); el.className = 'gc-in';
  el.innerHTML = `<span class="gc-box">${giftBox(g)}</span><span class="gc-tx"><b>${tr('Has recibido un regalo')}</b><span>${trf('De {u}. Pulsa para abrirlo.', { u: esc(giftFrom(g)) })}</span></span>`;
  const away = () => { if (!el.isConnected) return; const a = el.getBoundingClientRect(), b = $('giftBtn').getBoundingClientRect(); el.style.setProperty('--fx', `${b.left + b.width / 2 - a.left - a.width / 2}px`); el.style.setProperty('--fy', `${b.top + b.height / 2 - a.top - a.height / 2}px`); el.classList.add('away'); setTimeout(() => { el.remove(); $('giftBtn').classList.add('got'); setTimeout(() => $('giftBtn').classList.remove('got'), 700); }, 450); };
  el.addEventListener('click', () => { el.remove(); openGift(g); });
  $('toasts').append(el); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
  play('gift'); setTimeout(away, 9000);
}
$('giftBtn').addEventListener('click', () => { if (gifts.length) openGift(gifts[0]); });

// ======================= REGALAR A UN AMIGO =======================
/** Elegir a quién y qué: el pase, monedas o un artículo de la tienda. Se paga con las monedas propias. */
function giftMenu() {
  const list = accepted(), price = (pass && pass.price) || 1000, opt = (k, i, t, d, right, off) => `<label class="gm${off ? ' off' : ''}"><input type="radio" name="gk" value="${k}" ${off ? 'disabled' : ''}>${i}<span class="row-t"><b>${tr(t)}</b><small>${tr(d)}</small></span>${right}</label>`;
  sheet({ title: tr('Regalar a un amigo'), cls: 'narrow', body: `<h4>${tr('¿Para quién?')}</h4>${list.length ? `<div class="picks">${list.map((f) => `<label>${avatarHtml(f, 'sm')}<span>${esc(f.username)}</span><input type="radio" name="gf" value="${esc(f.other_id)}" ${f.other_id === giftFor ? 'checked' : ''}></label>`).join('')}</div>` : `<p class="muted">${tr('Añade primero a algún amigo.')}</p>`}
    <h4>${tr('¿Qué le regalas?')}</h4><div class="gms">${opt('pass', ico('star'), 'Pase de batalla', 'Desbloquea el premium de esta temporada', coinHtml(price), !pass || !pass.season)}${opt('coins', ico('gem'), 'Monedas', 'De 10 a 500. Como mucho 1000 al día.', '')}${opt('item', ico('gift'), 'Un artículo de la tienda', 'Elígelo en la tienda y pulsa Regalar', '')}</div>
    <label class="field hidden" id="gmAmW"><span>${tr('Cuántas monedas')}</span><input id="gmAm" type="number" min="10" max="500" step="10" value="100"></label><label class="field" id="gmNoteW"><span>${tr('Una nota (opcional)')}</span><input id="gmNote" maxlength="120"></label>`,
    foot: `${coinHtml(progress.coins)}<span class="grow"></span><button class="btn gold" data-s="go" id="gmGo" disabled></button>` }, async (_, b) => {
    const to = pick('gf'), k = pick('gk'), n = cost(); if (!to) return toast(tr('Elige un amigo.'), 'err');
    if (k === 'item') { giftFor = to; closeSheet(); switchView('shop'); return toast(tr('Abre un artículo de la tienda y pulsa Regalar.')); }
    if (k === 'coins' && (!Number.isInteger(n) || n < 10 || n > 500)) return toast(tr('Escribe una cantidad entre 10 y 500.'), 'err');
    b.disabled = true;
    try {
      const r = await social('regalar', { p_to: to, p_kind: k, p_amount: k === 'coins' ? n : 0, p_note: $('gmNote').value.trim() });
      if (!r.ok) throw { message: tr({ coins: 'No tienes monedas suficientes.', owned: 'Ya tiene el pase premium.', limit: 'Puedes hacer 5 regalos al día.', daily: 'Ya has regalado 1000 monedas hoy.', amount: 'Escribe una cantidad entre 10 y 500.' }[r.reason] || 'No se pudo enviar.') };
      progress.coins = r.coins; giftFor = null; closeSheet(); play('done'); toast(trf('Regalo enviado a {u}', { u: (list.find((f) => f.other_id === to) || {}).username }), 'ok'); renderEconomy(); award('ach_gift');
    } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
  const box = $('sheet').querySelector('.modal-body'), pick = (n) => (box.querySelector(`[name=${n}]:checked`) || {}).value, cost = () => (pick('gk') === 'pass' ? price : Number($('gmAm').value));
  const draw = () => {
    const k = pick('gk'), n = k === 'item' ? 0 : cost(), short = n - progress.coins, b = $('gmGo');
    $('gmAmW').classList.toggle('hidden', k !== 'coins'); $('gmNoteW').classList.toggle('hidden', k === 'item');
    b.disabled = !k || !pick('gf') || short > 0; b.textContent = k === 'item' ? tr('Elegir en la tienda') : k && short > 0 ? trf('Te faltan {n} monedas', { n: short }) : k ? trf('Enviar regalo por {n}', { n: n || 0 }) : tr('Regalar');
  };
  box.addEventListener('input', draw); draw();
}

$('btnGift').addEventListener('click', () => giftTo());

// ======================= ABRIR =======================
function openGift(g) {
  document.querySelectorAll('.gc-in').forEach((x) => x.remove()); closeBell();
  if (giftOpen) closeGift();
  const ov = document.createElement('div'); ov.className = 'gift-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', trf('Regalo de {u}', { u: giftFrom(g) }));
  ov.innerHTML = `<button class="un-close go-x" data-g="x" aria-label="${tr('Cerrar')}">×</button><div class="go-in"><p class="go-by">${avatarHtml({ username: giftFrom(g), avatar: g.avatar }, 'sm')}<span>${trf('Regalo de {u}', { u: `<b>${esc(giftFrom(g))}</b>` })}</span></p><button class="go-box" data-g="open" aria-label="${tr('Abrir el regalo')}"><i class="go-ray"></i>${giftBox(g)}</button><p class="go-hint" aria-live="polite">${tr(isRareBox(g) ? 'Una caja de eclipse. Solo sale una de cada diez.' : 'Toca la caja para abrirla')}</p></div>`;
  const s = giftOpen = { g, ov, back: document.activeElement, shake: 0, busy: false };
  document.body.append(ov); ov.querySelector('.go-box').focus({ preventScroll: true });
  ov.addEventListener('click', (e) => {
    const b = e.target.closest('[data-g]'); if (!b) return; const a = b.dataset.g;
    if (a === 'x') closeGift(); if (a === 'open') unwrap(s); if (a === 'next') openGift(gifts[0]);
    if (a === 'go') { const k = g.kind; closeGift(); if (k === 'pass') switchView('shop', 'pass'); else switchView('shop'); }
    if (a === 'on' && g.id < 0) return closeGift(); // la prueba no da nada
    if (a === 'on') { b.disabled = true; equip(COSMETICS[g.code].kind, g.code).then(() => { if (giftOpen === s) closeGift(); }).catch((err) => { b.disabled = false; toast(errMsg(err), 'err'); }); }
    if (a === 'th') sayThanks(s, b);
  });
  // Quien agite la caja antes de abrirla se lleva una pista.
  let px = null;
  ov.querySelector('.go-box').addEventListener('mousemove', (e) => {
    if (s.busy) return; if (px !== null) s.shake += Math.abs(e.clientX - px); px = e.clientX;
    if (s.shake < 1500 || s.hinted) return; s.hinted = true;
    const bx = ov.querySelector('.go-box'); bx.classList.add('shake'); setTimeout(() => bx.classList.remove('shake'), 700);
    play(g.kind === 'coins' ? 'coins' : 'gift'); ov.querySelector('.go-hint').textContent = tr({ coins: 'Suena a monedas…', pass: 'Pesa mucho, y algo brilla dentro…' }[g.kind] || 'Algo se mueve dentro…');
  });
}
function closeGift() { const s = giftOpen; if (!s) return; giftOpen = null; s.ov.remove(); if (s.back && s.back.isConnected) s.back.focus(); }
document.addEventListener('keydown', (e) => {
  if (!giftOpen) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return closeGift(); }
  if (e.key !== 'Tab') return;
  const l = [...giftOpen.ov.querySelectorAll('button:not(:disabled)')], i = l.indexOf(document.activeElement); // el foco no sale de la ventana
  e.preventDefault(); l[(i + (e.shiftKey ? -1 : 1) + l.length) % l.length].focus();
}, true);
function unwrap(s) {
  if (s.busy) return; s.busy = true;
  const { g, ov } = s; giftGone.add(g.id); giftTold.add(g.id); gifts = gifts.filter((x) => x.id !== g.id); paintGiftBtn();
  if (g.id > 0) social('regalo_abrir', { p_id: g.id }).catch(() => giftGone.delete(g.id)); // sin conexión: volverá a salir
  ov.classList.add('opening'); play('ach');
  setTimeout(() => { if (giftOpen === s) reveal(s); }, fxOn() ? 850 : 0);
}
function reveal(s) {
  const { g, ov } = s, c = COSMETICS[g.code], look = meLook(); let art, sub, act = '';
  const next = gifts.length ? `<button class="btn gold" data-g="next">${trf('Abrir el siguiente ({n})', { n: gifts.length })}</button>` : '';
  if (g.kind === 'pass') { art = `<div class="go-pass"><i class="go-sun"></i><b>${tr('Pase de batalla')}</b><small>${esc((pass && pass.season) || '')}</small></div>`; sub = trf('Premium desbloqueado en {s}. Los premios de los niveles que ya tienes te están esperando.', { s: (pass && pass.season) || tr('esta temporada') }); act = tr('Ir al pase'); }
  else if (g.kind === 'coins') { art = `<div class="go-coins"><i class="coin pile"></i><b>0</b></div>`; sub = tr('Ya están en tu cuenta.'); act = tr('Ir a la tienda'); }
  else { look[LOOK[c.kind]] = c.value; art = c.kind === 'plate' ? plateRow(look) : playerCard(look); sub = `${tr(KINDS[c.kind])} · ${tr(rarityOf(c)[1])}`; }
  ov.classList.add('open'); ov.setAttribute('aria-label', giftName(g));
  ov.querySelector('.go-in').innerHTML = `<div class="go-art">${art}</div><h2>${esc(giftName(g))}</h2><p class="go-by">${avatarHtml({ username: giftFrom(g), avatar: g.avatar }, 'sm')}<span>${trf('Regalo de {u}', { u: `<b>${esc(giftFrom(g))}</b>` })}</span></p>${g.note ? `<blockquote>${esc(g.note)}</blockquote>` : ''}<p class="muted">${esc(sub)}</p>
    ${g.username ? `<div class="go-th"><span>${trf('¿Le das las gracias a {u}?', { u: esc(g.username) })}</span><div>${THANKS.map((e) => `<button data-g="th" data-e="${e}" aria-label="${trf('Dar las gracias con {e}', { e })}">${e}</button>`).join('')}</div></div>` : ''}
    <div class="go-f">${act ? `<button class="btn ghost" data-g="go">${act}</button>` : `<button class="btn ${next ? 'ghost' : 'gold'}" data-g="on">${tr('Ponérmelo')}</button>`}${next || `<button class="btn ${act ? 'gold' : 'ghost'}" data-g="x">${tr('Cerrar')}</button>`}</div>`;
  confetti(ov, g); if (g.kind === 'coins') { coinRain(); countUp(ov.querySelector('.go-coins b'), g.amount); }
  const f = ov.querySelector('.go-th button, .go-f .btn'); if (f) f.focus({ preventScroll: true });
}
function countUp(el, n) {
  if (!fxOn()) { el.textContent = n; return; }
  const t0 = performance.now(), step = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / 1100)); el.textContent = Math.round(n * (1 - (1 - k) ** 3)); if (k < 1 && el.isConnected) requestAnimationFrame(step); }; requestAnimationFrame(step);
}
function confetti(box, g) {
  if (!fxOn()) return;
  const cols = isRareBox(g) ? ['#ffb347', '#ff7a3c', '#fff1cf', '#7a2f1c'] : g.kind === 'item' ? ['#c08bff', '#e9dcff', '#ffd98a', '#7ec8ff'] : ['#ffd98a', '#c9a24b', '#fff1cf', '#ff9d7a'], R = Math.random, w = document.createElement('div'); w.className = 'go-conf'; w.setAttribute('aria-hidden', 'true');
  w.innerHTML = Array.from({ length: 46 }, (_, i) => { const a = R() * 6.28, d = 140 + R() * 300; return `<i style="--x:${(Math.cos(a) * d).toFixed(0)}px;--y:${(Math.sin(a) * d * 0.7 - 90).toFixed(0)}px;--r:${(R() * 900 - 450).toFixed(0)}deg;--t:${(1.2 + R()).toFixed(2)}s;background:${cols[i % 4]}"></i>`; }).join('');
  box.append(w); setTimeout(() => w.remove(), 2600);
}

// ======================= DAR LAS GRACIAS =======================
async function sayThanks(s, b) {
  const e = b.dataset.e, box = s.ov.querySelector('.go-th'), all = [...box.querySelectorAll('button')]; all.forEach((x) => { x.disabled = true; });
  try {
    if (s.g.id > 0) await social('regalo_gracias', { p_id: s.g.id, p_gesto: e });
    else setTimeout(() => { thanksIn.push({ ...s.g, thanks: e }); }, 600); // prueba: así le llega a quien regala
    if (!box.isConnected) return;
    b.classList.add('sent'); box.querySelector('span').textContent = trf('Gracias enviadas a {u}', { u: s.g.username }); play('friend'); emojiRain(e, b);
    const f = s.ov.querySelector('.go-f .btn.gold'); if (f) f.focus({ preventScroll: true });
  } catch (err) { all.forEach((x) => { x.disabled = false; }); toast(errMsg(err), 'err'); }
}
/** Emojis que suben flotando: desde un botón o desde abajo a la derecha. */
function emojiRain(e, from) {
  if (!fxOn()) return;
  const r = from ? from.getBoundingClientRect() : { left: innerWidth - 190, top: innerHeight - 80, width: 40 }, w = document.createElement('div'), R = Math.random; w.className = 'emo-up'; w.setAttribute('aria-hidden', 'true');
  w.innerHTML = Array.from({ length: 14 }, () => `<i style="left:${(r.left + r.width / 2 + R() * 120 - 60).toFixed(0)}px;top:${r.top.toFixed(0)}px;--x:${(R() * 120 - 60).toFixed(0)}px;--d:${(R() * 0.5).toFixed(2)}s;--s:${(16 + R() * 18).toFixed(0)}px">${e}</i>`).join('');
  document.body.append(w); setTimeout(() => w.remove(), 2800);
}
/** Prueba para el owner: la caja y las gracias, sin tocar nada de nadie. */
let demoId = 0;
function demoGift() { const kind = ['pass', 'coins', 'item'][demoId % 3]; demoId++; gifts.push({ id: -(demoId * 10 + (demoId % 4 === 0 ? 7 : 1)), kind, code: kind === 'item' ? 'fr_aurora' in COSMETICS ? 'fr_aurora' : Object.keys(COSMETICS)[0] : kind, amount: 500, note: tr('¡Que lo disfrutes!'), username: me, avatar: meLook().avatar }); paintGiftBtn(); tellGifts(); }
function resetGifts() { closeGift(); gifts = []; thanksIn = []; giftGone = new Set(); giftTold = new Set(); document.querySelectorAll('.gc-in').forEach((x) => x.remove()); paintGiftBtn(); }
