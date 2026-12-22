'use strict';
// STUDIO ECLIPSE — v2.1: roles, mensajes borrados, poderes de fundador y "ver como jugador".

// ======================= ROLES =======================
let roles = [], realName = {}, holders = {}; // holders: nombre en minúsculas → ids de rol, del más alto al más bajo
const roleOf = (id) => roles.find((r) => r.id === id);
const rolesOf = (n) => (holders[String(n || '').toLowerCase()] || []).map(roleOf).filter(Boolean);
const topRole = (n) => rolesOf(n)[0];
const hexOk = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#c9a24b');
const roleChip = (r) => `<i class="rl" style="--c:${hexOk(r.color)}">${ico(ICONS[r.icon] ? r.icon : 'star')}${esc(tr(r.name))}</i>`;
const roleChips = (n) => { const l = rolesOf(n); return l.length ? `<span class="rls">${l.map(roleChip).join('')}</span>` : ''; };
function setRoles(s) {
  roles = s.roles || []; holders = {}; for (const [n, ids] of Object.entries(s.members || {})) { holders[n.toLowerCase()] = ids; realName[n.toLowerCase()] = n; }
}
let rolesWas = '';
async function loadRoles() {
  let s; const who = me; try { s = await social('roles_state'); } catch { return; } // sin el SQL nuevo no hay roles
  if (!s || who !== me) return;
  setRoles(s); const now = JSON.stringify(s); if (now === rolesWas) return; rolesWas = now;
  tellNewRoles(); renderFriends(); renderMeCard(); if (viewOpen('community')) { drawChat(); renderPeople(); } if (viewOpen('player')) renderPlayer();
}
/** Avisa al jugador cuando recibe un rol nuevo. */
function tellNewRoles() {
  const k = 'rolesTold:' + me, had = localStorage.getItem(k), mineNow = rolesOf(me); if (had !== null && had !== JSON.stringify(mineNow.map((r) => r.id))) powersChanged();
  localStorage.setItem(k, JSON.stringify(mineNow.map((r) => r.id)));
  if (had === null) return;
  let old = []; try { old = JSON.parse(had); } catch { /* dato dañado */ }
  mineNow.filter((r) => !old.includes(r.id)).forEach((r) => popup({ icon: `<span class="rl-pop" style="--c:${hexOk(r.color)}">${ico(ICONS[r.icon] ? r.icon : 'star')}</span>`, title: trf('Ahora tienes el rol {r}', { r: tr(r.name) }), text: tr('Se ve en el chat y en tu perfil.'), sound: 'ach', cls: 'ach-pop', go: () => openPlayer(me) }));
}

