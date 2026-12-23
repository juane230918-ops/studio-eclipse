'use strict';
// STUDIO ECLIPSE — etiqueta de versión en pruebas junto a JUGAR, opinión de los probadores y una sorpresa.
Object.assign(EN, {
  'Versiones de {g}': '{g} versions', 'Se publican solas en pruebas. Aquí decides quién las recibe.': 'They are published to testing automatically. Here you decide who gets them.', '¿Dar la v{v} de {g} a todos los jugadores?': 'Give {g} v{v} to all players?', 'Listo: ya la reciben todos.': 'Done: everyone gets it now.', 'Listo: ahora solo la reciben los probadores.': 'Done: only testers get it now.', 'Listo: ya no la recibe nadie.': 'Done: nobody gets it anymore.',
  '{g} se ha actualizado': '{g} has been updated', 'Versión en pruebas': 'Test version', 'Versión estable': 'Stable version', 'Versión {v}': 'Version {v}', 'Te espera una versión en pruebas': 'A test version is waiting', 'En pruebas': 'Testing',
  'Estás probando esta versión. ¿Qué tal va?': 'You are testing this version. How is it going?', 'Va bien': 'It works well', 'Tiene fallos': 'It has bugs', '¡Gracias! Se lo decimos al estudio.': 'Thanks! We will tell the studio.', 'Los demás jugadores todavía no la tienen.': 'Other players do not have it yet.',
  '{n} dicen que va bien · {m} que falla': '{n} say it works · {m} say it fails', 'ECLIPSE TOTAL': 'TOTAL ECLIPSE',
  'Reciben las versiones en pruebas antes que nadie. Los demás jugadores no las ven.': 'They get test versions before anyone else. Other players cannot see them.', 'Añadir probador': 'Add tester', 'Aún no has elegido a ningún probador.': 'You have not chosen any testers yet.', '{u} ya puede probar las versiones nuevas': '{u} can now try new versions', '¿Quitar a {u} de los probadores? Dejará de recibir versiones en pruebas.': 'Remove {u} from the testers? They will stop getting test versions.', 'por su rol {r}': 'through the {r} role', 'Listo: ya recibes las versiones de prueba.': 'Done: you now get test versions.',
});
// Canal de cada build, según se vio por última vez: así se sabe el de la instalada aunque ya haya otra más nueva.
const chanKey = 'eclChannels', chans = () => { try { return JSON.parse(localStorage.getItem(chanKey)) || {}; } catch { return {}; } };
function noteChannel(c) {
  if (!c || !c.build || !c.channel) return;
  const m = chans(); if (m[c.build] === c.channel) return;
  m[c.build] = c.channel; localStorage.setItem(chanKey, JSON.stringify(m));
}
/** Qué decir junto al botón: null si no hay nada útil que contar a esta cuenta. */
function testInfo(slug) {
  if (!canTest()) return null;
  if (slug !== ECL) { const o = catOf(slug); return o.channel === 'pruebas' ? { cls: 'test', text: tr(o.installed && o.update_available ? 'Te espera una versión en pruebas' : 'Versión en pruebas'), v: o.version, b: 0 } : null; }
  const c = catOf(ECL), i = c.installed; noteChannel(c);
  if (c.channel === 'pruebas' && (!i || c.update_available)) return { cls: 'test', text: tr(i ? 'Te espera una versión en pruebas' : 'Versión en pruebas'), v: c.version, b: c.build };
  const ch = i && (i.build === c.build && c.channel || chans()[i.build]);
  return ch ? { cls: ch === 'pruebas' ? 'test' : 'est', text: tr(ch === 'pruebas' ? 'Versión en pruebas' : 'Versión estable'), v: i.version, b: i.build, mine: ch === 'pruebas' } : null;
}
/** Junto a JUGAR solo se avisa de las versiones en pruebas; lo normal no necesita etiqueta. */
function testTag(slug) {
  const t = testInfo(slug);
  return t && t.cls === 'test' ? `<span class="vtag test">${ico('flag')}<span>${esc(t.text)}<small>v${esc(t.v)}${t.b ? ' · build ' + t.b : ''}</small></span></span>` : '';
}

/** Pie del menú de los tres puntos: versión instalada y, para quien prueba, de qué tipo es. */
function menuVer(slug) {
  const i = catOf(slug).installed; if (!i) return '';
  const o = catOf(slug), chan = !canTest() ? '' : slug === ECL ? eclChannel(o) : o.version === i.version && o.channel ? tr(o.channel === 'pruebas' ? 'Pruebas' : 'Estable') + ' · ' + tr(o.channel === 'pruebas' ? 'solo probadores' : 'todos') : '';
  return `<b>${esc(trf('Versión {v}', { v: i.version }))}${chan && i.build ? ' · build ' + i.build : ''}</b>${chan ? `<small>${esc(chan)}</small>` : ''}`;
}

