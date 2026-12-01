import { data, ui, replaceData, setUI, toast } from '../store.js';
import { click } from '../lib/dom.js';
import { esc, lowerFirst } from '../lib/utils.js';
import { longDate, todayISO } from '../lib/dates.js';
import { icon } from '../ui/icons.js';
import { recipeCard, emptyState } from '../ui/components.js';
import { navigate } from '../router.js';
import { suggestWithSwaps, swapFor, lastCooked, MEALS, mealForNow } from '../domain/recipes.js';
import { currentStreak, totalsOn, entriesOn } from '../domain/stats.js';
import { expiryStatus } from '../domain/fridge.js';
import { findRecipe } from '../domain/catalog.js';
import { demoData } from '../domain/demo.js';
import { goalLine, healthyThisWeek, hasBody, WEEKLY_HEALTHY_GOAL, personalTargets, rangeStatus } from '../domain/health.js';
import { GOALS } from '../domain/stats.js';
import { homeTip } from '../domain/tips.js';
import { entryAt, isCooked } from '../domain/plan.js';

/** What the week plan says for this meal today, if anything. */
function plannedToday(meal) {
  const entry = entryAt(data.plan, todayISO(), meal);
  const recipe = entry && !isCooked(entry, data.history) && findRecipe(entry.recipeId);
  if (!recipe) return '';
  return `<div class="note plan">${icon('calendar', 'i s')}<span style="flex:1">On your plan for ${MEALS[meal].toLowerCase()}: <b>${esc(recipe.name)}</b>. Past you already decided.</span>
    <button class="addb" ${click(() => navigate(`recipe/${recipe.id}`))}>Open recipe</button>
    <button class="addb" ${click(() => navigate('plan'))}>Week plan</button></div>`;
}

function welcome() {
  return `<section aria-labelledby="h-home">
    <div class="hero"><div>
      <p class="eyebrow">${longDate(todayISO())}</p>
      <h1 id="h-home">Welcome to FoodAI</h1>
      <p class="sub">Tell us what's in your fridge and we'll tell you what to cook. No judgement about that old yogurt.</p>
    </div></div>
    ${emptyState('fridge', 'Your fridge is empty, or we just haven\'t met yet. Snap a photo of it or of a receipt, or add things by hand.',
      `<button class="btn primary" ${click(() => navigate('scan'))}>${icon('camera')}Scan my fridge</button>
       <button class="btn" ${click(() => { setUI({ fridgeForm: true }); navigate('fridge'); })}>${icon('plus')}Add by hand</button>
       <button class="btn ghost" ${click(() => { replaceData(demoData(data.profile.name || 'Alex')); toast('Demo data loaded'); })}>Load demo data</button>`)}
  </section>`;
}

/** Swap the suggestion in grid position `index` for a similar one. */
function swapSuggestion(index, shown, meal) {
  const current = shown[index];
  const swappedAway = new Set([...ui.swaps.map((s) => s.from), current.id]);
  const next = swapFor(data, current, new Set(shown.map((r) => r.id)), swappedAway, meal);
  if (!next) { toast("That's every recipe that fits right now. Your fridge has spoken."); return; }
  setUI({ swaps: [...ui.swaps, { from: current.id, to: next.id }], swappedIn: next.id });
  setTimeout(() => { ui.swappedIn = null; }, 700); // animate once, not on every re-render
  toast(`Swapped for ${next.name}. Fresh idea, same fridge.`);
}

const EMPTY_MEAL = {
  breakfast: 'No breakfast ideas with what you have. Coffee is not breakfast, but we get it.',
  lunch: 'Your fridge and our lunch recipes are not talking right now.',
  dinner: 'Your fridge and our dinner recipes are not talking right now.',
  snack: 'No snack ideas right now. Plan B: a piece of fruit.'
};

/** Breakfast / Lunch / Dinner / Snacks tabs over the suggestions. */
function mealTabs(meal) {
  return `<div class="mealtabs" role="group" aria-label="Show ideas for">
    ${Object.entries(MEALS).map(([k, l]) => `<button class="mealtab${k === meal ? ' on' : ''}" id="meal-${k}" aria-pressed="${k === meal}"
      ${click(() => setUI({ meal: k }))}>${l}</button>`).join('')}
  </div>`;
}

