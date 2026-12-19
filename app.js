// OMT-ryhmä · tehtäväseuranta. Data: Kotikeskuksen Supabase-projekti, omt_-taulut (RLS).
'use strict';

const SB_URL = 'https://hsoegqythapryvjodxkd.supabase.co';
const SB_KEY = 'sb_publishable_mYnX5tBSBkWYs5rGo50_mw_aNSp6pmS';
const sb = window.supabase.createClient(SB_URL, SB_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'omt-auth' }
});

const COLORS = ['#8ec5ff', '#ffb3c7', '#b9e4a5', '#ffd38a', '#c9b6ff', '#8fe3d6', '#ffa98a', '#e0e0e0'];
const MON = ['tammikuu','helmikuu','maaliskuu','huhtikuu','toukokuu','kesäkuu','heinäkuu','elokuu','syyskuu','lokakuu','marraskuu','joulukuu'];
const WD = ['sunnuntai','maanantai','tiistai','keskiviikko','torstai','perjantai','lauantai'];

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysLeft = s => Math.round((parse(s) - today()) / 864e5);
const fmt = s => { const d = parse(s); return d.getDate() + '.' + (d.getMonth() + 1) + '.'; };
const leftText = n => n > 1 ? `${n} päivää jäljellä` : n === 1 ? 'huomenna' : n === 0 ? 'tänään' : 'palautuspäivä mennyt';

const S = {
  user: null, me: null,
  courses: [], tasks: [], events: [], mine: new Set(), counts: new Map(),
  tab: 'kurssit', openCourses: new Set(), openedDefault: false,
  calMonth: new Date(today().getFullYear(), today().getMonth(), 1), selDay: null,
  popId: null, alertDismissed: false, editCourse: null, editTask: null, busy: false
};

function show(id) { for (const s of ['gate', 'join', 'app']) $(s).hidden = s !== id; }
function msg(el, text, err) { el.textContent = text || ''; el.hidden = !text; el.classList.toggle('err', !!err); }
const errText = e => {
  const m = (e && (e.message || e.error_description)) || String(e);
  if (/Invalid login credentials/i.test(m)) return 'Sähköposti tai salasana on väärin.';
  if (/already registered/i.test(m)) return 'Tällä sähköpostilla on jo tunnus. Kirjaudu sisään.';
  if (/Password should be/i.test(m)) return 'Salasanan pitää olla vähintään 8 merkkiä.';
  if (/Email not confirmed/i.test(m)) return 'Vahvista ensin sähköpostiosoitteesi sähköpostiin tulleesta linkistä.';
  if (/wrong_code/.test(m)) return 'Ryhmäkoodi ei kelpaa. Tarkista koodi ylläpitäjältä.';
  if (/rate limit/i.test(m)) return 'Liian monta yritystä. Odota hetki ja yritä uudelleen.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Ei yhteyttä palvelimeen. Tarkista verkkoyhteys.';
  return 'Jokin meni pieleen: ' + m;
};

// ── Kirjautuminen ──────────────────────────────────────────────────────
let signUpMode = false;
$('authSwitch').onclick = () => {
  signUpMode = !signUpMode;
  $('authTitle').textContent = signUpMode ? 'Luo tunnus' : 'Kirjaudu sisään';
  $('authBtn').textContent = signUpMode ? 'Luo tunnus' : 'Kirjaudu';
  $('authSwitch').textContent = signUpMode ? 'Onko sinulla jo tunnus? Kirjaudu' : 'Uusi täällä? Luo tunnus';
  $('password').autocomplete = signUpMode ? 'new-password' : 'current-password';
  msg($('authMsg'));
};
$('authForm').onsubmit = async e => {
  e.preventDefault();
  const email = $('email').value.trim(), password = $('password').value;
  if (!email || !/.+@.+\..+/.test(email)) return msg($('authMsg'), 'Anna sähköpostiosoite.', true);
  if (password.length < 8) return msg($('authMsg'), 'Salasanan pitää olla vähintään 8 merkkiä.', true);
  $('authBtn').disabled = true; msg($('authMsg'));
  try {
    if (signUpMode) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      // Supabase ei kerro suoraan, että osoite on jo käytössä: silloin identities on tyhjä eikä sähköpostia lähetetä
      if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length)
        msg($('authMsg'), 'Tällä sähköpostilla on jo tunnus (sama kuin Kotikeskuksessa). Kirjaudu sisään sillä salasanalla.', true);
      else if (!data.session) msg($('authMsg'), 'Tunnus luotu. Vahvista sähköpostiosoitteesi sähköpostiin tulleesta linkistä (katso myös roskaposti) ja kirjaudu sitten sisään.');
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (err) { msg($('authMsg'), errText(err), true); }
  $('authBtn').disabled = false;
};
document.querySelectorAll('[data-logout]').forEach(b => b.onclick = async () => {
  if ($('settings').open) $('settings').close();
  await sb.auth.signOut();
});

