// Fun effects (013): snow in front of the app, confetti on save, disco mode. Decoration only: nothing here
// touches the state, and every effect is off when the phone asks for reduced motion.

export const SNOW_KEY = 'mad-snow';

// Snow is on by default, except when the phone asks for reduced motion. A choice on this phone wins.
export function snowWanted(saved, reducedMotion) {
  if (saved === 'on') return true;
  if (saved === 'off') return false;
  return !reducedMotion;
}

export const WINNER_QUIPS = [
  (w) => `${w} takes it!`,
  (w) => `All hail ${w}.`,
  (w) => `${w} is buying the next round.`,
  (w) => `${w} will not shut up about this.`,
  (w) => `Someone check ${w} for cheating.`,
  (w) => `${w}, please stay humble.`,
  (w) => `${w} has peaked. It is all downhill now.`,
];

export function winnerQuip(winners, random = Math.random) {
  if (winners.length === 0) return '';
  const who = winners.length === 1 ? winners[0] : `${winners.slice(0, -1).join(', ')} and ${winners.at(-1)}`;
  return WINNER_QUIPS[Math.floor(random() * WINNER_QUIPS.length)](who);
}

// The rank that gets the snail: the last rank, only with 3 or more players and only when the last rank is
// not also the first (everyone at 0 gets no snail).
export function snailRank(rows) {
  if (rows.length < 3) return null;
  const last = Math.max(...rows.map((r) => r.rank));
  return last > 1 ? last : null;
}

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function makeCanvas(className) {
  const canvas = document.createElement('canvas');
  canvas.className = className;
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const fit = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    canvas.getContext('2d').setTransform(ratio, 0, 0, ratio, 0, 0);
  };
  fit();
  window.addEventListener('resize', fit);
  return canvas;
}

// --- Snow ---------------------------------------------------------------------------------------------------

let snow = null;

function startSnow() {
  if (snow) return;
  const canvas = makeCanvas('fx-snow');
  const ctx = canvas.getContext('2d');
  const count = Math.round(Math.min(90, (window.innerWidth * window.innerHeight) / 6000));
  const flakes = Array.from({ length: count }, () => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    r: 1 + Math.random() * 2.5,
    speed: 0.4 + Math.random() * 1.1,
    drift: Math.random() * Math.PI * 2,
  }));
  let frame = 0;
  const tick = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (const f of flakes) {
      f.drift += 0.01;
      f.y += f.speed;
      f.x += Math.sin(f.drift) * 0.5;
      if (f.y > h + 5) {
        f.y = -5;
        f.x = Math.random() * w;
      }
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  snow = { canvas, stop: () => cancelAnimationFrame(frame) };
}

function stopSnow() {
  if (!snow) return;
  snow.stop();
  snow.canvas.remove();
  snow = null;
}

// Wires the ❄ button. The setting is stored per phone; storage may be null (private mode).
export function initSnow(button, storage) {
  let on = snowWanted(storage?.getItem(SNOW_KEY) ?? null, reduced());
  const apply = () => {
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Turn snow off' : 'Turn snow on');
    if (on && !document.hidden) startSnow();
    else stopSnow();
  };
  button.addEventListener('click', () => {
    on = !on;
    try {
      storage?.setItem(SNOW_KEY, on ? 'on' : 'off');
    } catch {
      // The choice then lasts until reload.
    }
    apply();
  });
  // No animation in a hidden tab.
  document.addEventListener('visibilitychange', apply);
  apply();
}

// --- Confetti -----------------------------------------------------------------------------------------------

const PARTY = ['#ffb020', '#5dd39e', '#ff6b6b', '#6ec1ff', '#c792ff', '#ffd166'];
const GOLD = ['#ffb020', '#ffd166', '#fff3c4', '#e89b00'];

let confetti = null;

// big: a burst from the bottom corners in gold (a saved ranking); small: a pop from the middle (an add).
export function celebrate(big = false) {
  if (reduced()) return;
  if (!confetti) {
    const canvas = makeCanvas('fx-confetti');
    confetti = { canvas, ctx: canvas.getContext('2d'), bits: [], frame: 0 };
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const colors = big ? GOLD.concat(PARTY) : PARTY;
  const origins = big ? [[0, h], [w, h]] : [[w / 2, h * 0.6]];
  for (const [ox, oy] of origins) {
    for (let i = 0; i < (big ? 90 : 45); i++) {
      const toCenter = ox < w / 2 ? 1 : ox > w / 2 ? -1 : Math.random() * 2 - 1;
      confetti.bits.push({
        x: ox,
        y: oy,
        vx: toCenter * (2 + Math.random() * (big ? 7 : 4)),
        vy: -(big ? 10 : 6) - Math.random() * (big ? 8 : 5),
        size: 5 + Math.random() * 5,
        spin: Math.random() * Math.PI,
        vspin: (Math.random() - 0.5) * 0.4,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 0,
      });
    }
  }
  if (!confetti.frame) confetti.frame = requestAnimationFrame(confettiTick);
}

function confettiTick() {
  const { ctx, bits } = confetti;
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  for (const b of bits) {
    b.life++;
    b.vy += 0.25;
    b.vx *= 0.99;
    b.x += b.vx;
    b.y += b.vy;
    b.spin += b.vspin;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.spin);
    ctx.fillStyle = b.color;
    ctx.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
    ctx.restore();
  }
  confetti.bits = bits.filter((b) => b.y < window.innerHeight + 20 && b.life < 300);
  if (confetti.bits.length) {
    confetti.frame = requestAnimationFrame(confettiTick);
  } else {
    confetti.canvas.remove();
    confetti = null;
  }
}

// --- Disco --------------------------------------------------------------------------------------------------

// 5 taps on the header image within 2 seconds start 8 seconds of disco.
export function initDisco(target) {
  let taps = [];
  target.addEventListener('click', () => {
    const now = Date.now();
    taps = taps.filter((t) => now - t < 2000).concat(now);
    if (taps.length < 5 || reduced() || document.body.classList.contains('disco')) return;
    taps = [];
    document.body.classList.add('disco');
    celebrate(true);
    setTimeout(() => celebrate(true), 1500);
    setTimeout(() => document.body.classList.remove('disco'), 8000);
  });
}
