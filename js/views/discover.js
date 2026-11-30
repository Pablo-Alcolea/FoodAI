import { data, ui, setUI } from '../store.js';
import { click, input } from '../lib/dom.js';
import { esc } from '../lib/utils.js';
import { icon } from '../ui/icons.js';
import { recipeCard, chip, emptyState } from '../ui/components.js';
import { searchRecipes, MEALS, TYPES } from '../domain/recipes.js';
import { LEVELS } from '../domain/stats.js';

const NO_FILTERS = { protein: false, lowCarb: false, quick: false, have: false, level: 0, meal: '', type: '' };
const TOGGLES = { protein: 'High protein', lowCarb: 'Low carb', quick: '20 min or less', have: 'Only what I have' };

function setFilter(patch) {
  setUI({ discover: { ...ui.discover, ...patch } });
}

/** The filters that are on, as { label, clear } so they can be shown (and removed) while the panel is closed. */
function activeFilters(f) {
  const out = [];
  if (f.meal) out.push({ label: MEALS[f.meal], clear: { meal: '' } });
  if (f.type) out.push({ label: TYPES[f.type], clear: { type: '' } });
  Object.entries(TOGGLES).forEach(([k, l]) => { if (f[k]) out.push({ label: l, clear: { [k]: false } }); });
  if (f.level) out.push({ label: LEVELS[f.level].name, clear: { level: 0 } });
  return out;
}

export function discoverView() {
  const f = ui.discover;
  const results = searchRecipes(data, f);
  const toggle = (key) => () => setFilter({ [key]: !f[key] });
  const active = activeFilters(f);
  const open = ui.filtersOpen;

  return `<section aria-labelledby="h-disc">
    <div class="headrow"><div><h1 id="h-disc">Discover new recipes</h1><p class="sub">Search by dish or ingredient, or open the filters to narrow it down.</p></div></div>
    <label class="search">${icon('search')}<span class="sr">Search recipes</span>
      <input id="search" type="search" placeholder="E.g. eggs, chickpeas, chicken…" value="${esc(f.q)}" ${input((e) => setFilter({ q: e.target.value }))}></label>
    <div class="chips" aria-label="Quick searches">
      ${['Eggs', 'Chicken', 'Rice', 'Chickpeas', 'Zucchini'].map((w) => `<button class="chip" ${click(() => setFilter({ q: w }))}>${w}</button>`).join('')}
    </div>

    <div class="filterbar">
      <button class="btn filterbtn${open ? ' on' : ''}" id="filters-toggle" aria-expanded="${open}" aria-controls="filters-panel" ${click(() => setUI({ filtersOpen: !open }))}>
        ${icon('sliders')}Filters${active.length ? `<span class="fcount" aria-label="${active.length} on">${active.length}</span>` : ''}${icon('chevron', 'i s chev')}
      </button>
      ${!open && active.length ? `<div class="chips activef" aria-label="Filters on">
        ${active.map((a) => `<button class="chip on" aria-label="Remove filter: ${esc(a.label)}" ${click(() => setFilter(a.clear))}>${esc(a.label)}${icon('x', 'i s')}</button>`).join('')}
      </div>` : ''}
      ${active.length ? `<button class="linkbtn" ${click(() => setFilter(NO_FILTERS))}>Clear filters</button>` : ''}
    </div>

    ${open ? `<div class="filters" id="filters-panel">
      <p class="flabel">Meal</p>
      <div class="chips">${Object.entries(MEALS).map(([k, l]) => chip(l, f.meal === k, () => setFilter({ meal: f.meal === k ? '' : k }))).join('')}</div>
      <p class="flabel">Type of dish</p>
      <div class="chips">${Object.entries(TYPES).map(([k, l]) => chip(l, f.type === k, () => setFilter({ type: f.type === k ? '' : k }))).join('')}</div>
      <p class="flabel">Macros and time</p>
      <div class="chips">${Object.entries(TOGGLES).map(([k, l]) => chip(l, f[k], toggle(k))).join('')}</div>
      <p class="flabel">Level</p>
      <div class="chips">${[0, 1, 2, 3].map((n) => chip(n ? LEVELS[n].name : 'All', f.level === n, () => setFilter({ level: n }))).join('')}</div>
      <div class="actions" style="margin-top:16px"><button class="btn primary" ${click(() => setUI({ filtersOpen: false }))}>Show ${results.length} ${results.length === 1 ? 'recipe' : 'recipes'}</button></div>
    </div>` : ''}

    <p style="margin:22px 0 14px;font-weight:600" aria-live="polite">${results.length} ${results.length === 1 ? 'recipe' : 'recipes'}</p>
    ${results.length
      ? `<div class="grid">${results.map((r) => recipeCard(r)).join('')}</div>`
      : emptyState('search', 'No recipes match all that. You may be asking a lot: try removing a filter.',
          `<button class="btn" ${click(() => setUI({ discover: { q: '', ...NO_FILTERS } }))}>Clear filters</button>`)}
  </section>`;
}