$('joinForm').onsubmit = async e => {
  e.preventDefault();
  const code = $('joinCode').value.trim();
  const inPie = document.querySelector('input[name=joinPie]:checked')?.value !== '0';
  if (!code) return msg($('joinMsg'), 'Anna ryhmäkoodi.', true);
  const btn = e.submitter; if (btn) btn.disabled = true; msg($('joinMsg'));
  // Nimeä ei kysytä: tietokanta vaatii arvon, joten kaikilla on sama 'Jäsen'
  const { error } = await sb.rpc('omt_join', { p_code: code, p_name: 'Jäsen' });
  if (btn) btn.disabled = false;
  if (error) return msg($('joinMsg'), errText(error), true);
  await setPie(inPie); // ei kaadu, jos in_pie-saraketta ei vielä ole
  await boot();
};

let booted = false;
sb.auth.onAuthStateChange((ev, session) => {
  if (ev === 'TOKEN_REFRESHED' || ev === 'USER_UPDATED') { S.user = session?.user || S.user; return; }
  const uid = session?.user?.id || null;
  if (booted && ev === 'SIGNED_IN' && uid === (S.user?.id || null)) return; // välilehden palatessa toistuva SIGNED_IN
  S.user = session?.user || null; booted = true;
  if (!S.user) { S.me = null; S.openedDefault = false; S.openCourses.clear(); }
  setTimeout(boot, 0); // ei Supabase-kutsuja suoraan kuuntelijan sisältä
});

async function boot() {
  if (!S.user) { show('gate'); return; }
  const { data, error } = await sb.rpc('omt_me');
  if (error) { show('app'); return fail(error); }
  S.me = data;
  if (!data.member) { show('join'); return; }
  show('app');
  $('adminTab').hidden = !data.admin;
  setTab(S.tab === 'admin' && !data.admin ? 'kurssit' : S.tab);
  await load();
}

// ── Data ───────────────────────────────────────────────────────────────
function fail(e) { $('loadMsg').hidden = true; msg($('errMsg'), errText(e) + ' Päivitä sivu yrittääksesi uudelleen.', true); }

async function load() {
  const [c, t, m, n, ev] = await Promise.all([
    sb.from('omt_courses').select('*').order('sort').order('name'),
    sb.from('omt_tasks').select('*').order('due_date'),
    sb.from('omt_completions').select('task_id'),
    sb.rpc('omt_task_counts'),
    sb.from('omt_events').select('*').order('start_date')
  ]);
  const err = c.error || t.error || m.error || n.error;
  if (err) return fail(err);
  S.courses = c.data; S.tasks = t.data;
  S.mine = new Set(m.data.map(r => r.task_id));
  S.counts = new Map(n.data.map(r => [r.task_id, r]));
  S.events = ev.error ? [] : ev.data; // toimii myös ilman omt_events-taulua
  if (!S.openedDefault) {
    const first = S.tasks.find(x => !S.mine.has(x.id) && daysLeft(x.due_date) >= 0);
    if (first) S.openCourses.add(first.course_id);
    S.openedDefault = true;
  }
  $('loadMsg').hidden = true; msg($('errMsg'));
  render();
}

async function refreshCounts() {
  const { data, error } = await sb.rpc('omt_task_counts');
  if (!error) S.counts = new Map(data.map(r => [r.task_id, r]));
}