const RING_R = 52;
const RING_LEN = 2 * Math.PI * RING_R;

/** One macro bar: soft while you're under, green with a tick when you're in range, orange when over. */
function todayMacro(iconName, label, value, target) {
  const status = rangeStatus(value, target);
  const pct = Math.min(100, Math.round((value / target) * 100));
  const color = { under: 'var(--green-ring)', in: 'var(--green)', over: 'var(--orange)' }[status];
  return `<div class="tm">
    <div class="lab"><span>${icon(iconName, 'i s')}${label}</span>
      ${status === 'in' ? `<span class="inrange">${icon('check', 'i s')}${value} / ${target} g</span>` : `<span>${value} / ${target} g</span>`}</div>
    <div class="bar" role="progressbar" aria-label="${label} today" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${value}"><div style="width:${pct}%;background:${color}"></div></div>
  </div>`;
}

/** Fitia-style daily summary: calories ring against today's target plus the three macros. */
function todayCard() {
  const p = data.profile;
  const t = personalTargets(p);
  const eaten = totalsOn(data.history, todayISO());
  const meals = entriesOn(data.history, todayISO()).length;
  const status = rangeStatus(eaten.kcal, t.kcal);
  const left = t.kcal - eaten.kcal;
  const offset = RING_LEN * (1 - Math.min(1, eaten.kcal / t.kcal));
  const line = !meals ? 'Nothing cooked yet today. The pans are waiting.'
    : status === 'in' ? 'Right on target today. Nailed it.'
    : status === 'over' ? 'Above your target today. No drama: it evens out over the week.'
    : `${meals} ${meals === 1 ? 'meal' : 'meals'} cooked with FoodAI. Room for something good.`;
  return `<div class="today">
    <div class="todayhead"><h2>Today</h2><button class="linkbtn" ${click(() => navigate('profile'))}>${t.personal ? 'Your targets' : 'Set your targets'}</button></div>
    <div class="todaybody">
      <div class="ring" role="img" aria-label="${eaten.kcal} of ${t.kcal} kcal eaten today">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle class="track" cx="60" cy="60" r="${RING_R}"/>
          <circle class="fill${status === 'over' ? ' over' : ''}" cx="60" cy="60" r="${RING_R}" stroke-dasharray="${RING_LEN.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/>
        </svg>
        <div class="ringtxt" aria-hidden="true"><b>${Math.abs(left)}</b><span>${left >= 0 ? 'kcal left' : 'kcal over'}</span></div>
      </div>
      <div class="tmacros">
        <p class="muted">${eaten.kcal} of ${t.kcal} kcal</p>
        ${todayMacro('egg', 'Protein', eaten.protein, t.protein)}
        ${todayMacro('cube', 'Carbs', eaten.carbs, t.carbs)}
        ${todayMacro('drop', 'Fat', eaten.fat, t.fat)}
      </div>
    </div>
    <p class="muted">${line}</p>
  </div>`;
}

/** Weekly nudge to cook healthy meals, tuned to the person's goal and diet. */
function healthyChallenge() {
  const p = data.profile;
  const done = Math.min(WEEKLY_HEALTHY_GOAL, healthyThisWeek(data.history, p, findRecipe));
  const pct = Math.round((done / WEEKLY_HEALTHY_GOAL) * 100);
  const diet = { omni: '', vegetarian: ' Only vegetarian recipes.', vegan: ' Only vegan recipes.' }[p.diet] || '';
  const msg = done >= WEEKLY_HEALTHY_GOAL
    ? 'Five out of five. The vegetables are throwing you a party.'
    : done === 0 ? 'Zero so far. The week is young, and so is the broccoli. Look for the leaf.' : `${WEEKLY_HEALTHY_GOAL - done} to go. The broccoli believes in you.`;
  return `<div class="challenge">
    <div class="chtop">
      <span class="chicon">${icon('leaf')}</span>
      <div style="flex:1;min-width:0">
        <p class="chtitle">Healthy week: ${done} of ${WEEKLY_HEALTHY_GOAL} healthy meals</p>
        <p class="muted">${msg}</p>
      </div>
    </div>
    <div class="bar" role="progressbar" aria-label="Healthy meals this week" aria-valuemin="0" aria-valuemax="${WEEKLY_HEALTHY_GOAL}" aria-valuenow="${done}"><div style="width:${pct}%;background:var(--green)"></div></div>
    <p class="muted">Goal: ${esc(GOALS[p.goal]?.label || 'Maintain')}. ${goalLine(p)}${diet}
      ${hasBody(p) ? '' : `<button class="linkbtn" ${click(() => navigate('profile'))}>Add your height and weight</button> for targets made for you.`}</p>
  </div>`;
}

