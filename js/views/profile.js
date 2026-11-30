import { data, ui, commit, setUI, refresh, replaceData, toast } from '../store.js';
import { click, submit, change, input } from '../lib/dom.js';
import { esc } from '../lib/utils.js';
import { todayISO } from '../lib/dates.js';
import { icon } from '../ui/icons.js';
import { chip } from '../ui/components.js';
import { navigate } from '../router.js';
import { LEVELS, GOALS, levelProgress, currentStreak, totalsOn, weekKcal } from '../domain/stats.js';
import { personalTargets, hasBody, ACTIVITY, SEX } from '../domain/health.js';
import { demoData } from '../domain/demo.js';
import { emptyData } from '../store.js';
import { THEMES, applyTheme } from '../ui/theme.js';

function exportData() {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `foodai-backup-${todayISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importData(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || !Array.isArray(parsed.fridge) || !Array.isArray(parsed.history)) throw new Error('bad file');
    replaceData({ ...emptyData(), ...parsed });
    toast('Backup restored');
  } catch {
    toast('That file is not a FoodAI backup');
  }
}

// ---- Profile details: everything is a draft (ui.draft) until "Save changes". ----
// The macro tracker switch and the light/dark theme are settings and still apply at once.

const DRAFT_KEYS = ['name', 'diet', 'goal', 'height', 'weight', 'age', 'sex', 'activity'];
const BODY_LIMITS = { height: [120, 230], weight: [30, 250], age: [12, 100] };

/** Current value of a profile field: the unsaved edit if there is one, otherwise the saved value. */
function val(key) {
  return ui.draft && key in ui.draft ? ui.draft[key] : data.profile[key];
}

function isDirty() {
  return !!ui.draft && DRAFT_KEYS.some((k) => k in ui.draft && String(ui.draft[k] ?? '').trim() !== String(data.profile[k] ?? ''));
}

/** Chips: change the draft and re-render to show the new selection. */
function setDraft(key, value) {
  setUI({ draft: { ...(ui.draft || {}), [key]: value } });
}

/** Text fields: keep what is typed without re-rendering, except the first time, to show the save bar. */
function typeDraft(e) {
  if (!e.target.name) return;
  const wasDirty = isDirty();
  ui.draft = { ...(ui.draft || {}), [e.target.name]: e.target.value };
  if (wasDirty !== isDirty()) refresh();
}

function readNumber(key) {
  const raw = String(val(key) ?? '').trim().replace(',', '.');
  if (!raw) return { value: null };
  const n = Number(raw);
  const [min, max] = BODY_LIMITS[key];
  if (!Number.isFinite(n) || n < min || n > max) return { error: `Check the ${key}: it should be between ${min} and ${max}.` };
  return { value: Math.round(n) };
}

function saveProfile() {
  if (!isDirty()) { toast('Nothing new to save.'); return; }
  const body = {};
  for (const key of Object.keys(BODY_LIMITS)) {
    const r = readNumber(key);
    if (r.error) { toast(r.error); document.getElementById(`body-${key}`)?.focus(); return; }
    body[key] = r.value;
  }
  const hadTargets = hasBody(data.profile);
  const next = { name: String(val('name') ?? '').trim(), diet: val('diet'), goal: val('goal'), sex: val('sex'), activity: val('activity'), ...body };
  ui.draft = null;
  commit((d) => Object.assign(d.profile, next));
  toast(!hadTargets && hasBody(data.profile) ? 'Saved. Your targets are now personal.' : 'Profile saved.');
}

function discardProfile() {
  setUI({ draft: null });
  toast('Changes discarded.');
}

/** Body form. Enter in any field saves the whole profile. */
function bodyPanel(goal) {
  const field = (k, label, unit) => `<label class="field small" for="body-${k}">${label} (${unit})
    <input id="body-${k}" name="${k}" inputmode="numeric" value="${esc(String(val(k) ?? ''))}" autocomplete="off"></label>`;
  return `<div class="panel" style="grid-column:1/-1">
    <h2>About you</h2>
    <p class="muted" style="margin:-6px 0 12px">Optional. With your height and weight we calculate calories and protein for you, not for an average person.</p>
    <form class="addform" style="margin-bottom:12px" ${submit(saveProfile)} ${input(typeDraft)}>
      <div class="fields">${field('height', 'Height', 'cm')}${field('weight', 'Weight', 'kg')}${field('age', 'Age', 'years')}</div>
      <button class="sr" type="submit" tabindex="-1">Save changes</button>
    </form>
    <p class="flabel">Sex (used in the calorie formula)</p>
    <div class="chips">${Object.entries(SEX).map(([v, s]) => chip(s.label, val('sex') === v, () => setDraft('sex', v))).join('')}</div>
    <p class="flabel" style="margin-top:14px">How active are you?</p>
    <div class="chips">${Object.entries(ACTIVITY).map(([v, a]) => chip(a.label, val('activity') === v, () => setDraft('activity', v))).join('')}</div>
    <p class="muted" style="margin-top:12px">${goal.personal
      ? `Your daily target: <b>${goal.kcal} kcal</b> and <b>${goal.protein} g</b> of protein. It's an estimate, not medical advice.`
      : 'Add your height and weight to get your own daily targets.'}</p>
  </div>`;
}

/** Save / Discard. Sticky at the top while there are unsaved changes, and always at the end of the form. */
function saveBar(dirty, sticky) {
  if (sticky && !dirty) return '';
  return `<div class="${sticky ? 'savebar' : 'saverow'}"${sticky ? ' role="region" aria-label="Unsaved changes"' : ''}>
    ${dirty ? `<span class="savenote">${icon('alert', 'i s')}You have unsaved changes</span>` : '<span class="muted">All changes saved.</span>'}
    <div class="actions">
      ${dirty ? `<button class="btn ghost" ${click(discardProfile)}>Discard</button>` : ''}
      <button class="btn primary" ${dirty ? '' : 'disabled'} ${click(saveProfile)}>${icon('check')}Save changes</button>
    </div>
  </div>`;
}

function macroRow(iconName, label, value, goal, color) {
  const pct = Math.min(100, Math.round((value / goal) * 100));
  return `<div class="mrow"><div class="lab"><span>${icon(iconName, 'i s')}${label}</span><b>${value} / ${goal} g</b></div>
    <div class="bar"><div style="width:${pct}%;background:${color}"></div></div></div>`;
}

export function profileView() {
  const p = data.profile;
  const { lvl, pct, toNext } = levelProgress(data.xp);
  const goal = personalTargets(p);
  const today = totalsOn(data.history, todayISO());
  const week = weekKcal(data.history);
  const streak = currentStreak(data.history);
  const initial = (String(val('name') || '') || 'You').charAt(0).toUpperCase();
  const dirty = isDirty();
  const max = Math.max(goal.kcal, ...week.map((w) => w.kcal));

  return `<section aria-labelledby="h-prof">
    <h1 id="h-prof" class="sr">Your profile</h1>
    ${saveBar(dirty, true)}
    <div class="headrow" style="align-items:center">
      <div style="display:flex;align-items:center;gap:16px">
        <span class="avatar" aria-hidden="true">${esc(initial)}</span>
        <form class="namefield" ${submit(saveProfile)} ${input(typeDraft)}>
          <label class="sr" for="profile-name">Your name</label>
          <input id="profile-name" name="name" value="${esc(String(val('name') ?? ''))}" placeholder="Your name" autocomplete="given-name">
        </form>
      </div>
      <button class="pill" ${click(() => navigate('calendar'))}>${icon('flame')}${streak}-day streak</button>
    </div>

    <div class="pgrid">
      <div class="panel">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:4px">
          ${icon('hat', 'i', 'width:34px;height:34px')}
          <div><p class="eyebrow" style="margin:0">Your cooking level</p><h2 style="margin:0">${LEVELS[lvl].name}</h2></div>
          <span class="count" style="margin-left:auto">${data.xp} points</span>
        </div>
        <div class="bar" style="margin-top:14px" role="progressbar" aria-label="Progress to the next level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><div style="width:${pct}%;background:var(--accent)"></div></div>
        <p class="muted" style="margin-top:8px">${lvl < 3 ? `${toNext} more points to reach ${LEVELS[lvl + 1].name}.` : 'Top level reached. You are a chef. Put it on your CV.'}</p>
        <div class="lvls">${[1, 2, 3].map((n) => `<div class="lv${n < lvl ? ' done' : n === lvl ? ' cur' : ''}"><span>${LEVELS[n].name}</span>
          <small>${n < lvl ? 'Completed' : `${n === lvl ? 'Your level' : 'Locked'} · ${LEVELS[n].desc}`}</small></div>`).join('')}</div>
        <p class="muted" style="margin-top:14px">Every recipe you finish earns points. When you level up, harder recipes unlock.</p>
      </div>

      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:baseline"><h2 style="margin:0">Today's macros</h2><span class="count">${today.kcal} / ${goal.kcal} kcal</span></div>
        ${p.tracker ? `
          ${macroRow('egg', 'Protein', today.protein, goal.protein, 'var(--green)')}
          ${macroRow('cube', 'Carbs', today.carbs, goal.carbs, 'var(--orange)')}
          ${macroRow('drop', 'Fat', today.fat, goal.fat, 'var(--blue)')}
          <p class="flabel" style="margin-top:22px">This week (kcal from FoodAI meals)</p>
          <div class="week">${week.map((w) => `<div class="wcol"><span class="wval">${w.kcal || ''}</span>
            <div class="wbar${w.isToday ? ' today' : ''}" style="height:${w.kcal ? Math.max(6, Math.round((w.kcal / max) * 120)) : 2}px"></div>
            <span class="wlab">${'MTWTFSS'[week.indexOf(w)]}</span></div>`).join('')}</div>`
        : '<p class="muted" style="margin-top:14px">The macro tracker is off. Turn it on below if you want to follow what you eat.</p>'}
      </div>

      <div class="panel">
        <h2>Your diet</h2>
        <div class="chips">${[['omni', 'I eat everything'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan']].map(([v, l]) => chip(l, val('diet') === v, () => setDraft('diet', v))).join('')}</div>
        <p class="muted" style="margin-top:10px">We only suggest recipes that fit your diet.</p>
      </div>

      <div class="panel">
        <h2>Your goal</h2>
        <div class="chips">${Object.entries(GOALS).map(([v, g]) => chip(g.label, val('goal') === v, () => setDraft('goal', v))).join('')}</div>
        <p class="muted" style="margin-top:10px">${goal.personal ? 'Your' : 'General'} daily target: ${goal.kcal} kcal · ${goal.protein} g protein · ${goal.carbs} g carbs · ${goal.fat} g fat</p>
        <button class="setrow" style="margin-top:14px" aria-pressed="${p.tracker}" ${click(() => commit((d) => { d.profile.tracker = !d.profile.tracker; }))}>
          <span>Macro tracker<small>Shows protein, carbs and fat on every recipe</small></span>
          <span class="switch${p.tracker ? ' on' : ''}" aria-hidden="true"><i></i></span></button>
      </div>

      ${bodyPanel(goal)}

      <div style="grid-column:1/-1">${saveBar(dirty, false)}</div>

      <div class="panel" style="grid-column:1/-1">
        <h2>Appearance</h2>
        <div class="chips">${Object.entries(THEMES).map(([v, l]) => chip(l, (p.theme || 'light') === v, () => { applyTheme(v); commit((d) => { d.profile.theme = v; }); })).join('')}</div>
        <p class="muted" style="margin-top:10px">Dark mode is easier on the eyes at night, and on 2 am snack runs.</p>
      </div>

      <div class="panel" style="grid-column:1/-1">
        <h2>Your data</h2>
        <p class="muted" style="margin:-6px 0 14px">Everything is saved in this browser only. Make a backup to move it to another device.</p>
        <div class="actions">
          <button class="btn" ${click(exportData)}>${icon('download')}Download backup</button>
          <label class="btn" style="cursor:pointer">${icon('upload')}Restore backup<input class="sr" type="file" accept="application/json,.json" ${change(importData)}></label>
          <button class="btn" ${click(() => { replaceData(demoData(p.name || 'Alex')); toast('Demo data loaded'); })}>Load demo data</button>
          ${ui.confirmReset
            ? `<span class="confirm">Delete everything?
                <button class="btn danger" ${click(() => { replaceData(emptyData()); setUI({ confirmReset: false }); toast('All data deleted. A fresh start, like a clean fridge.'); navigate('home'); })}>Yes, delete</button>
                <button class="btn ghost" ${click(() => setUI({ confirmReset: false }))}>Cancel</button></span>`
            : `<button class="btn ghost" ${click(() => setUI({ confirmReset: true }))}>${icon('trash')}Delete all data</button>`}
        </div>
      </div>
    </div>
  </section>`;
}