async function toggleDone(el) {
  const id = Number(el.dataset.id), on = el.checked;
  el.disabled = true;
  const q = on ? sb.from('omt_completions').insert({ task_id: id })
               : sb.from('omt_completions').delete().eq('task_id', id).eq('user_id', S.user.id);
  const { error } = await q;
  if (error && !(on && error.code === '23505')) { el.checked = !on; el.disabled = false; return msg($('errMsg'), errText(error), true); }
  on ? S.mine.add(id) : S.mine.delete(id);
  await refreshCounts();
  S.popId = on ? id : null; render(); S.popId = null;
}

// ── Piirtäminen ────────────────────────────────────────────────────────
const courseOf = id => S.courses.find(c => c.id === id) || { name: '?', color: '#e0e0e0' };
function countOf(id) { const c = S.counts.get(id); return c ? { done: c.done, total: Math.max(c.total, c.done, 1) } : { done: 0, total: 1 }; }
function pie(id, pop) {
  const { done, total } = countOf(id);
  return `<div class="pie ${pop ? 'pop' : ''}" style="--p:${(done / total * 100).toFixed(2)}%" role="img" aria-label="${done}/${total} palauttanut"></div>`;
}
function render() { renderCourses(); renderCal(); renderAlert(); if (S.me?.admin) renderAdmin(); }

function renderCourses() {
  if (!S.courses.length) {
    $('courses').innerHTML = `<div class="empty">Kursseja ei ole vielä lisätty.${S.me?.admin ? ' Lisää ensimmäinen Ylläpito-välilehdeltä.' : ''}</div>`;
    return;
  }
  $('courses').innerHTML = S.courses.map(c => {
    const ts = S.tasks.filter(t => t.course_id === c.id);
    const done = ts.filter(t => S.mine.has(t.id)).length;
    const next = ts.find(t => !S.mine.has(t.id) && daysLeft(t.due_date) >= 0);
    const open = S.openCourses.has(c.id);
    const meta = !ts.length ? 'Ei tehtäviä vielä' : `${ts.length} tehtävää · ${next ? `seuraava ${fmt(next.due_date)} (${leftText(daysLeft(next.due_date))})` : 'kaikki tehty 🎉'}`;
    return `<div class="course ${open ? 'open' : ''}">
      <button class="course-btn" data-k="${c.id}" aria-expanded="${open}">
        <span class="swatch" style="background:${esc(c.color)}">${ts.length}</span>
        <span><h3>${esc(c.name)}</h3><div class="meta">${meta}</div></span>
        <span class="prog"><span class="bar"><i style="width:${ts.length ? done / ts.length * 100 : 0}%"></i></span><b>${done}/${ts.length}</b><span class="chev">›</span></span>
      </button>
      ${open ? `<div class="course-body">${ts.length ? ts.map(taskRow).join('') : '<div class="row"><span class="meta">Ei tehtäviä.</span></div>'}</div>` : ''}
    </div>`;
  }).join('');
}
function taskRow(t) {
  const left = daysLeft(t.due_date), me = S.mine.has(t.id), { done, total } = countOf(t.id);
  return `<div class="row ${me ? 'done' : ''}">
    ${pie(t.id, t.id === S.popId)}
    <div><h4>${esc(t.title)}</h4>
      <div class="meta">Palautus <span class="due ${left <= 7 && left >= 0 && !me ? 'hot' : ''}">${fmt(t.due_date)}</span> · ${leftText(left)} · ${done}/${total} palauttanut</div>
      ${t.description ? `<div class="desc">${esc(t.description)}</div>` : ''}</div>
    <label class="check"><input type="checkbox" data-id="${t.id}" ${me ? 'checked' : ''}>${me ? 'Tehty! 🎉' : 'Merkitse tehdyksi'}</label>
  </div>`;
}

