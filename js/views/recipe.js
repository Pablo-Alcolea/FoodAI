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

export function portionsFor(id) {
  return ui.portions[id] || 1;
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
  toast('Missing items added to your shopping list');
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
      <div class="m"><span>Energy</span><b>${n.kcal * portions}</b><span>kcal</span></div>
      <div class="m"><span>${icon('egg', 'i s')}Protein</span><b>${n.protein * portions} g</b></div>
      <div class="m"><span>${icon('cube', 'i s')}Carbs</span><b>${n.carbs * portions} g</b></div>
      <div class="m"><span>${icon('drop', 'i s')}Fat</span><b>${n.fat * portions} g</b></div>
    </div>
    ${portions > 1 ? `<p class="muted" style="margin-top:8px">Totals for ${portions} servings.</p>` : ''}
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
      ${servingsStepper(id, portions)}
    </div>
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
        ${locked ? '' : startCookingButton(recipe, false)}
      </div>
    </div>
  </section>`;
}
