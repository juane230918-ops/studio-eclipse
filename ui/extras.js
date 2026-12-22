'use strict';
// STUDIO ECLIPSE — título de cada juego, editar perfiles (equipo), inventario y grupo para jugar.
Object.assign(EN, {
  'TÍTULO GRANDE': 'BIG TITLE', 'Color': 'Colour', 'Degradado': 'Gradient', 'Tamaño': 'Size', 'En una sola línea': 'On a single line', 'Color dorado de siempre': 'Usual gold colour', 'Logo (opcional)': 'Logo (optional)',
  'El logo sustituye al texto. Mejor un PNG con fondo transparente.': 'The logo replaces the text. A PNG with a transparent background works best.',
  'El juego se ha guardado, pero el título no: falta ejecutar el SQL de la v2.3.0.': 'The game was saved, but not the title: the v2.3.0 SQL has not been run yet.',
  'Editar perfil de {u}': 'Edit profile of {u}', 'Quitar su foto': 'Remove their photo', 'Los cambios quedan en el registro.': 'Changes are recorded in the log.', 'Estado': 'Status', 'Descripción': 'Description', 'Juego favorito': 'Favourite game',
  'editó el perfil de {u}: {d}': 'edited the profile of {u}: {d}', 'No has cambiado nada.': 'You have not changed anything.',
  'Todo': 'All', 'Lo que llevas puesto': 'What you are wearing', 'Nada puesto': 'Nothing on', 'Sin nada': 'None', 'Quitar todo': 'Take everything off', '¿Quitarte todo lo que llevas puesto? Seguirá en tu inventario.': 'Take off everything you are wearing? It stays in your inventory.',
  'Invitar a un grupo': 'Invite to a group', '¿A qué grupo?': 'Which group?', 'Crear un grupo nuevo': 'Create a new group', 'Grupo de {u}': "{u}'s group",
  '{u} ya está en {g}': '{u} is now in {g}', 'Cuando estéis todos, invita al grupo a jugar.': 'When everyone is here, invite the group to play.', 'Abrir el chat': 'Open the chat', 'Invitar al grupo a jugar': 'Invite the group to play', '{n} en línea': '{n} online',
});

// ======================= TÍTULO DE CADA JUEGO =======================
const styleOf = (g) => (g && g.title_style && typeof g.title_style === 'object' ? g.title_style : {});
const hex6 = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '');
/** Contenido, clases y estilo del título grande. El tamaño es relativo al de cada sitio. */
function titleLook(g) {
  const s = styleOf(g), a = hex6(s.color), b = hex6(s.color2), size = Math.min(160, Math.max(50, Number(s.size) || 100)) / 100, logo = okImg(s.logo) || /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/[\w./-]+$/.test(s.logo || '') ? s.logo : '';
  return { html: logo ? `<img class="ht-logo" src="${esc(logo)}" alt="${esc(g.title)}">` : esc(g.title), cls: `hero-title${a ? ' ht-c' : ''}${s.line ? ' ht-1' : ''}${logo ? ' ht-l' : ''}`, css: `--ts:${size};${a ? `--tc:${a};--tc2:${b || a};` : ''}` };
}
function paintTitle(el, g) { const l = titleLook(g); setHtml(el, l.html); el.className = l.cls; el.style.cssText = l.css; fitTitle(el); }
const titleHtml = (g) => { const l = titleLook(g); return `<h2 class="${l.cls}" style="${l.css}">${l.html}</h2>`; };
/** En una línea: si no cabe, se encoge en vez de cortarse. */
function fitTitle(el) {
  el.style.removeProperty('--fit'); el.style.whiteSpace = '';
  if (!el.classList.contains('ht-1') || !el.clientWidth) return;
  const r = el.clientWidth / el.scrollWidth * .98;
  if (r < .98) el.style.setProperty('--fit', Math.max(.4, r).toFixed(3));
  if (r < .4) el.style.whiteSpace = 'normal'; // larguísimo: mejor dos líneas que ilegible
}
const fitTitles = () => document.querySelectorAll('.hero-title.ht-1').forEach(fitTitle);
window.addEventListener('resize', fitTitles);

