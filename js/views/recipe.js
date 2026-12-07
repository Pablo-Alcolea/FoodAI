import { data, ui, commit, setUI, toast } from '../store.js';
import { click } from '../lib/dom.js';
import { esc, formatQty, uid } from '../lib/utils.js';
import { icon, DISH } from '../ui/icons.js';
import { backButton, heartButton, emptyState, recipePhoto, photoCredit } from '../ui/components.js';
import { navigate } from '../router.js';
import { findRecipe } from '../domain/catalog.js';
import { missingIngredients, staplesToCheck } from '../domain/fridge.js';
import { LEVELS, levelOf } from '../domain/stats.js';
import { personalTargets, healthTags, healthTip, isHealthy, HEALTHY_BONUS } from '../domain/health.js';
import { norm } from '../lib/utils.js';
import { addDays, longDate, shortDate, todayISO, weekdayName } from '../lib/dates.js';
import { MEALS } from '../domain/recipes.js';
import { PLAN_MEALS, entryAt, placeInPlan, upcoming, lunchIsGone, isCooked, logMeal } from '../domain/plan.js';

const PLAN_DAYS = 7;

function dayName(date) {
  const today = todayISO();
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return weekdayName(date);
}

function addToPlan(recipe, date, meal, portions) {
  ui.planAdd = null;
  commit((d) => { d.plan = placeInPlan(d.plan, { date, meal, recipeId: recipe.id, portions }, uid); });
  toast(`On the plan: ${dayName(date).toLowerCase()}, ${MEALS[meal].toLowerCase()}. The shopping maths is already done.`);
}

/** Today's lunch after 4 pm: you can't plan it any more, but you can log that you ate it. */
function logToday(recipe) {
  ui.planAdd = null;
  let points = 0;
  commit((d) => { points = logMeal(d, recipe, todayISO(), 'lunch', { consume: true, makeId: uid }); });
  toast(`Logged as today's lunch. +${points} points. Better late than never. One serving is out of your fridge.`);
}

/** "Add to plan" next to Start cooking. Once planned, it says when. */
function planButton(recipe, locked) {
  if (locked) return '';
  const open = ui.planAdd === recipe.id;
  const mine = upcoming(data).filter((p) => p.recipeId === recipe.id);
  const label = mine.length
    ? `On your plan: ${dayName(mine[0].date)}, ${MEALS[mine[0].meal].toLowerCase()}${mine.length > 1 ? ` +${mine.length - 1}` : ''}`
    : 'Add to plan';
  return `<button class="btn${mine.length ? ' planned' : ''}" id="plan-add-btn" aria-expanded="${open}" aria-controls="plan-add"
    ${click(() => setUI({ planAdd: open ? null : recipe.id }))}>${icon('calendar')}${label}</button>`;
}

/** The next 7 days with their lunch and dinner slots, saying what each one would replace. */
function planPanel(recipe, portions) {
  const today = todayISO();
  const days = Array.from({ length: PLAN_DAYS }, (_, i) => addDays(today, i));
  const rows = days.map((date) => {
    const slots = PLAN_MEALS.map((meal) => {
      const entry = entryAt(data.plan, date, meal);
      const current = entry && findRecipe(entry.recipeId);
      const here = entry?.recipeId === recipe.id;
      const gone = date === today && meal === 'lunch' && lunchIsGone();
      const ate = gone && data.history.find((h) => h.date === today && h.meal === 'lunch');
      const ateName = ate && findRecipe(ate.recipeId)?.name;
      const sub = ate ? `Eaten: ${ateName || 'logged'}` : gone ? 'Ate it already? Log it' : here ? 'Already planned' : current ? `Replaces ${current.name}` : 'Free';
      const cls = ate ? ' on' : gone ? ' log' : here ? ' on' : current ? ' taken' : '';
      return `<button class="padd${cls}" ${ate || here ? 'disabled' : ''}
        aria-label="${MEALS[meal]}, ${longDate(date)}: ${esc(sub)}" ${click(() => (gone ? logToday(recipe) : addToPlan(recipe, date, meal, portions)))}>
        <span class="pmeal">${MEALS[meal]}</span><span class="paddsub">${esc(sub)}</span></button>`;
    }).join('');
    return `<li class="paddday"><span class="pdate"><b>${dayName(date)}</b><span>${shortDate(date)}</span></span><div class="paddslots">${slots}</div></li>`;
  }).join('');
  return `<div class="panel planadd" id="plan-add">
    <div class="dhead"><h2>Add to your week plan</h2>
      <button class="mini" aria-label="Close" ${click(() => setUI({ planAdd: null }))}>${icon('x')}</button></div>
    <p class="muted">${portions} ${portions === 1 ? 'serving' : 'servings'}. Pick a slot and we count it in the plan's shopping.</p>
    <ul class="padddays">${rows}</ul>
    <button class="linkbtn" ${click(() => navigate('plan'))}>See the week plan</button>
  </div>`;
}

