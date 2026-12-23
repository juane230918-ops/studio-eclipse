'use strict';
// STUDIO ECLIPSE — v2.0: imágenes, galería, reseñas, eventos, encuestas, códigos, fundador, vitrina, temas y novedades.

// ======================= FUNDADOR =======================
// La lista la da el servidor: nadie puede ponerse la estrella por su cuenta.
let vips = []; try { vips = JSON.parse(localStorage.getItem('vips')) || []; } catch { /* lista dañada */ }
const isFounder = (n) => vips.some((v) => same(v, n));
const founderStar = (n) => (n && isFounder(n) ? `<i class="ceo" role="img" title="${tr('Fundador de STUDIO ECLIPSE')}" aria-label="${tr('Fundador de STUDIO ECLIPSE')}"></i>` : '');
const paintMyName = () => { $('pName').innerHTML = esc(me || '') + founderStar(me); };
async function loadVips() {
  try { vips = await social('founders') || []; localStorage.setItem('vips', JSON.stringify(vips)); } catch { return; }
  paintMyName(); renderMeCard(); renderFriends(); renderMeRow();
}

// ======================= IMÁGENES =======================
const okImg = (u) => /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/shared\/[\w./-]+$/.test(u || '');
const bigImage = (u) => { $('lightbox').innerHTML = `<img src="${esc(u)}" alt="">`; $('lightbox').classList.remove('hidden'); };
const readFile = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
/** Prepara una imagen para subirla: como mucho 1600 px, sin datos ocultos de la foto. Los GIF se quedan como están. */
async function prepImage(file) {
  if (!file || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw { message: tr('Usa una imagen PNG, JPG, WEBP o GIF.') };
  if (file.type === 'image/gif') { if (file.size > 3e6) throw { message: tr('El GIF es demasiado grande (máximo 3 MB).') }; return readFile(file); }
  const b = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.86);
}
function chooseImage() {
  return new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/png,image/jpeg,image/webp,image/gif'; i.onchange = () => ok(i.files[0]); i.oncancel = () => ok(null); i.click(); });
}
const upImage = (data) => invoke('upload_shared', { data }).catch((e) => { throw /bucket not found/i.test(errMsg(e)) ? { message: tr(NO_SQL) } : /row-level|policy|unauthorized/i.test(errMsg(e)) ? { message: tr('No puedes subir más imágenes por ahora.') } : e; });
const dropImage = (u) => { if (okImg(u)) invoke('delete_shared', { url: u }).catch(() => {}); };

// Imagen adjunta en cada caja de texto. Si el envío falla no se pierde ni se vuelve a subir.
const pics = { chat: null, dm: null };
function setPic(box, data) {
  pics[box] = data ? { data, url: '', to: box === 'dm' ? chatWith : channel } : null;
  const el = $(box + 'Pic'); el.classList.toggle('hidden', !data);
  setHtml(el, data ? `<img src="${esc(data)}" alt=""><button class="un-close" data-nopic aria-label="${tr('Quitar imagen')}">×</button>` : '');
}
async function takePic(box, file) { try { setPic(box, await prepImage(file)); $(box + 'Input').focus(); } catch (err) { toast(errMsg(err), 'err'); } }
async function sentPic(box) { const p = pics[box]; if (!p) return ''; if (!p.url) p.url = await upImage(p.data); return p.url; }
[['chat', 'btnChatImg'], ['dm', 'btnDmImg']].forEach(([box, btn]) => {
  $(btn).addEventListener('click', async () => { const f = await chooseImage(); if (f) takePic(box, f); });
  $(box + 'Pic').addEventListener('click', (e) => { if (e.target.closest('[data-nopic]')) setPic(box, null); });
  $(box + 'Input').addEventListener('paste', (e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); takePic(box, f); } });
});

// ======================= ME GUSTA Y COMENTARIOS =======================
const likeBtn = (kind, x, label = '') => `<button class="lk${x.me ? ' on' : ''}" data-like="${kind}:${x.id}" aria-pressed="${!!x.me}" aria-label="${tr('Me gusta')}">${ico('heart')}<b>${x.likes || 0}</b>${label}</button>`;
/** Cambia el "me gusta" en todas las copias visibles y luego lo confirma. */
async function toggleLike(b) {
  const key = b.dataset.like, [kind, id] = key.split(':'), on = !b.classList.contains('on'), all = () => document.querySelectorAll(`[data-like="${key}"]`);
  const paint = (v, n) => all().forEach((x) => { x.classList.toggle('on', v); x.setAttribute('aria-pressed', v); x.querySelector('b').textContent = n; });
  const was = Number(b.querySelector('b').textContent); paint(on, Math.max(0, was + (on ? 1 : -1)));
  try {
    const n = await social('like_set', { p_kind: kind, p_ref: Number(id), p_on: on }); paint(on, n);
    [...shots, ...reviews].filter((x) => String(x.id) === id && (kind === 'shot') === ('image' in x)).forEach((x) => { x.me = on; x.likes = n; });
    if (kind === 'news' && newsSoc[id]) { newsSoc[id].me = on; newsSoc[id].likes = n; }
    document.querySelectorAll('.gal, #newsList, #gpHub').forEach((x) => { x._html = null; });
  } catch (err) { paint(!on, was); toast(errMsg(err), 'err'); }
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-like]'); if (b) { e.stopPropagation(); e.preventDefault(); toggleLike(b); } }, true);
let thread = null; // { kind, ref } de los comentarios abiertos
const threadHtml = `<div id="cmList" class="cms"></div><form class="wall-f" id="cmForm"><input id="cmText" class="in" maxlength="400" autocomplete="off"><button class="btn gold sm">${'%s'}</button></form>`;
function openThread(kind, ref) {
  thread = { kind, ref }; $('cmText').placeholder = tr('Escribe un comentario…');
  $('cmForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const t = $('cmText').value.trim(), b = $('cmForm').querySelector('button'); if (!t || b.disabled) return;
    b.disabled = true;
    try { await social('comment_add', { p_kind: kind, p_ref: ref, p_body: t }); $('cmText').value = ''; await loadThread(); } catch (err) { toast(errMsg(err), 'err'); }
    b.disabled = false; $('cmText').focus();
  });
  $('cmList').addEventListener('click', async (e) => {
    const d = e.target.closest('[data-cdel]'), c = e.target.closest('[data-card]');
    if (c) return openCard(c.dataset.card, c);
    if (d && await ask(tr('¿Borrar este comentario?'), { ok: tr('Borrar'), danger: true })) try { await social('comment_delete', { p_id: Number(d.dataset.cdel) }); loadThread(); } catch (err) { toast(errMsg(err), 'err'); }
  });
  return loadThread();
}
async function loadThread() {
  const { kind, ref } = thread; let r;
  try { r = await social('comments_list', { p_kind: kind, p_ref: ref }) || []; } catch (err) { if ($('cmList')) setHtml($('cmList'), `<p class="muted">${esc(errMsg(err))}</p>`); return; }
  if (!$('cmList') || thread.ref !== ref) return;
  setHtml($('cmList'), r.map((c) => `<div class="wl"><button data-card="${esc(c.username)}">${avatarHtml(c, 'sm')}</button><div>${colorSpan('fr-name', c.username, c.color)}<time>${esc(ago(c.created_at))}</time><p>${fmtMsg(c.body)}</p></div>${c.del ? `<button class="un-close" data-cdel="${c.id}" aria-label="${tr('Borrar')}">×</button>` : ''}</div>`).join('') || `<p class="muted">${tr('Sé el primero en comentar.')}</p>`);
}

// ======================= GALERÍA =======================
let shots = [], galSort = 'new', galGame = '', galMore = false;
const shotCard = (s) => `<article class="shot-c"><button class="shot-i" data-shot="${s.id}" aria-label="${esc(s.caption || tr('Captura'))}"><img src="${esc(s.image)}" alt="" loading="lazy"></button>
  <div class="shot-b"><button data-card="${esc(s.username)}">${avatarHtml(s, 'sm')}</button><span>${colorSpan('', s.username, s.color)}<small>${esc(s.caption || (s.game ? gameTitle(s.game) : ago(s.created_at)))}</small></span>${likeBtn('shot', s)}</div></article>`;
