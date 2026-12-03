// Fullscreen and mouse lock. While a run is being played the mouse is locked to
// the game, so moving to the screen edge never reaches the browser tabs, dock or
// other apps. Menus release it so the normal cursor works there.
const doc = document;
export function isFullscreen() { return !!(doc.fullscreenElement || doc.webkitFullscreenElement); }
export function toggleFullscreen() {
  try {
    if (isFullscreen()) (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
    else {
      const el = doc.documentElement;
      const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' });
      if (p && p.catch) p.catch(() => {});
    }
  } catch (e) { /* not supported */ }
}

export const MouseLock = {
  canvas: null,
  wanted: () => false,
  onLost: () => {},
  intentional: false,
  init(canvas, wanted, onLost) {
    this.canvas = canvas; this.wanted = wanted; this.onLost = onLost;
    if (!canvas.requestPointerLock) return;
    const tryLock = () => setTimeout(() => this.request(), 30);
    canvas.addEventListener('mousedown', () => this.request());
    doc.addEventListener('click', tryLock);
    doc.addEventListener('keydown', (e) => { if (e.key !== 'Escape') tryLock(); });
    doc.addEventListener('pointerlockchange', () => {
      if (!this.locked()) { if (!this.intentional) this.onLost(); this.intentional = false; }
    });
  },
  locked() { return !!this.canvas && doc.pointerLockElement === this.canvas; },
  request() {
    if (!this.canvas || !this.canvas.requestPointerLock || this.locked() || !this.wanted()) return;
    try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* needs a click first */ }
  },
  release() {
    if (!this.locked()) return;
    this.intentional = true;
    doc.exitPointerLock();
  },
};
