// Which recipes to suggest, filtering and diet rules.

import { RECIPES, ingredientInfo } from './catalog.js';
import { missingIngredients, usesExpiring } from './fridge.js';
import { levelOf } from './stats.js';
import { goalScore } from './health.js';
import { addDays, todayISO } from '../lib/dates.js';
import { norm } from '../lib/utils.js';

export const MEALS = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };

// Dish types used as filters ("de cuchara" = soups & stews).
export const TYPES = {
  spoon: 'Soups & stews',
  pasta: 'Pasta & noodles',
  rice: 'Rice',
  salad: 'Salads',
  handheld: 'Wraps & toasties',
  eggs: 'Egg dishes',
  fish: 'Fish & seafood',
  oven: 'From the oven',
  sweet: 'Sweet',
  baking: 'Baking',
  lunchbox: 'Lunchbox-friendly'
};

/** Meals a recipe fits. A recipe without "meals" counts as lunch and dinner. */
export function mealsOf(recipe) {
  return recipe.meals && recipe.meals.length ? recipe.meals : ['lunch', 'dinner'];
}

/** The meal that makes sense right now, Spanish timetable: breakfast, lunch until 4 pm, snack (merienda) until 7 pm, then dinner. */
export function mealForNow(hour = new Date().getHours()) {
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 16) return 'lunch';
  if (hour >= 16 && hour < 19) return 'snack';
  return 'dinner';
}

/**
 * Small nudge so the Lunch and Dinner tabs don't show the same list.
 * Spanish habit: lunch is the big meal (hearty, spoon dishes, lunchbox food), dinner is lighter.
 */
export function mealBonus(recipe, meal) {
  const kcal = recipe.nutrition.kcal;
  const types = recipe.types || [];
  if (meal === 'lunch') return (kcal >= 520 ? 1 : 0) + (types.includes('spoon') || types.includes('lunchbox') ? 1 : 0);
  if (meal === 'dinner') return (kcal <= 480 ? 1 : 0) + (types.some((t) => t === 'salad' || t === 'eggs' || t === 'fish') ? 1 : 0) - (kcal >= 680 ? 1 : 0);
  return 0;
}

export function fitsDiet(recipe, diet) {
  if (diet === 'omni') return true;
  return recipe.ingredients.every((ing) => {
    const kind = ingredientInfo(ing.name)?.kind || 'plant';
    if (diet === 'vegetarian') return kind !== 'meat' && kind !== 'fish';
    if (diet === 'vegan') return kind === 'plant';
    return true;
  });
}

/** Recipe ids cooked today or yesterday (used to vary suggestions). */
export function recentlyCooked(history) {
  const since = addDays(todayISO(), -1);
  return new Set(history.filter((h) => h.date >= since).map((h) => h.recipeId));
}

export function lastCooked(history) {
  return [...history].sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;
}

/**
 * Every recipe that can be suggested, best first:
 * fits your diet, level and meal, not cooked in the last 2 days,
 * fewest missing ingredients first, then the ones that use food about to expire,
 * then the best fit for the meal and the person's goal.
 */
export function rankRecipes(data, meal = null) {
  const lvl = levelOf(data.xp);
  const recent = recentlyCooked(data.history);
  return RECIPES
    .filter((r) => r.level <= lvl && fitsDiet(r, data.profile.diet) && !recent.has(r.id) && (!meal || mealsOf(r).includes(meal)))
    .map((r) => ({ r, missing: missingIngredients(r, data.fridge).length, expiring: usesExpiring(r, data.fridge), health: goalScore(r, data.profile) + mealBonus(r, meal) }))
    // Fewest missing first; then anything that saves food about to expire; then what suits this meal and your goal.
    .sort((a, b) => a.missing - b.missing || (b.expiring > 0) - (a.expiring > 0) || b.health - a.health || b.expiring - a.expiring)
    .map((x) => x.r);
}

/** Suggestions for the home screen. */
export function suggestRecipes(data, limit = 6, meal = null) {
  return rankRecipes(data, meal).slice(0, limit);
}

/**
 * Home suggestions after the person's swaps ([{ from, to }], oldest first).
 * The replacement takes the same place in the grid. A swap is ignored when its
 * replacement can no longer be suggested (for example, you just cooked it).
 */
export function suggestWithSwaps(data, swaps = [], limit = 6, meal = null) {
  const ranked = rankRecipes(data, meal);
  const valid = new Map(ranked.map((r) => [r.id, r]));
  const list = ranked.slice(0, limit);
  swaps.forEach(({ from, to }) => {
    const i = list.findIndex((r) => r.id === from);
    if (i >= 0 && valid.has(to) && !list.some((r) => r.id === to)) list[i] = valid.get(to);
  });
  return list;
}

/** How many of the next best recipes we look at when swapping, so a swap never jumps to a bad fit. */
const SWAP_POOL = 8;

/**
 * A similar recipe to replace `recipe`: among the next best ones that aren't on screen
 * and weren't swapped away before, the one with the closest calories (like swapping a meal in a plan).
 */
export function swapFor(data, recipe, shownIds, swappedAway, meal = null) {
  const pool = rankRecipes(data, meal).filter((r) => !shownIds.has(r.id) && !swappedAway.has(r.id)).slice(0, SWAP_POOL);
  if (!pool.length) return null;
  const kcal = recipe.nutrition.kcal;
  return pool.reduce((best, r) => (Math.abs(r.nutrition.kcal - kcal) < Math.abs(best.nutrition.kcal - kcal) ? r : best));
}

export function searchRecipes(data, filters) {
  const q = norm(filters.q);
  return RECIPES.filter((r) => {
    if (!fitsDiet(r, data.profile.diet)) return false;
    if (q && !norm(r.name).includes(q) && !r.ingredients.some((i) => norm(i.name).includes(q))) return false;
    if (filters.protein && r.nutrition.protein < 25) return false;
    if (filters.lowCarb && r.nutrition.carbs > 35) return false;
    if (filters.quick && r.minutes > 20) return false;
    if (filters.level && r.level !== filters.level) return false;
    if (filters.meal && !mealsOf(r).includes(filters.meal)) return false;
    if (filters.type && !(r.types || []).includes(filters.type)) return false;
    if (filters.have && missingIngredients(r, data.fridge).length) return false;
    return true;
  });
}
