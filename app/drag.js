// Drag to reorder for the ranking list (design 012). Pointer events on the grip handle only, so the page
// still scrolls with a finger anywhere else. The DOM is only moved with transforms while dragging; the
// new order is handed to onDrop(participantId, toIndex) once, and the screen is drawn again from the draft.
// The Move up and Move down buttons are the way without dragging.

const START_PX = 4;
const EDGE_PX = 72;
const MAX_SCROLL_PX = 14;

// Pure: the index the dragged row would land on. `mids` are the row centres in page coordinates,
// `center` is the dragged row's centre. Rows other than the dragged one that are above the centre count.
export function dropIndex(mids, from, center) {
  return mids.filter((mid, i) => i !== from && mid < center).length;
}

export function attachRankDrag(list, { onDrop }) {
  list.addEventListener('contextmenu', (e) => {
    if (e.target.closest?.('.rank-handle')) e.preventDefault();
  });
  list.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest?.('.rank-handle');
    if (!handle || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const items = [...list.children];
    const item = handle.closest('.rank-item');
    const from = items.indexOf(item);
    if (from === -1) return;
    e.preventDefault();
    begin({ list, handle, item, items, from, pointerId: e.pointerId, startY: e.clientY, onDrop });
  });
}

function begin({ list, handle, item, items, from, pointerId, startY, onDrop }) {
  const startScroll = window.scrollY;
  const mids = items.map((el) => {
    const r = el.getBoundingClientRect();
    return r.top + window.scrollY + r.height / 2;
  });
  const height = item.getBoundingClientRect().height;
  let clientY = startY;
  let dragging = false;
  let target = from;
  let frame = null;

  const offset = () => clientY - startY + (window.scrollY - startScroll);

  function shiftOthers() {
    items.forEach((el, j) => {
      if (j === from) return;
      const down = from < target && j > from && j <= target;
      const up = from > target && j >= target && j < from;
      el.style.transform = down ? `translateY(${-height}px)` : up ? `translateY(${height}px)` : '';
    });
  }

  function update() {
    const dy = offset();
    if (!dragging) {
      if (Math.abs(dy) < START_PX) return;
      dragging = true;
      list.classList.add('is-sorting');
      item.classList.add('is-dragging');
    }
    item.style.transform = `translateY(${dy}px)`;
    target = dropIndex(mids, from, mids[from] + dy);
    shiftOthers();
  }

  // Scrolls the page while the pointer is near the top or the bottom (above the sticky footer).
  function autoscroll() {
    frame = null;
    if (!dragging) return;
    const footer = document.querySelector('.rank-actions');
    const bottom = footer ? footer.getBoundingClientRect().top : window.innerHeight;
    let step = 0;
    if (clientY < EDGE_PX) step = -MAX_SCROLL_PX * Math.min(1, (EDGE_PX - clientY) / EDGE_PX);
    else if (clientY > bottom - EDGE_PX) step = MAX_SCROLL_PX * Math.min(1, (clientY - (bottom - EDGE_PX)) / EDGE_PX);
    if (step !== 0) {
      window.scrollBy(0, step);
      update();
    }
    frame = requestAnimationFrame(autoscroll);
  }

  function clean() {
    handle.removeEventListener('pointermove', onMove);
    handle.removeEventListener('pointerup', onUp);
    handle.removeEventListener('pointercancel', onCancel);
    handle.removeEventListener('lostpointercapture', onCancel);
    document.removeEventListener('keydown', onKey);
    if (frame !== null) cancelAnimationFrame(frame);
    list.classList.remove('is-sorting');
    item.classList.remove('is-dragging');
    for (const el of items) el.style.transform = '';
    try {
      handle.releasePointerCapture(pointerId);
    } catch {
      // The capture is already gone.
    }
  }

  function onMove(e) {
    if (e.pointerId !== pointerId) return;
    clientY = e.clientY;
    update();
    if (dragging && frame === null) frame = requestAnimationFrame(autoscroll);
  }
  function onUp(e) {
    if (e.pointerId !== pointerId) return;
    const moved = dragging && target !== from;
    clean();
    if (moved) onDrop(item.dataset.id, target);
  }
  function onCancel() {
    clean();
  }
  function onKey(e) {
    if (e.key === 'Escape') clean();
  }

  handle.setPointerCapture(pointerId);
  handle.addEventListener('pointermove', onMove);
  handle.addEventListener('pointerup', onUp);
  handle.addEventListener('pointercancel', onCancel);
  handle.addEventListener('lostpointercapture', onCancel);
  document.addEventListener('keydown', onKey);
}