const drawTitlePv = () => paintTitle($('geTitlePv'), { title: $('geTitle').value || tr('Nombre'), title_style: readTitle() });
function readTitle() {
  const o = {};
  if (!$('geGold').checked) { o.color = $('geC1').value; if ($('geGrad').checked) o.color2 = $('geC2').value; }
  if ($('geSize').value !== '100') o.size = Number($('geSize').value);
  if ($('geLine').checked) o.line = true;
  if (geLogo.get()) o.logo = geLogo.get();
  return o;
}
function fillTitle(g) {
  const s = styleOf(g);
  $('geGold').checked = !hex6(s.color); $('geC1').value = hex6(s.color) || '#e8c879'; $('geGrad').checked = !!hex6(s.color2); $('geC2').value = hex6(s.color2) || '#ffffff';
  $('geSize').value = s.size || 100; $('geLine').checked = !!s.line; geLogo.set(s.logo || ''); lockTitle();
}
function lockTitle() { const gold = $('geGold').checked; $('geC1').disabled = $('geGrad').disabled = gold; $('geC2').disabled = gold || !$('geGrad').checked; $('geSizeN').textContent = $('geSize').value + ' %'; drawTitlePv(); }
$('geTitleBox').addEventListener('input', lockTitle);
$('geTitle').addEventListener('input', drawTitlePv);
new MutationObserver(drawTitlePv).observe($('geLogo'), { childList: true });
async function saveTitle(g, before) {
  const s = readTitle(); if (JSON.stringify(s) === JSON.stringify(before)) return;
  try { await social('game_title_save', { p_slug: g.slug, p: s }); }
  catch (err) { throw /game_title_save|schema cache|not find/i.test(errMsg(err)) ? { message: tr('El juego se ha guardado, pero el título no: falta ejecutar el SQL de la v2.3.0.') } : err; }
}

// ======================= EDITAR EL PERFIL DE OTRA PERSONA =======================
async function editPlayer(name) {
  let p; try { p = await social('player_profile', { p_username: name }); } catch (err) { return toast(errMsg(err), 'err'); }
  if (!p || p.missing) return toast(tr('No se encuentra a ese jugador.'), 'err');
  const was = { bio: p.bio || '', status_text: p.status_text || '', fav_game: p.fav_game || '' };
  sheet({ title: trf('Editar perfil de {u}', { u: p.username }), cls: 'narrow', body: `<div class="mp-h">${avatarHtml(p, 'lg')}${p.avatar ? `<label class="ep-ph"><input type="checkbox" id="epPhoto">${tr('Quitar su foto')}</label>` : ''}</div>
    <label class="field"><span>${tr('Descripción')}</span><textarea id="epBio" rows="3" maxlength="300">${esc(was.bio)}</textarea></label>
    <label class="field"><span>${tr('Estado')}</span><input id="epStatus" maxlength="60" value="${esc(was.status_text)}"></label>
    <label class="field"><span>${tr('Juego favorito')}</span><select id="epGame" class="in"><option value="">${tr('El más reciente')}</option>${games.map((g) => `<option value="${esc(g.slug)}"${g.slug === was.fav_game ? ' selected' : ''}>${esc(g.title)}</option>`).join('')}</select></label>
    <p class="muted sm">${tr('Los cambios quedan en el registro.')}</p>`, foot: `<span class="grow"></span><button class="btn gold" data-s="save">${tr('Guardar')}</button>` }, async (a, b) => {
    const now = { bio: $('epBio').value.trim(), status_text: $('epStatus').value.trim(), fav_game: $('epGame').value }, p2 = {};
    for (const k in now) if (now[k] !== was[k]) p2[k] = now[k]; // solo lo que ha cambiado
    if ($('epPhoto') && $('epPhoto').checked) p2.photo = 'quitar';
    if (!Object.keys(p2).length) return toast(tr('No has cambiado nada.'));
    b.disabled = true;
    try { await social('profile_edit', { p_username: p.username, p: p2 }); closeSheet(); toast(tr('Perfil guardado'), 'ok'); refreshPlayer(); }
    catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}
LOG.edit = ['pen', 'editó el perfil de {u}: {d}'];

// ======================= INVENTARIO =======================
let invKind = '';
function renderInventory() {
  const mineAll = progress.cosmetics.map((c) => COSMETICS[c]).filter(Boolean);
  if (!mineAll.length) return setHtml($('invList'), `<div class="empty">${ico('gem')}<p>${tr('Todavía no tienes nada. Pásate por la tienda.')}</p><button class="btn gold sm" data-shop>${tr('Ir a la tienda')}</button></div>`);
  const look = meLook(), kinds = Object.keys(KINDS), on = (k) => COSMETICS[progress[k]];
  const slot = (k) => `<button class="iv-s${invKind === k ? ' on' : ''}" data-kind="${k}" aria-pressed="${invKind === k}"><small>${tr(KINDS[k])} · ${mineAll.filter((c) => c.kind === k).length}</small><b class="${on(k) ? '' : 'no'}">${on(k) ? esc(tr(on(k).name)) : tr('Nada puesto')}</b></button>`;
  const tile = (c) => { const x = progress[c.kind] === c.code; return `<button class="iv-i k-${c.kind} r-${rarityOf(c)[0]}${x ? ' on' : ''}" data-item="${c.code}" aria-pressed="${x}"><span class="sp-pv">${preview(c)}</span><span class="iv-n"><b>${esc(tr(c.name))}</b>${x ? `<i>${ico('check')}${tr('Puesto')}</i>` : `<small class="rar">${tr(rarityOf(c)[1])}</small>`}</span></button>`; };
  const group = (k) => { const l = mineAll.filter((c) => c.kind === k); return l.length || invKind ? `${invKind ? '' : `<h4>${tr(KINDS[k])}</h4>`}<div class="iv-g">${on(k) ? `<button class="iv-i none" data-off="${k}"><span class="sp-pv">×</span><span class="iv-n"><b>${tr('Sin nada')}</b></span></button>` : ''}${l.map(tile).join('')}</div>${l.length ? '' : `<p class="muted">${tr('Todavía no tienes nada. Pásate por la tienda.')}</p>`}` : ''; };
  setHtml($('invList'), `<div class="iv-top"><div class="iv-me">${playerCard({ ...look, bio: '' })}${plateRow(look)}</div><div class="iv-on"><h4>${tr('Lo que llevas puesto')}</h4><div class="iv-ss">${kinds.map(slot).join('')}</div></div></div>
    <div class="iv-bar"><button class="chip-b${invKind ? '' : ' on'}" data-kind="">${tr('Todo')} · ${mineAll.length}</button><span class="grow"></span>${kinds.some(on) ? `<button class="link" data-none>${tr('Quitar todo')}</button>` : ''}<button class="link" data-shop>${tr('Ir a la tienda')}</button></div>${(invKind ? [invKind] : kinds).map(group).join('')}`);
}
$('invList').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b || $('invList')._busy) return;
  if ('shop' in b.dataset) return switchView('shop');
  if ('kind' in b.dataset) { invKind = b.dataset.kind === invKind ? '' : b.dataset.kind; return renderInventory(); }
  if ('none' in b.dataset && !await ask(tr('¿Quitarte todo lo que llevas puesto? Seguirá en tu inventario.'), { ok: tr('Quitar todo') })) return;
  $('invList')._busy = true;
  try {
    if ('none' in b.dataset) { for (const k in KINDS) if (progress[k]) await equip(k, '', true); applyCosmetics(); renderEconomy(); }
    else if (b.dataset.off) await equip(b.dataset.off, '');
    else if (b.dataset.item) { const c = COSMETICS[b.dataset.item]; await equip(c.kind, progress[c.kind] === c.code ? '' : c.code); }
  } catch (err) { toast(errMsg(err), 'err'); }
  $('invList')._busy = false;
});

