// Personal daily targets and "how healthy is this recipe" rules.
// Everything here is an estimate meant to nudge people, not medical advice.

import { GOALS } from './stats.js';
import { ingredientInfo } from './catalog.js';
import { currentWeek } from '../lib/dates.js';

export const ACTIVITY = {
  low: { label: 'Mostly sitting', factor: 1.35 },
  medium: { label: 'Active', factor: 1.55 },
  high: { label: 'Very active', factor: 1.75 }
};

export const SEX = {
  female: { label: 'Female', bmr: -161 },
  male: { label: 'Male', bmr: 5 },
  other: { label: 'Prefer not to say', bmr: -78 }
};

const DEFAULT_AGE = 22;
// Protein per kg of body weight for each goal.
const PROTEIN_PER_KG = { maintain: 1.2, muscle: 1.8, lose: 1.6 };
const KCAL_ADJUST = { maintain: 0, muscle: 300, lose: -400 };

// Aromatics and starchy roots don't count as "a portion of vegetables".
const NOT_VEG = new Set(['garlic', 'ginger', 'lemon', 'potatoes']);

export const WEEKLY_HEALTHY_GOAL = 5;
export const HEALTHY_BONUS = 10;

/** True when the profile has enough data to calculate personal targets. */
export function hasBody(profile) {
  return profile.height > 0 && profile.weight > 0;
}

/**
 * Daily targets. With height and weight we use the Mifflin-St Jeor formula,
 * the activity level and the goal; without them, the generic values in GOALS.
 */
export function personalTargets(profile) {
  const own = profile.customTargets;
  if (own && own.kcal > 0) {
    return { label: (GOALS[profile.goal] || GOALS.maintain).label, kcal: own.kcal, protein: own.protein, carbs: own.carbs, fat: own.fat, personal: true, custom: true };
  }
  return autoTargets(profile);
}

/** Limits for targets typed by hand (per day). */
export const TARGET_LIMITS = { kcal: [1000, 5000], protein: [20, 400], carbs: [20, 800], fat: [15, 300] };

/** kcal that some macros add up to: 4 per gram of protein and carbs, 9 per gram of fat. */
export function kcalFromMacros({ protein, carbs, fat }) {
  return Math.round(protein * 4 + carbs * 4 + fat * 9);
}

/** Targets calculated from the profile (Mifflin-St Jeor), or the general ones without height and weight. */
export function autoTargets(profile) {
  const base = GOALS[profile.goal] || GOALS.maintain;
  if (!hasBody(profile)) return { ...base, personal: false };
  const age = profile.age > 0 ? profile.age : DEFAULT_AGE;
  const sex = SEX[profile.sex] || SEX.other;
  const activity = ACTIVITY[profile.activity] || ACTIVITY.medium;
  const bmr = 10 * profile.weight + 6.25 * profile.height - 5 * age + sex.bmr;
  const kcal = Math.max(1400, Math.round((bmr * activity.factor + (KCAL_ADJUST[profile.goal] || 0)) / 10) * 10);
  const protein = Math.round(profile.weight * (PROTEIN_PER_KG[profile.goal] || 1.2));
  const fat = Math.round((kcal * 0.28) / 9);
  const carbs = Math.max(80, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { label: base.label, kcal, protein, carbs, fat, personal: true };
}

/** Roughly a third of the day's energy: a main meal. */
export function mealTarget(profile) {
  return Math.round(personalTargets(profile).kcal * 0.35);
}

export function vegCount(recipe) {
  return recipe.ingredients.filter((ing) =>
    ing.qty != null && ingredientInfo(ing.name)?.category === 'veg' && !NOT_VEG.has(ing.name.toLowerCase())
  ).length;
}

/**
 * Health tags for one serving, compared with the person's own meal size.
 * Each tag: { id, label, good }.
 */
export function healthTags(recipe, profile) {
  const n = recipe.nutrition;
  const meal = mealTarget(profile);
  const veg = vegCount(recipe);
  const tags = [];
  if (veg >= 2) tags.push({ id: 'veg', label: `${veg} vegetables`, good: true });
  if (n.protein >= 25) tags.push({ id: 'protein', label: 'High protein', good: true });
  if (n.kcal <= meal * 0.75) tags.push({ id: 'light', label: 'Light for you', good: true });
  if (n.kcal > meal * 1.15) tags.push({ id: 'heavy', label: 'Quite filling', good: false });
  return tags;
}

export function healthScore(recipe, profile) {
  return healthTags(recipe, profile).reduce((s, t) => s + (t.good ? 1 : -1), 0);
}

/** A "healthy choice": at least two good points and some vegetables. */
export function isHealthy(recipe, profile) {
  return vegCount(recipe) >= 1 && healthScore(recipe, profile) >= 2;
}

/** Health score plus a bonus for what the person's goal needs. Used to order suggestions. */
export function goalScore(recipe, profile) {
  const n = recipe.nutrition;
  let s = healthScore(recipe, profile);
  if (profile.goal === 'muscle' && n.protein >= 30) s += 1;
  if (profile.goal === 'lose' && n.kcal <= mealTarget(profile) * 0.9) s += 1;
  return s;
}

/** A short, friendly tip to make a recipe a bit healthier. */
export function healthTip(recipe, profile) {
  const n = recipe.nutrition;
  const veg = vegCount(recipe);
  const meal = mealTarget(profile);
  if (veg === 0) return 'Zero vegetables spotted. Add a side salad or a handful of spinach. Nobody needs to know it was our idea.';
  if (n.kcal > meal * 1.15) return 'This one is a hug in a bowl. Have a smaller serving with a salad, or save it for a lazy Sunday.';
  if (n.protein < 15) return 'Low on protein: an egg, some yogurt or a few chickpeas on the side will stop the 6 pm fridge raid.';
  if (profile.goal === 'muscle' && n.protein < 30) return 'For your goal, throw in extra protein: eggs, tuna, chicken or tofu. Your muscles say please.';
  return 'Balanced, tasty and it has vegetables. Honestly, we have nothing to add.';
}

/** Goal-specific reason shown on the home screen. */
export function goalLine(profile) {
  if (profile.goal === 'muscle') return 'Protein-rich recipes come first. Gains, but homemade.';
  if (profile.goal === 'lose') return 'Lighter, veggie-packed recipes come first, to help you lose weight.';
  return 'Balanced recipes with more vegetables come first. Boring? No: sustainable.';
}

/** Healthy meals cooked this week (Monday to Sunday). */
export function healthyThisWeek(history, profile, findRecipe) {
  const week = new Set(currentWeek());
  return history.filter((h) => {
    if (!week.has(h.date)) return false;
    const r = findRecipe(h.recipeId);
    return r && isHealthy(r, profile);
  }).length;
}

/** How close a day's total is to its target: 'under', 'in' (within ±10 %, shown in green) or 'over'. */
export const RANGE = 0.1;
export function rangeStatus(value, target) {
  if (!target) return 'under';
  if (value > target * (1 + RANGE)) return 'over';
  if (value >= target * (1 - RANGE)) return 'in';
  return 'under';
}
