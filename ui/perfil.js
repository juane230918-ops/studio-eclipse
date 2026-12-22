'use strict';
// STUDIO ECLIPSE — menú de tu perfil, editor con vista previa e inventario.
Object.assign(EN, {
  'Invisible': 'Invisible', 'Te ven desconectado, pero puedes usarlo todo.': 'You look offline, but everything still works.', 'Tu estado': 'Your status', '¿En qué andas?': 'What are you up to?', 'Ver mi perfil': 'View my profile', 'Editar perfil': 'Edit profile',
  'Así te ven los demás': 'This is how others see you', 'Probando: {a}': 'Trying on: {a}', 'Sobre ti': 'About you', 'Tu aspecto': 'Your look', 'Toca uno para cambiarlo.': 'Tap one to change it.', 'Tienes cambios sin guardar': 'You have unsaved changes', 'Descartar': 'Discard', 'Cambiar vitrina': 'Change showcase',
  'Buscar en tu inventario…': 'Search your inventory…', 'No hay nada con ese nombre.': 'Nothing with that name.', 'Tus conjuntos': 'Your outfits', 'Guardar lo que llevo': 'Save what I am wearing', 'Sorpréndeme': 'Surprise me', 'Guarda lo que llevas puesto y cámbiate entero con un clic.': 'Save what you are wearing and switch everything in one click.',
  'Ponle un nombre': 'Give it a name', 'Conjunto {n}': 'Outfit {n}', 'Conjunto guardado': 'Outfit saved', 'Conjunto puesto': 'Outfit on', 'Puedes guardar hasta 6. Borra uno primero.': 'You can save up to 6. Delete one first.', 'Primero ponte algo.': 'Put something on first.', '¿Borrar el conjunto {a}?': 'Delete outfit {a}?', 'Borrar {a}': 'Delete {a}',
  'Pasa el ratón para probártelo y haz clic para ponértelo.': 'Hover to try it on, click to equip it.', 'Aún no tienes nada de esto.': 'You have none of these yet.', 'Tu nuevo menú': 'Your new menu', 'Haz clic en tu nombre, abajo a la izquierda, para cambiar tu estado al momento.': 'Click your name, bottom left, to change your status instantly.',
  'Pruébate todo': 'Try everything on', 'Perfil e inventario con vista previa, y conjuntos que se ponen con un clic.': 'Profile and inventory with live preview, and one-click outfits.',
});

// ======================= ESTADO =======================
const modeKey = () => 'modo:' + me;
/** Invisible usa el mismo camino que el perfil privado: la presencia se manda sin nombre público. */
const showsOnline = () => isPublicProfile() && (mine && mine.mode ? mine.mode : localStorage.getItem(modeKey())) !== 'off';
async function saveStatus(mode, text) {
  await social('set_status', { p_mode: mode, p_text: text });
  const hid = (mode === 'off') !== (myMode === 'off');
  myMode = mode; myText = text; if (mine) { mine.mode = mode; mine.status_text = text; }
  localStorage.setItem(modeKey(), mode);
  if (hid) pingPresence();
  renderMeRow(); refreshPlayer();
}
const modeBtns = (cls) => Object.keys(MODES).map((m) => `<button class="${cls} st-${m}${m === myMode ? ' on' : ''}" data-mode="${m}" aria-pressed="${m === myMode}" title="${tr(MODES[m][1])}"><i></i><span>${tr(MODES[m][0])}</span></button>`).join('');

