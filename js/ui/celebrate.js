// Celebration when you finish a recipe: points counting up, the level bar filling
// (with a level-up if it happens) and the streak flame growing if today adds a day.
//
// The first render shows the "before" state; animateCelebration() then moves each piece
// to the "after" state. Any later re-render draws the final state straight away,
// so a re-render in the middle never leaves the numbers half-way.

import { ui, setUI, refresh } from '../store.js';
import { click } from '../lib/dom.js';
import { esc } from '../lib/utils.js';
import { icon } from './icons.js';
import { LEVELS, levelProgress } from '../domain/stats.js';

const CONFETTI = ['var(--green)', 'var(--orange)', 'var(--pink)', 'var(--star)', 'var(--blue)', 'var(--green-ring)'];

const HEADLINES = [
  'Better than any delivery.',
  'Chef mode: on.',
  'The kitchen survived. Well done.',
  'Plated. Proud of you.',
  'Your fridge thanks you.'
];

export function closeCelebration() {
  setUI({ celebrate: null });
}

function confetti() {
  return Array.from({ length: 18 }, (_, i) => {
    const left = (i * 37) % 100;
    const delay = ((i * 7) % 10) / 20;
    const color = CONFETTI[i % CONFETTI.length];
    return `<i style="left:${left}%;animation-delay:${delay}s;background:${color}"></i>`;
  }).join('');
}

export function celebrationView() {
  const c = ui.celebrate;
  if (!c) return '';
  const first = !c.started;
  const before = levelProgress(c.xpBefore);
  const after = levelProgress(c.xpAfter);
  const levelUp = after.lvl > before.lvl;
  const streakUp = c.streakAfter > c.streakBefore;
  const shownLevel = first ? before : after;
  if (c.headline == null) c.headline = Math.floor(Math.random() * HEADLINES.length); // picked once, kept on re-renders
  const headline = HEADLINES[c.headline];

  return `<div class="celebrate" role="dialog" aria-modal="true" aria-labelledby="cel-title" aria-describedby="cel-summary">
    <div class="celcard">
      <div class="confetti" aria-hidden="true">${confetti()}</div>
      <span class="celicon" aria-hidden="true">${icon('check')}</span>
      <p class="eyebrow">Recipe complete</p>
      <h2 id="cel-title">${esc(c.name)}</h2>
      <p class="muted">${headline}</p>

      <p class="celxp" aria-hidden="true"><b id="cel-points">+${first ? 0 : c.points}</b><span>points</span></p>
      ${c.bonus ? `<p class="celbonus">${icon('leaf', 'i s')}Includes +${c.bonus} healthy bonus</p>` : ''}

      <div class="cellevel" aria-hidden="true">
        <div class="lab"><span id="cel-level">${icon('hat', 'i s')}${LEVELS[shownLevel.lvl].name}</span>
          <span>${after.lvl < 3 ? `${after.toNext} to ${LEVELS[after.lvl + 1].name}` : 'Top level'}</span></div>
        <div class="bar"><div id="cel-bar" style="width:${shownLevel.pct}%"></div></div>
      </div>
      ${levelUp ? `<p class="celup${first ? '' : ' show'}" id="cel-up" aria-hidden="true">${icon('star', 'i s')}Level up: ${LEVELS[after.lvl].name}! New recipes unlocked.</p>` : ''}

      <div class="celstreak${streakUp && !first ? ' grown' : ''}" id="cel-streak" aria-hidden="true">
        <span class="celflame">${icon('flame')}</span>
        <span><b id="cel-streak-n">${first ? c.streakBefore : c.streakAfter}</b> ${c.streakAfter === 1 ? 'day' : 'days'} in a row</span>
        <small>${streakUp ? (c.streakAfter === 1 ? 'New streak started' : '+1 day today') : 'Today already counted'}</small>
      </div>

      <p class="muted">${c.usedUp.length ? `Used up: ${esc(c.usedUp.join(', '))}.` : 'Your fridge is updated.'}</p>
      <p class="sr" id="cel-summary">+${c.points} points${levelUp ? `, level up to ${LEVELS[after.lvl].name}` : ''}. Streak: ${c.streakAfter} ${c.streakAfter === 1 ? 'day' : 'days'}.</p>
      <button class="btn primary big" id="cel-ok" ${click(closeCelebration)}>Keep going</button>
    </div>
  </div>`;
}

function countUp(id, from, to, ms, format) {
  const start = performance.now();
  const step = (now) => {
    const el = document.getElementById(id);
    if (!el) return;
    const t = Math.min(1, (now - start) / ms);
    const eased = 1 - (1 - t) ** 3;
    el.textContent = format(Math.round(from + (to - from) * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Called by main.js after every render: starts the animation once. */
export function animateCelebration() {
  const c = ui.celebrate;
  if (!c || c.started) return;
  c.started = true;
  document.getElementById('cel-ok')?.focus({ preventScroll: true });
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { refresh(); return; }

  const before = levelProgress(c.xpBefore);
  const after = levelProgress(c.xpAfter);
  const levelUp = after.lvl > before.lvl;
  const el = (id) => document.getElementById(id);

  countUp('cel-points', 0, c.points, 900, (v) => `+${v}`);

  // Level bar: fill up to the new value, or to the top and start again on a level-up.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (el('cel-bar')) el('cel-bar').style.width = `${levelUp ? 100 : after.pct}%`;
  }));
  if (levelUp) {
    setTimeout(() => {
      const bar = el('cel-bar');
      if (!bar) return;
      bar.style.transition = 'none';
      bar.style.width = '0%';
      void bar.offsetWidth; // apply the reset before animating again
      bar.style.transition = '';
      bar.style.width = `${after.pct}%`;
      if (el('cel-level')) el('cel-level').innerHTML = `${icon('hat', 'i s')}${LEVELS[after.lvl].name}`;
      el('cel-up')?.classList.add('show');
    }, 1000);
  }

  // Streak: the flame grows and the number goes up.
  if (c.streakAfter > c.streakBefore) {
    setTimeout(() => {
      el('cel-streak')?.classList.add('grown');
      countUp('cel-streak-n', c.streakBefore, c.streakAfter, 400, String);
    }, levelUp ? 1500 : 1000);
  }
}