/**
 * Servings for a recipe: what you chose on screen, or else what the week plan says for today
 * (so cooking a meal planned for 2 takes 2 servings out of the fridge), or else 1.
 */
export function portionsFor(id) {
  if (ui.portions[id]) return ui.portions[id];
  const planned = data.plan.find((p) => p.date === todayISO() && p.recipeId === id && !isCooked(p, data.history));
  return planned?.portions || 1;
}

function setPortions(id, n) {
  setUI({ portions: { ...ui.portions, [id]: Math.min(8, Math.max(1, n)) } });
}

function addMissingToShopping(recipe, missing, portions) {
  commit((d) => {
    missing.forEach((ing) => {
      if (d.shopping.some((s) => !s.done && norm(s.name) === norm(ing.name))) return;
      d.shopping.push({ id: uid(), name: ing.name, qty: ing.qty != null ? ing.qty * portions : null, unit: ing.unit || null, done: false });
    });
  });
  toast('Added to your shopping list. Future you says thanks.');
}

function startCookingButton(recipe, locked) {
  if (locked) return `<div class="lockmsg">${icon('lock')}<span>This recipe unlocks at the <b>${LEVELS[recipe.level].name}</b> level. Keep cooking to level up.</span></div>`;
  return `<button class="btn primary big" ${click(() => { ui.cook = null; navigate(`cook/${recipe.id}`); })}>${icon('pot')}Start cooking</button>`;
}

function servingsStepper(id, portions) {
  return `<div class="servings">
    <span id="servings-label">Servings</span>
    <div class="stepper" role="group" aria-labelledby="servings-label">
      <button aria-label="One serving less" ${portions <= 1 ? 'disabled' : ''} ${click(() => setPortions(id, portions - 1))}>${icon('minus')}</button>
      <output aria-live="polite">${portions} ${portions === 1 ? 'serving' : 'servings'}</output>
      <button aria-label="One serving more" ${portions >= 8 ? 'disabled' : ''} ${click(() => setPortions(id, portions + 1))}>${icon('plus')}</button>
    </div>
  </div>`;
}

/** "At a glance": what one serving gives you, compared with your own targets, and how to make it healthier. */
function summaryPanel(recipe, portions, missing) {
  const p = data.profile;
  const n = recipe.nutrition;
  const t = personalTargets(p);
  const tags = healthTags(recipe, p);
  const healthy = isHealthy(recipe, p);
  const pctKcal = Math.round((n.kcal / t.kcal) * 100);
  const pctProt = Math.round((n.protein / t.protein) * 100);
  const facts = [
    `${recipe.minutes} min`,
    `${recipe.ingredients.length} ingredients`,
    `${recipe.steps.length} steps`,
    `${n.kcal} kcal per serving`
  ];
  return `<div class="panel summary">
    <h2>At a glance</h2>
    <p class="facts">${facts.join(' · ')}</p>
    ${missing.length
      ? `<p class="match warn">Missing: ${esc(missing.map((m) => m.name.toLowerCase()).join(', '))}</p>`
      : '<p class="match ok">You have everything in your fridge</p>'}
    ${p.tracker ? `<div class="mbox" style="margin-top:14px">
      <div class="m"><span>Energy</span><b>${n.kcal}</b><span>kcal</span></div>
      <div class="m"><span>${icon('egg', 'i s')}Protein</span><b>${n.protein} g</b></div>
      <div class="m"><span>${icon('cube', 'i s')}Carbs</span><b>${n.carbs} g</b></div>
      <div class="m"><span>${icon('drop', 'i s')}Fat</span><b>${n.fat} g</b></div>
    </div>
    <p class="muted" style="margin-top:8px">Per serving.${portions > 1 ? ` The ingredients are for ${portions} servings, but your daily count only adds the one you eat. The rest is for your guest or tomorrow's lunchbox.` : ''}</p>
    <p class="fit">One serving is <b>${pctKcal}%</b> of your daily energy and <b>${pctProt}%</b> of your protein${t.personal ? '' : ' (general targets; add your height and weight in your profile to make them yours)'}.</p>` : ''}
    <div class="health${healthy ? ' good' : ''}">
      <p class="hhead">${icon('leaf', 'i s')}${healthy ? 'Healthy choice for you' : 'Make it healthier'}</p>
      ${tags.length ? `<div class="htags">${tags.map((tg) => `<span class="htag${tg.good ? '' : ' warn'}">${esc(tg.label)}</span>`).join('')}</div>` : ''}
      <p>${esc(healthTip(recipe, p))}</p>
      ${healthy ? `<p class="muted">Cooking it earns ${HEALTHY_BONUS} bonus points.</p>` : ''}
    </div>
  </div>`;
}

