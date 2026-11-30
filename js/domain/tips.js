// "Tip of the day" for the home screen: short, useful and a bit cheeky.
// Jokes are about food, fridges and kitchens, never about the person's body or weight.

import { todayISO } from '../lib/dates.js';

export const TIPS = [
  'A meal cooked at home costs about a third of a delivery. That is two extra coffees, but you did not hear it from us.',
  'Rice doubles in size when it cooks. Plan for it, or enjoy rice for three days.',
  'Bread going stale? Freeze it in slices. Future you will toast it and feel very smart.',
  'Wilted spinach is not sad. It is ready for an omelette.',
  'Black bananas are not rubbish. They are banana bread in disguise.',
  'Salt the pasta water like the sea. Not like the Dead Sea.',
  'Cooking for one? Make two servings. Tomorrow\'s lunch just sorted itself out.',
  '"Best before" is a suggestion. "Use by" is a warning. Knowing the difference saves money.',
  'Leftovers last 3 to 4 days in the fridge. After that they start paying rent.',
  'Frozen veg is as healthy as fresh, and it never judges you for forgetting it.',
  'A sharp knife is safer than a blunt one. Ironic, but true.',
  'Instant noodles plus an egg plus spinach is dinner. Instant noodles alone is a cry for help.',
  'Let the pan get hot before the food goes in. Patience is a seasoning.',
  'Herbs going floppy? Stand them in a glass of water like flowers. Fancy and practical.',
  'The fridge door is the warmest spot. Sauces live there, milk and eggs should not.',
  'Read the whole recipe first. Finding "marinate overnight" in step 4 at 9 pm hurts.',
  'Tomatoes taste better out of the fridge. Lettuce disagrees: keep it in.',
  'Cook once, eat twice, wash up once. That is not laziness, it is planning.'
];

/** Same tip all day, a different one tomorrow. */
export function tipOfTheDay(date = todayISO()) {
  const n = [...date].reduce((s, c) => s * 31 + c.charCodeAt(0), 7);
  return TIPS[Math.abs(n) % TIPS.length];
}

/** A tip about the person's own situation when there is one worth mentioning, otherwise the tip of the day. */
export function homeTip({ streak = 0, fridgeCount = 0, cookedBefore = false } = {}) {
  if (streak >= 7) return `${streak} days in a row. Delivery apps have started sending worried emails.`;
  if (streak >= 3) return `${streak} days cooking in a row. Your pans have never felt so useful.`;
  if (fridgeCount > 0 && fridgeCount < 4) return 'Your fridge is starting to echo. A quick shop would open up a lot more recipes.';
  if (cookedBefore && streak === 0) return 'Your stove misses you. It told us. Something quick tonight?';
  return tipOfTheDay();
}
