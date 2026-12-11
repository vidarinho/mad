// Swipe-left rows (design 008). The rules are pure functions; attachSwipeRows wires them to pointer events.
// The open state lives in the caller (ui.swipeOpen); this module only moves classes and one CSS variable.

export const ACTION_WIDTH = 88; // px, same as --swipe-w in the CSS
export const MAX_PULL = 160; // px, the row never goes further than this
export const LOCK_DISTANCE = 8; // px of movement before the direction is decided
export const OPEN_AT = ACTION_WIDTH / 2; // px, half of the action
export const FLICK_SPEED = 0.5; // px per ms

// Where the front of the row is, in px (0 closed, -88 open, to -160 while pulling past it).
// Follows the finger 1:1 up to 88 px, then with resistance. Dragging right of closed does nothing.
export function swipeOffset(wasOpen, dx) {
  const raw = (wasOpen ? -ACTION_WIDTH : 0) + dx;
  if (raw >= 0) return 0;
  if (raw >= -ACTION_WIDTH) return raw;
  return Math.max(-MAX_PULL, -ACTION_WIDTH + (raw + ACTION_WIDTH) * 0.4);
}

// What a gesture means, from its total movement and its end speed (px per ms, negative is leftward).
// 'tap': under 8 px. 'scroll': mostly vertical, leave it to the browser.
// 'open' or 'close': where the row settles.
export function decideSwipe(dx, dy, velocity = 0, wasOpen = false) {
  if (Math.hypot(dx, dy) < LOCK_DISTANCE) return 'tap';
  if (Math.abs(dx) <= Math.abs(dy)) return 'scroll';
  if (velocity < -FLICK_SPEED) return 'open';
  if (velocity > FLICK_SPEED) return 'close';
  return swipeOffset(wasOpen, dx) <= -OPEN_AT ? 'open' : 'close';
}

// Opens the row with this id (or none) and closes all the others. Touches only classes, so a
// tap that is on its way is never swallowed by a re-render.
export function setOpenRow(listEl, id) {
  for (const row of listEl.querySelectorAll('.swipe')) row.classList.toggle('is-open', row.dataset.id === id);
}

// Delegated listeners on the list: pointerdown, pointermove, pointerup, pointercancel and a click guard.
// getOpenId() and setOpenId(id) read and write the open row. Does nothing in edit mode (listEl.classList 'editing').
export function attachSwipeRows(listEl, { getOpenId, setOpenId }) {
  let gesture = null;
  let swallowClick = false;

  const rowOf = (target) => target.closest('.swipe');
  const setX = (row, px) => row.style.setProperty('--swipe-x', `${px}px`);
  const finish = (row) => {
    row.classList.remove('is-dragging');
    row.style.removeProperty('--swipe-x');
  };

  listEl.addEventListener('pointerdown', (e) => {
    swallowClick = false;
    const row = rowOf(e.target);
    if (!row || listEl.classList.contains('editing')) return;
    if (e.button !== 0 || e.target.closest('.swipe-delete')) return;
    gesture = {
      row,
      id: row.dataset.id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      wasOpen: getOpenId() === row.dataset.id,
      locked: null,
      last: { x: e.clientX, t: e.timeStamp },
      velocity: 0,
    };
  });

  listEl.addEventListener('pointermove', (e) => {
    const g = gesture;
    if (!g || e.pointerId !== g.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (g.locked === null) {
      const decision = decideSwipe(dx, dy, 0, g.wasOpen);
      if (decision === 'tap') return;
      if (decision === 'scroll') {
        g.locked = 'y';
        return;
      }
      g.locked = 'x';
      try {
        g.row.setPointerCapture(e.pointerId);
      } catch {
        // The pointer is already gone; the gesture ends on its own.
      }
      g.row.classList.add('is-dragging');
    }
    if (g.locked !== 'x') return;
    const dt = e.timeStamp - g.last.t;
    if (dt >= 10) {
      g.velocity = (e.clientX - g.last.x) / dt;
      g.last = { x: e.clientX, t: e.timeStamp };
    }
    setX(g.row, swipeOffset(g.wasOpen, dx));
  });

  listEl.addEventListener('pointerup', (e) => {
    const g = gesture;
    if (!g || e.pointerId !== g.pointerId) return;
    gesture = null;
    if (g.locked !== 'x') return;
    swallowClick = true;
    setTimeout(() => {
      swallowClick = false;
    }, 100);
    const decision = decideSwipe(e.clientX - g.startX, e.clientY - g.startY, g.velocity, g.wasOpen);
    finish(g.row);
    setOpenId(decision === 'open' ? g.id : null);
    setOpenRow(listEl, decision === 'open' ? g.id : null);
  });

  // The browser took the gesture (vertical scroll): put the row back as it was.
  listEl.addEventListener('pointercancel', (e) => {
    const g = gesture;
    if (!g || e.pointerId !== g.pointerId) return;
    gesture = null;
    finish(g.row);
  });

  // The click that follows a drag must not do anything. A plain tap on the front of the open row closes it
  // and goes no further, so a row that opens something on tap (a game) does not open it.
  listEl.addEventListener(
    'click',
    (e) => {
      if (swallowClick) {
        swallowClick = false;
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      const row = rowOf(e.target);
      if (!row || e.target.closest('.swipe-delete') || listEl.classList.contains('editing')) return;
      if (getOpenId() === row.dataset.id) {
        setOpenId(null);
        setOpenRow(listEl, null);
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true,
  );
}