// ---------- Menú sobre tu nombre ----------
const meMenu = $('meMenu'), menuOpen = () => !meMenu.classList.contains('hidden');
function drawMeMenu() {
  const l = meLook(), go = (a, i, t) => `<button class="mm-r" data-m="${a}">${ico(i)}${tr(t)}</button>`;
  setHtml(meMenu, `<div class="mm-h"><div class="mc-bg ${l.banner ? 'bn-' + token(l.banner) : ''}"></div>${efxHtml(l.effect)}${avatarHtml(l)}<span>${colorSpan('mc-n', l.username, l.color)}${l.title ? `<span class="ttl">${esc(titleText(l.title))}</span>` : ''}</span></div>
    <div class="mm-st" role="group" aria-label="${tr('Tu estado')}">${modeBtns('mm-m')}</div>
    <input id="mmText" class="in" maxlength="60" placeholder="${tr('¿En qué andas?')}" aria-label="${tr('¿En qué andas?')}">
    <div class="mm-l">${go('see', 'eye', 'Ver mi perfil')}${go('edit', 'pen', 'Editar perfil')}${go('inv', 'gem', 'Inventario')}${go('set', 'gear', 'Ajustes')}</div>`);
  if (document.activeElement !== $('mmText')) $('mmText').value = myText;
}
function toggleMeMenu(on) {
  if (!on && menuOpen()) { const t = $('mmText'); if (t && t.value.trim() !== myText) saveStatus(myMode, t.value.trim()).catch((err) => toast(errMsg(err), 'err')); }
  if (on) { meMenu._html = null; drawMeMenu(); $('mmText').value = myText; }
  meMenu.classList.toggle('hidden', !on); $('profileBtn').setAttribute('aria-expanded', !!on);
}
$('profileBtn').addEventListener('click', () => toggleMeMenu(!menuOpen()));
document.addEventListener('click', (e) => { if (menuOpen() && !e.target.closest('#profileBtn') && !e.composedPath().includes(meMenu)) toggleMeMenu(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuOpen()) { toggleMeMenu(false); $('profileBtn').focus(); } });
meMenu.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'mmText') toggleMeMenu(false); });
meMenu.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.mode) return pickMode(b.dataset.mode, $('mmText').value.trim());
  toggleMeMenu(false);
  ({ see: () => openPlayer(me), edit: () => switchView('profile', 'profile'), inv: () => switchView('profile', 'inventory'), set: () => switchView('settings') })[b.dataset.m]();
});
async function pickMode(mode, text) { try { await saveStatus(mode, text); } catch (err) { toast(errMsg(err), 'err'); } }
/** Todo lo que enseña tu estado, al día. */
function paintMode() {
  $('pStatus').textContent = myText || tr(MODES[myMode][0]);
  if (menuOpen()) drawMeMenu();
  if ($('epModes')) setHtml($('epModes'), modeBtns('mm-m'));
}

// ======================= EDITAR TU PERFIL =======================
let draftOf = null, saved = {};
const draft = () => ({ bio: $('mpBio').value.trim(), fav_game: $('mpGame').value, status_text: $('mpText').value.trim() });
const dirty = () => draftOf === me && Object.entries(draft()).some(([k, v]) => v !== saved[k]);
const asOthers = (p, note) => `${playerCard(p)}${plateRow(p)}<p class="muted sm pv-n">${note}</p>`;
function renderMeCard() {
  if (!$('meCard')) return;
  setHtml($('meCard'), asOthers({ ...meLook(), bio: draftOf === me ? $('mpBio').value.trim() : (mine && mine.bio) || '' }, tr('Así te ven los demás')));
  setHtml($('epLook'), Object.keys(KINDS).map((k) => { const c = COSMETICS[progress[k]]; return `<button class="ep-k" data-look="${k}"><span class="sp-pv">${c ? preview(c) : '+'}</span><small>${tr(KINDS[k])}</small><b class="${c ? '' : 'no'}">${c ? esc(tr(c.name)) : tr('Nada puesto')}</b></button>`; }).join(''));
  const show = ((mine && mine.showcase) || []).map((c) => ACHS.find((a) => a.code === c)).filter(Boolean);
  setHtml($('epShow'), show.map((a) => `<span class="ep-a">${ico(a.icon)}${esc(tr(a.t))}</span>`).join('') || `<span class="muted">${tr('Elige hasta 6 logros para presumir aquí.')}</span>`);
  $('btnAvatarRemove').classList.toggle('hidden', !hasAvatar);
}
function fillMyProfile() {
  const keep = dirty() ? draft() : null; // un borrador a medias no se pierde al cambiar de sección
  setHtml($('mpGame'), `<option value="">${tr('El más reciente')}</option>` + games.filter((g) => g.status !== 'hidden').map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join(''));
  const m = mine || {}; saved = { bio: (m.bio || '').trim(), fav_game: m.fav_game || '', status_text: myText };
  const v = keep || saved; $('mpBio').value = v.bio; $('mpGame').value = v.fav_game; $('mpText').value = v.status_text; saved.fav_game = keep ? saved.fav_game : $('mpGame').value;
  draftOf = me; paintMode(); onDraft();
}
function onDraft() { $('mpCount').textContent = `${$('mpBio').value.length} / 300`; $('epSave').classList.toggle('hidden', !dirty()); renderMeCard(); }
['mpBio', 'mpText', 'mpGame'].forEach((id) => $(id).addEventListener('input', onDraft));
$('btnMpUndo').addEventListener('click', () => { draftOf = null; setStatus($('mpStatus'), '', ''); fillMyProfile(); });
$('btnMpSave').addEventListener('click', async () => {
  const d = draft(), b = $('btnMpSave'); b.disabled = true; setStatus($('mpStatus'), 'busy', tr('Guardando…'));
  try {
    if (d.bio !== saved.bio || d.fav_game !== saved.fav_game) { const p = { bio: d.bio, fav_game: d.fav_game }; await social('save_profile', { p }); mine = { ...(mine || {}), ...p }; Object.assign(saved, p); }
    if (d.status_text !== saved.status_text) { await saveStatus(myMode, d.status_text); saved.status_text = d.status_text; }
    setStatus($('mpStatus'), '', ''); toast(tr('Perfil guardado'), 'ok');
  } catch (err) { setStatus($('mpStatus'), 'err', errMsg(err)); }
  b.disabled = false; onDraft();
});
document.querySelector('[data-secpane="profile"]').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (e.target.closest('#meCard .mc .avatar')) return $('btnAvatar').click();
  if (!b) return;
  if (b.dataset.mode) return pickMode(b.dataset.mode, myText);
  if (b.dataset.look) { invKind = b.dataset.look; switchView('profile', 'inventory'); renderInventory(); }
});
$('btnShow').addEventListener('click', editShowcase);

