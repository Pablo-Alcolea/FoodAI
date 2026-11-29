import { data, replaceData, setUI, toast } from '../store.js';
import { click } from '../lib/dom.js';
import { esc, lowerFirst } from '../lib/utils.js';
import { longDate, todayISO } from '../lib/dates.js';
import { icon } from '../ui/icons.js';
import { recipeCard, emptyState } from '../ui/components.js';
import { navigate } from '../router.js';
import { suggestRecipes, lastCooked } from '../domain/recipes.js';
import { currentStreak } from '../domain/stats.js';
import { expiryStatus } from '../domain/fridge.js';
import { findRecipe } from '../domain/catalog.js';
import { demoData } from '../domain/demo.js';
import { goalLine, healthyThisWeek, hasBody, WEEKLY_HEALTHY_GOAL } from '../domain/health.js';
import { GOALS } from '../domain/stats.js';

function welcome() {
  return `<section aria-labelledby="h-home">
    <div class="hero"><div>
      <p class="eyebrow">${longDate(todayISO())}</p>
      <h1 id="h-home">Welcome to FoodAI</h1>
      <p class="sub">Tell us what's in your fridge and we'll tell you what to cook.</p>
    </div></div>
    ${emptyState('fridge', 'Your fridge is empty. Take a photo of your fridge or a receipt, or add ingredients by hand.',
      `<button class="btn primary" ${click(() => navigate('scan'))}>${icon('camera')}Scan my fridge</button>
       <button class="btn" ${click(() => { setUI({ fridgeForm: true }); navigate('fridge'); })}>${icon('plus')}Add by hand</button>
       <button class="btn ghost" ${click(() => { replaceData(demoData(data.profile.name || 'Alex')); toast('Demo data loaded'); })}>Load demo data</button>`)}
  </section>`;
}

/** Weekly nudge to cook healthy meals, tuned to the person's goal and diet. */
function healthyChallenge() {
  const p = data.profile;
  const done = Math.min(WEEKLY_HEALTHY_GOAL, healthyThisWeek(data.history, p, findRecipe));
  const pct = Math.round((done / WEEKLY_HEALTHY_GOAL) * 100);
  const diet = { omni: '', vegetarian: ' Only vegetarian recipes.', vegan: ' Only vegan recipes.' }[p.diet] || '';
  const msg = done >= WEEKLY_HEALTHY_GOAL
    ? 'Challenge done! Your body says thanks.'
    : done === 0 ? 'Start the week well: pick a recipe with the leaf.' : `${WEEKLY_HEALTHY_GOAL - done} to go. You're on the right track.`;
  return `<div class="challenge">
    <div class="chtop">
      <span class="chicon">${icon('leaf')}</span>
      <div style="flex:1;min-width:0">
        <p class="chtitle">Healthy week: ${done} of ${WEEKLY_HEALTHY_GOAL} healthy meals</p>
        <p class="muted">${msg}</p>
      </div>
    </div>
    <div class="bar" role="progressbar" aria-label="Healthy meals this week" aria-valuemin="0" aria-valuemax="${WEEKLY_HEALTHY_GOAL}" aria-valuenow="${done}"><div style="width:${pct}%;background:#2E7D4F"></div></div>
    <p class="muted">Goal: ${esc(GOALS[p.goal]?.label || 'Maintain')}. ${goalLine(p)}${diet}
      ${hasBody(p) ? '' : `<button class="linkbtn" ${click(() => navigate('profile'))}>Add your height and weight</button> for targets made for you.`}</p>
  </div>`;
}

export function homeView() {
  if (!data.fridge.length && !data.history.length) return welcome();

  const streak = currentStreak(data.history);
  const suggestions = suggestRecipes(data);
  const last = lastCooked(data.history);
  const lastRecipe = last && findRecipe(last.recipeId);
  const expiring = data.fridge.filter((i) => expiryStatus(i)?.level === 'soon' || expiryStatus(i)?.level === 'expired');
  const name = data.profile.name ? `, ${esc(data.profile.name)}` : '';

  let note = '';
  if (lastRecipe && last.date === todayISO()) {
    note = `You already made ${esc(lowerFirst(lastRecipe.name))} today. To keep things varied, we won't suggest it again for now.`;
  } else if (lastRecipe) {
    note = `Last time you made ${esc(lowerFirst(lastRecipe.name))}, so we suggest something different today.`;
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
    ${healthyChallenge()}
    ${note ? `<div class="note">${icon('rotate', 'i s')}<span>${note}</span></div>` : ''}
    ${expiring.length ? `<div class="note warn">${icon('alert', 'i s')}<span>Use soon: <b>${esc(expiring.map((i) => i.name).join(', '))}</b>. Recipes that use them come first.</span></div>` : ''}
    ${suggestions.length
      ? `<div class="grid">${suggestions.map((r) => recipeCard(r)).join('')}</div>`
      : emptyState('pot', 'No suggestions right now. Try Discover to see every recipe.', `<button class="btn" ${click(() => navigate('discover'))}>Discover recipes</button>`)}
    <div class="legend">
      <span>${icon('leaf', 'i s', 'color:#2E7D4F')}Healthy choice for you</span>
      <span>${icon('egg', 'i s')}Protein</span><span>${icon('cube', 'i s')}Carbs</span><span>${icon('drop', 'i s')}Fat</span>
    </div>
    <div style="margin-top:24px"><button class="btn" ${click(() => navigate('discover'))}>${icon('search')}See all recipes</button></div>
  </section>`;
}
