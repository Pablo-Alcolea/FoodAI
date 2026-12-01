// Application state.
//
// `data` is saved in localStorage (fridge, history, favourites…).
// `ui` is temporary screen state (open menu, filters, timer…) and is not saved.
// Change `data` only through commit() so it is saved and the screen re-renders.

import { STORAGE_KEY } from './config.js';
import { currentMonth } from './lib/dates.js';

export function emptyData() {
  return {
    version: 1,
    // height (cm), weight (kg) and age are optional: with them the daily targets are personal.
    profile: { name: '', diet: 'omni', goal: 'maintain', tracker: true, height: null, weight: null, age: null, sex: 'other', activity: 'medium', theme: 'light' },
    fridge: [],      // { id, name, category, qty, unit, expires, basic, addedAt }
    shopping: [],    // { id, name, qty, unit, done, plan? } plan: added from the week plan
    plan: [],        // week plan: { id, date, meal: 'lunch'|'dinner', recipeId, portions }
    favorites: [],   // recipe ids
    history: [],     // { id, date, recipeId, portions, kcal, protein, carbs, fat }
    xp: 0
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    const saved = JSON.parse(raw);
    const base = emptyData();
    return { ...base, ...saved, profile: { ...base.profile, ...saved.profile } };
  } catch (err) {
    console.warn('[FoodAI] Could not read saved data, starting fresh.', err);
    return emptyData();
  }
}

export const data = load();

export const ui = {
  menuOpen: false,
  toast: null,
  portions: {},                 // recipeId -> servings
  cook: null,                   // { recipeId, step, timeLeft, running }
  scan: { mode: 'fridge', status: 'idle', items: [], preview: null, error: null },
  fridgeForm: false,
  confirmReset: false,
  photoOpen: null,              // recipeId whose photo is expanded in the recipe screen
  discover: { q: '', protein: false, lowCarb: false, quick: false, have: false, level: 0, meal: '', type: '' },
  meal: null,                   // home meal tab; null = pick one from the time of day
  filtersOpen: false,           // Discover: filter panel expanded
  draft: null,                  // profile edits not saved yet: { name, diet, goal, height, weight, age, sex, activity }
  swaps: [],                    // home suggestions swapped by the person: [{ from, to }]
  swappedIn: null,              // recipe id that just came in, to animate its card once
  planWeek: 0,                  // week plan: 0 = this week, 1 = next week…
  planPick: null,               // week plan slot being filled: { date, meal }
  planQ: '',                    // search text in the slot picker
  planShow: 8,                  // how many recipes the slot picker shows (Show more adds a page)
  planSwapped: [],              // recipe ids swapped away in the plan, so Swap doesn't bring them back
  confirmClearPlan: false,
  calMonth: currentMonth(),
  calDay: null
};

const listeners = new Set();
export function subscribe(fn) { listeners.add(fn); }
function emit() { listeners.forEach((fn) => fn()); }

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.warn('[FoodAI] Could not save data.', err);
  }
}

/** Change saved data: commit(d => { d.xp += 10 }) */
export function commit(mutator) {
  mutator(data);
  save();
  emit();
}

/** Replace all saved data (reset, import, demo). The light/dark choice belongs to this device, so it stays. */
export function replaceData(next) {
  const theme = data.profile?.theme || 'light';
  Object.keys(data).forEach((k) => delete data[k]);
  Object.assign(data, next);
  if (data.profile) data.profile = { ...data.profile, theme };
  ui.draft = null; // unsaved profile edits belong to the old data
  save();
  emit();
}

/** Change temporary screen state. */
export function setUI(patch) {
  Object.assign(ui, typeof patch === 'function' ? patch(ui) : patch);
  emit();
}

/** Re-render without changing anything (e.g. after a silent ui mutation). */
export function refresh() { emit(); }

let toastTimer = null;
export function toast(message) {
  clearTimeout(toastTimer);
  setUI({ toast: message });
  toastTimer = setTimeout(() => setUI({ toast: null }), 3500);
}
