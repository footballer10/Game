// Keyboard, mouse and gamepad input.
const keys = new Set();
const pressed = new Set();
const mouse = { x: 0, y: 0, left: false, right: false, leftPressed: false, rightPressed: false, moved: false };
const pad = { connected: false, mx: 0, my: 0, ax: 0, ay: 0, focus: false, dash: false, ult: false, pause: false, prev: {} };
let lastDevice = 'mouse';

export const Input = {
  keys, mouse, pad,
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
    window.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true; lastDevice = 'mouse'; });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) { mouse.left = true; mouse.leftPressed = true; }
      if (e.button === 2) { mouse.right = true; mouse.rightPressed = true; }
      lastDevice = 'mouse';
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) mouse.left = false;
      if (e.button === 2) mouse.right = false;
    });
    window.addEventListener('contextmenu', (e) => { if (e.target === canvas) e.preventDefault(); });
  },
  down(code) { return keys.has(code); },
  // true once per press
  hit(code) { return pressed.has(code); },
  anyHit(...codes) { return codes.some((c) => pressed.has(c)); },
  endFrame() { pressed.clear(); mouse.leftPressed = false; mouse.rightPressed = false; },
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
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  },
};
