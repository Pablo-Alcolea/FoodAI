// Reusable pieces of UI shared by several screens.

import { data, ui, commit, setUI, toast } from '../store.js';
import { click } from '../lib/dom.js';
import { esc } from '../lib/utils.js';
import { icon, toggleIcon, DISH } from './icons.js';
import { navigate, goBack } from '../router.js';
import { missingIngredients } from '../domain/fridge.js';
import { LEVELS, currentStreak, levelOf } from '../domain/stats.js';
import { isHealthy } from '../domain/health.js';
import { upcoming } from '../domain/plan.js';

export function toggleFavorite(recipe) {
  const isFav = data.favorites.includes(recipe.id);
  commit((d) => {
    d.favorites = isFav ? d.favorites.filter((id) => id !== recipe.id) : [...d.favorites, recipe.id];
  });
  toast(isFav ? 'Removed from your favourites. Their loss.' : 'Saved to your favourites. Good taste.');
}

export function heartButton(recipe, style = '') {
  const fav = data.favorites.includes(recipe.id);
  return `<button class="heartbtn${fav ? ' on' : ''}"${style ? ` style="${style}"` : ''}
    aria-label="${fav ? 'Remove from' : 'Save to'} favourites: ${esc(recipe.name)}" aria-pressed="${fav}"
    ${click(() => toggleFavorite(recipe))}>${toggleIcon('heart', fav)}</button>`;
}

/** Green badge for recipes that are a healthy choice for this person. */
export function healthyBadge(recipe) {
  return isHealthy(recipe, data.profile) ? `<span class="htag">${icon('leaf', 'i s')}Healthy choice</span>` : '';
}

export function macrosRow(n) {
  return `<div class="macros">
    <span title="Protein">${icon('egg', 'i s')}<span class="sr">Protein</span>${n.protein} g</span>
    <span title="Carbs">${icon('cube', 'i s')}<span class="sr">Carbs</span>${n.carbs} g</span>
    <span title="Fat">${icon('drop', 'i s')}<span class="sr">Fat</span>${n.fat} g</span>
  </div>`;
}

export function matchText(missing) {
  if (!missing.length) return '<p class="match ok">You have everything in your fridge</p>';
  return `<p class="match warn">Missing: ${esc(missing.map((m) => m.name.toLowerCase()).join(', '))}</p>`;
}

/** Dish photo over the tinted placeholder; if the image fails, the illustration underneath shows. */
export function recipePhoto(recipe, loading = 'lazy') {
  if (!recipe.image) return '';
  return `<img class="photo" src="${esc(recipe.image)}" alt="" loading="${loading}" decoding="async" onerror="this.remove()">`;
}

export function photoCredit(recipe) {
  const c = recipe.credit;
  if (!c) return '';
  const link = (href, text) => href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text);
  return `<p class="credit">Photo: ${link(c.source, c.author)} · ${link(c.licenseUrl, c.license)}</p>`;
}

/** Recipe card. `swap` = { id, onClick } adds a Swap button on the photo (home suggestions only). */
export function recipeCard(recipe, { macros = true, swap = null } = {}) {
  const missing = missingIngredients(recipe, data.fridge);
  const locked = recipe.level > levelOf(data.xp);
  return `<article class="card${ui.swappedIn === recipe.id ? ' swapin' : ''}">
    <button class="cardmain" ${click(() => navigate(`recipe/${recipe.id}`))}>
      <div class="ph" style="background:${recipe.tint}">
        ${DISH}
        ${recipePhoto(recipe)}
        ${locked ? `<span class="lock">${icon('lock', 'i s')}${LEVELS[recipe.level].name} level</span>` : ''}
      </div>
      <div class="cbody">
        <h3>${esc(recipe.name)}</h3>
        <div class="meta">
          <span>${icon('clock', 'i s')}${recipe.minutes} min</span>
          <span>${icon('hat', 'i s')}${LEVELS[recipe.level].name}</span>
          <span>${recipe.nutrition.kcal} kcal</span>
        </div>
        ${healthyBadge(recipe)}
        ${macros && data.profile.tracker ? macrosRow(recipe.nutrition) : ''}
        ${matchText(missing)}
      </div>
    </button>
    ${heartButton(recipe)}
    ${swap ? `<button class="swapbtn" id="${swap.id}" aria-label="Swap ${esc(recipe.name)} for a similar recipe" ${click(swap.onClick)}>${icon('rotate', 'i s')}Swap</button>` : ''}
  </article>`;
}

