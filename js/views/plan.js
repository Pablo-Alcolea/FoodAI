// Week plan: lunch and dinner for each day, filled by hand or in one tap,
// and the shopping list that comes out of it.

import { data, ui, commit, setUI, refresh, toast } from '../store.js';
import { click, input, change } from '../lib/dom.js';
import { esc, formatQty, lowerFirst, norm, plural, uid } from '../lib/utils.js';
import { addDays, shortDate, todayISO, weekOf, weekdayName } from '../lib/dates.js';
import { icon, DISH } from '../ui/icons.js';
import { backButton, recipePhoto } from '../ui/components.js';
import { navigate } from '../router.js';
import { findRecipe } from '../domain/catalog.js';
import { MEALS } from '../domain/recipes.js';
import { expiryStatus, missingIngredients } from '../domain/fridge.js';
import {
  PLAN_MEALS, entryAt, isCooked, autoPlan, swapPlanned, planOptions, planShopping,
  addPlanShopping, placeInPlan, expiringNotPlanned, upcoming, slotPassed, logMeal, removeHistoryEntry, eatenAt, eatenElsewhere
} from '../domain/plan.js';

const WEEKS_AHEAD = 3;
const WEEKS_BACK = 1; // last week too, for the Sunday dinner you forgot to log
const PICKER_PAGE = 8;

const weekDays = () => weekOf(addDays(todayISO(), 7 * ui.planWeek));

function weekLabel(days) {
  if (ui.planWeek === 0) return 'This week';
  if (ui.planWeek === 1) return 'Next week';
  if (ui.planWeek === -1) return 'Last week';
  return `Week of ${shortDate(days[0])}`;
}

// ---- Changing the plan ----

function fillWeek() {
  const { plan, added } = autoPlan(data, weekDays());
  if (!added) {
    toast('Nothing left to fill. This week is already sorted.');
    return;
  }
  ui.planPick = null;
  commit((d) => { d.plan = plan; });
  toast(`${plural(added, 'meal', 'meals')} planned. What goes off first comes first.`);
}

function setSlot(date, meal, recipe) {
  ui.planPick = null;
  ui.planQ = '';
  commit((d) => { d.plan = placeInPlan(d.plan, { date, meal, recipeId: recipe.id }, uid); });
  toast(`${recipe.name} for ${weekdayName(date)}'s ${MEALS[meal].toLowerCase()}. Decision made.`);
}

function removeSlot(entry) {
  commit((d) => { d.plan = d.plan.filter((p) => p.id !== entry.id); });
}

// ---- Logging what you ate (slots whose time is over) ----

function consumeNote() {
  return ui.logConsume ? ' One serving is out of your fridge.' : '';
}

/** Log a recipe in a past slot. */
function logSlot(date, meal, recipe) {
  ui.planPick = null;
  ui.planQ = '';
  let points = 0;
  commit((d) => { points = logMeal(d, recipe, date, meal, { consume: ui.logConsume, makeId: uid }); });
  toast(`Logged ${lowerFirst(recipe.name)} for ${weekdayName(date)}'s ${MEALS[meal].toLowerCase()}. +${points} points. Better late than never.${consumeNote()}`);
}

/** A planned meal whose time is over: yes, you ate it. */
function ateIt(entry, recipe) {
  let points = 0;
  commit((d) => { points = logMeal(d, recipe, entry.date, entry.meal, { consume: ui.logConsume, makeId: uid }); });
  toast(`Logged. ${recipe.name} counts for that day. +${points} points.${consumeNote()}`);
}

/** Take a meal off what you ate (it was logged by mistake). Its points go too; the fridge is not refilled. */
function removeEaten(h) {
  commit((d) => removeHistoryEntry(d, h.id));
  toast(h.points ? `Taken off what you ate, with its ${h.points} points. Your fridge stays as it is.` : 'Taken off what you ate. Your fridge stays as it is.');
}

function swapSlot(entry) {
  const next = swapPlanned(data, entry, weekDays(), new Set(ui.planSwapped));
  if (!next) { toast("That's every recipe that fits. The fridge has spoken."); return; }
  ui.planSwapped = [...ui.planSwapped, entry.recipeId];
  commit((d) => { d.plan = d.plan.map((p) => (p.id === entry.id ? { ...p, recipeId: next.id } : p)); });
  toast(`Swapped for ${next.name}.`);
}

function clearWeek(days) {
  const today = todayISO();
  const week = new Set(days);
  ui.confirmClearPlan = false;
  // Past days stay: they're what you planned, not what's coming.
  commit((d) => { d.plan = d.plan.filter((p) => !week.has(p.date) || p.date < today || isCooked(p, d.history)); });
  toast('Week cleared. A blank page, like a clean fridge.');
}

