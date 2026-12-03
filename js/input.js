// Keyboard, mouse and gamepad input.
const keys = new Set();
const pressed = new Set();
const mouse = { x: 0, y: 0, left: false, right: false, leftPressed: false, rightPressed: false, moved: false };
const pad = { connected: false, mx: 0, my: 0, ax: 0, ay: 0, focus: false, dash: false, ult: false, pause: false, prev: {} };
let lastDevice = 'mouse';
// Virtual twin-stick state for touch screens. Positions are CSS pixels.
const touch = {
  enabled: false, inRun: false,
  move: null, aim: null,         // { id, ox, oy, x, y }
  mx: 0, my: 0, ax: 0, ay: 0, aimMag: 0,
  dash: false, ult: false, pause: false,
  R: 62,
  buttons() {
    const W = window.innerWidth, H = window.innerHeight;
    const s = Math.min(1.15, Math.max(0.8, Math.min(W, H) / 700));
    return {
      dash: { x: W - 78 * s, y: H - 200 * s, r: 40 * s, label: 'DASH' },
      ult: { x: W - 178 * s, y: H - 92 * s, r: 40 * s, label: 'ULT' },
      pause: { x: W - 36 * s, y: 124 * s, r: 22 * s, label: 'II' },
    };
  },
};
function stickVec(st) {
  let dx = st.x - st.ox, dy = st.y - st.oy;
  const l = Math.hypot(dx, dy), R = touch.R;
  if (l > R) { st.ox = st.x - dx / l * R; st.oy = st.y - dy / l * R; dx = st.x - st.ox; dy = st.y - st.oy; } // stick follows the finger
  return [dx / R, dy / R, Math.min(1, l / R)];
}

export const Input = {
  keys, mouse, pad, touch,
  get lastDevice() { return lastDevice; },
  init(canvas) {
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const uiHandled = e.defaultPrevented; // a menu already consumed this key
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!uiHandled && !keys.has(e.code)) pressed.add(e.code);
      keys.add(e.code);
      lastDevice = 'mouse';
    });
    window.addEventListener('keyup', (e) => keys.delete(e.code));
    window.addEventListener('blur', () => { keys.clear(); mouse.left = mouse.right = false; });
    window.addEventListener('mousemove', (e) => {
      if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
      if (document.pointerLockElement === canvas) {
        // locked: the real cursor is hidden and frozen, so steer a virtual one
        mouse.x = Math.max(0, Math.min(window.innerWidth, mouse.x + (e.movementX || 0)));
        mouse.y = Math.max(0, Math.min(window.innerHeight, mouse.y + (e.movementY || 0)));
      } else { mouse.x = e.clientX; mouse.y = e.clientY; }
      mouse.moved = true; lastDevice = 'mouse';
    });
    canvas.addEventListener('mousedown', (e) => {
      if (touch.inRun && lastDevice === 'touch') return;
      if (e.button === 0) { mouse.left = true; mouse.leftPressed = true; }
      if (e.button === 2) { mouse.right = true; mouse.rightPressed = true; }
      lastDevice = 'mouse';
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) mouse.left = false;
      if (e.button === 2) mouse.right = false;
    });
    window.addEventListener('contextmenu', (e) => { if (e.target === canvas) e.preventDefault(); });
    // ---- touch: virtual sticks + buttons ----
    const onDown = (e) => {
      if (e.pointerType !== 'touch') return;
      touch.enabled = true; lastDevice = 'touch';
      if (!touch.inRun) return;
      e.preventDefault();
      const x = e.clientX, y = e.clientY;
      const B = touch.buttons();
      for (const k of ['pause', 'ult', 'dash']) {
        const b = B[k];
        if ((x - b.x) ** 2 + (y - b.y) ** 2 < (b.r * 1.35) ** 2) { touch[k] = true; b.pressedAt = performance.now(); touch['_' + k] = performance.now(); return; }
      }
      if (x < window.innerWidth * 0.5) { if (!touch.move) touch.move = { id: e.pointerId, ox: x, oy: y, x, y }; }
      else if (!touch.aim) touch.aim = { id: e.pointerId, ox: x, oy: y, x, y };
    };
    const onMove = (e) => {
      if (e.pointerType !== 'touch') return;
      for (const st of [touch.move, touch.aim]) if (st && st.id === e.pointerId) { st.x = e.clientX; st.y = e.clientY; }
    };
    const onUp = (e) => {
      if (e.pointerType !== 'touch') return;
      if (touch.move && touch.move.id === e.pointerId) touch.move = null;
      if (touch.aim && touch.aim.id === e.pointerId) touch.aim = null;
    };
    canvas.addEventListener('pointerdown', onDown, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('touchstart', () => { touch.enabled = true; lastDevice = 'touch'; }, { passive: true });
  },
  // Recompute stick vectors once per frame.
  pollTouch() {
    if (touch.move) { const [x, y] = stickVec(touch.move); touch.mx = x; touch.my = y; } else { touch.mx = touch.my = 0; }
    if (touch.aim) { const [x, y, m] = stickVec(touch.aim); touch.ax = x; touch.ay = y; touch.aimMag = m; } else { touch.ax = touch.ay = 0; touch.aimMag = 0; }
  },
  releaseTouch() { touch.move = touch.aim = null; touch.mx = touch.my = touch.ax = touch.ay = touch.aimMag = 0; },
  down(code) { return keys.has(code); },
  // true once per press
  hit(code) { return pressed.has(code); },
  anyHit(...codes) { return codes.some((c) => pressed.has(c)); },
  endFrame() { pressed.clear(); mouse.leftPressed = false; mouse.rightPressed = false; touch.dash = touch.ult = touch.pause = false; },
  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    pad.connected = !!gp;
    if (!gp) return;
    const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v);
    pad.mx = dz(gp.axes[0] || 0); pad.my = dz(gp.axes[1] || 0);
    pad.ax = dz(gp.axes[2] || 0); pad.ay = dz(gp.axes[3] || 0);
    const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const now = { a: b(0), b: b(1), x: b(2), y: b(3), lb: b(4), rb: b(5), lt: b(6), rt: b(7), start: b(9), up: b(12), down: b(13), left: b(14), right: b(15) };
    const edge = (k) => now[k] && !pad.prev[k];
    pad.focus = now.rt;
    pad.dash = edge('a') || edge('lb') || edge('lt');
    pad.ult = edge('y') || edge('rb');
    pad.pause = edge('start');
    pad.confirm = edge('a');
    pad.back = edge('b');
    pad.reroll = edge('x');
    pad.navUp = edge('up'); pad.navDown = edge('down'); pad.navLeft = edge('left'); pad.navRight = edge('right');
    if (Math.abs(pad.mx) + Math.abs(pad.my) + Math.abs(pad.ax) + Math.abs(pad.ay) > 0 || Object.values(now).some(Boolean)) lastDevice = 'pad';
    pad.prev = now;
  },
  moveVector() {
    let x = 0, y = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
    if (pad.connected && (pad.mx || pad.my)) { x += pad.mx; y += pad.my; }
    if (touch.mx || touch.my) { x += touch.mx; y += touch.my; }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  },
};