function renderCal() {
  const y = S.calMonth.getFullYear(), m = S.calMonth.getMonth(), now = today();
  $('calTitle').textContent = MON[m][0].toUpperCase() + MON[m].slice(1) + ' ' + y;
  const first = new Date(y, m, 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  let h = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'].map(d => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const iso = isoOf(d), due = S.tasks.filter(t => t.due_date === iso), evs = eventsOn(iso);
    const cls = `day ${d.getMonth() !== m ? 'out' : ''} ${+d === +now ? 'today' : ''}`;
    if (due.length || evs.length) {
      const allDone = due.length && due.every(t => S.mine.has(t.id));
      const label = [due.length ? `${due.length} palautus` : '', evs.length ? evs.map(e => `${code(e.course_id)} ${e.title}`).join(', ') : ''].filter(Boolean).join(' · ');
      h += `<button class="${cls}" data-iso="${iso}" aria-pressed="${S.selDay === iso}" aria-label="${d.getDate()}.${d.getMonth() + 1}.: ${esc(label)}">
        <span class="n">${d.getDate()}</span>
        ${due.length ? `<span class="bang ${allDone ? 'ok' : ''}">${allDone ? '✓' : '!'}${due.length > 1 ? `<sup>${due.length}</sup>` : ''}</span>` : '<span class="spacer"></span>'}
        ${evs.map(e => `<span class="sem" style="background:${esc(courseOf(e.course_id).color)}">${esc(code(e.course_id))}</span>`).join('')}</button>`;
    } else h += `<div class="${cls}"><span class="n">${d.getDate()}</span></div>`;
  }
  $('cal').innerHTML = h;
  renderInfo();
}
const code = id => courseOf(id).name.split(' ')[0];
const eventsOn = iso => S.events.filter(e => e.start_date <= iso && e.end_date >= iso);
const range = e => e.start_date === e.end_date ? fmt(e.start_date) : `${fmt(e.start_date)}–${fmt(e.end_date)}`;
function renderInfo() {
  const due = S.selDay ? S.tasks.filter(t => t.due_date === S.selDay) : [];
  const evs = S.selDay ? eventsOn(S.selDay) : [];
  $('info').hidden = !due.length && !evs.length; if ($('info').hidden) return;
  const d = parse(S.selDay);
  $('info').innerHTML = `<div class="info-head"><h3>${due.length ? 'Palautus' : 'Ohjelma'} ${WD[d.getDay()]} ${fmt(S.selDay)}</h3><span class="spacer"></span><button class="btn" id="infoX">Sulje</button></div>`
    + evs.map(e => { const c = courseOf(e.course_id); return `<div class="info-item"><span class="sem big" style="background:${esc(c.color)}">${esc(code(e.course_id))}</span>
        <div><span class="tag" style="background:${esc(c.color)}">${esc(c.name)}</span>
          <h4>${esc(e.title)}</h4>
          <div class="meta">${range(e)}${e.place ? ' · ' + esc(e.place) : ''}</div></div></div>`; }).join('')
    + due.map(t => {
      const left = daysLeft(t.due_date), c = courseOf(t.course_id), me = S.mine.has(t.id), { done, total } = countOf(t.id);
      return `<div class="info-item">${pie(t.id, false)}
        <div><span class="tag" style="background:${esc(c.color)}">${esc(c.name)}</span>
          <h4>${esc(t.title)}</h4>
          <div class="meta">${leftText(left)} · ${done}/${total} palauttanut · ${me ? '<b class="green">Sinä: tehty ✓</b>' : '<b class="red">Sinä: kesken</b>'}</div>
          ${t.description ? `<div class="desc">${esc(t.description)}</div>` : ''}
        </div></div>`;
    }).join('');
  $('infoX').onclick = () => { S.selDay = null; renderCal(); };
}

function renderAlert() {
  const urgent = S.tasks.filter(t => !S.mine.has(t.id) && daysLeft(t.due_date) >= 0 && daysLeft(t.due_date) <= 7);
  if (!urgent.length || S.alertDismissed) $('kiire').hidden = true;
  else {
    const t = urgent[0];
    $('kiire').hidden = false;
    $('alertTitle').textContent = `${t.title} – palautus ${fmt(t.due_date)}`;
    $('alertMeta').textContent = `${leftText(daysLeft(t.due_date))} · ${courseOf(t.course_id).name}` + (urgent.length > 1 ? ` · +${urgent.length - 1} muuta` : '');
  }
  $('bellDot').textContent = urgent.length; $('bellDot').hidden = !urgent.length;
  $('notes').innerHTML = urgent.length
    ? urgent.map(t => `<div class="note">⏰ <b>Kiire on!</b> ${esc(t.title)}<small>Palautus ${fmt(t.due_date)} · ${leftText(daysLeft(t.due_date))}</small></div>`).join('')
    : '<div class="note">Ei kiireitä. Hyvä meno! ✨</div>';
}