function addToList(rows) {
  commit((d) => addPlanShopping(d, rows, uid));
  toast(`${plural(rows.length, 'item', 'items')} on your shopping list. Future you says thanks.`);
}

// ---- Pieces ----

function thumb(recipe) {
  return `<span class="pthumb" style="background:${recipe.tint}">${DISH}${recipePhoto(recipe)}</span>`;
}

/** One line under the recipe: cooked, ready, or what you still need. */
function slotStatus(entry, recipe, past, needs) {
  const h = data.history.find((x) => x.date === entry.date && x.recipeId === entry.recipeId);
  if (h) return `<span class="pstat ok">${icon('check', 'i s')}${h.logged ? 'Logged' : 'Cooked'}</span>`;
  if (past) return '<span class="pstat">Not logged. Did you eat it?</span>';
  const buy = needs.filter((n) => n.recipes.includes(recipe.name));
  if (!buy.length) return `<span class="pstat ok">${icon('fridge', 'i s')}All in your fridge</span>`;
  const onList = buy.every((n) => data.shopping.some((s) => norm(s.name) === norm(n.name)));
  if (onList) return `<span class="pstat">${icon('cart', 'i s')}On your shopping list</span>`;
  return `<span class="pstat warn">Buy: ${esc(buy.map((n) => n.name.toLowerCase()).join(', '))}</span>`;
}

/** A meal eaten in this slot without being planned (cooked from home, or logged). */
function eatenSlot(h, label) {
  const recipe = findRecipe(h.recipeId);
  return `<div class="pslot cooked">
    <button class="pmain" ${recipe ? click(() => navigate(`recipe/${recipe.id}`)) : 'disabled'}>
      ${recipe ? thumb(recipe) : ''}
      <span class="ptxt"><span class="pmeal">${label}</span><span class="pname">${esc(recipe?.name || 'Recipe')}</span>
        <span class="pstat ok">${icon('check', 'i s')}${h.logged ? 'Logged' : 'Cooked'}</span></span>
    </button>
    <div class="ptools"><button class="mini" aria-label="Take ${esc(recipe?.name || 'this meal')} off what you ate" ${click(() => removeEaten(h))}>${icon('x')}</button></div>
  </div>`;
}

function slot(date, meal, needs) {
  const entry = entryAt(data.plan, date, meal);
  const passed = slotPassed(date, meal);
  const past = date < todayISO();
  const label = MEALS[meal];
  const picking = ui.planPick?.date === date && ui.planPick?.meal === meal;
  const eaten = eatenAt(data, date, meal);
  if (!entry && eaten.length) return eatenSlot(eaten[0], label);
  if (!entry) {
    const action = passed ? 'Log what you ate' : `Add ${label.toLowerCase()}`;
    return `<div class="pslot free${picking ? ' on' : ''}${passed ? ' log' : ''}">
      <button class="paddbtn" id="add-${date}-${meal}" aria-expanded="${picking}"
        ${click(() => setUI({ planPick: picking ? null : { date, meal }, planQ: '', planShow: PICKER_PAGE }))}>
        ${icon(picking ? 'x' : passed ? 'pot' : 'plus', 'i s')}<span class="ptxt"><span class="pmeal">${label}</span><span>${picking ? 'Cancel' : action}</span></span>
      </button></div>`;
  }
  const recipe = findRecipe(entry.recipeId);
  if (!recipe) {
    return `<div class="pslot"><span class="ptxt"><span class="pmeal">${label}</span><span class="pstat">This recipe no longer exists</span></span>
      <button class="mini" aria-label="Remove from the plan" ${click(() => removeSlot(entry))}>${icon('trash')}</button></div>`;
  }
  const cooked = isCooked(entry, data.history);
  let tools;
  if (cooked) {
    const h = data.history.find((x) => x.date === entry.date && x.recipeId === entry.recipeId);
    tools = `<button class="mini" aria-label="Take ${esc(recipe.name)} off what you ate" ${click(() => removeEaten(h))}>${icon('x')}</button>`;
  } else if (passed) {
    tools = `<button class="mini ok" aria-label="I ate ${esc(recipe.name)}: log it" ${click(() => ateIt(entry, recipe))}>${icon('check')}</button>
      <button class="mini" aria-label="Remove ${esc(recipe.name)} from the plan" ${click(() => removeSlot(entry))}>${icon('x')}</button>`;
  } else {
    tools = `<button class="mini" aria-label="Swap ${esc(recipe.name)} for another recipe" ${click(() => swapSlot(entry))}>${icon('rotate')}</button>
      <button class="mini" aria-label="Remove ${esc(recipe.name)} from the plan" ${click(() => removeSlot(entry))}>${icon('x')}</button>`;
  }
  return `<div class="pslot${cooked ? ' cooked' : ''}">
    <button class="pmain" ${click(() => navigate(`recipe/${recipe.id}`))}>
      ${thumb(recipe)}
      <span class="ptxt"><span class="pmeal">${label}</span><span class="pname">${esc(recipe.name)}</span>${slotStatus(entry, recipe, passed, needs)}</span>
    </button>
    <div class="ptools">${tools}</div>
  </div>`;
}