// ======================= INVENTARIO =======================
let invKind = '', tryOn = null;
const sinTildes = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const outfits = () => { try { const l = JSON.parse(localStorage.getItem('conjuntos:' + me)); return Array.isArray(l) ? l : []; } catch { return []; } };
const setOutfits = (l) => localStorage.setItem('conjuntos:' + me, JSON.stringify(l));
function paintTry() {
  if (!$('ivPv')) return;
  const look = { ...meLook(), bio: '' }, c = tryOn && COSMETICS[tryOn]; if (c) look[LOOK[c.kind]] = c.value;
  setHtml($('ivPv'), asOthers(look, c && progress[c.kind] !== c.code ? esc(trf('Probando: {a}', { a: tr(c.name) })) : tr('Así te ven los demás')));
}
function renderInventory() {
  const all = progress.cosmetics.map((c) => COSMETICS[c]).filter(Boolean); tryOn = null;
  if (!all.length) return setHtml($('invList'), `<div class="empty">${ico('gem')}<p>${tr('Todavía no tienes nada. Pásate por la tienda.')}</p><button class="btn gold sm" data-shop>${tr('Ir a la tienda')}</button></div>`);
  // El armazón no cambia: así no se pierde lo que se está escribiendo en el buscador.
  setHtml($('invList'), `<div class="ed"><aside class="ed-pv"><div id="ivPv"></div><div class="iv-o" id="ivSets"></div></aside><div class="ed-f"><div class="iv-find"><input id="ivQ" class="in" maxlength="40" spellcheck="false" placeholder="${tr('Buscar en tu inventario…')}" aria-label="${tr('Buscar en tu inventario…')}"><button class="link" data-shop>${tr('Ir a la tienda')}</button></div><div class="iv-k" id="ivKinds"></div><p class="muted sm">${tr('Pasa el ratón para probártelo y haz clic para ponértelo.')}</p><div id="ivItems"></div></div></div>`);
  const kinds = Object.keys(KINDS), n = (k) => all.filter((c) => c.kind === k).length, sets = outfits();
  setHtml($('ivKinds'), `<button class="chip-b${invKind ? '' : ' on'}" data-kind="" aria-pressed="${!invKind}">${tr('Todo')} <small>${all.length}</small></button>${kinds.map((k) => `<button class="chip-b${invKind === k ? ' on' : ''}" data-kind="${k}" aria-pressed="${invKind === k}">${tr(KINDS[k])} <small>${n(k)}</small></button>`).join('')}`);
  setHtml($('ivSets'), `<h4>${tr('Tus conjuntos')}</h4>${sets.length ? sets.map((s, i) => `<span class="iv-c"><button data-wear="${i}">${ico('star')}${esc(s.n)}</button><button data-drop="${i}" aria-label="${esc(trf('Borrar {a}', { a: s.n }))}">×</button></span>`).join('') : `<p class="muted sm">${tr('Guarda lo que llevas puesto y cámbiate entero con un clic.')}</p>`}<div class="iv-a"><button class="btn ghost sm" data-keep>${tr('Guardar lo que llevo')}</button><button class="btn ghost sm" data-luck>${tr('Sorpréndeme')}</button>${kinds.some((k) => progress[k]) ? `<button class="link" data-none>${tr('Quitar todo')}</button>` : ''}</div>`);
  paintItems(); paintTry();
}
function paintItems() {
  const q = sinTildes($('ivQ').value.trim()), worn = (c) => progress[c.kind] === c.code;
  const all = progress.cosmetics.map((c) => COSMETICS[c]).filter((c) => c && (!q || sinTildes(`${tr(c.name)} ${tr(KINDS[c.kind])} ${tr(rarityOf(c)[1])}`).includes(q))).sort((a, b) => worn(b) - worn(a) || (b.price || 0) - (a.price || 0));
  const tile = (c) => { const x = worn(c); return `<button class="iv-i k-${c.kind} r-${rarityOf(c)[0]}${x ? ' on' : ''}" data-item="${c.code}" aria-pressed="${x}"><span class="sp-pv">${preview(c)}</span><span class="iv-n"><b>${esc(tr(c.name))}</b>${x ? `<i>${ico('check')}${tr('Puesto')}</i>` : `<small class="rar">${tr(rarityOf(c)[1])}</small>`}</span></button>`; };
  const group = (k) => { const l = all.filter((c) => c.kind === k); return l.length ? `${invKind ? '' : `<h4>${tr(KINDS[k])}</h4>`}<div class="iv-g">${progress[k] && !q ? `<button class="iv-i none" data-off="${k}"><span class="sp-pv">×</span><span class="iv-n"><b>${tr('Sin nada')}</b></span></button>` : ''}${l.map(tile).join('')}</div>` : ''; };
  setHtml($('ivItems'), (invKind ? [invKind] : Object.keys(KINDS)).map(group).join('') || `<p class="muted pad-t">${tr(q ? 'No hay nada con ese nombre.' : 'Aún no tienes nada de esto.')}</p>`);
}
/** Cambia todo el aspecto de una vez; lo que ya no sea tuyo se ignora. */
async function wearAll(v) {
  for (const k in KINDS) { const c = v[k] && progress.cosmetics.includes(v[k]) ? v[k] : ''; if ((progress[k] || '') !== c) await equip(k, c, true); }
}
const inv = $('invList');
inv.addEventListener('input', (e) => { if (e.target.id === 'ivQ') paintItems(); });
const tryItem = (e) => { const b = e.target.closest('[data-item]'), c = b ? b.dataset.item : null; if (c !== tryOn) { tryOn = c; paintTry(); } };
['mouseover', 'focusin'].forEach((n) => inv.addEventListener(n, tryItem));
inv.addEventListener('mouseleave', () => { if (tryOn) { tryOn = null; paintTry(); } });
inv.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b || inv._busy) return; const d = b.dataset;
  if ('shop' in d) return switchView('shop');
  if ('kind' in d) { invKind = d.kind; return renderInventory(); }
  if ('keep' in d) return keepOutfit();
  if (d.drop) { const l = outfits(), i = Number(d.drop); if (l[i] && await ask(trf('¿Borrar el conjunto {a}?', { a: l[i].n }), { danger: true, ok: tr('Borrar') })) { l.splice(i, 1); setOutfits(l); renderInventory(); } return; }
  if ('none' in d && !await ask(tr('¿Quitarte todo lo que llevas puesto? Seguirá en tu inventario.'), { ok: tr('Quitar todo') })) return;
  inv._busy = true;
  try {
    if (d.off) await equip(d.off, '');
    else if (d.item) { const c = COSMETICS[d.item]; await equip(c.kind, progress[c.kind] === c.code ? '' : c.code); }
    else {
      let v = {};
      if (d.wear) v = (outfits()[Number(d.wear)] || {}).v || {};
      if ('luck' in d) for (const k in KINDS) { const l = progress.cosmetics.filter((c) => COSMETICS[c] && COSMETICS[c].kind === k); v[k] = l[Math.floor(Math.random() * l.length)] || ''; }
      try { await wearAll(v); } finally { applyCosmetics(); renderEconomy(); }
      if (d.wear) toast(tr('Conjunto puesto'), 'ok');
    }
  } catch (err) { toast(errMsg(err), 'err'); }
  inv._busy = false;
});
function keepOutfit() {
  const l = outfits(), v = Object.fromEntries(Object.keys(KINDS).filter((k) => progress[k]).map((k) => [k, progress[k]]));
  if (!Object.keys(v).length) return toast(tr('Primero ponte algo.'));
  if (l.length >= 6) return toast(tr('Puedes guardar hasta 6. Borra uno primero.'));
  sheet({ title: tr('Ponle un nombre'), cls: 'narrow', body: `<label class="field"><span>${tr('Nombre')}</span><input id="ivName" maxlength="24" value="${esc(trf('Conjunto {n}', { n: l.length + 1 }))}"></label>`, foot: `<span class="grow"></span><button class="btn gold" data-s="save">${tr('Guardar')}</button>` }, () => {
    const n = $('ivName').value.trim(); if (!n) return $('ivName').focus();
    setOutfits([...l, { n, v }]); closeSheet(); toast(tr('Conjunto guardado'), 'ok'); renderInventory();
  });
  $('ivName').select();
}