// ── Ylläpito ───────────────────────────────────────────────────────────
function renderAdmin() {
  const sel = S.editCourse ? S.editCourse.color : ($('cColors').querySelector('input:checked')?.value || COLORS[S.courses.length % COLORS.length]);
  $('cColors').innerHTML = COLORS.map((c, i) => `<label><input type="radio" name="cColor" value="${c}" ${c === sel ? 'checked' : ''} aria-label="Väri ${i + 1}"><span style="background:${c}"></span></label>`).join('');
  $('courseList').innerHTML = S.courses.map(c => `<li><span class="sw" style="background:${esc(c.color)}"></span><span class="t">${esc(c.name)}</span>
    <button class="btn small" type="button" data-ec="${c.id}">Muokkaa</button><button class="btn small danger" type="button" data-dc="${c.id}">Poista</button></li>`).join('')
    || '<li><span class="meta">Ei kursseja.</span></li>';
  const cur = $('tCourse').value;
  $('tCourse').innerHTML = S.courses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  if (cur && S.courses.some(c => String(c.id) === cur)) $('tCourse').value = cur;
  $('tSave').disabled = !S.courses.length;
  $('taskList').innerHTML = S.tasks.map(t => `<li><span class="sw" style="background:${esc(courseOf(t.course_id).color)}"></span>
    <span class="t"><b>${fmt(t.due_date)}</b> ${esc(t.title)}</span>
    <button class="btn small" type="button" data-et="${t.id}">Muokkaa</button><button class="btn small danger" type="button" data-dt="${t.id}">Poista</button></li>`).join('')
    || `<li><span class="meta">${S.courses.length ? 'Ei tehtäviä.' : 'Lisää ensin kurssi.'}</span></li>`;
}
async function adminDo(p, okText) {
  const { error } = await p;
  if (error) return msg($('adminMsg'), errText(error), true), false;
  msg($('adminMsg'), okText); await load(); return true;
}
function resetCourseForm() { S.editCourse = null; $('cName').value = ''; $('courseFormTitle').textContent = 'Lisää kurssi'; $('cSave').textContent = 'Lisää kurssi'; $('cCancel').hidden = true; }
function resetTaskForm() { S.editTask = null; $('tTitle').value = ''; $('tDue').value = ''; $('tDesc').value = ''; $('taskFormTitle').textContent = 'Lisää tehtävä'; $('tSave').textContent = 'Lisää tehtävä'; $('tCancel').hidden = true; }
$('courseForm').onsubmit = async e => {
  e.preventDefault();
  const name = $('cName').value.trim(), color = $('cColors').querySelector('input:checked')?.value || COLORS[0];
  if (!name) return msg($('adminMsg'), 'Anna kurssille nimi.', true);
  const p = S.editCourse ? sb.from('omt_courses').update({ name, color }).eq('id', S.editCourse.id)
                         : sb.from('omt_courses').insert({ name, color, sort: S.courses.length });
  if (await adminDo(p, S.editCourse ? 'Kurssi tallennettu.' : 'Kurssi lisätty.')) resetCourseForm(), renderAdmin();
};
$('taskForm').onsubmit = async e => {
  e.preventDefault();
  const row = { course_id: Number($('tCourse').value), title: $('tTitle').value.trim(), due_date: $('tDue').value, description: $('tDesc').value.trim() || null };
  if (!row.title || !row.due_date) return msg($('adminMsg'), 'Anna tehtävälle nimi ja palautuspäivä.', true);
  const p = S.editTask ? sb.from('omt_tasks').update(row).eq('id', S.editTask.id) : sb.from('omt_tasks').insert(row);
  if (await adminDo(p, S.editTask ? 'Tehtävä tallennettu.' : 'Tehtävä lisätty.')) resetTaskForm();
};
$('cCancel').onclick = () => { resetCourseForm(); renderAdmin(); };
$('tCancel').onclick = resetTaskForm;
$('view-admin').onclick = async e => {
  const b = e.target.closest('button[data-ec],button[data-dc],button[data-et],button[data-dt]'); if (!b) return;
  if (b.dataset.ec) {
    const c = S.courses.find(x => x.id == b.dataset.ec); S.editCourse = c;
    $('cName').value = c.name; $('courseFormTitle').textContent = 'Muokkaa kurssia'; $('cSave').textContent = 'Tallenna'; $('cCancel').hidden = false;
    renderAdmin(); $('cName').focus();
  } else if (b.dataset.dc) {
    const c = S.courses.find(x => x.id == b.dataset.dc), n = S.tasks.filter(t => t.course_id === c.id).length;
    if (confirm(`Poistetaanko kurssi "${c.name}"${n ? ` ja sen ${n} tehtävää merkintöineen` : ''}?`)) await adminDo(sb.from('omt_courses').delete().eq('id', c.id), 'Kurssi poistettu.');
  } else if (b.dataset.et) {
    const t = S.tasks.find(x => x.id == b.dataset.et); S.editTask = t;
    $('tCourse').value = t.course_id; $('tTitle').value = t.title; $('tDue').value = t.due_date; $('tDesc').value = t.description || '';
    $('taskFormTitle').textContent = 'Muokkaa tehtävää'; $('tSave').textContent = 'Tallenna'; $('tCancel').hidden = false; $('tTitle').focus();
  } else if (b.dataset.dt) {
    const t = S.tasks.find(x => x.id == b.dataset.dt);
    if (confirm(`Poistetaanko tehtävä "${t.title}"?`)) await adminDo(sb.from('omt_tasks').delete().eq('id', t.id), 'Tehtävä poistettu.');
  }
};

