// Week plan: lunch and dinner for each day, and the shopping it needs.
//
// A plan entry is { id, date: 'YYYY-MM-DD', meal: 'lunch'|'dinner', recipeId, portions }.
// An entry counts as cooked when the history has the same recipe on the same day,
// so cooking from the plan needs no extra bookkeeping.

import { findRecipe } from './catalog.js';
import { rankRecipes, mealForNow, mealsOf } from './recipes.js';
import { consumeRecipe } from './fridge.js';
import { isHealthy, HEALTHY_BONUS } from './health.js';
import { POINTS_PER_LEVEL, LOGGED_POINTS_SHARE } from '../config.js';
import { addDays, todayISO } from '../lib/dates.js';
import { norm, round } from '../lib/utils.js';

export const PLAN_MEALS = ['lunch', 'dinner'];

/** Dish types we don't want on neighbouring meals: no pasta two days in a row. */
const ROTATE_TYPES = ['pasta', 'rice', 'eggs', 'handheld'];

/** How long old entries are kept (past weeks are not shown, so this only keeps storage small). */
const KEEP_DAYS = 56;

/** In the afternoon (from 4 pm), today's lunch is history. */
export function lunchIsGone() {
  return ['snack', 'dinner'].includes(mealForNow());
}

/** A slot whose time is over: an earlier day, or today's lunch from 4 pm. There you log what you ate instead of planning. */
export function slotPassed(date, meal) {
  const today = todayISO();
  return date < today || (date === today && meal === 'lunch' && lunchIsGone());
}

/** History entry for one serving of a recipe (macros are always for the one you eat). */
export function historyEntry(recipe, date, meal, portions, makeId) {
  const n = recipe.nutrition;
  return { id: makeId(), date, meal, recipeId: recipe.id, portions, kcal: n.kcal, protein: n.protein, carbs: n.carbs, fat: n.fat };
}

/**
 * Points for eating a recipe: POINTS_PER_LEVEL × level, plus the healthy bonus.
 * Logged by hand it's a share of that, because cooking it step by step is what the app teaches.
 */
export function mealPoints(recipe, profile, { logged = false } = {}) {
  const bonus = isHealthy(recipe, profile) ? HEALTHY_BONUS : 0;
  const share = logged ? LOGGED_POINTS_SHARE : 1;
  return { points: Math.round((POINTS_PER_LEVEL * recipe.level + bonus) * share), bonus: Math.round(bonus * share) };
}

/**
 * Log a meal you ate but didn't cook through the app (you forgot, or it's past 4 pm).
 * Counts for your macros and streak and earns logged points. Optionally takes one serving out of the fridge.
 * Mutates `d`: use it inside commit(). Returns the points earned.
 */
export function logMeal(d, recipe, date, meal, { consume = true, makeId }) {
  const { points } = mealPoints(recipe, d.profile, { logged: true });
  d.history.push({ ...historyEntry(recipe, date, meal, 1, makeId), logged: true, points });
  d.xp += points;
  if (consume) d.fridge = consumeRecipe(d.fridge, recipe, 1).fridge;
  return points;
}

/** Take an entry off the history, and the points it earned with it. Mutates `d`. */
export function removeHistoryEntry(d, id) {
  const entry = d.history.find((h) => h.id === id);
  if (!entry) return;
  d.history = d.history.filter((h) => h.id !== id);
  d.xp = Math.max(0, d.xp - (entry.points || 0));
}

/** Meals eaten in a slot that the plan doesn't explain (cooked or logged without planning). */
export function eatenAt(data, date, meal) {
  const planned = entryAt(data.plan, date, meal);
  return data.history.filter((h) => h.date === date && h.meal === meal && h.recipeId !== planned?.recipeId);
}

/** Other things eaten that day that don't sit in a lunch or dinner slot (breakfast, snacks, old entries without a meal). */
export function eatenElsewhere(data, date) {
  const planned = new Set(data.plan.filter((p) => p.date === date).map((p) => p.recipeId));
  return data.history.filter((h) => h.date === date && !PLAN_MEALS.includes(h.meal) && !planned.has(h.recipeId));
}

/** Put a recipe in a slot, replacing whatever was there. Returns the new plan. */
export function placeInPlan(plan, { date, meal, recipeId, portions = 1 }, makeId) {
  const rest = plan.filter((p) => !(p.date === date && p.meal === meal));
  return prunePlan([...rest, { id: makeId(), date, meal, recipeId, portions }]);
}

const mealOrder = (m) => PLAN_MEALS.indexOf(m);
const byDateAndMeal = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : mealOrder(a.meal) - mealOrder(b.meal));