export function backButton(label = 'Back') {
  return `<div class="backrow"><button class="btn ghost" ${click(() => goBack())}>${icon('back')}${label}</button></div>`;
}

export function chip(label, active, onClick) {
  return `<button class="chip${active ? ' on' : ''}" aria-pressed="${!!active}" ${click(onClick)}>${esc(label)}</button>`;
}

export function emptyState(iconName, text, actions = '') {
  return `<div class="empty">${icon(iconName, 'i', 'width:34px;height:34px')}<p>${text}</p>${actions ? `<div class="actions" style="justify-content:center">${actions}</div>` : ''}</div>`;
}

export function header(route) {
  const streak = currentStreak(data.history);
  const toBuy = data.shopping.filter((s) => !s.done).length;
  const planned = upcoming(data).length;
  const item = (name, iconName, title, sub, badge, color, badgeStyle) => `
    <button class="mitem${route === name ? ' on' : ''}" ${click(() => navigate(name))}>
      <span class="micon"${color ? ` style="color:${color}"` : ''}>${icon(iconName)}</span>
      <span>${title}<small>${sub}</small></span>
      ${badge != null ? `<span class="badge"${badgeStyle ? ` style="${badgeStyle}"` : ''}>${badge}</span>` : ''}
    </button>`;
  return `<header class="top"><div class="topin">
    <div style="justify-self:start">
      <button class="iconbtn${route === 'profile' ? ' on' : ''}" aria-label="Your profile" ${click(() => navigate('profile'))}>${icon('user')}</button>
    </div>
    <button class="logo" aria-label="FoodAI, go to home" ${click(() => navigate('home'))}>FOOD<span>AI</span></button>
    <div class="menuwrap">
      <button class="iconbtn${ui.menuOpen ? ' on' : ''}" aria-label="Open menu" aria-expanded="${ui.menuOpen}" ${click(() => setUI({ menuOpen: !ui.menuOpen }))}>${icon('menu')}</button>
      ${ui.menuOpen ? `<nav class="dropdown" aria-label="Main menu">
        ${item('fridge', 'fridge', 'Fridge', 'Your ingredients', data.fridge.length, '', 'background:var(--green-soft);color:var(--green-strong)')}
        ${item('shopping', 'cart', 'Shopping list', 'What to buy next', toBuy || null, '', 'background:var(--green-soft);color:var(--green-strong)')}
        ${item('plan', 'calendar', 'Week plan', 'Lunch and dinner, sorted', planned || null, '', 'background:var(--green-soft);color:var(--green-strong)')}
        ${item('calendar', 'flame', 'Streak', 'Calendar of what you cook', streak, 'var(--orange)', '')}
        ${item('discover', 'hat', 'Discover', 'Search by ingredient or macros', null, '', '')}
        ${item('favorites', 'heart', 'Favourites', 'Your saved recipes', data.favorites.length, 'var(--pink)', 'background:var(--pink-soft);color:var(--pink-text)')}
      </nav>` : ''}
    </div>
  </div></header>`;
}

export function cameraButton() {
  return `<button class="fab" aria-label="Scan ingredients with the camera" ${click(() => navigate('scan'))}>${icon('camera')}</button>`;
}

export function toastView() {
  return ui.toast ? `<div class="toast" role="status">${icon('check', 'i s')}${esc(ui.toast)}</div>` : '';
}