/** Back to the first page; the list gets shorter, so bring the picker back into view. */
function showLess() {
  setUI({ planShow: PICKER_PAGE });
  document.querySelector('.ppicker')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

/** Recipe chooser for one empty slot. */
function picker(date, meal, days) {
  const log = slotPassed(date, meal);
  const all = planOptions(data, date, meal, ui.planQ, days);
  const options = all.slice(0, ui.planShow);
  const left = all.length - options.length;
  const when = date === todayISO() ? 'today' : `on ${weekdayName(date)}`;
  return `<div class="ppicker">
    ${log ? `<p class="plogtitle">What did you have for ${MEALS[meal].toLowerCase()} ${when}?</p>
      <label class="checkwrap"><input type="checkbox" id="log-consume" ${ui.logConsume ? 'checked' : ''}
        ${change((e) => setUI({ logConsume: e.target.checked }))}>Take one serving out of my fridge</label>` : ''}
    <label class="field"><span>${log ? 'Find the recipe' : `Pick a ${MEALS[meal].toLowerCase()} for ${weekdayName(date)}`}</span>
      <input id="plan-q" type="search" autocomplete="off" placeholder="Search by name or ingredient" value="${esc(ui.planQ)}"
        ${input((e) => { ui.planQ = e.target.value; ui.planShow = PICKER_PAGE; refresh(); })}></label>
    ${options.length ? `<ul class="popts">${options.map((r) => {
      const missing = missingIngredients(r, data.fridge).length;
      return `<li><button class="popt" ${click(() => (log ? logSlot(date, meal, r) : setSlot(date, meal, r)))}>
        ${thumb(r)}
        <span class="ptxt"><span class="pname">${esc(r.name)}</span>
          <span class="pstat">${r.minutes} min · ${r.nutrition.kcal} kcal</span>
          ${log ? '' : `<span class="pstat ${missing ? 'warn' : 'ok'}">${missing ? `${plural(missing, 'thing', 'things')} to buy` : 'All in your fridge'}</span>`}</span>
      </button></li>`;
    }).join('')}</ul>
    ${left || options.length > PICKER_PAGE ? `<div class="ppmore">
      ${left ? `<button class="btn" id="plan-more" ${click(() => setUI({ planShow: ui.planShow + PICKER_PAGE }))}>${icon('chevron')}Show more <span class="count">${left} more</span></button>` : ''}
      ${options.length > PICKER_PAGE ? `<button class="btn ghost" id="plan-less" ${click(showLess)}>${icon('chevron', 'i', 'transform:rotate(180deg)')}Show less</button>` : ''}
    </div>` : ''}` : `<p class="muted">${ui.planQ ? 'No recipe matches that. Try an ingredient instead.' : 'No recipes left for this slot.'}</p>`}
  </div>`;
}

function dayRow(date, today, needs, days) {
  const past = date < today;
  const picking = ui.planPick?.date === date;
  const also = eatenElsewhere(data, date).map((h) => {
    const name = findRecipe(h.recipeId)?.name;
    return name ? `${esc(name)}${MEALS[h.meal] ? ` (${MEALS[h.meal].toLowerCase()})` : ''}` : '';
  }).filter(Boolean);
  return `<li class="pday${date === today ? ' today' : ''}${past ? ' past' : ''}">
    <div class="pdate"><b>${weekdayName(date)}</b><span>${shortDate(date)}${date === today ? ' · Today' : ''}</span></div>
    <div class="pslots">${PLAN_MEALS.map((m) => slot(date, m, needs)).join('')}</div>
    ${also.length ? `<p class="palso">${icon('check', 'i s')}Also ate: ${also.join(', ')}</p>` : ''}
    ${picking ? picker(date, ui.planPick.meal, days) : ''}
  </li>`;
}

/** Side panel: everything the planned meals need that isn't in the fridge or on the list yet. */
function shoppingPanel(rows, needsAll) {
  const planned = upcoming(data);
  let body;
  if (!planned.length) {
    body = '<p class="muted">Plan a few meals and we work out what to buy. Maths is on us.</p>';
  } else if (!rows.length) {
    body = `<p class="muted">${needsAll.length
      ? "Everything the plan needs is already on your shopping list."
      : 'Your fridge covers every planned meal. Look at you, all organised.'}</p>
      ${needsAll.length ? `<div class="actions" style="margin-top:14px"><button class="btn" ${click(() => navigate('shopping'))}>${icon('cart')}Open shopping list</button></div>` : ''}`;
  } else {
    body = `<ul class="shop">${rows.map((r) => `<li><span class="txt"><b>${esc(r.name)}</b>
        <span>${formatQty(r.qty, r.unit)} · for ${esc(r.recipes.map(lowerFirst).join(', '))}</span></span></li>`).join('')}</ul>
      <div class="actions" style="margin-top:14px">
        <button class="btn primary" ${click(() => addToList(rows))}>${icon('cart')}Add ${plural(rows.length, 'item', 'items')} to the list</button>
        <button class="btn ghost" ${click(() => navigate('shopping'))}>See the list</button>
      </div>`;
  }
  return `<div class="panel">
    <h2>Shopping for the plan</h2>
    <p class="muted" style="margin:-6px 0 14px">${planned.length
      ? `${plural(planned.length, 'meal', 'meals')} to cook from today. We count what's in your fridge, what expires before the day and what's already on the list.`
      : 'Nothing planned from today yet.'}</p>
    ${body}
  </div>`;
}

export function planView() {
  const today = todayISO();
  const days = weekDays();
  const inWeek = data.plan.filter((p) => days.includes(p.date));
  const open = days.filter((d) => d >= today).length * PLAN_MEALS.length;
  const filled = inWeek.filter((p) => p.date >= today).length;
  const canClear = inWeek.some((p) => p.date >= today && !isCooked(p, data.history));
  const needsAll = planShopping(data, { countList: false });
  const rows = planShopping(data);
  const soon = data.fridge.filter((i) => expiryStatus(i)?.level === 'soon');
  const forgotten = ui.planWeek === 0 ? expiringNotPlanned(data, soon) : [];

  return `<section aria-labelledby="h-plan">
    ${backButton()}
    <div class="headrow">
      <div><h1 id="h-plan">Week plan</h1>
        <p class="sub">Lunch and dinner sorted for the week, and the shopping list comes out of it.</p></div>
      <div class="actions">
        <button class="btn primary" ${open && filled < open ? '' : 'disabled'} ${click(fillWeek)}>${icon('hat')}${filled ? 'Fill the gaps' : 'Plan my week'}</button>
        ${canClear ? `<button class="btn ghost" ${click(() => setUI({ confirmClearPlan: true }))}>${icon('trash')}Clear</button>` : ''}
      </div>
    </div>
    ${ui.confirmClearPlan && canClear ? `<div class="note warn" role="alert">${icon('alert', 'i s')}
      <span style="flex:1">Clear the meals planned from today on? What you already cooked stays.</span>
      <button class="btn" ${click(() => clearWeek(days))}>Clear week</button>
      <button class="btn ghost" ${click(() => setUI({ confirmClearPlan: false }))}>Keep it</button></div>` : ''}
    <div class="split">
      <div class="main">
        <div class="weeknav">
          <button class="mini" aria-label="Previous week" ${ui.planWeek <= -WEEKS_BACK ? 'disabled' : ''} ${click(() => setUI({ planWeek: ui.planWeek - 1, planPick: null, confirmClearPlan: false }))}>${icon('back')}</button>
          <h2>${weekLabel(days)}</h2>
          <button class="mini" aria-label="Next week" ${ui.planWeek >= WEEKS_AHEAD ? 'disabled' : ''} ${click(() => setUI({ planWeek: ui.planWeek + 1, planPick: null, confirmClearPlan: false }))}>${icon('next')}</button>
          <span class="count" style="margin-left:auto">${shortDate(days[0])} – ${shortDate(days[6])}${open ? ` · ${filled} of ${open} planned` : ''}</span>
        </div>
        ${!inWeek.length && open ? `<div class="note">${icon('calendar', 'i s')}<span>An empty week. Tap <b>Plan my week</b> and we fill it with what's in your fridge, starting with what goes off first. Or add meals one by one.</span></div>` : ''}
        ${forgotten.length ? `<div class="note warn">${icon('alert', 'i s')}<span>Expiring soon and not in the plan: <b>${esc(forgotten.map((i) => i.name).join(', '))}</b>. Swap a meal or add one that uses them.</span></div>` : ''}
        <ul class="pdays">${days.map((d) => dayRow(d, today, needsAll, days)).join('')}</ul>
      </div>
      <aside class="side">${shoppingPanel(rows, needsAll)}</aside>
    </div>
  </section>`;
}