export function homeView() {
  if (!data.fridge.length && !data.history.length) return welcome();

  const streak = currentStreak(data.history);
  const meal = ui.meal || mealForNow();
  const suggestions = suggestWithSwaps(data, ui.swaps, 6, meal);
  const last = lastCooked(data.history);
  const lastRecipe = last && findRecipe(last.recipeId);
  const expiring = data.fridge.filter((i) => expiryStatus(i)?.level === 'soon' || expiryStatus(i)?.level === 'expired');
  const name = data.profile.name ? `, ${esc(data.profile.name)}` : '';

  let note = '';
  if (lastRecipe && last.date === todayISO()) {
    note = `You already made ${esc(lowerFirst(lastRecipe.name))} today. We get it, it was good. We'll suggest something else for now.`;
  } else if (lastRecipe) {
    note = `Last time it was ${esc(lowerFirst(lastRecipe.name))}. Let's not make it a habit: today's ideas are different.`;
  }

  return `<section aria-labelledby="h-home">
    <div class="hero">
      <div>
        <p class="eyebrow">${longDate(todayISO())}</p>
        <h1 id="h-home">What are we cooking today${name}?</h1>
        <p class="sub">Recipes you can make with the ${data.fridge.length} ingredients in your fridge.</p>
      </div>
      <button class="pill" ${click(() => navigate('calendar'))}>${icon('flame')}${streak}-day streak</button>
    </div>
    <div class="dash">
      ${data.profile.tracker ? todayCard() : ''}
      ${healthyChallenge()}
    </div>
    <div class="tip">
      <span class="tipicon">${icon('hat')}</span>
      <div><p class="tiplabel">Chef's tip</p><p class="tiptext">${esc(homeTip({ streak, fridgeCount: data.fridge.length, cookedBefore: data.history.length > 0 }))}</p></div>
    </div>
    ${note ? `<div class="note">${icon('rotate', 'i s')}<span>${note}</span></div>` : ''}
    ${expiring.length ? `<div class="note warn">${icon('alert', 'i s')}<span>Use soon: <b>${esc(expiring.map((i) => i.name).join(', '))}</b>. Recipes that use them come first, before they turn into a science project.</span></div>` : ''}
    <h2 class="sr">Ideas for ${MEALS[meal].toLowerCase()}</h2>
    ${mealTabs(meal)}
    ${plannedToday(meal)}
    ${suggestions.length
      ? `<div class="grid">${suggestions.map((r, i) => recipeCard(r, { swap: { id: `swap-${i}`, onClick: () => swapSuggestion(i, suggestions, meal) } })).join('')}</div>`
      : emptyState('pot', EMPTY_MEAL[meal], `<button class="btn" ${click(() => { setUI({ discover: { ...ui.discover, meal } }); navigate('discover'); })}>See all ${MEALS[meal].toLowerCase()} recipes</button>`)}
    <div class="legend">
      <span>${icon('leaf', 'i s', 'color:var(--green)')}Healthy choice for you</span>
      <span>${icon('egg', 'i s')}Protein</span><span>${icon('cube', 'i s')}Carbs</span><span>${icon('drop', 'i s')}Fat</span>
    </div>
    <div class="actions" style="margin-top:24px"><button class="btn" ${click(() => navigate('discover'))}>${icon('search')}See all recipes</button>
      ${ui.swaps.length ? `<button class="btn ghost" ${click(() => { setUI({ swaps: [] }); toast('Back to the original ideas.'); })}>${icon('rotate')}Undo swaps</button>` : ''}</div>
  </section>`;
}
