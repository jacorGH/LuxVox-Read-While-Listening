// Spaced repetition: a compact FSRS-4.5 scheduler (default weights,
// 90% target retention). Ratings: 1 Again, 2 Hard, 3 Good, 4 Easy.

const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const RETENTION = 0.9;
export const DAY = 864e5;

const clampD = d => Math.min(10, Math.max(1, d));
const initD = g => clampD(W[4] - (g - 3) * W[5]);

export function newCard(now = Date.now()) {
  return { state: 'new', s: 0, d: 0, due: now, last: 0, reps: 0, lapses: 0, first: null };
}

export function retrievability(card, now = Date.now()) {
  if (card.state === 'new' || !card.s) return 0;
  const t = Math.max(0, (now - card.last) / DAY);
  return Math.pow(1 + FACTOR * t / card.s, DECAY);
}

function intervalDays(s) {
  const ivl = (s / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1);
  return Math.min(36500, Math.max(1, Math.round(ivl)));
}

// Returns a new card object; does not mutate.
export function rate(card, g, now = Date.now()) {
  const c = { ...card };
  if (c.state === 'new') {
    c.s = W[g - 1];
    c.d = initD(g);
    c.first = now;
  } else {
    const r = retrievability(c, now);
    if (g === 1) {
      c.s = Math.min(c.s, W[11] * Math.pow(c.d, -W[12]) * (Math.pow(c.s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
      c.lapses++;
    } else {
      const hard = g === 2 ? W[15] : 1;
      const easy = g === 4 ? W[16] : 1;
      c.s = c.s * (1 + Math.exp(W[8]) * (11 - c.d) * Math.pow(c.s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy);
    }
    c.d = clampD(W[7] * initD(4) + (1 - W[7]) * (c.d - W[6] * (g - 3)));
  }
  c.state = 'review';
  c.reps++;
  c.last = now;
  c.ivl = g === 1 ? 0 : intervalDays(c.s);
  c.due = g === 1 ? now : now + c.ivl * DAY;
  return c;
}

export function fmtInterval(days) {
  if (!days) return 'now';
  if (days < 30) return days + 'd';
  if (days < 365) return Math.round(days / 30) + 'mo';
  return (days / 365).toFixed(1).replace('.0', '') + 'y';
}