export function recipeView(id) {
  const recipe = findRecipe(id);
  if (!recipe) return emptyState('search', 'This recipe does not exist.', `<button class="btn" ${click(() => navigate('discover'))}>See all recipes</button>`);

  const portions = portionsFor(id);
  const missing = missingIngredients(recipe, data.fridge, portions);
  const missingNames = new Set(missing.map((m) => norm(m.name)));
  const checkNames = new Set(staplesToCheck(recipe, data.fridge).map((m) => norm(m.name)));
  const locked = recipe.level > levelOf(data.xp);
  const photoOpen = ui.photoOpen === id;

  const ingredients = recipe.ingredients.map((ing) => {
    const miss = missingNames.has(norm(ing.name));
    const check = checkNames.has(norm(ing.name));
    const qty = ing.qty != null ? formatQty(ing.qty * portions, ing.unit) : 'to taste';
    const tag = miss ? 'Missing' : check ? 'Check you have it' : 'In your fridge';
    return `<li class="${miss ? 'miss' : check ? 'check' : 'have'}"><span>${esc(ing.name)}</span><span class="q">${qty}</span><span class="tag">${tag}</span></li>`;
  }).join('');

  return `<section aria-labelledby="h-recipe">
    ${backButton()}
    <div class="rtop">
      <button class="thumb${photoOpen ? ' on' : ''}" style="background:${recipe.tint}" aria-expanded="${photoOpen}" aria-controls="recipe-photo"
        aria-label="${photoOpen ? 'Hide' : 'Show'} the photo of the dish" ${click(() => setUI({ photoOpen: photoOpen ? null : id }))}>
        ${DISH}${recipePhoto(recipe, 'eager')}<span class="thumbbadge">${icon(photoOpen ? 'x' : 'image', 'i s')}</span>
      </button>
      <div class="rtitle">
        <p class="eyebrow">Recipe · ${LEVELS[recipe.level].name} level</p>
        <h1 id="h-recipe">${esc(recipe.name)}</h1>
        <div class="meta" style="margin-top:6px;font-size:15px">
          <span>${icon('clock', 'i s')}${recipe.minutes} min</span>
          <span>${icon('hat', 'i s')}${LEVELS[recipe.level].name}</span>
        </div>
      </div>
      ${heartButton(recipe, 'position:static;flex:none;width:52px;height:52px')}
    </div>
    ${photoOpen ? `<figure class="bigfig" id="recipe-photo" style="margin-bottom:18px">
      <div class="bigph" style="background:${recipe.tint}">${DISH}${recipePhoto(recipe, 'eager')}</div>
      ${photoCredit(recipe)}
    </figure>` : ''}
    <div class="ractions">
      ${startCookingButton(recipe, locked)}
      ${planButton(recipe, locked)}
      ${servingsStepper(id, portions)}
    </div>
    ${ui.planAdd === id && !locked ? planPanel(recipe, portions) : ''}
    <div class="detail">
      <div class="dcol">
        ${summaryPanel(recipe, portions, missing)}
      </div>
      <div class="dcol">
        <div class="panel">
          <h2>Ingredients</h2>
          <ul class="ing">${ingredients}</ul>
          ${missing.length ? `<div style="margin-top:14px"><button class="btn" ${click(() => addMissingToShopping(recipe, missing, portions))}>${icon('cart')}Add what's missing to the shopping list</button></div>` : ''}
        </div>
        <div class="panel">
          <h2>How to make it</h2>
          <ol class="steps">${recipe.steps.map((s) => `<li>${esc(s.text)}</li>`).join('')}</ol>
        </div>
      </div>
    </div>
  </section>`;
}