// ---------- ¿Qué tal va? ----------
let opin = {};
function paintTest() {
  setHtml($('gpTest'), testTag(cur));
  const t = testInfo(cur), on = !!(t && t.mine);
  $('gpAsk').classList.toggle('hidden', !on); if (!on) return;
  const k = me + ':' + t.b;
  if (!(k in opin)) { opin[k] = null; social('version_opinar', { p_build: t.b, p_bien: null }).then((v) => { opin[k] = v; paintTest(); }).catch(() => { /* sin conexión: se podrá opinar luego */ }); }
  setHtml($('gpAsk'), `<span class="row-t"><b>${tr('Estás probando esta versión. ¿Qué tal va?')}</b><small>${tr('Los demás jugadores todavía no la tienen.')}</small></span>${[[true, 'Va bien'], [false, 'Tiene fallos']].map(([v, l]) => `<button class="btn ghost sm${opin[k] === v ? ' on' : ''}" data-op="${v}" aria-pressed="${opin[k] === v}">${tr(l)}</button>`).join('')}`);
}
$('gpAsk').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-op]'), t = testInfo(ECL); if (!b || !t) return;
  const v = b.dataset.op === 'true'; b.disabled = true;
  try { opin[me + ':' + t.b] = await social('version_opinar', { p_build: t.b, p_bien: v }); toast(tr('¡Gracias! Se lo decimos al estudio.'), 'ok'); } catch (err) { toast(errMsg(err), 'err'); }
  $('gpAsk')._html = ''; paintTest();
  if (!v) { fbTab('msg'); openFeedback('bug'); $('fbGame').value = ECL; $('fbLog').checked = true; loadFbInfo(); }
});
const opinText = (v) => (v.bien || v.mal ? `<small>${trf('{n} dicen que va bien · {m} que falla', { n: v.bien || 0, m: v.mal || 0 })}</small>` : '');

// ---------- Juegos con repositorio propio (owner) ----------
const OWN_REPO = ['bajalavoz'];
async function loadOwnVersions() {
  const box = $('ownVers'), l = isOwner() ? OWN_REPO.filter((s) => gameOf(s)) : [];
  if (!l.length) { box._list = {}; return setHtml(box, ''); }
  const got = await Promise.all(l.map((s) => invoke('private_versions', { game: s }).then((v) => ({ v: v || [] }), (err) => ({ v: [], err }))));
  box._list = Object.fromEntries(l.map((s, i) => [s, got[i].v]));
  setHtml(box, l.map((s, i) => `<div class="card"><h3>${esc(trf('Versiones de {g}', { g: gameTitle(s) }))}</h3><p class="muted">${tr('Se publican solas en pruebas. Aquí decides quién las recibe.')}</p>${got[i].err ? `<p class="muted">${esc(errMsg(got[i].err))}</p>` : got[i].v.map((v) => `<div class="row"><span class="row-t"><b>v${esc(v.version)}</b><small>${fmtBytes(v.tamano)} · ${esc(fmtDate(v.fecha))}</small></span><i class="tag2">${tr(v.canal === 'retirada' ? 'Retirada' : v.canal === 'estable' ? 'Estable' : 'Pruebas')}</i>${[v.canal === 'estable' ? ['pruebas', 'Pasar a pruebas'] : ['estable', 'Pasar a estable'], v.canal === 'retirada' ? ['pruebas', 'Pasar a pruebas'] : ['retirada', 'Retirar']].map(([c, n]) => `<button class="btn ghost sm" data-g="${esc(s)}" data-v="${esc(v.version)}" data-c="${c}">${tr(n)}</button>`).join('')}</div>`).join('') || `<p class="muted">${tr('Todavía no hay versiones.')}</p>`}</div>`).join(''));
}
$('ownVers').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-c]'); if (!b) return; const { g, v, c } = b.dataset;
  if (c === 'estable' && !await ask(trf('¿Dar la v{v} de {g} a todos los jugadores?', { v, g: gameTitle(g) }))) return;
  b.disabled = true;
  try { await social('juego_version_canal', { p_slug: g, p_version: v, p_canal: c }); toast(tr(c === 'estable' ? 'Listo: ya la reciben todos.' : c === 'pruebas' ? 'Listo: ahora solo la reciben los probadores.' : 'Listo: ya no la recibe nadie.'), 'ok'); } catch (err) { toast(errMsg(err), 'err'); }
  $('ownVers')._html = ''; loadOwnVersions(); checkEclVersion();
});

