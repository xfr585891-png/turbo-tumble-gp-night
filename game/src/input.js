// input.js — keyboard, mouse and touch, folded into one control state.
// Keyboard: arrows / WASD drive, Shift or Space drifts, E uses the item,
// R resets to the track, P pauses, M mutes.
// Mouse: click the menu buttons; while racing, hold the left or right half
// of the screen to steer that way (gas stays on), which keeps one-handed
// mouse play possible. Touch gets on-screen buttons in the corners.

export class Input {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks; // {onFirstGesture, onPause, onMute, onReset, onUseItem, onConfirm}
    this.keys = new Set();
    this.mouseSteer = 0;      // -1 left half held, +1 right half held
    this.mouseDown = false;
    this.touch = { left: false, right: false, gas: false, drift: false, item: false };
    this.touchMode = false;
    this.bind();
  }

  bind() {
    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
      this.hooks.onFirstGesture();
      if (e.repeat) return;
      this.keys.add(key);
      if (key === 'p' || key === 'escape') this.hooks.onPause();
      if (key === 'm') this.hooks.onMute();
      if (key === 'r') this.hooks.onReset();
      if (key === 'e') this.hooks.onUseItem();
      if (key === 'enter') this.hooks.onConfirm();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; this.mouseSteer = 0; });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.hooks.onFirstGesture();
      const rect = this.canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;
      if (e.pointerType === 'touch') {
        this.touchMode = true;
        this.setTouchZone(x, y, true);
      } else {
        this.mouseDown = true;
        this.mouseSteer = x < 0.5 ? -1 : 1;
      }
      this.hooks.onPointer(x, y);
    });
    const release = (e) => {
      if (e.pointerType === 'touch') {
        this.touch = { left: false, right: false, gas: false, drift: false, item: false };
      } else {
        this.mouseDown = false;
        this.mouseSteer = 0;
      }
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.mouseDown || e.pointerType === 'touch') return;
      const rect = this.canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      this.mouseSteer = x < 0.5 ? -1 : 1;
    });
  }

  // Corner zones double as the drawn touch buttons (see render.js).
  setTouchZone(x, y, down) {
    if (y > 0.72 && x < 0.14) this.touch.left = down;
    else if (y > 0.72 && x < 0.3) this.touch.right = down;
    else if (y > 0.72 && x > 0.86) this.touch.gas = down;
    else if (y > 0.72 && x > 0.7) this.touch.drift = down;
    else if (y > 0.5 && y <= 0.72 && x > 0.86) {
      if (down) this.hooks.onUseItem();
      this.touch.item = down;
    }
  }

  // The control triple the physics consumes, plus edge-triggered flags.
  read() {
    const k = this.keys;
    let throttle = 0;
    let steer = 0;
    if (k.has('arrowup') || k.has('w')) throttle += 1;
    if (k.has('arrowdown') || k.has('s')) throttle -= 1;
    if (k.has('arrowleft') || k.has('a')) steer -= 1;
    if (k.has('arrowright') || k.has('d')) steer += 1;
    if (this.touch.left) steer -= 1;
    if (this.touch.right) steer += 1;
    if (this.touch.gas) throttle = 1;
    if (this.mouseDown && throttle === 0) {
      // Mouse-only driving: holding a side steers and keeps the gas on.
      steer = this.mouseSteer;
      throttle = 1;
    }
    const drift = k.has('shift') || k.has(' ') || this.touch.drift;
    return {
      throttle: Math.max(-1, Math.min(1, throttle)),
      steer: Math.max(-1, Math.min(1, steer)),
      drift,
    };
  }
}