// ---------- Administrar roles ----------
const ROLE_PERMS = [['moderate', 'Moderar', 'Borrar mensajes, silenciar, ver reportes y mensajes borrados.'], ['news', 'Publicar noticias', 'Noticias, eventos, encuestas e imágenes.'], ['stats', 'Ver estadísticas', 'Horas, partidas y lista de jugadores.'], ['test', 'Probar versiones', 'Recibe las versiones de prueba de ECLIPSE antes que nadie.']];
const ROLE_ICONS = ['star', 'crown', 'gem', 'flame', 'heart', 'medal', 'trophy', 'lock', 'flag', 'eye', 'pen', 'pad', 'image', 'horn', 'gift', 'clock', 'users', 'chat'];
const ROLE_COLORS = ['#e8c879', '#ff8a5c', '#e5484d', '#f27bb0', '#a27be2', '#6c8cff', '#4fb3e8', '#3fbf9b', '#7cc65a', '#b8c0cc'];
const PRESETS = [['VIP', '#f27bb0', 'gem', {}], ['Moderador', '#4fb3e8', 'flag', { perms: ['moderate'] }], ['Creador', '#a27be2', 'pen', { perms: ['news'] }], ['Probador', '#7cc65a', 'pad', { perms: ['test'] }], ['Streamer', '#e5484d', 'horn', {}], ['Veterano', '#ff8a5c', 'flame', { auto_hours: 50 }]];
async function loadRolesAdmin() {
  loadTeam();
  let s; try { s = await social('roles_state'); } catch (err) { return fail($('rolesBox'), err); }
  if (s) { setRoles(s); rolesWas = JSON.stringify(s); }
  setHtml($('rolesBox'), `<div class="h-row"><h3>${tr('Roles')}</h3><button class="btn gold sm" data-new>${tr('Crear rol')}</button></div><p class="muted">${tr('El rol más alto de la lista da el color al nombre. Pulsa un rol para cambiarlo.')}</p>
    ${roles.map((r, i) => `<div class="row role"><span class="ro-m"><button data-up="${r.id}" ${i ? '' : 'disabled'} aria-label="${tr('Subir')}">▲</button><button data-down="${r.id}" ${i < roles.length - 1 ? '' : 'disabled'} aria-label="${tr('Bajar')}">▼</button></span><button class="ro-e" data-role="${r.id}">${roleChip(r)}<small>${[r.auto_hours ? trf('Automático: {n} h jugadas', { n: r.auto_hours }) : '', ...(r.perms || []).map((p) => tr(ROLE_PERMS.find((x) => x[0] === p)[1]))].filter(Boolean).join(' · ') || tr('Sin permisos')}</small></button><button class="btn ghost sm" data-mem="${r.id}">${ico('users')}${r.n}</button></div>`).join('') || `<div class="empty">${ico('users')}<p>${tr('Crea tu primer rol: VIP, Moderador, Probador… lo que quieras.')}</p></div>`}`);
}
$('rolesBox').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if ('new' in d) return editRole(null);
  if (d.role) return editRole(roleOf(Number(d.role)));
  if (d.mem) return roleMembers(Number(d.mem));
  const id = Number(d.up || d.down), ids = roles.map((r) => r.id), i = ids.indexOf(id), j = i + (d.up ? -1 : 1); if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]]; b.disabled = true;
  try { await social('role_order', { p_ids: ids }); } catch (err) { toast(errMsg(err), 'err'); }
  $('rolesBox')._html = ''; loadRolesAdmin();
});
function editRole(r) {
  const x = r ? { ...r, perms: [...(r.perms || [])] } : { name: '', color: ROLE_COLORS[0], icon: 'star', hoist: true, perms: [], auto_hours: 0 };
  sheet({ title: tr(r ? 'Editar rol' : 'Crear rol'), body: `${r ? '' : `<div class="quick sm">${PRESETS.map((p, i) => `<button data-s="p${i}">${ico(p[2])}${tr(p[0])}</button>`).join('')}</div>`}<div class="ro-pv" id="roPv"></div>
    <label class="field"><span>${tr('Nombre')}</span><input id="roName" maxlength="24" value="${esc(x.name)}"></label>
    <div class="field"><span>${tr('Color')}</span><div class="thms" id="roCols">${ROLE_COLORS.map((c) => `<button class="thm" data-s="c${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}<input type="color" id="roColor" value="${hexOk(x.color)}" aria-label="${tr('Otro color')}" title="${tr('Otro color')}"></div></div>
    <div class="field"><span>${tr('Icono')}</span><div class="ro-ics">${ROLE_ICONS.map((i) => `<button data-s="i${i}" aria-label="${i}">${ico(i)}</button>`).join('')}</div></div>
    <label class="toggle-row"><span><b>${tr('Mostrar aparte en el chat')}</b><small>${tr('Quien lo tenga sale en su propio grupo en la lista de conectados.')}</small></span><input type="checkbox" class="switch" id="roHoist"></label>
    <div id="roPerms">${ROLE_PERMS.map(([k, t, d]) => `<label class="toggle-row"><span><b>${tr(t)}</b><small>${tr(d)}</small></span><input type="checkbox" class="switch" data-perm="${k}"></label>`).join('')}</div>
    <label class="toggle-row"><span><b>${tr('Darlo solo al llegar a unas horas jugadas')}</b><small>${tr('0 = lo das tú a mano. Un rol automático no puede tener permisos.')}</small></span><input id="roAuto" class="in ro-h" type="number" min="0" max="10000" value="${x.auto_hours}"></label>`,
  foot: `${r ? `<button class="link danger" data-s="del">${tr('Borrar rol')}</button>` : ''}<span class="grow"></span>${r ? `<button class="btn ghost" data-s="mem">${tr('Quién lo tiene')}</button>` : ''}<button class="btn gold" data-s="save">${tr('Guardar')}</button>` }, async (a, b) => {
    if (a[0] === 'c') { x.color = a.slice(1); $('roColor').value = x.color; return paint(); }
    if (a[0] === 'i') { x.icon = a.slice(1); return paint(); }
    if (/^p\d/.test(a)) { const p = PRESETS[a.slice(1)]; Object.assign(x, { perms: [], auto_hours: 0 }, p[3], { color: p[1], icon: p[2] }); x.perms = [...x.perms]; $('roName').value = tr(p[0]); $('roColor').value = x.color; $('roAuto').value = x.auto_hours; return paint(); }
    if (a === 'mem') return roleMembers(r.id);
    if (a === 'del') { if (await ask(trf('¿Borrar el rol {r}? Se quitará a quienes lo tengan.', { r: r.name }), { danger: true, ok: tr('Borrar rol') })) try { await social('role_delete', { p_id: r.id }); closeSheet(); loadRolesAdmin(); } catch (err) { toast(errMsg(err), 'err'); } return; }
    if (!$('roName').value.trim()) return $('roName').focus();
    b.disabled = true;
    try { const id = await social('role_save', { p: { id: r ? r.id : null, name: $('roName').value.trim(), color: x.color, icon: x.icon, hoist: x.hoist, perms: x.perms, auto_hours: x.auto_hours } }); toast(tr('Rol guardado'), 'ok'); await loadRolesAdmin(); if (r || x.auto_hours) closeSheet(); else roleMembers(id); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
  const box = $('sheet'), paint = () => {
    setHtml($('roPv'), `${avatarHtml({ username: me, avatar: meLook().avatar }, '')}<span><b style="color:${hexOk(x.color)}">${esc(me)}</b> ${roleChip({ ...x, name: $('roName').value.trim() || tr('Nombre') })}<small>${tr('Así se verá en el chat')}</small></span>`);
    box.querySelectorAll('.thm').forEach((b) => b.classList.toggle('on', b.dataset.s === 'c' + x.color)); box.querySelectorAll('.ro-ics button').forEach((b) => b.classList.toggle('on', b.dataset.s === 'i' + x.icon));
    $('roHoist').checked = x.hoist; box.querySelectorAll('[data-perm]').forEach((c) => { c.checked = x.perms.includes(c.dataset.perm); c.disabled = x.auto_hours > 0; });
  };
  $('roName').addEventListener('input', paint); $('roColor').addEventListener('input', () => { x.color = $('roColor').value; paint(); });
  $('roHoist').addEventListener('change', () => { x.hoist = $('roHoist').checked; });
  $('roAuto').addEventListener('input', () => { x.auto_hours = Math.max(0, Math.round(Number($('roAuto').value)) || 0); if (x.auto_hours) x.perms = []; paint(); });
  $('roPerms').addEventListener('change', (e) => { const k = e.target.dataset.perm; x.perms = e.target.checked ? [...x.perms, k] : x.perms.filter((p) => p !== k); });
  paint();
}
async function giveRole(name, id, on) { await social('role_set', { p_username: name, p_role: id, p_on: on }); await loadRoles(); }
function roleMembers(id) {
  const r = roleOf(id); if (!r) return;
  const names = Object.keys(holders).filter((n) => holders[n].includes(id)).sort();
  sheet({ title: trf('Quién tiene {r}', { r: tr(r.name) }), cls: 'narrow', body: `${r.auto_hours ? `<p class="muted">${trf('Lo recibe solo quien llega a {n} horas jugadas. También puedes darlo a mano.', { n: r.auto_hours })}</p>` : ''}<form class="bar" id="rmForm"><input id="rmName" class="in" maxlength="20" list="rmList" placeholder="${tr('Nombre de usuario')}" autocomplete="off"><datalist id="rmList"></datalist><button class="btn gold sm">${tr('Dar rol')}</button></form>${names.map((n) => `<div class="row"><span class="row-t"><b>${esc(realName[n] || n)}</b></span><button class="btn ghost sm" data-s="x${esc(n)}">${tr('Quitar')}</button></div>`).join('') || `<p class="muted">${tr('Todavía no lo tiene nadie.')}</p>`}` }, async (a, b) => {
    b.disabled = true; try { await giveRole(a.slice(1), id, false); roleMembers(id); loadRolesAdmin(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
  $('rmForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const n = $('rmName').value.trim(), b = $('rmForm').querySelector('button'); if (!n || b.disabled) return; b.disabled = true;
    try { await giveRole(n, id, true); toast(trf('{u} ya tiene el rol {r}', { u: n, r: tr(r.name) }), 'ok'); roleMembers(id); loadRolesAdmin(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
  social('players_admin', { p_q: '' }).then((l) => { if (l && $('rmList')) $('rmList').innerHTML = l.map((p) => `<option value="${esc(p.username)}">`).join(''); }).catch(() => {});
}
/** Roles y regalos dentro de la ficha de administración de un jugador (solo owner). */
const playerPowers = (p) => (isOwner() ? `${roles.length ? `<h4>${tr('Roles')}</h4><div class="ro-pick">${roles.map((r) => `<button data-s="r${r.id}" class="${rolesOf(p.username).includes(r) ? 'on' : ''}" aria-pressed="${rolesOf(p.username).includes(r)}">${roleChip(r)}</button>`).join('')}</div>` : ''}
  <h4>${tr('Regalar sin gastar monedas')}</h4><div class="field-row"><select id="mpItem" class="in">${Object.values(COSMETICS).map((c) => `<option value="${c.code}">${esc(tr(c.name))} · ${tr(KINDS[c.kind])}</option>`).join('')}</select><button class="btn ghost sm" data-s="gitem">${tr('Dar')}</button></div><div class="quick sm"><button data-s="gprem">${ico('star')}${tr('Dar pase premium')}</button></div><label class="field mp-note"><span>${tr('Mensaje para el regalo (opcional)')}</span><input id="mpNote" maxlength="120"></label>` : '');
async function playerPower(a, p, b) {
  if (/^r\d/.test(a)) { const on = !b.classList.contains('on'); await giveRole(p.username, Number(a.slice(1)), on); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); toast(tr(on ? 'Rol dado' : 'Rol quitado'), 'ok'); return true; }
  if (a === 'gitem' || a === 'gprem') { const r = await grant(a === 'gitem' ? 'item' : 'premium', p.username, a === 'gitem' ? $('mpItem').value : '', $('mpNote').value.trim()); toast(tr(r.n ? same(p.username, me) ? 'Hecho' : 'Enviado. Le llegará una caja para abrir.' : 'Ya lo tenía.'), 'ok'); return true; }
  return false;
}

// ======================= PODERES DE FUNDADOR =======================
const grant = (action, user = '', code = '', note = '') => social('owner_grant', { p_action: action, p_user: user, p_code: code, ...(note ? { p_note: note } : {}) });
const freeBtn = (cls = 'ghost') => `<button class="btn ${cls}" data-s="free"><i class="ceo"></i>${tr('Desbloquear gratis')}</button>`;
/** Desbloquea varios artículos para la cuenta del owner. */
async function unlockFree(codes) { for (const c of codes) await grant('item', '', c); await loadProgress(); play('done'); toast(tr('Desbloqueado'), 'ok'); renderEconomy(); }
const renderPowers = () => $('btnPowers').classList.toggle('hidden', !isOwner());
$('btnPowers').addEventListener('click', openPowers);
function openPowers() {
  const all = Object.keys(COSMETICS).length, have = Object.keys(COSMETICS).filter((c) => progress.cosmetics.includes(c)).length;
  const line = (a, i, t, d, off) => `<button class="md" data-s="${a}" ${off ? 'disabled' : ''}>${ico(i)}<b>${tr(t)}</b><small>${d}</small></button>`;
  sheet({ title: tr('Poderes de fundador'), body: `<p class="muted">${tr('Solo para tu cuenta. No gastan monedas y quedan apuntados en el registro.')}</p><div class="mds">
    ${line('items', 'gift', 'Desbloquear toda la tienda', trf('Tienes {a} de {b} artículos, incluidos los del pase.', { a: have, b: all }), have >= all)}
    ${line('premium', 'star', 'Pase premium gratis', tr(pass && pass.premium ? 'Ya lo tienes en esta temporada.' : 'Activa el pase premium de esta temporada.'), !pass || pass.premium)}
    ${line('max', 'trophy', 'Completar el pase', tr('Te pone en el último nivel con todo listo para recoger.'), !pass || (pass.premium && passLevel() >= maxLevel()))}</div>
    <h4>${tr('Probar como si empezaras de cero')}</h4><div class="mds">
    ${line('reset_pass', 'clock', 'Reiniciar mi pase', tr('Vuelves al nivel 0. Los premios que ya recogiste se quedan.'), !pass)}
    ${line('reset_items', 'trash', 'Quitar lo desbloqueado gratis', tr('Lo que compraste con monedas no se toca.'))}
    ${line('demo', 'gift', 'Ver cómo llega un regalo', tr('Una prueba solo para ti: no regala nada a nadie.'))}
    ${line('as', 'eye', 'Ver el launcher como un jugador', tr('Oculta la administración hasta que salgas.'))}</div>` }, async (a, b) => {
    if (a === 'demo') { closeSheet(); return demoGift(); }
    if (a === 'as') { closeSheet(); return viewAsPlayer(true); }
    if (a.startsWith('reset') && !await ask(tr(a === 'reset_pass' ? '¿Volver a empezar tu pase desde el nivel 0?' : '¿Quitar todo lo que desbloqueaste gratis?'), { danger: true, ok: tr('Sí, hazlo') })) return;
    b.disabled = true;
    try { await grant(a); await Promise.all([loadProgress(), loadPass()]); applyCosmetics(); renderEconomy(); if (!a.startsWith('reset')) { play('ach'); coinRain(); } toast(tr('Hecho'), 'ok'); openPowers(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}
/** Enseña el launcher tal y como lo ve un jugador sin permisos. */
let realPerms = null;
function viewAsPlayer(on) {
  if (on === viewAs) return;
  viewAs = on; if (on) { realPerms = perms; perms = {}; } else { perms = realPerms || perms; realPerms = null; }
  $('navAdmin').classList.toggle('hidden', !isStaff()); $('asBar').classList.toggle('hidden', !on);
  if (viewOpen('admin')) switchView('library');
  closeRoom(); applyLang(); renderPowers(); refreshGames(isOwner() ? 'admin' : 'online'); loadChannels(); if (viewOpen('community')) drawChat();
}
$('btnAsOut').addEventListener('click', () => viewAsPlayer(false));

// ======================= MENSAJES BORRADOS =======================
let showDel = false, delKind = 'deleted', delQ = '', delRows = [];
async function loadDeleted(more) {
  document.querySelectorAll('#dlKind button').forEach((b) => b.classList.toggle('on', b.dataset.k === delKind)); $('dlSearch').value = delQ;
  const k = delKind, q = delQ; let r;
  try { r = await social('deleted_list', { p_kind: k, p_q: q, p_skip: more ? delRows.length : 0 }) || []; } catch (err) { return fail($('dlList'), err); }
  if (k !== delKind || q !== delQ) return;
  delRows = more ? [...delRows, ...r] : r;
  setHtml($('dlList'), delRows.map((m) => `<div class="dl">${avatarHtml(m, 'sm')}<div class="dl-t"><div class="dl-h"><button class="dl-u" data-u="${esc(m.username)}">${colorSpan('', m.username)}</button><i class="tag2">#${esc(m.channel)}</i><small>${esc(logWhen(m.created_at))}</small></div>
      ${m.original != null && m.original !== m.body ? `<p class="dl-o"><small>${tr('Antes')}</small> ${esc(m.original)}</p>` : ''}${m.body ? `<p>${m.original != null && m.original !== m.body ? `<small>${tr('Después')}</small> ` : ''}${esc(m.body)}</p>` : ''}${okImg(m.image) ? `<button class="ci" data-img="${esc(m.image)}" aria-label="${tr('Ver en grande')}"><img src="${esc(m.image)}" alt="" loading="lazy"></button>` : ''}
      <small class="dl-by">${m.deleted ? `${ico('trash')}${m.self ? tr('Lo borró quien lo escribió') : trf('Lo borró {u}', { u: esc(m.by || tr('Alguien')) })}` : `${ico('pen')}${tr('Editado')}`}${m.at ? ' · ' + esc(logWhen(m.at)) : ''}</small></div>
      <div class="dl-b">${m.deleted ? `<button class="btn ghost sm" data-back="${m.id}">${tr('Recuperar')}</button>${isOwner() ? `<button class="link danger" data-wipe="${m.id}">${tr('Borrar para siempre')}</button>` : ''}` : ''}</div></div>`).join('') + (r.length === 40 ? `<button class="more" data-more>${tr('Ver más')}</button>` : '') || `<div class="empty">${ico('trash')}<p>${tr('No hay ningún mensaje aquí.')}</p></div>`);
}
let dlTimer = null;
$('dlSearch').addEventListener('input', () => { delQ = $('dlSearch').value.trim(); clearTimeout(dlTimer); dlTimer = setTimeout(loadDeleted, 300); });
$('dlKind').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { delKind = b.dataset.k; loadDeleted(); } });
$('dlList').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if ('more' in d) return loadDeleted(true);
  if (d.u) return managePlayer(d.u);
  if (d.img) return bigImage(d.img);
  try {
    if (d.back) { b.disabled = true; await social('mod_restore', { p_id: Number(d.back) }); toast(tr('Mensaje recuperado'), 'ok'); }
    if (d.wipe) {
      if (!await ask(tr('¿Borrar este mensaje para siempre? Ya no se podrá recuperar.'), { danger: true, ok: tr('Borrar para siempre') })) return;
      await social('message_wipe', { p_id: Number(d.wipe) }); const m = delRows.find((x) => String(x.id) === d.wipe); if (m && m.image) dropImage(m.image);
    }
    loadDeleted();
  } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
});

SEC_OK.deleted = canMod; ADMIN_LOAD.deleted = () => loadDeleted(); ADMIN_LOAD.team = loadRolesAdmin;
Object.assign(LOG, { roles_new: ['users', 'creó el rol {d}'], roles_edit: ['users', 'cambió el rol {d}'], roles_del: ['users', 'borró el rol {d}'], member_add: ['users', 'dio el rol {d} a {u}'], member_del: ['users', 'quitó el rol {d} a {u}'], wipe: ['trash', 'borró para siempre un mensaje de {u}'], grant: ['gift', 'usó un poder de fundador con {u}: {d}'] });
const POWER = { items: 'toda la tienda', premium: 'pase premium', max: 'pase completo', reset_pass: 'reiniciar pase', reset_items: 'quitar lo gratis' };
const powerText = (d) => (d.startsWith('item:') ? tr((COSMETICS[d.slice(5)] || { name: d.slice(5) }).name) : tr(POWER[d] || d));
setInterval(() => { if (me && !document.hidden) loadRoles(); }, 60000);
function startRoles() { roles = []; holders = {}; rolesWas = ''; showDel = false; if (viewAs) viewAsPlayer(false); renderPowers(); loadRoles(); }

Object.assign(EN, {
  'Borrados': 'Deleted', 'Editados': 'Edited', 'Estás viendo el launcher como un jugador': 'You are seeing the launcher as a player', 'Lo que se borra o se edita en los canales desaparece para los jugadores, pero aquí queda guardado.': 'What gets deleted or edited in channels disappears for players, but it is kept here.', 'Mensajes borrados': 'Deleted messages', 'Permisos sueltos': 'Individual permissions', 'Poderes de fundador': 'Founder powers', 'Roles y permisos': 'Roles and permissions', 'Volver a mi cuenta': 'Back to my account',
  '0 = lo das tú a mano. Un rol automático no puede tener permisos.': '0 = you give it by hand. An automatic role cannot have permissions.', 'Ahora tienes el rol {r}': 'You now have the {r} role', 'Antes': 'Before', 'Después': 'After', 'Así se verá en el chat': 'How it will look in chat', 'Automático: {n} h jugadas': 'Automatic: {n} h played', 'Bajar': 'Move down', 'Subir': 'Move up', 'Borrar para siempre': 'Delete forever', 'Borrar rol': 'Delete role', 'Color': 'Colour', 'Otro color': 'Another colour', 'Crea tu primer rol: VIP, Moderador, Probador… lo que quieras.': 'Create your first role: VIP, Moderator, Tester… whatever you like.', 'Crear rol': 'Create role', 'Editar rol': 'Edit role',
  'Dar': 'Give', 'Dar pase premium': 'Give premium pass', 'Dar rol': 'Give role', 'Darlo solo al llegar a unas horas jugadas': 'Give it automatically after some hours played', 'Desbloqueado': 'Unlocked', 'Desbloquear gratis': 'Unlock for free', 'Editado': 'Edited', 'El rol más alto de la lista da el color al nombre. Pulsa un rol para cambiarlo.': 'The highest role in the list colours the name. Click a role to change it.', 'Icono': 'Icon', 'Lo borró quien lo escribió': 'Deleted by its author', 'Lo borró {u}': 'Deleted by {u}', 'Lo que compraste con monedas no se toca.': 'What you bought with coins is not touched.', 'Lo recibe solo quien llega a {n} horas jugadas. También puedes darlo a mano.': 'Given automatically at {n} hours played. You can also give it by hand.',
  'Mensaje recuperado': 'Message restored', 'Mostrar aparte en el chat': 'Show separately in chat', 'No hay ningún mensaje aquí.': 'There are no messages here.', 'Oculta la administración hasta que salgas.': 'Hides administration until you leave.', 'Poderes': 'Powers', 'Probar como si empezaras de cero': 'Test as if starting from scratch', 'Quien lo tenga sale en su propio grupo en la lista de conectados.': 'Its members show in their own group in the online list.', 'Quién lo tiene': 'Who has it', 'Quién lo ve': 'Who can see it', 'Quién tiene {r}': 'Who has {r}', 'Regalar sin gastar monedas': 'Give without spending coins', 'Rol guardado': 'Role saved', 'Rol dado': 'Role given', 'Rol quitado': 'Role removed', 'Roles': 'Roles', 'Se ve en el chat y en tu perfil.': 'It shows in chat and on your profile.', 'Sin permisos': 'No permissions', 'Solo el rol {r}': 'Only the {r} role', 'Solo para tu cuenta. No gastan monedas y quedan apuntados en el registro.': 'Only for your account. They cost no coins and are noted in the log.', 'Sí, hazlo': 'Yes, do it',
  'Te pone en el último nivel con todo listo para recoger.': 'Puts you at the last level with everything ready to claim.', 'Tienes {a} de {b} artículos, incluidos los del pase.': 'You have {a} of {b} items, including those from the pass.', 'Todavía no lo tiene nadie.': 'Nobody has it yet.', 'Todo el mundo': 'Everyone', 'Vuelves al nivel 0. Los premios que ya recogiste se quedan.': 'You go back to level 0. Rewards you already claimed stay.', '{u} ya tiene el rol {r}': '{u} now has the {r} role', '¿Borrar el rol {r}? Se quitará a quienes lo tengan.': 'Delete the {r} role? It will be removed from everyone who has it.', '¿Borrar este mensaje para siempre? Ya no se podrá recuperar.': 'Delete this message forever? It cannot be restored.',
  'Borrar mensajes, silenciar, ver reportes y mensajes borrados.': 'Delete messages, mute, see reports and deleted messages.', 'Noticias, eventos, encuestas e imágenes.': 'News, events, polls and images.', 'Horas, partidas y lista de jugadores.': 'Hours, sessions and the player list.', 'Moderador': 'Moderator', 'Creador': 'Creator', 'Probador': 'Tester', 'Streamer': 'Streamer', 'Veterano': 'Veteran', 'VIP': 'VIP',
  'Hecho. Lo verá al volver a entrar en la tienda.': 'Done. They will see it when they open the shop again.', 'Ya lo tenía.': 'They already had it.', 'Hecho': 'Done', 'Desbloquear toda la tienda': 'Unlock the whole shop', 'Pase premium gratis': 'Free premium pass', 'Ya lo tienes en esta temporada.': 'You already have it this season.', 'Activa el pase premium de esta temporada.': 'Turns on this season’s premium pass.', 'Completar el pase': 'Complete the pass', 'Reiniciar mi pase': 'Restart my pass', 'Quitar lo desbloqueado gratis': 'Remove what was unlocked for free', 'Ver el launcher como un jugador': 'See the launcher as a player', '¿Volver a empezar tu pase desde el nivel 0?': 'Restart your pass from level 0?', '¿Quitar todo lo que desbloqueaste gratis?': 'Remove everything you unlocked for free?', 'Ver borrados': 'Show deleted', 'Ocultar borrados': 'Hide deleted',
  'creó el rol {d}': 'created the role {d}', 'cambió el rol {d}': 'changed the role {d}', 'borró el rol {d}': 'deleted the role {d}', 'dio el rol {d} a {u}': 'gave the role {d} to {u}', 'quitó el rol {d} a {u}': 'removed the role {d} from {u}', 'borró para siempre un mensaje de {u}': 'permanently deleted a message from {u}', 'usó un poder de fundador con {u}: {d}': 'used a founder power on {u}: {d}', 'toda la tienda': 'the whole shop', 'pase premium': 'premium pass', 'pase completo': 'full pass', 'reiniciar pase': 'restart pass', 'quitar lo gratis': 'remove free items',
  'VIP, Probador, Veterano… Tu rol da color a tu nombre y se ve en el chat y en tu perfil.': 'VIP, Tester, Veteran… Your role colours your name and shows in chat and on your profile.', 'Roles por jugar': 'Roles for playing', 'Algunos roles se consiguen solos al llegar a unas horas jugadas.': 'Some roles unlock on their own after some hours played.', 'Canales privados': 'Private channels', 'Hay canales que solo ven quienes tienen cierto rol.': 'Some channels are only visible to people with a certain role.', 'Chat más limpio': 'A cleaner chat', 'Los mensajes borrados desaparecen del todo.': 'Deleted messages disappear completely.',
});