export function entryAt(plan, date, meal) {
  return plan.find((p) => p.date === date && p.meal === meal) || null;
}

export function isCooked(entry, history) {
  return history.some((h) => h.date === entry.date && h.recipeId === entry.recipeId);
}

/** Planned meals still to cook, from `from` on, in order. */
export function upcoming(data, from = todayISO()) {
  return data.plan
    .filter((p) => p.date >= from && !isCooked(p, data.history) && findRecipe(p.recipeId))
    .sort(byDateAndMeal);
}

/** Old entries are dropped whenever the plan is saved. */
export function prunePlan(plan) {
  const since = addDays(todayISO(), -KEEP_DAYS);
  return plan.filter((p) => p.date >= since);
}

/** Desserts (apple crumble, baked apple) can be a dinner, but not a planned main meal. Search still finds them. */
const isMain = (recipe) => !(recipe.types || []).includes('sweet');

/** Ranked recipes for a slot, using the fridge as it will be on that day. */
function rankedFor(data, fridge, date, meal) {
  return rankRecipes({ ...data, fridge: fridgeOn(fridge, date) }, meal).filter(isMain);
}

const rotationTypes = (recipe) => (recipe?.types || []).filter((t) => ROTATE_TYPES.includes(t));

/** Rotation types of the meals around a slot: the other meal that day and both meals the day before and after. */
function typesAround(plan, history, date, meal) {
  const near = new Set([addDays(date, -1), date, addDays(date, 1)]);
  const ids = plan.filter((p) => near.has(p.date) && !(p.date === date && p.meal === meal)).map((p) => p.recipeId);
  // What you actually cooked yesterday counts too.
  history.filter((h) => near.has(h.date)).forEach((h) => ids.push(h.recipeId));
  return new Set(ids.flatMap((id) => rotationTypes(findRecipe(id))));
}

/** The fridge as it will be on `date`: anything expired by then is gone. */
function fridgeOn(fridge, date) {
  return fridge.filter((i) => !i.expires || i.expires >= date);
}

/**
 * Best recipe for one slot. `taken` = recipe ids already in the week.
 * Ranking uses the fridge as it will be on that day, after the meals planned before it.
 */
function pickFor(data, fridge, date, meal, taken, plan) {
  const ranked = rankedFor(data, fridge, date, meal).filter((r) => !taken.has(r.id));
  const avoid = typesAround(plan, data.history, date, meal);
  return ranked.find((r) => !rotationTypes(r).some((t) => avoid.has(t))) || ranked[0] || null;
}

/**
 * Fill the empty lunch and dinner slots of `days` (only today and later).
 * Picks the recipes that waste least first, so the early days use what you already have
 * and what is about to expire. Returns the new plan; nothing is saved here.
 */
export function autoPlan(data, days) {
  const today = todayISO();
  const plan = data.plan.map((p) => ({ ...p }));
  const week = new Set(days);
  const taken = new Set(plan.filter((p) => week.has(p.date)).map((p) => p.recipeId));

  // Start from the fridge minus what the meals already planned will use.
  let fridge = data.fridge.map((i) => ({ ...i }));
  const consume = (entry) => {
    const r = findRecipe(entry.recipeId);
    if (r) fridge = consumeRecipe(fridge, r, entry.portions || 1).fridge;
  };
  upcoming({ ...data, plan }, today).forEach(consume);

  const lunchGone = lunchIsGone();
  let added = 0;
  days.filter((d) => d >= today).forEach((date) => {
    PLAN_MEALS.forEach((meal) => {
      if (date === today && meal === 'lunch' && lunchGone) return;
      if (entryAt(plan, date, meal)) return;
      const r = pickFor(data, fridge, date, meal, taken, plan);
      if (!r) return;
      const entry = { id: `${date}-${meal}-${r.id}`, date, meal, recipeId: r.id, portions: 1 };
      plan.push(entry);
      taken.add(r.id);
      consume(entry);
      added++;
    });
  });
  return { plan: prunePlan(plan), added };
}

/**
 * A different recipe for one slot: among the next best ones for that meal that are not in
 * the week and weren't swapped away before, the one with the closest calories.
 */