// ======================= INVITAR A UN GRUPO Y LUEGO A JUGAR =======================
function inviteToGroup(id, name) {
  const free = groups.filter((g) => !g.members.some((m) => m.id === id));
  sheet({ title: tr('¿A qué grupo?'), cls: 'narrow', body: `<div class="picks">${free.map((g) => `<button class="gp-r" data-s="g${g.id}">${ico('users')}<span><b>${esc(g.name)}</b><small>${g.members.length} ${tr('Miembros').toLowerCase()}</small></span></button>`).join('')}<button class="gp-r" data-s="new">${ico('star')}<span><b>${tr('Crear un grupo nuevo')}</b></span></button></div>` }, async (a, b) => {
    b.disabled = true;
    try {
      let gid = Number(a.slice(1));
      if (a === 'new') gid = await social('group_create', { p_name: trf('Grupo de {u}', { u: me }).slice(0, 40), p_users: [id] }); else await social('group_add', { p_group: gid, p_user: id });
      await loadFriends(); groupReady(Number(gid), name);
    } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}
function groupReady(gid, name) {
  const g = groups.find((x) => Number(x.id) === gid); if (!g) return closeSheet();
  sheet({ title: g.name, cls: 'narrow', body: `<p><b>${esc(trf('{u} ya está en {g}', { u: name, g: g.name }))}</b></p><p class="muted">${tr('Cuando estéis todos, invita al grupo a jugar.')}</p><div class="mem">${g.members.map((m) => `<div class="${stateCls(m)}"><span class="fr-main">${avatarHtml(m, 'sm')}<span class="fr-t"><b>${esc(m.username)}</b><span class="fr-sub">${m.online ? esc(stateText(m)) : ''}</span></span></span></div>`).join('')}</div>`,
    foot: `<button class="btn ghost" data-s="chat">${tr('Abrir el chat')}</button><span class="grow"></span><button class="btn gold" data-s="play">${tr('Invitar al grupo a jugar')}</button>` }, (a) => { closeSheet(); openDm('g' + g.id, g.name); if (a === 'play') invite('g' + g.id); });
}
