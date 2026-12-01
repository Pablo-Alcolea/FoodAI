// Application state.
//
// `data` is saved in localStorage (fridge, history, favourites…).
// `ui` is temporary screen state (open menu, filters, timer…) and is not saved.
// Change `data` only through commit() so it is saved and the screen re-renders.

import { STORAGE_KEY } from './config.js';
import { currentMonth } from './lib/dates.js';

export function emptyData() {
  return {
    version: 2,
    // height (cm), weight (kg) and age are optional: with them the daily targets are personal.
    // customTargets: { kcal, protein, carbs, fat } typed by the person; null = calculated.
    profile: { name: '', diet: 'omni', goal: 'maintain', tracker: true, height: null, weight: null, age: null, sex: 'other', activity: 'medium', theme: 'light', customTargets: null },
    fridge: [],      // { id, name, category, qty, unit, expires, basic, addedAt }
    shopping: [],    // { id, name, qty, unit, done, plan? } plan: added from the week plan
    plan: [],        // week plan: { id, date, meal: 'lunch'|'dinner', recipeId, portions }
    favorites: [],   // recipe ids
    history: [],     // { id, date, recipeId, portions, kcal, protein, carbs, fat }: macros of ONE serving (what you ate)
    xp: 0
  };
}

/**
 * Bring saved data (or a backup) up to the current version.
 * Version 2: history macros are for one serving, the one you ate. Before, cooking 2 servings
 * saved the macros of both, so the Today ring counted the guest's plate (or tomorrow's lunchbox) as yours.
 */
export function migrate(saved) {
  if ((saved.version || 1) < 2) {
    const one = (value, portions) => Math.round(value / portions);
    saved.history = (saved.history || []).map((h) => (h.portions > 1
      ? { ...h, kcal: one(h.kcal, h.portions), protein: one(h.protein, h.portions), carbs: one(h.carbs, h.portions), fat: one(h.fat, h.portions) }
      : h));
    saved.version = 2;
  }
  return saved;
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    const parsed = JSON.parse(raw);
    const oldVersion = parsed.version || 1;
    const saved = migrate(parsed);
    const base = emptyData();
    const out = { ...base, ...saved, profile: { ...base.profile, ...saved.profile } };
    if (oldVersion < out.version) localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
    return out;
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
  logConsume: true,             // logging a past meal also takes one serving out of the fridge
  celebrate: null,              // recipe just finished: { name, points, bonus, xpBefore, xpAfter, streakBefore, streakAfter, usedUp, started }
  planAdd: null,                // recipe id whose "Add to plan" panel is open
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