// ── Asetukset ──────────────────────────────────────────────────────────
async function setPie(on) {
  const { error } = await sb.from('omt_members').update({ in_pie: on }).eq('id', S.user.id);
  return error;
}
$('meBtn').onclick = () => {
  $('pieBox').hidden = typeof S.me.in_pie !== 'boolean'; // piilossa, kunnes SQL 009 on ajettu
  $('sPie').checked = S.me.in_pie !== false;
  msg($('setMsg')); $('settings').showModal(); pushStatus();
  if (matchMedia('(pointer: coarse)').matches) document.activeElement?.blur(); // ei näppäimistöä puhelimessa heti auetessa
};
$('sPie').onchange = async () => {
  const on = $('sPie').checked; $('sPie').disabled = true; msg($('setMsg'));
  const error = await setPie(on);
  $('sPie').disabled = false;
  if (error) { $('sPie').checked = !on; return msg($('setMsg'), errText(error), true); }
  S.me.in_pie = on;
  msg($('setMsg'), on ? 'Merkintäsi näkyvät nyt piirakoissa.' : 'Merkintäsi eivät enää näy piirakoissa.');
  await refreshCounts(); render();
};

// ── Kiire-muistutus puhelimeen (Web Push; Edge Function omt-muistutukset) ──
const VAPID = 'BA68UQVRpspbkFT750ee_NvkKciSw31FdqmBLSfEenBBI_x0-mTHTYo_capDKTIjXUTxRs89ckBdNOlna4s1NDc';
const b64 = s => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
const enc = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const isIos = /iP(hone|ad|od)/.test(navigator.userAgent);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
async function currentSub() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
async function pushStatus() {
  const st = $('pushState');
  ['pushOn', 'pushTest', 'pushOff'].forEach(id => $(id).hidden = true);
  if (!pushSupported()) {
    st.textContent = isIos && !standalone
      ? 'iPhonessa lisää ensin sivu Koti-valikkoon (Jaa → Lisää Koti-valikkoon) ja avaa se sieltä.'
      : 'Tämä selain ei tue ilmoituksia.';
    return;
  }
  if (Notification.permission === 'denied') { st.textContent = 'Ilmoitukset on estetty selaimen asetuksista.'; return; }
  const on = Notification.permission === 'granted' && !!(await currentSub().catch(() => null)) && S.me.notify_push;
  st.textContent = on ? 'Käytössä tällä laitteella ✓' : 'Ei käytössä tällä laitteella.';
  $('pushOn').hidden = on; $('pushTest').hidden = !on; $('pushOff').hidden = !on;
}
$('pushOn').onclick = async () => {
  msg($('setMsg'));
  try {
    if ((await Notification.requestPermission()) !== 'granted') return pushStatus();
    const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register('sw.js'));
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID) }));
    const { error } = await sb.rpc('omt_push_subscribe', { p_endpoint: sub.endpoint, p_p256dh: enc(sub.getKey('p256dh')), p_auth: enc(sub.getKey('auth')) });
    if (error) throw error;
    S.me.notify_push = true;
    msg($('setMsg'), 'Muistutukset käytössä tällä laitteella.');
  } catch (e) {
    const noPerm = (e && e.name === 'NotAllowedError') || (!(e && e.code) && /denied|not allowed/i.test((e && e.message) || e));
    msg($('setMsg'), 'Käyttöönotto epäonnistui. ' + (noPerm ? 'Salli ilmoitukset selaimen asetuksista.' : errText(e)), true);
  }
  pushStatus();
};
$('pushTest').onclick = async () => {
  $('pushTest').disabled = true; msg($('setMsg'));
  const { data, error } = await sb.functions.invoke('clever-worker', { body: { test: true } });
  $('pushTest').disabled = false;
  if (error) return msg($('setMsg'), 'Testi epäonnistui: ' + errText(error), true);
  msg($('setMsg'), data && data.sent ? 'Testi-ilmoitus lähetetty. Sen pitäisi näkyä hetken kuluttua.' : 'Laitteita ei löytynyt. Ota muistutukset uudelleen käyttöön.', !(data && data.sent));
};
$('pushOff').onclick = async () => {
  msg($('setMsg'));
  const sub = await currentSub().catch(() => null);
  if (sub) { await sb.rpc('omt_push_unsubscribe', { p_endpoint: sub.endpoint }); await sub.unsubscribe().catch(() => {}); }
  msg($('setMsg'), 'Muistutukset poistettu käytöstä tällä laitteella.');
  pushStatus();
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// ── Navigointi ─────────────────────────────────────────────────────────
function setTab(t) {
  S.tab = t;
  document.querySelectorAll('.tab').forEach(x => x.setAttribute('aria-selected', x.dataset.tab === t));
  $('view-kurssit').hidden = t !== 'kurssit'; $('view-cal').hidden = t !== 'cal'; $('view-admin').hidden = t !== 'admin';
}
document.querySelectorAll('.tab').forEach(b => b.onclick = () => setTab(b.dataset.tab));
$('courses').onclick = e => {
  const b = e.target.closest('.course-btn'); if (!b) return;
  const k = Number(b.dataset.k); S.openCourses.has(k) ? S.openCourses.delete(k) : S.openCourses.add(k); renderCourses();
};
$('courses').onchange = e => { if (e.target.matches('input[data-id]')) toggleDone(e.target); };
$('cal').onclick = e => {
  const b = e.target.closest('button.day'); if (!b) return;
  S.selDay = S.selDay === b.dataset.iso ? null : b.dataset.iso; renderCal();
  if (S.selDay) $('info').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};
$('prev').onclick = () => { S.calMonth.setMonth(S.calMonth.getMonth() - 1); renderCal(); };
$('next').onclick = () => { S.calMonth.setMonth(S.calMonth.getMonth() + 1); renderCal(); };
$('alertX').onclick = () => { S.alertDismissed = true; $('kiire').hidden = true; };
const closePanel = () => { $('panel').classList.remove('open'); $('bellBtn').setAttribute('aria-expanded', false); };
$('bellBtn').onclick = () => { const o = $('panel').classList.toggle('open'); $('bellBtn').setAttribute('aria-expanded', o); };
document.addEventListener('click', e => { if (!e.target.closest('.menu')) closePanel(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('panel').classList.contains('open')) { closePanel(); $('bellBtn').focus(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me?.member) load(); });

// Käynnistys: onAuthStateChange laukaisee INITIAL_SESSION-tapahtuman, joka kutsuu boot()