async function loadGallery(more) {
  const box = $('galBox'), so = galSort, gm = galGame;
  document.querySelectorAll('#galSort button').forEach((b) => b.classList.toggle('on', b.dataset.s === so));
  setHtml($('galGame'), `<option value="">${tr('Todos los juegos')}</option>` + games.filter((g) => g.status !== 'hidden').map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join('')); $('galGame').value = gm;
  let r; try { r = await social('gallery_feed', { p_sort: so, p_game: gm, p_skip: more ? shots.length : 0 }) || []; } catch (err) { return fail(box, err); }
  if (so !== galSort || gm !== galGame) return;
  r = r.filter((s) => okImg(s.image)); shots = more ? [...shots, ...r.filter((x) => !shots.some((s) => s.id === x.id))] : r; galMore = r.length === 24;
  setHtml(box, shots.length ? `<div class="gal">${shots.map(shotCard).join('')}</div>${galMore ? `<button class="more" data-more>${tr('Ver más')}</button>` : ''}` : `<div class="empty">${ico('image')}<p>${tr('Todavía no hay capturas aquí. Sube la primera.')}</p></div>`);
}
$('galSort').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { galSort = b.dataset.s; loadGallery(); } });
$('galGame').addEventListener('change', () => { galGame = $('galGame').value; loadGallery(); });
$('btnShot').addEventListener('click', () => newShot(galGame));
$('galBox').addEventListener('click', galClick);
function galClick(e) {
  const s = e.target.closest('[data-shot]'), c = e.target.closest('[data-card]');
  if (s) return openShot(shots.find((x) => String(x.id) === s.dataset.shot));
  if (c) return openCard(c.dataset.card, c);
  if (e.target.closest('[data-more]')) loadGallery(true);
}
function openShot(s) {
  if (!s) return;
  sheet({ title: s.caption || tr('Captura'), cls: 'wide', body: `<div class="shot-v"><button class="shot-big" data-s="big" aria-label="${tr('Ver en grande')}"><img src="${esc(s.image)}" alt=""></button><div class="shot-s"><div class="shot-a">${avatarHtml(s)}<span>${colorSpan('', s.username, s.color)}<small>${s.game ? esc(gameTitle(s.game)) + ' · ' : ''}${esc(fmtDate(s.created_at))}</small></span>${likeBtn('shot', s)}</div>${threadHtml.replace('%s', tr('Enviar'))}</div></div>`,
    foot: `<button class="link" data-s="who">${tr('Ver perfil')}</button>${s.mine ? '' : `<button class="link" data-s="rep">${tr('Reportar')}</button>`}<span class="grow"></span>${s.del ? `<button class="btn ghost sm danger" data-s="del">${tr('Borrar')}</button>` : ''}` }, async (a) => {
    if (a === 'big') return bigImage(s.image);
    if (a === 'who') { closeSheet(); return openPlayer(s.username); }
    if (a === 'rep') return reportPlayer(s.username, `[${tr('Captura')} ${s.id}] ${s.caption} ${s.image}`);
    if (a === 'del' && await ask(tr('¿Borrar esta captura?'), { ok: tr('Borrar'), danger: true })) try { await social('shot_delete', { p_id: Number(s.id) }); dropImage(s.image); closeSheet(); toast(tr('Captura borrada'), 'ok'); shots = shots.filter((x) => x.id !== s.id); loadGallery(); refreshPlayer(); hubFor = ''; if (viewOpen('game')) loadHub(); } catch (err) { toast(errMsg(err), 'err'); }
  });
  openThread('shot', Number(s.id));
}
async function newShot(game) {
  const f = await chooseImage(); if (!f) return;
  let data, url = ''; try { data = await prepImage(f); } catch (err) { return toast(errMsg(err), 'err'); }
  sheet({ title: tr('Subir captura'), body: `<div class="shot-big"><img src="${esc(data)}" alt=""></div><label class="field"><span>${tr('Cuenta algo de la captura (opcional)')}</span><input id="shText" maxlength="200"></label><label class="field"><span>${tr('Juego')}</span><select id="shGame" class="in"><option value="">—</option>${games.filter((g) => g.status !== 'hidden').map((g) => `<option value="${esc(g.slug)}"${g.slug === game ? ' selected' : ''}>${esc(g.title)}</option>`).join('')}</select></label>`, foot: `<span class="muted sm">${tr('La verá todo el mundo.')}</span><span class="grow"></span><button class="btn gold" data-s="go">${tr('Publicar')}</button>` }, async (a, b) => {
    b.disabled = true;
    try { url = url || await upImage(data); await social('shot_add', { p_image: url, p_caption: $('shText').value.trim(), p_game: $('shGame').value }); closeSheet(); toast(tr('Captura publicada'), 'ok'); play('done'); award('ach_shot'); comTab = 'gallery'; galSort = 'new'; switchView('community'); }
    catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}

// ======================= FICHA: RESEÑAS, AMIGOS Y CAPTURAS =======================
let hub = null, hubFor = '', reviews = [], hubShots = [], rvSort = 'top', rvMore = false;
const verdict = (good, total) => { const p = good / total * 100; return p >= 90 && total >= 10 ? ['Extremadamente positivas', 'good'] : p >= 80 ? ['Muy positivas', 'good'] : p >= 70 ? ['Mayormente positivas', 'good'] : p >= 40 ? ['Variadas', 'mid'] : ['Mayormente negativas', 'bad']; };
async function loadHub() {
  const slug = cur; hubFor = slug; $('gpHub').classList.toggle('hidden', !hub || hub.slug !== slug);
  try {
    const [h, r, s] = await Promise.all([social('game_hub', { p_game: slug }), social('reviews_list', { p_game: slug, p_sort: rvSort }), social('gallery_feed', { p_game: slug })]);
    if (cur !== slug || !h) return;
    hub = { ...h, slug }; reviews = r || []; rvMore = reviews.length === 10; hubShots = (s || []).filter((x) => okImg(x.image)).slice(0, 8);
    hubShots.forEach((x) => { if (!shots.some((k) => k.id === x.id)) shots.push(x); });
    renderHub();
  } catch { $('gpHub').classList.add('hidden'); } // sin el SQL nuevo o sin conexión: la ficha de siempre
}
const reviewHtml = (r) => `<article class="rv"><button data-card="${esc(r.username)}">${avatarHtml(r)}</button><div class="rv-b"><div class="rv-h"><span class="rv-v ${r.positive ? 'good' : 'bad'}">${ico(r.positive ? 'up' : 'down')}${tr(r.positive ? 'Recomendado' : 'No recomendado')}</span>${colorSpan('fr-name', r.username, r.color)}<small>${trf('{h} jugadas', { h: fmtPlaytime(r.seconds) })} · ${esc(fmtDate(r.updated_at))}</small></div><p>${fmtMsg(r.body)}</p>
  ${r.reply ? `<blockquote><b>${tr('Respuesta del estudio')}</b><br>${esc(r.reply)}</blockquote>` : ''}<div class="rv-f">${likeBtn('review', r, `<span>${tr('Útil')}</span>`)}${isOwner() ? `<button class="link" data-rv="reply" data-id="${r.id}">${tr('Responder')}</button>` : ''}${r.mine ? '' : `<button class="link" data-rv="rep" data-id="${r.id}">${tr('Reportar')}</button>`}${r.del ? `<button class="link danger" data-rv="del" data-id="${r.id}">${tr('Borrar')}</button>` : ''}</div></div></article>`;
function renderHub() {
  const g = gameOf(cur), box = $('gpHub'); if (!hub || hub.slug !== cur || !g) return box.classList.add('hidden');
  box.classList.remove('hidden');
  const soon = g.status === 'soon', v = hub.total && verdict(hub.good, hub.total);
  setHtml(box, `${soon ? `<div class="line fol"><span class="line-i">${ico('bell')}</span><span><b>${tr(hub.following ? 'Te avisaremos cuando salga' : '¿Te interesa?')}</b><small>${trf('{n} jugadores esperando', { n: hub.followers })}</small></span><button class="btn ${hub.following ? 'ghost' : 'gold'} sm" data-follow>${tr(hub.following ? 'Quitar aviso' : 'Avisarme cuando salga')}</button></div>` : ''}
    ${hub.friends.length ? `<div class="gp-block"><h3>${tr('Amigos que lo juegan')}</h3><div class="gf">${hub.friends.map((f) => `<button data-card="${esc(f.username)}">${avatarHtml(f)}<span><b>${esc(f.username)}</b><small>${fmtPlaytime(f.seconds)}</small></span></button>`).join('')}</div></div>` : ''}
    ${soon && !hubShots.length ? '' : `<div class="gp-block"><div class="h-row"><h3>${tr('Capturas de los jugadores')}</h3><button class="btn ghost sm" data-newshot>${tr('Subir captura')}</button></div>${hubShots.length ? `<div class="gal">${hubShots.map(shotCard).join('')}</div>` : `<p class="muted">${tr('Todavía no hay capturas aquí. Sube la primera.')}</p>`}</div>`}
    ${soon ? '' : `<div class="gp-block" id="rvBlock"><div class="h-row"><h3>${tr('Reseñas')}</h3><button class="btn ${hub.mine ? 'ghost' : 'gold'} sm" data-review>${tr(hub.mine ? 'Editar mi reseña' : 'Escribir reseña')}</button></div>
      ${v ? `<div class="rv-sum"><b class="${v[1]}">${tr(v[0])}</b><span class="rv-bar" aria-hidden="true"><i style="width:${hub.good / hub.total * 100}%"></i></span><span class="muted">${trf('{p} % de {n} reseñas lo recomiendan', { p: Math.round(hub.good / hub.total * 100), n: hub.total })}</span></div>
      <div class="seg rv-sort">${[['top', 'Más útiles'], ['new', 'Recientes'], ['good', 'Positivas'], ['bad', 'Negativas']].map(([k, t]) => `<button class="${rvSort === k ? 'on' : ''}" data-rs="${k}">${tr(t)}</button>`).join('')}</div>` : ''}
      ${reviews.map(reviewHtml).join('') || `<p class="muted">${tr(hub.total ? 'No hay reseñas de este tipo.' : 'Aún no hay reseñas. Cuéntales a los demás qué te parece.')}</p>`}${rvMore ? `<button class="more" data-rvmore>${tr('Ver más')}</button>` : ''}</div>`}`);
}
async function sortReviews(more) {
  const so = rvSort, slug = cur; try { const r = await social('reviews_list', { p_game: slug, p_sort: so, p_skip: more ? reviews.length : 0 }) || []; if (so !== rvSort || slug !== cur) return; reviews = more ? [...reviews, ...r.filter((x) => !reviews.some((k) => k.id === x.id))] : r; rvMore = r.length === 10; renderHub(); } catch (err) { toast(errMsg(err), 'err'); }
}
function writeReview() {
  if (!hub.can) return toast(tr('Juega al menos 10 minutos antes de escribir tu reseña.'), 'err');
  let good = hub.mine ? hub.mine.positive : true; const slug = cur;
  const paint = () => $('sheet').querySelectorAll('.md').forEach((b) => { b.classList.toggle('on', (b.dataset.s === 'good') === good); b.setAttribute('aria-pressed', (b.dataset.s === 'good') === good); });
  sheet({ title: trf('Tu reseña de {g}', { g: gameTitle(slug) }), cls: 'narrow', body: `<div class="mds two-c"><button class="md rv-good" data-s="good">${ico('up')}<b>${tr('Lo recomiendo')}</b></button><button class="md rv-bad" data-s="bad">${ico('down')}<b>${tr('No lo recomiendo')}</b></button></div><label class="field"><span>${tr('¿Qué te ha parecido?')}</span><textarea id="rvText" rows="6" maxlength="2000">${esc(hub.mine ? hub.mine.body : '')}</textarea></label>`, foot: `<span class="grow"></span><button class="btn gold" data-s="go">${tr('Publicar')}</button>` }, async (a, b) => {
    if (a !== 'go') { good = a === 'good'; return paint(); }
    b.disabled = true;
    try { await social('review_save', { p_game: slug, p_positive: good, p_body: $('rvText').value.trim() }); closeSheet(); toast(tr('Reseña publicada. ¡Gracias!'), 'ok'); award('ach_review'); loadHub(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
  paint();
}
$('gpHub').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.shot || d.card) return galClick(e);
  if ('newshot' in d) return newShot(cur);
  if ('review' in d) return writeReview();
  if ('rvmore' in d) return sortReviews(true);
  if (d.rs) { rvSort = d.rs; return sortReviews(); }
  const r = reviews.find((x) => String(x.id) === d.id);
  try {
    if ('follow' in d) { b.disabled = true; await social('game_follow', { p_game: cur, p_on: !hub.following }); toast(tr(hub.following ? 'Aviso quitado' : 'Te avisaremos en cuanto salga'), 'ok'); loadHub(); }
    if (d.rv === 'rep') reportPlayer(r.username, `[${tr('Reseña')}] ${r.body}`);
    if (d.rv === 'del' && await ask(tr('¿Borrar esta reseña?'), { ok: tr('Borrar'), danger: true })) { await social('review_delete', { p_id: Number(r.id) }); loadHub(); }
    if (d.rv === 'reply') sheet({ title: trf('Responder a {u}', { u: r.username }), cls: 'narrow', body: `<label class="field"><span>${tr('Se verá debajo de la reseña. Déjalo vacío para quitarla.')}</span><textarea id="rrText" rows="4" maxlength="1000">${esc(r.reply)}</textarea></label>`, foot: `<span class="grow"></span><button class="btn gold" data-s="go">${tr('Guardar')}</button>` }, async (a, k) => { k.disabled = true; try { await social('review_reply', { p_id: Number(r.id), p_body: $('rrText').value }); closeSheet(); loadHub(); } catch (err) { k.disabled = false; toast(errMsg(err), 'err'); } });
  } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
});

// ======================= NOTICIAS: me gusta y comentarios =======================
let newsSoc = {};
async function loadNewsSocial() { try { newsSoc = await social('news_social') || {}; renderNews(); } catch { /* sin el SQL nuevo */ } }
const newsBar = (a) => { const s = newsSoc[a.id]; return s ? `<div class="nw-b">${likeBtn('news', { ...s, id: a.id })}<button class="lk" data-newscom="${a.id}">${ico('chat')}<b>${s.comments}</b><span>${tr('Comentarios')}</span></button></div>` : ''; };
$('newsList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-newscom]'); if (!b) return;
  const a = announcements.find((x) => String(x.id) === b.dataset.newscom); if (!a) return;
  sheet({ title: a.title, body: threadHtml.replace('%s', tr('Enviar')) }); openThread('news', Number(a.id));
});

// ======================= EVENTOS Y ENCUESTAS =======================
let evs = { events: [], polls: [], boost: 1 }, evErr = '';
const canEv = () => isOwner() || perms.can_news;
const when = (iso) => new Date(iso).toLocaleString(dLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function until(iso) { const m = Math.max(0, Math.round((new Date(iso) - Date.now()) / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return d ? `${d} d ${h} h` : h ? `${h} h ${m % 60} min` : `${Math.max(1, m)} min`; }
const evState = (e) => (Date.now() < new Date(e.starts_at) ? 'next' : Date.now() < new Date(e.ends_at) ? 'live' : 'past');
async function loadEvents() {
  try { evs = await social('events_list') || { events: [], polls: [], boost: 1 }; evErr = ''; } catch (err) { evErr = errMsg(err); }
  renderEvents(); renderBoost(); remindEvents();
}
function renderEvents() {
  const box = $('evBox'), live = evs.events.filter((e) => evState(e) === 'live').length;
  paintEvBadge(live);
  $('btnEvNew').classList.toggle('hidden', !canEv() || !!evErr); $('btnPollNew').classList.toggle('hidden', !canEv() || !!evErr);
  if (evErr) return setHtml(box, `<div class="empty">${ico('cal')}<p>${esc(evErr)}</p></div>`);
  const order = { live: 0, next: 1, past: 2 }, list = [...evs.events].sort((a, b) => order[evState(a)] - order[evState(b)] || (evState(a) === 'past' ? new Date(b.ends_at) - new Date(a.ends_at) : new Date(a.starts_at) - new Date(b.starts_at)));
  const card = (e) => {
    const st = evState(e), g = gameOf(e.game);
    return `<article class="ev ${st}"><div class="ev-i">${e.image ? `<img class="art-img" src="${esc(e.image)}" alt="">` : g ? artOf(g, 'hero') : '<div class="hero-eclipse"></div>'}<span class="ev-st">${st === 'live' ? `<i class="online-dot"></i>${trf('En curso · acaba en {t}', { t: until(e.ends_at) })}` : st === 'next' ? trf('Empieza en {t}', { t: until(e.starts_at) }) : tr('Terminado')}</span>${e.xp2 ? `<span class="ev-x">${ico('flame')}${tr('XP doble')}</span>` : ''}</div>
      <div class="ev-b"><h3>${esc(e.title)}</h3><p class="ev-w">${esc(when(e.starts_at))} – ${esc(when(e.ends_at))}${g ? ' · ' + esc(g.title) : ''}</p>${e.body ? `<p>${fmtMsg(e.body)}</p>` : ''}
      <div class="ev-f">${st === 'past' ? '' : `<button class="btn ${e.going ? 'ghost' : 'gold'} sm" data-go="${e.id}">${e.going ? ico('check') + tr('Apuntado') : tr('Me apunto')}</button>`}<span class="muted">${trf('{n} apuntados', { n: e.n })}</span>${canEv() ? `<span class="grow"></span><button class="link" data-ed="${e.id}">${tr('Editar')}</button><button class="link danger" data-rm="${e.id}">${tr('Borrar')}</button>` : ''}</div></div></article>`;
  };
  const poll = (p) => {
    const tot = (p.votes || []).reduce((a, n) => a + n, 0);
    return `<article class="poll"><h3>${esc(p.question)}</h3>${p.options.map((o, i) => { const pc = p.votes && tot ? Math.round(p.votes[i] / tot * 100) : 0; return `<button class="po${p.mine === i ? ' on' : ''}" ${p.open ? `data-vote="${p.id}:${i}"` : 'disabled'} aria-pressed="${p.mine === i}">${p.votes ? `<i style="width:${pc}%"></i>` : ''}<span>${esc(o)}</span>${p.mine === i ? ico('check') : ''}${p.votes ? `<b>${pc} %</b>` : ''}</button>`; }).join('')}
      <div class="ev-f"><span class="muted">${p.votes ? trf('{n} votos', { n: tot }) + ' · ' : ''}${p.open ? trf('Acaba en {t}', { t: until(p.ends_at) }) : tr('Terminada')}</span>${canEv() ? `<span class="grow"></span><button class="link danger" data-prm="${p.id}">${tr('Borrar')}</button>` : ''}</div></article>`;
  };
  setHtml(box, `${list.length ? `<div class="evs">${list.map(card).join('')}</div>` : `<div class="empty">${ico('cal')}<p>${tr('No hay eventos ahora mismo. Vuelve pronto.')}</p></div>`}${evs.polls.length ? `<h3 class="ac-h">${tr('Encuestas')}</h3><div class="polls">${evs.polls.map(poll).join('')}</div>` : ''}`);
}
$('evBox').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
  try {
    if (d.go) { b.disabled = true; const v = evs.events.find((x) => String(x.id) === d.go); await social('event_join', { p_id: Number(d.go), p_on: !v.going }); if (!v.going) toast(tr('Apuntado. Te avisaremos cuando empiece.'), 'ok'); await loadEvents(); }
    if (d.vote) { const [p, i] = d.vote.split(':').map(Number); await social('poll_vote', { p_id: p, p_choice: i }); await loadEvents(); }
    if (d.ed) editEvent(evs.events.find((x) => String(x.id) === d.ed));
    if (d.rm && await ask(tr('¿Borrar este evento?'), { ok: tr('Borrar'), danger: true })) { await social('event_delete', { p_id: Number(d.rm) }); loadEvents(); }
    if (d.prm && await ask(tr('¿Borrar esta encuesta?'), { ok: tr('Borrar'), danger: true })) { await social('poll_delete', { p_id: Number(d.prm) }); loadEvents(); }
  } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
});
const localIso = (d) => new Date(d - new Date(d).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
function editEvent(ev) {
  const x = ev || { title: '', body: '', game: '', starts_at: Date.now() + 36e5, ends_at: Date.now() + 1728e5 + 36e5, xp2: false };
  sheet({ title: tr(ev ? 'Editar evento' : 'Nuevo evento'), body: `<label class="field"><span>${tr('Título')}</span><input id="evT" maxlength="80" value="${esc(x.title)}"></label><label class="field"><span>${tr('Descripción')}</span><textarea id="evD" rows="3" maxlength="1500">${esc(x.body)}</textarea></label>
    <div class="two"><label class="field"><span>${tr('Empieza')}</span><input id="evA" type="datetime-local" value="${localIso(new Date(x.starts_at))}"></label><label class="field"><span>${tr('Termina')}</span><input id="evZ" type="datetime-local" value="${localIso(new Date(x.ends_at))}"></label></div>
    <div class="two"><label class="field"><span>${tr('Juego')}</span><select id="evG" class="in"><option value="">—</option>${games.map((g) => `<option value="${esc(g.slug)}"${g.slug === x.game ? ' selected' : ''}>${esc(g.title)}</option>`).join('')}</select></label><div class="field"><span>${tr('Imagen')}</span><div class="img-pick" id="evI"></div></div></div>
    ${isOwner() ? `<label class="toggle-row"><span><b>${tr('XP doble en el pase')}</b><small>${tr('Mientras dure, jugar da el doble de XP a todos.')}</small></span><input type="checkbox" id="evX" class="switch"${x.xp2 ? ' checked' : ''}></label>` : ''}`, foot: `<span class="grow"></span><button class="btn gold" data-s="go">${tr('Guardar')}</button>` }, async (a, b) => {
    if (uploads) return toast(tr('Espera a que termine de subir.'), 'err');
    const at = (id) => { const d = new Date($(id).value); return isNaN(d) ? null : d.toISOString(); };
    b.disabled = true;
    try { await social('event_save', { p: { id: ev ? ev.id : null, title: $('evT').value, body: $('evD').value, image: img.get(), game: $('evG').value, starts_at: at('evA'), ends_at: at('evZ'), xp2: $('evX') ? $('evX').checked : !!x.xp2 } }); closeSheet(); toast(tr('Evento guardado'), 'ok'); loadEvents(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
  const img = mediaBox($('evI'), () => 'eventos', false, 'Elegir archivo…'); img.set(x.image);
}
$('btnEvNew').addEventListener('click', () => editEvent(null));
$('btnPollNew').addEventListener('click', () => sheet({ title: tr('Nueva encuesta'), cls: 'narrow', body: `<label class="field"><span>${tr('Pregunta')}</span><input id="poQ" maxlength="160"></label><label class="field"><span>${tr('Respuestas (una por línea, de 2 a 6)')}</span><textarea id="poO" rows="5"></textarea></label><label class="field"><span>${tr('Días que dura')}</span><input id="poD" type="number" min="1" max="60" value="7"></label>`, foot: `<span class="grow"></span><button class="btn gold" data-s="go">${tr('Publicar')}</button>` }, async (a, b) => {
  b.disabled = true;
  try { await social('poll_save', { p_question: $('poQ').value, p_options: $('poO').value.split('\n').map((x) => x.trim()).filter(Boolean), p_days: Math.round(Number($('poD').value)) || 7 }); closeSheet(); toast(tr('Encuesta publicada'), 'ok'); loadEvents(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
}));
/** Aviso de XP doble en la biblioteca y en el pase. */
const boostEv = () => evs.events.find((e) => e.xp2 && evState(e) === 'live');
function renderBoost() {
  const e = boostEv(); $('boostBar').classList.toggle('hidden', !e);
  if (e) setHtml($('boostBar'), `${ico('flame')}<span><b>${tr('XP doble activa')}</b> ${esc(e.title)} · ${trf('acaba en {t}', { t: until(e.ends_at) })}</span><button class="link" data-see>${tr('Ver evento')}</button>`);
}
$('boostBar').addEventListener('click', (e) => { if (e.target.closest('[data-see]')) switchView('events'); });
function remindEvents() {
  evs.events.filter((e) => e.going && new Date(e.starts_at) - Date.now() < 6e5 && evState(e) !== 'past').forEach((e) => {
    const k = `evTold:${me}:${e.id}:${e.starts_at}`; if (localStorage.getItem(k)) return; localStorage.setItem(k, '1');
    popup({ icon: ico('cal'), title: e.title, text: evState(e) === 'live' ? tr('El evento ya ha empezado') : trf('Empieza en {t}', { t: until(e.starts_at) }), sound: 'friend', go: () => switchView('events') });
  });
}
let evTick = 0;
setInterval(() => { if (!me || document.hidden && !evs.events.some((e) => e.going)) return; if (++evTick % 5 === 0) loadEvents(); else if (!evErr) { if (viewOpen('events')) renderEvents(); renderBoost(); remindEvents(); } }, 60000);

// ======================= LANZAMIENTOS QUE SIGUES =======================
let toldRel = new Set();
function readReleases(list) {
  const fresh = (list || []).filter((r) => !toldRel.has(r.game)); if (!fresh.length) return;
  fresh.forEach((r) => { toldRel.add(r.game); popup({ icon: ico('pad'), title: trf('¡{g} ya está disponible!', { g: r.title }), text: tr('Lo estabas esperando. Pulsa para verlo.'), sound: 'ach', cls: 'ach-pop', go: () => openGame(r.game) }); });
  social('follows_seen').catch(() => {}); refreshGames(isOwner() ? 'admin' : 'online');
}

// ======================= CÓDIGOS =======================
const WHY = { none: 'Ese código no existe.', ended: 'Ese código ha caducado.', used: 'Ya has usado ese código.', empty: 'Ese código ya se ha agotado.', tries: 'Demasiados intentos. Prueba dentro de una hora.' };
function redeem() {
  sheet({ title: tr('Canjear código'), cls: 'narrow', body: `<label class="field"><span>${tr('Escribe tu código')}</span><input id="prCode" class="code-in" maxlength="24" autocomplete="off" spellcheck="false" placeholder="ECLIPSE-2026"></label><div class="status" id="prStatus"><span class="dot"></span><span class="text"></span></div>`, foot: `<span class="grow"></span><button class="btn gold" data-s="go">${tr('Canjear')}</button>` }, async (a, b) => {
    const code = $('prCode').value.trim(); if (!code) return $('prCode').focus();
    b.disabled = true;
    try {
      const r = await social('promo_redeem', { p_code: code });
      if (!r.ok) { b.disabled = false; return setStatus($('prStatus'), 'err', tr(WHY[r.why] || WHY.none)); }
      progress.coins = r.coins; if (r.item && !progress.cosmetics.includes(r.item)) progress.cosmetics.push(r.item);
      play('ach'); coinRain(); renderEconomy();
      sheet({ title: tr('¡Código canjeado!'), cls: 'narrow', body: `${r.item && COSMETICS[r.item] ? `<div class="sp-grid">${itemCard(COSMETICS[r.item], true)}</div>` : ''}${r.awarded ? `<p class="won"><i class="coin"></i>${trf('+{n} monedas', { n: r.awarded })}</p>` : ''}`, foot: `<span class="grow"></span><button class="btn gold" data-s="ok">${tr('Genial')}</button>` }, closeSheet);
    } catch (err) { b.disabled = false; setStatus($('prStatus'), 'err', errMsg(err)); }
  });
  $('prCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('sheet').querySelector('[data-s=go]').click(); });
}
$('btnRedeem').addEventListener('click', redeem);
async function loadPromos() {
  let r; try { r = await social('promo_list') || []; } catch (err) { return setHtml($('promoBox'), `<p class="muted">${esc(errMsg(err))}</p>`); }
  setHtml($('promoBox'), r.map((c) => `<div class="row"><span class="row-t"><b class="code-t">${esc(c.code)}</b><small>${[c.coins ? trf('{n} monedas', { n: c.coins }) : '', c.cosmetic && COSMETICS[c.cosmetic] ? tr(COSMETICS[c.cosmetic].name) : '', c.max_uses ? trf('{a} de {b} usos', { a: c.uses, b: c.max_uses }) : trf('{n} usos', { n: c.uses }), c.ends_at ? trf('hasta el {d}', { d: fmtDate(c.ends_at) }) : ''].filter(Boolean).join(' · ')}</small></span><button class="btn ghost sm" data-pcopy="${esc(c.code)}">${tr('Copiar')}</button><button class="btn ghost sm danger" data-pdel="${esc(c.code)}">${tr('Borrar')}</button></div>`).join('') || `<p class="muted">${tr('Todavía no has creado ningún código.')}</p>`);
}
$('promoBox').addEventListener('click', async (e) => {
  const d = (e.target.closest('button') || {}).dataset; if (!d) return;
  if (d.pcopy) { try { await navigator.clipboard.writeText(d.pcopy); toast(tr('Código copiado'), 'ok'); } catch { toast(d.pcopy); } }
  if (d.pdel && await ask(trf('¿Borrar el código {c}?', { c: d.pdel }), { ok: tr('Borrar'), danger: true })) try { await social('promo_delete', { p_code: d.pdel }); loadPromos(); } catch (err) { toast(errMsg(err), 'err'); }
});
$('btnPromoNew').addEventListener('click', () => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', rnd = [...crypto.getRandomValues(new Uint8Array(8))].map((n) => abc[n % abc.length]).join('');
  sheet({ title: tr('Nuevo código'), cls: 'narrow', body: `<label class="field"><span>${tr('Código')}</span><input id="pcC" class="code-in" maxlength="24" value="${rnd.slice(0, 4)}-${rnd.slice(4)}" spellcheck="false"></label><div class="two"><label class="field"><span>${tr('Monedas')}</span><input id="pcM" type="number" min="0" max="100000" step="50" value="250"></label><label class="field"><span>${tr('Artículo (opcional)')}</span><select id="pcI" class="in"><option value="">—</option>${Object.values(COSMETICS).filter((c) => !c.base || c.price).map((c) => `<option value="${c.code}">${esc(tr(c.name))} · ${tr(KINDS[c.kind])}</option>`).join('')}</select></label></div><div class="two"><label class="field"><span>${tr('Usos máximos (0 = sin límite)')}</span><input id="pcU" type="number" min="0" value="0"></label><label class="field"><span>${tr('Días que dura (0 = siempre)')}</span><input id="pcD" type="number" min="0" value="30"></label></div>`, foot: `<span class="grow"></span><button class="btn gold" data-s="go">${tr('Crear código')}</button>` }, async (a, b) => {
    b.disabled = true; const n = (id) => Math.max(0, Math.round(Number($(id).value)) || 0);
    try { await social('promo_save', { p_code: $('pcC').value, p_coins: n('pcM'), p_cosmetic: $('pcI').value, p_max: n('pcU'), p_days: n('pcD') }); closeSheet(); toast(tr('Código creado'), 'ok'); loadPromos(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
});

// ======================= VITRINA DEL PERFIL =======================
function showcaseHtml(p) {
  const list = (p.showcase || []).map((c) => ACHS.find((a) => a.code === c)).filter(Boolean), isMe = p.relation === 'me';
  if (!p.showcase || (!list.length && !isMe)) return '';
  return `<div class="h-row"><h3>${tr('Vitrina')}</h3>${isMe ? `<button class="link" data-p="show">${tr('Editar')}</button>` : ''}</div>${list.length ? `<div class="vit">${list.map((a) => `<div class="vi">${ico(a.icon)}<b>${esc(tr(a.t))}</b><small>${rarity[a.code] != null ? trf('{p} % de los jugadores', { p: rarity[a.code] }) : esc(tr(a.d))}</small></div>`).join('')}</div>` : `<p class="muted">${tr('Elige hasta 6 logros para presumir aquí.')}</p>`}`;
}
const profileShots = (p) => { const l = (p.shots || []).filter((s) => okImg(s.image)); return l.length ? `<h3>${tr('Capturas')}</h3><div class="pl-shots">${l.map((s) => `<button data-pshot="${s.id}" aria-label="${esc(s.caption || tr('Captura'))}"><img src="${esc(s.image)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''; };
async function openPlayerShot(id) { try { openShot((await social('gallery_feed', { p_user: player.username }) || []).find((s) => String(s.id) === id)); } catch (err) { toast(errMsg(err), 'err'); } }
function editShowcase() {
  const have = ACHS.filter((a) => progress.achievements.includes(a.code)); let sel = [...((mine && mine.showcase) || (player && player.showcase) || [])].filter((c) => have.some((a) => a.code === c));
  const paint = () => $('sheet').querySelectorAll('.vi').forEach((b) => { const i = sel.indexOf(b.dataset.s); b.classList.toggle('on', i >= 0); b.setAttribute('aria-pressed', i >= 0); });
  sheet({ title: tr('Tu vitrina'), body: have.length ? `<p class="muted">${tr('Elige hasta 6 logros para presumir aquí.')}</p><div class="vit">${have.map((a) => `<button class="vi" data-s="${a.code}">${ico(a.icon)}<b>${esc(tr(a.t))}</b></button>`).join('')}</div>` : `<p class="muted">${tr('Consigue tu primer logro para empezar tu vitrina.')}</p>`, foot: `<span class="grow"></span><button class="btn gold" data-s="save">${tr('Guardar')}</button>` }, async (a, b) => {
    if (a !== 'save') { if (sel.includes(a)) sel = sel.filter((x) => x !== a); else if (sel.length < 6) sel.push(a); else toast(tr('Ya hay 6. Quita uno primero.')); return paint(); }
    b.disabled = true; try { await social('showcase_save', { p_codes: sel }); if (mine) mine.showcase = sel; renderMeCard(); closeSheet(); toast(tr('Vitrina guardada'), 'ok'); refreshPlayer(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
  paint();
}

// ======================= LLUVIA DE MONEDAS =======================
function coinRain(n = 26) {
  if (!fxOn()) return;
  const box = document.createElement('div'); box.className = 'rain'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = Array.from({ length: n }, () => { const r = Math.random; return `<i class="coin" style="left:${r() * 100}%;--d:${(r() * 0.7).toFixed(2)}s;--t:${(1.5 + r() * 1.1).toFixed(2)}s;--s:${(22 + r() * 26).toFixed(0)}px;--x:${(r() * 160 - 80).toFixed(0)}px"></i>`; }).join('');
  document.body.append(box); setTimeout(() => box.remove(), 3600);
}

// ======================= APARIENCIA Y DESCARGAS =======================
const THEMES = { gold: ['Eclipse', '#C9A24B', [0.78, 0.6, 0.27]], blood: ['Luna de sangre', '#c9483f', [0.75, 0.2, 0.18]], frost: ['Hielo', '#4c9fd6', [0.25, 0.52, 0.78]], jade: ['Jade', '#3fae84', [0.2, 0.62, 0.45]], arcane: ['Arcano', '#9a6be0', [0.52, 0.34, 0.8]], rose: ['Cerezo', '#d9779b', [0.78, 0.4, 0.55]], silver: ['Plata', '#a9b3c4', [0.52, 0.56, 0.64]] };
const themeNow = () => (THEMES[localStorage.getItem('theme')] ? localStorage.getItem('theme') : 'gold');
const themeTint = () => THEMES[themeNow()][2];
function applyTheme() {
  document.documentElement.dataset.theme = themeNow();
  setHtml($('setTheme'), Object.entries(THEMES).map(([k, t]) => `<button class="thm${k === themeNow() ? ' on' : ''}" data-t="${k}" style="--c:${t[1]}" title="${tr(t[0])}" aria-label="${tr(t[0])}" aria-pressed="${k === themeNow()}"></button>`).join(''));
}
$('setTheme').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (!b) return; localStorage.setItem('theme', b.dataset.t); applyTheme(); scene.game(null); });
function applyZoom() { try { T.webview.getCurrentWebview().setZoom(Number(localStorage.getItem('zoom')) || 1).catch(() => {}); } catch { /* fuera del launcher */ } }
$('setZoom').addEventListener('change', () => { localStorage.setItem('zoom', $('setZoom').value); applyZoom(); });
const applyLimit = () => invoke('set_download_limit', { kb: Number(localStorage.getItem('dlLimit')) || 0 }).catch(() => {});
$('setLimit').addEventListener('change', () => { localStorage.setItem('dlLimit', $('setLimit').value); applyLimit(); });
$('setPauseDl').addEventListener('change', () => localStorage.setItem('pauseDl', $('setPauseDl').checked ? '1' : '0'));
function fillLook() { applyTheme(); $('setZoom').value = localStorage.getItem('zoom') || '1'; $('setLimit').value = localStorage.getItem('dlLimit') || '0'; $('setPauseDl').checked = localStorage.getItem('pauseDl') !== '0'; }
// Las descargas se paran mientras juegas y siguen solas al salir.
let heldDl = '';
function holdDownloads() { if (installing && localStorage.getItem('pauseDl') !== '0') { heldDl = installing; invoke('pause_download').catch(() => {}); } }
function resumeDownloads() { if (heldDl && !running.length) { const s = heldDl; heldDl = ''; if (paused.has(s)) enqueue(s); } }

// ======================= NOVEDADES DE LA VERSIÓN =======================
const WHATS20 = [['gem', 'Pase de batalla nuevo', 'Entra al pase y mira cada premio en grande, puesto en tu perfil.'], ['image', 'Imágenes en los chats', 'Pega o elige una imagen en canales, privados y grupos.'], ['eye', 'Galería y reseñas', 'Sube capturas, da me gusta y cuenta qué te parecen los juegos.'], ['cal', 'Eventos y encuestas', 'Apúntate a eventos, aprovecha la XP doble y vota.'], ['gift', 'Códigos', 'Canjea códigos en la tienda para llevarte monedas y artículos.'], ['pen', 'A tu gusto', 'Siete colores, tamaño de la interfaz, favoritos y vitrina de logros.']];
const WHATS29 = [['pad', 'Partidas con amigos', 'Crea una partida o únete a la de un amigo desde el launcher, sin copiar nada.']];
const WHATS28 = [['gift', 'Regalos que se abren', 'Cuando te regalen algo te llegará una caja. Ábrela y da las gracias.'], ['heart', 'Regala a tus amigos', 'El pase de batalla, monedas o un artículo, pagando con tus monedas.']];
const WHATS27 = [['star', 'Todo más limpio', 'Menos números en el menú: un punto discreto cuando hay novedades.'], ['eye', 'Busca tus ajustes', 'Escribe lo que quieres cambiar y te lleva directo. También con Ctrl+K.'], ['clock', 'Tus horas cuentan siempre', 'Lo que juegues sin conexión se suma cuando vuelva.'], ['lock', 'Más seguro', 'Nadie puede aparecer con tu nombre ni tocar tus horas.'], ['pad', 'Modo ligero', 'En equipos modestos los efectos se apagan solos si hace falta.']];
const WHATS26 = [['flag', 'Misiones de ECLIPSE', 'La historia y las secundarias dan experiencia para el pase.'], ['medal', 'Logros del juego', 'Lo que consigas en ECLIPSE se guarda aquí y da monedas.'], ['pen', 'Tu nuevo menú', 'Haz clic en tu nombre, abajo a la izquierda, para cambiar tu estado al momento.'], ['gem', 'Pruébate todo', 'Perfil e inventario con vista previa, y conjuntos que se ponen con un clic.']];
const WHATS25 = [['trophy', 'Reto de la semana', 'Cada lunes, un reto nuevo con tus amigos. Complétalo y gana monedas.'], ['flag', '¿Estable o en pruebas?', 'Junto a JUGAR, los probadores ven qué versión de ECLIPSE tienen.'], ['chat', 'Reta a un amigo', 'Un clic y le llega tu desafío por el chat.']];
const WHATS24 = [['star', 'Ideas', 'Propón ideas y vota las de los demás. Las más votadas suben.'], ['flag', 'Mejor feedback', 'Tus mensajes llevan la versión del juego y tu sistema, y puedes adjuntar el registro.'], ['pad', 'Probadores', 'Quien tenga el rol recibe las versiones de prueba de ECLIPSE antes que nadie.']];
const WHATS23 = [['trophy', 'Títulos de los juegos', 'Cada juego puede tener su color, su tamaño o su propio logo.'], ['gem', 'Inventario nuevo', 'Mira cómo te queda todo y cámbialo con un clic.'], ['users', 'Grupos para jugar', 'Invita a un amigo a un grupo y después al grupo a jugar.'], ['lock', 'Tus partidas, a salvo', 'El launcher guarda copias de tus partidas de ECLIPSE.'], ['image', 'Tu aventura', 'Tus horas, nivel y logros en una imagen para compartir.'], ['download', 'ECLIPSE al día', 'Se actualiza solo y puedes volver a la versión anterior.']];
const WHATS21 = [['users', 'Roles', 'VIP, Probador, Veterano… Tu rol da color a tu nombre y se ve en el chat y en tu perfil.'], ['clock', 'Roles por jugar', 'Algunos roles se consiguen solos al llegar a unas horas jugadas.'], ['lock', 'Canales privados', 'Hay canales que solo ven quienes tienen cierto rol.'], ['trash', 'Chat más limpio', 'Los mensajes borrados desaparecen del todo.']];
function whatsNew(force) {
  if (!force && localStorage.getItem('welcomed') !== '1') return localStorage.setItem('seenNew', appVersion.split('.').slice(0, 2).join('.')); // recién llegado: todo es nuevo
  const v = appVersion.split('.').slice(0, 2).join('.'), seen = localStorage.getItem('seenNew');
  if (!force && (!['2.0', '2.1', '2.3', '2.4', '2.5', '2.6', '2.7', '2.8'].includes(v) || seen === v)) return;
  localStorage.setItem('seenNew', v);
  const list = v === '2.9' ? [...WHATS29, ...(force || seen !== '2.8' ? WHATS28 : [])] : v === '2.8' ? [...WHATS28, ...(force || seen !== '2.7' ? WHATS27 : [])] : v === '2.7' ? [...WHATS27, ...(force || seen !== '2.6' ? WHATS26 : [])] : v === '2.6' ? [...WHATS26, ...(force || seen !== '2.5' ? WHATS25 : [])] : v === '2.5' ? [...WHATS25, ...(force || seen !== '2.4' ? WHATS24 : [])] : v === '2.4' ? [...WHATS24, ...(force || seen !== '2.3' ? WHATS23 : [])] : v === '2.3' ? WHATS23 : [...(v === '2.0' ? [] : WHATS21), ...(force || seen !== '2.0' ? WHATS20 : [])];
  const open = () => sheet({ title: trf('Novedades de la versión {v}', { v }), body: `<div class="wn">${list.map(([i, t, d]) => `<div>${ico(i)}<span><b>${tr(t)}</b><small>${tr(d)}</small></span></div>`).join('')}</div>`, foot: `<span class="grow"></span><button class="btn gold" data-s="ok">${tr('Vamos allá')}</button>` }, closeSheet);
  if (force) open(); else pendingSheets.push(open);
}
$('btnWhats').addEventListener('click', () => whatsNew(true));

/** Todo lo de esta versión que se carga al entrar en la cuenta. */
function startHub() { hub = null; hubFor = ''; shots = []; newsSoc = {}; toldRel = new Set(); evs = { events: [], polls: [], boost: 1 }; evErr = ''; setPic('chat', null); setPic('dm', null); paintMyName(); loadVips(); startReto(); loadEvents(); applyLimit(); whatsNew(); }
document.documentElement.dataset.theme = themeNow(); applyZoom();

Object.assign(EN, {
  '+ Encuesta': '+ Poll', '+ Evento': '+ Event', 'Agranda o reduce todo el launcher.': 'Makes the whole launcher bigger or smaller.', 'Añadir imagen': 'Add image', 'Cambia los acentos y el cielo de fondo.': 'Changes the accents and the sky behind.', 'Canjear código': 'Redeem code', 'Color del launcher': 'Launcher colour',
  'Crea códigos para regalar en Discord, sorteos o directos. Se canjean en la tienda.': 'Create codes to give away on Discord, in raffles or on streams. They are redeemed in the shop.', 'Códigos canjeables': 'Redeemable codes', 'De amigos': 'From friends', 'Destacados': 'Featured', 'En este equipo': 'On this computer', 'Eventos': 'Events', 'Favoritos': 'Favourites', 'Galería': 'Gallery', 'Jugados hace poco': 'Recently played',
  'Límite de descarga': 'Download limit', 'Más jugados': 'Most played', 'Nuevas': 'New', 'Nuevo código': 'New code', 'Ordenar': 'Sort', 'Para que las descargas no dejen sin internet al resto de la casa.': 'So downloads leave some internet for everyone else at home.', 'Pausar descargas al jugar': 'Pause downloads while playing', 'Populares del mes': 'Popular this month', 'Por nombre': 'By name', 'Siguen solas cuando cierras el juego.': 'They resume on their own when you close the game.', 'Subir captura': 'Upload screenshot', 'Tamaño de la interfaz': 'Interface size', 'Ver novedades': 'See what’s new', 'Sin límite': 'No limit',
  'Acaba en {t}': 'Ends in {t}', 'acaba en {t}': 'ends in {t}', 'Amigos que lo juegan': 'Friends who play it', 'Apuntado': 'Going', 'Apuntado. Te avisaremos cuando empiece.': 'You’re in. We’ll tell you when it starts.', 'Artículo (opcional)': 'Item (optional)', 'Así te quedaría': 'How it would look on you', 'Canjear': 'Redeem', 'Captura': 'Screenshot', 'Capturas': 'Screenshots', 'Captura borrada': 'Screenshot deleted', 'Captura publicada': 'Screenshot published', 'Capturas de los jugadores': 'Player screenshots', 'Comentarios': 'Comments', 'Conseguido': 'Claimed',
  'Consigue tu primer logro para empezar tu vitrina.': 'Earn your first achievement to start your showcase.', 'Copiar': 'Copy', 'Crear código': 'Create code', 'Cuenta algo de la captura (opcional)': 'Say something about it (optional)', 'Código': 'Code', 'Código copiado': 'Code copied', 'Código creado': 'Code created', 'Días que dura': 'Days it lasts', 'Días que dura (0 = siempre)': 'Days it lasts (0 = forever)', 'El GIF es demasiado grande (máximo 3 MB).': 'The GIF is too big (3 MB maximum).', 'El evento ya ha empezado': 'The event has started', 'Elige hasta 6 logros para presumir aquí.': 'Pick up to 6 achievements to show off here.', 'Empieza': 'Starts', 'Empieza en {t}': 'Starts in {t}', 'En curso · acaba en {t}': 'Live · ends in {t}',
  'Encuesta publicada': 'Poll published', 'Encuestas': 'Polls', 'Entrar al pase': 'Enter the pass', 'Escribe tu código': 'Type your code', 'Escribe un comentario…': 'Write a comment…', 'Evento guardado': 'Event saved', 'Editar evento': 'Edit event', 'Nuevo evento': 'New event', 'Favorito': 'Favourite', 'Fundador de STUDIO ECLIPSE': 'Founder of STUDIO ECLIPSE', 'Genial': 'Great', 'Gástalas en lo que quieras de la tienda.': 'Spend them on anything in the shop.', 'Juega al menos 10 minutos antes de escribir tu reseña.': 'Play for at least 10 minutes before writing your review.', 'La verá todo el mundo.': 'Everyone will see it.', 'Listo para recoger': 'Ready to claim', 'Lo estabas esperando. Pulsa para verlo.': 'You were waiting for it. Click to see it.', 'Lo recomiendo': 'I recommend it', 'No lo recomiendo': 'I don’t recommend it',
  'Me apunto': 'Count me in', 'Me gusta': 'Like', 'Mientras dure, jugar da el doble de XP a todos.': 'While it lasts, playing gives everyone double XP.', 'Necesitas el pase premium': 'You need the premium pass', 'No hay eventos ahora mismo. Vuelve pronto.': 'No events right now. Check back soon.', 'No puedes subir más imágenes por ahora.': 'You can’t upload more images for now.', 'Novedades de la versión {v}': 'What’s new in version {v}', 'Nueva encuesta': 'New poll', 'Pregunta': 'Question', 'Quitar imagen': 'Remove image', 'Reseña': 'Review', 'Reseñas': 'Reviews', 'Reseña publicada. ¡Gracias!': 'Review published. Thank you!', 'Responder a {u}': 'Reply to {u}', 'Respuesta del estudio': 'Studio reply', 'Respuestas (una por línea, de 2 a 6)': 'Answers (one per line, 2 to 6)',
  'Se consigue en el nivel {n}': 'Unlocks at level {n}', 'Se verá debajo de la reseña. Déjalo vacío para quitarla.': 'Shown below the review. Leave it empty to remove it.', 'Sé el primero en comentar.': 'Be the first to comment.', 'Termina': 'Ends', 'Terminada': 'Ended', 'Terminado': 'Ended', 'Todavía no has creado ningún código.': 'You haven’t created any codes yet.', 'Todavía no hay capturas aquí. Sube la primera.': 'No screenshots here yet. Upload the first one.', 'Todos los juegos': 'All games', 'Tu reseña de {g}': 'Your review of {g}', 'Tu vitrina': 'Your showcase', 'Tus próximos niveles': 'Your next levels', 'Usa una imagen PNG, JPG, WEBP o GIF.': 'Use a PNG, JPG, WEBP or GIF image.', 'Usos máximos (0 = sin límite)': 'Maximum uses (0 = no limit)', 'Vamos allá': 'Let’s go', 'Ver en grande': 'View full size', 'Ver evento': 'See event', 'Ver imagen': 'View image', 'Ver todos los niveles': 'See all levels',
  'Vitrina': 'Showcase', 'Vitrina guardada': 'Showcase saved', 'XP doble': 'Double XP', 'XP doble activa': 'Double XP is on', 'XP doble en el pase': 'Double XP in the pass', 'Ya hay 6. Quita uno primero.': 'You already have 6. Remove one first.', 'hasta el {d}': 'until {d}', '{a} de {b} usos': '{a} of {b} uses', '{h} jugadas': '{h} played', '{n} apuntados': '{n} going', '{n} jugadores esperando': '{n} players waiting', '{n} monedas': '{n} coins', '+{n} monedas': '+{n} coins', '{n} usos': '{n} uses', '{n} votos': '{n} votes', '{p} % de {n} reseñas lo recomiendan': '{p}% of {n} reviews recommend it', '¡Código canjeado!': 'Code redeemed!', '¡{g} ya está disponible!': '{g} is out now!',
  '¿Borrar el código {c}?': 'Delete the code {c}?', '¿Borrar esta captura?': 'Delete this screenshot?', '¿Borrar esta encuesta?': 'Delete this poll?', '¿Borrar esta reseña?': 'Delete this review?', '¿Borrar este evento?': 'Delete this event?', '¿Borrar este comentario?': 'Delete this comment?', '¿Qué te ha parecido?': 'What did you think?', 'Útil': 'Helpful', 'Recomendado': 'Recommended', 'No recomendado': 'Not recommended',
  'Extremadamente positivas': 'Overwhelmingly positive', 'Muy positivas': 'Very positive', 'Mayormente positivas': 'Mostly positive', 'Variadas': 'Mixed', 'Mayormente negativas': 'Mostly negative', 'Más útiles': 'Most helpful', 'Recientes': 'Recent', 'Positivas': 'Positive', 'Negativas': 'Negative', 'Te avisaremos cuando salga': 'We’ll tell you when it’s out', '¿Te interesa?': 'Interested?', 'Quitar aviso': 'Stop following', 'Avisarme cuando salga': 'Tell me when it’s out', 'Aviso quitado': 'Alert removed', 'Te avisaremos en cuanto salga': 'We’ll tell you as soon as it’s out', 'Editar mi reseña': 'Edit my review', 'Escribir reseña': 'Write a review', 'No hay reseñas de este tipo.': 'No reviews of this kind.', 'Aún no hay reseñas. Cuéntales a los demás qué te parece.': 'No reviews yet. Tell others what you think.',
  'Ese código no existe.': 'That code doesn’t exist.', 'Ese código ha caducado.': 'That code has expired.', 'Ya has usado ese código.': 'You’ve already used that code.', 'Ese código ya se ha agotado.': 'That code has run out.', 'Demasiados intentos. Prueba dentro de una hora.': 'Too many attempts. Try again in an hour.',
  'Luna de sangre': 'Blood moon', 'Hielo': 'Frost', 'Jade': 'Jade', 'Arcano': 'Arcane', 'Cerezo': 'Cherry', 'Plata': 'Silver', 'Eclipse': 'Eclipse',
  'Pase de batalla nuevo': 'New battle pass', 'Entra al pase y mira cada premio en grande, puesto en tu perfil.': 'Step inside the pass and see every reward full size, on your own profile.', 'Imágenes en los chats': 'Images in chats', 'Pega o elige una imagen en canales, privados y grupos.': 'Paste or pick an image in channels, private chats and groups.', 'Galería y reseñas': 'Gallery and reviews', 'Sube capturas, da me gusta y cuenta qué te parecen los juegos.': 'Upload screenshots, like them and say what you think of the games.', 'Eventos y encuestas': 'Events and polls', 'Apúntate a eventos, aprovecha la XP doble y vota.': 'Join events, make the most of double XP and vote.', 'Códigos': 'Codes', 'Canjea códigos en la tienda para llevarte monedas y artículos.': 'Redeem codes in the shop for coins and items.', 'A tu gusto': 'Your way', 'Siete colores, tamaño de la interfaz, favoritos y vitrina de logros.': 'Seven colours, interface size, favourites and an achievement showcase.',
  'Crítico': 'Critic', 'Escribe la reseña de un juego': 'Write a review of a game', 'Fotógrafo': 'Photographer', 'Publica una captura en la galería': 'Publish a screenshot in the gallery', '{u} ha subido una captura: {a}': '{u} uploaded a screenshot: {a}', '{u} ha subido una captura': '{u} uploaded a screenshot', '{u} recomienda {g}': '{u} recommends {g}', '{u} no recomienda {g}': '{u} doesn’t recommend {g}',
  'borró una captura de {u}: {d}': 'deleted a screenshot by {u}: {d}', 'borró una reseña de {u}: {d}': 'deleted a review by {u}: {d}', 'borró un comentario de {u}: {d}': 'deleted a comment by {u}: {d}', 'guardó el evento "{d}"': 'saved the event "{d}"', 'borró el evento "{d}"': 'deleted the event "{d}"', 'publicó la encuesta "{d}"': 'published the poll "{d}"', 'borró la encuesta "{d}"': 'deleted the poll "{d}"', 'creó el código {d}': 'created the code {d}', 'borró el código {d}': 'deleted the code {d}',
});
