// Sample data so the app can be shown without typing everything in.

import { addDays, todayISO } from '../lib/dates.js';
import { emptyData } from '../store.js';
import { addItems } from './fridge.js';
import { findRecipe } from './catalog.js';

export function demoData(name = 'Alex') {
  const d = emptyData();
  d.profile.name = name;
  d.fridge = addItems([], [
    // Basics that are always at home
    { name: 'Rice', qty: 1000, unit: 'g', basic: true },
    { name: 'Pasta', qty: 500, unit: 'g', basic: true },
    { name: 'Olive oil', qty: 750, unit: 'ml', basic: true },
    { name: 'Salt', basic: true },
    { name: 'Black pepper', basic: true },
    { name: 'Garlic', qty: 6, unit: 'pcs', basic: true },
    { name: 'Flour', qty: 1000, unit: 'g', basic: true },
    { name: 'Sugar', qty: 500, unit: 'g', basic: true },
    { name: 'Oats', qty: 500, unit: 'g', basic: true },
    { name: 'Cinnamon', basic: true },
    { name: 'Paprika', basic: true },
    { name: 'Cumin', basic: true },
    { name: 'Honey', qty: 250, unit: 'g', basic: true },
    // Fresh food, some of it about to go off
    { name: 'Banana', qty: 3, unit: 'pcs', expiresInDays: 2 },
    { name: 'Spinach', qty: 150, unit: 'g', expiresInDays: 2 },
    { name: 'Bread', qty: 4, unit: 'pcs', expiresInDays: 2 },
    { name: 'Lettuce', qty: 200, unit: 'g', expiresInDays: 3 },
    { name: 'Mushrooms', qty: 200, unit: 'g', expiresInDays: 3 },
    { name: 'Tomatoes', qty: 5, unit: 'pcs', expiresInDays: 5 },
    { name: 'Cucumber', qty: 1, unit: 'pcs', expiresInDays: 6 },
    { name: 'Apples', qty: 4, unit: 'pcs', expiresInDays: 18 },
    { name: 'Ham', qty: 150, unit: 'g', expiresInDays: 4 },
    { name: 'Plain yogurt', qty: 4, unit: 'pcs', expiresInDays: 9 },
    { name: 'Butter', qty: 200, unit: 'g', expiresInDays: 40 },
    { name: 'Broccoli', qty: 300, unit: 'g', expiresInDays: 4 },
    { name: 'Potatoes', qty: 4, unit: 'pcs', expiresInDays: 20 },
    { name: 'Onion', qty: 2, unit: 'pcs', expiresInDays: 25 },
    { name: 'Red pepper', qty: 2, unit: 'pcs', expiresInDays: 5 },
    { name: 'Carrot', qty: 3, unit: 'pcs', expiresInDays: 12 },
    { name: 'Zucchini', qty: 1, unit: 'pcs', expiresInDays: 2 },
    { name: 'Lemon', qty: 2, unit: 'pcs', expiresInDays: 14 },
    { name: 'Eggs', qty: 6, unit: 'pcs', expiresInDays: 12 },
    { name: 'Chicken breast', qty: 300, unit: 'g', expiresInDays: 1 },
    { name: 'Canned tuna', qty: 2, unit: 'can' },
    { name: 'Grated cheese', qty: 150, unit: 'g', expiresInDays: 15 },
    { name: 'Milk', qty: 1000, unit: 'ml', expiresInDays: 2 },
    { name: 'Crushed tomatoes', qty: 400, unit: 'g' },
    { name: 'Wheat tortillas', qty: 8, unit: 'pcs', expiresInDays: 20 },
    { name: 'Soy sauce', qty: 150, unit: 'ml' },
    // Cupboard and freezer
    { name: 'Chickpeas', qty: 400, unit: 'g' },
    { name: 'Lentils', qty: 500, unit: 'g' },
    { name: 'Noodles', qty: 250, unit: 'g' },
    { name: 'Frozen peas', qty: 400, unit: 'g', expiresInDays: 150 },
    { name: 'Frozen berries', qty: 300, unit: 'g', expiresInDays: 150 },
    { name: 'Vegetable stock', qty: 1000, unit: 'ml' },
    { name: 'Dark chocolate', qty: 100, unit: 'g' },
    { name: 'Baking powder', qty: 50, unit: 'g' },
    { name: 'Vinegar', qty: 500, unit: 'ml' }
  ]);
  const today = todayISO();
  const past = [[-1, 'tuna-pasta'], [-2, 'quesadillas'], [-3, 'fried-rice'], [-5, 'lemon-chicken'], [-7, 'fried-rice'], [-8, 'zucchini-soup'], [-10, 'quesadillas'], [-11, 'spanish-omelette']];
  d.history = past
    .map(([offset, id]) => {
      const r = findRecipe(id);
      if (!r) return null;
      return { id: `demo${offset}`, date: addDays(today, offset), recipeId: id, portions: 1, kcal: r.nutrition.kcal, protein: r.nutrition.protein, carbs: r.nutrition.carbs, fat: r.nutrition.fat };
    })
    .filter(Boolean);
  d.favorites = ['spanish-omelette', 'tuna-pasta', 'quesadillas', 'pisto-egg', 'mini-banana-bread'];
  d.xp = 340;
  return d;
}