// ---------- Probadores ----------
/** Quien acepta el aviso empieza a recibirlas, sin buscar el ajuste. */
async function joinTests() { $('setEclTest').checked = true; await saveEclSet(); paintEclSet(); toast(tr('Listo: ya recibes las versiones de prueba.'), 'ok'); openGame(ECL); }
/** Un cambio de rol puede dar o quitar permisos: se aplica sin volver a entrar. */
async function powersChanged() { await refreshAdminStatus(); if (eclSet) paintEclSet(); tellTester(); checkEclVersion(); }
// El rol que solo da permiso para probar; si no existe, se crea al añadir al primero.
const testRole = () => roles.find((r) => (r.perms || []).join() === 'test');
async function loadTesters() {
  if (!isOwner()) return;
  try { const s = await social('roles_state'); if (s) setRoles(s); } catch (err) { return fail($('testersBox'), err); }
  const own = testRole(), ids = roles.filter((r) => (r.perms || []).includes('test')).map((r) => r.id);
  const names = Object.keys(holders).filter((n) => holders[n].some((id) => ids.includes(id))).sort();
  setHtml($('testersBox'), `<h3>${tr('Probadores')}</h3><p class="muted">${tr('Reciben las versiones en pruebas antes que nadie. Los demás jugadores no las ven.')}</p>
    <form class="bar" id="tsForm"><input id="tsName" class="in" maxlength="20" list="tsList" placeholder="${tr('Nombre de usuario')}" autocomplete="off"><datalist id="tsList"></datalist><button class="btn gold sm">${tr('Añadir probador')}</button></form>
    ${names.map((n) => { const mine = own && holders[n].includes(own.id), other = roleOf(holders[n].find((id) => ids.includes(id))); return `<div class="row"><span class="row-t"><b>${esc(realName[n] || n)}</b>${mine ? '' : `<small>${esc(trf('por su rol {r}', { r: tr(other.name) }))}</small>`}</span>${mine ? `<button class="btn ghost sm" data-out="${esc(n)}">${tr('Quitar')}</button>` : ''}</div>`; }).join('') || `<p class="muted">${tr('Aún no has elegido a ningún probador.')}</p>`}`);
  social('players_admin', { p_q: '' }).then((l) => { if (l && $('tsList')) $('tsList').innerHTML = l.map((p) => `<option value="${esc(p.username)}">`).join(''); }).catch(() => {});
}
$('testersBox').addEventListener('submit', async (e) => {
  e.preventDefault(); const n = $('tsName').value.trim(), b = e.target.querySelector('button'); if (!n || b.disabled) return; b.disabled = true;
  try {
    const r = testRole(); let id = r && r.id;
    if (!id) {
      const taken = roles.some((x) => x.name.toLowerCase() === 'probador');
      id = await social('role_save', { p: { id: null, name: taken ? 'Probador ECLIPSE' : 'Probador', color: '#7cc65a', icon: 'pad', hoist: false, perms: ['test'], auto_hours: 0 } });
    }
    await giveRole(n, id, true); toast(trf('{u} ya puede probar las versiones nuevas', { u: n }), 'ok');
    $('testersBox')._html = ''; loadTesters();
  } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
});
$('testersBox').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-out]'), r = testRole(); if (!b || !r) return; const u = realName[b.dataset.out] || b.dataset.out;
  if (!await ask(trf('¿Quitar a {u} de los probadores? Dejará de recibir versiones en pruebas.', { u }), { ok: tr('Quitar') })) return;
  b.disabled = true; try { await giveRole(b.dataset.out, r.id, false); loadTesters(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
});

// ---------- Sorpresa: cinco toques seguidos al logo ----------
let taps = [];
$('homeBtn').addEventListener('click', () => {
  const n = Date.now(); taps = [...taps.filter((t) => n - t < 2500), n];
  if (taps.length < 5 || !fxOn() || document.querySelector('.total')) return;
  taps = []; const el = document.createElement('div'); el.className = 'total'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<div class="tt-sun"></div><div class="tt-moon"></div><b>${tr('ECLIPSE TOTAL')}</b>`;
  document.body.appendChild(el); play('ach'); setTimeout(() => el.remove(), 8000);
});