export function swapPlanned(data, entry, days, swappedAway = new Set()) {
  const current = findRecipe(entry.recipeId);
  if (!current) return null;
  const week = new Set(days);
  const taken = new Set(data.plan.filter((p) => week.has(p.date)).map((p) => p.recipeId));
  const avoid = typesAround(data.plan, data.history, entry.date, entry.meal);
  const pool = rankedFor(data, data.fridge, entry.date, entry.meal)
    .filter((r) => !taken.has(r.id) && !swappedAway.has(r.id));
  const varied = pool.filter((r) => !rotationTypes(r).some((t) => avoid.has(t)));
  const options = (varied.length ? varied : pool).slice(0, 8);
  if (!options.length) return null;
  return options.reduce((best, r) => (Math.abs(r.nutrition.kcal - current.nutrition.kcal) < Math.abs(best.nutrition.kcal - current.nutrition.kcal) ? r : best));
}

/**
 * Recipes to choose from for one slot, best first (all of them: the picker shows them a page at a time).
 * Without a search: main dishes for that meal. With a search: matches for that meal first, then any other match.
 */
export function planOptions(data, date, meal, query = '', days = []) {
  const week = new Set(days);
  const taken = new Set(data.plan.filter((p) => week.has(p.date)).map((p) => p.recipeId));
  const q = norm(query);
  const all = rankRecipes({ ...data, fridge: fridgeOn(data.fridge, date), history: [] }).filter((r) => !taken.has(r.id));
  if (!q) return all.filter((r) => isMain(r) && mealsOf(r).includes(meal));
  const hits = all.filter((r) => norm(r.name).includes(q) || r.ingredients.some((i) => norm(i.name).includes(q)));
  const forMeal = hits.filter((r) => mealsOf(r).includes(meal));
  return [...forMeal, ...hits.filter((r) => !forMeal.includes(r))];
}

/**
 * What to buy for the plan, from `from` on.
 * Walks the planned meals in order using up a copy of the fridge, so two recipes that both
 * need eggs are counted together, and food that will have expired by that day doesn't count.
 * Basics (starred) and ingredients without a quantity are never bought.
 * Anything already on the shopping list (ticked or not) is taken off, unless `countList` is false.
 * Returns [{ name, qty, unit, recipes: [names], date }] in the order you'll need them.
 */
export function planShopping(data, { from = todayISO(), countList = true } = {}) {
  const stock = data.fridge.map((i) => ({ ...i }));
  const needs = new Map();

  upcoming(data, from).forEach((entry) => {
    const recipe = findRecipe(entry.recipeId);
    recipe.ingredients.forEach((ing) => {
      if (ing.qty == null) return;
      let need = ing.qty * (entry.portions || 1);
      const items = stock.filter((i) => norm(i.name) === norm(ing.name) && (!i.expires || i.expires >= entry.date));
      if (items.some((i) => i.basic)) return;
      const same = items.find((i) => i.unit === ing.unit && i.qty != null);
      if (same) {
        const use = Math.min(same.qty, need);
        same.qty = round(same.qty - use, 2);
        need = round(need - use, 2);
      } else if (items.length) {
        need = 0; // we have it but can't compare amounts: assume it's enough, like the recipe screen does
      }
      if (need <= 0) return;
      const key = `${norm(ing.name)}|${ing.unit}`;
      const row = needs.get(key) || { name: ing.name, qty: 0, unit: ing.unit, recipes: [], date: entry.date };
      row.qty = round(row.qty + need, 2);
      if (!row.recipes.includes(recipe.name)) row.recipes.push(recipe.name);
      needs.set(key, row);
    });
  });

  // Take off what's already on the list. Same unit: subtract; no amount or another unit: assume it's covered.
  if (countList) data.shopping.forEach((s) => {
    needs.forEach((row, key) => {
      if (norm(row.name) !== norm(s.name)) return;
      if (s.qty != null && s.unit === row.unit) row.qty = round(row.qty - s.qty, 2);
      else row.qty = 0;
      if (row.qty <= 0) needs.delete(key);
    });
  });

  return [...needs.values()].map((r) => ({ ...r, qty: Math.ceil(r.qty) }));
}

/** Add what the plan needs to the shopping list (mutates `d`, use it inside commit). */
export function addPlanShopping(d, rows, uid) {
  rows.forEach((row) => {
    const open = d.shopping.find((s) => !s.done && norm(s.name) === norm(row.name) && s.unit === row.unit && s.qty != null);
    if (open) { open.qty = round(open.qty + row.qty, 2); open.plan = true; return; }
    d.shopping.push({ id: uid(), name: row.name, qty: row.qty, unit: row.unit, done: false, plan: true });
  });
}

/** Fridge items that expire within 3 days and no planned meal uses. */
export function expiringNotPlanned(data, soon) {
  const used = new Set(upcoming(data).flatMap((p) => findRecipe(p.recipeId).ingredients.map((i) => norm(i.name))));
  return soon.filter((i) => !i.basic && !used.has(norm(i.name)));
}
