// Keyboard and pointer input. Held keys give a steering direction; one-shot presses (start,
// restart, pause, pass) are queued as bit flags and taken once by the loop, so a press
// between two frames is never lost and never counted twice. Shooting is charged: holding the
// shoot key (C/Z) or the right mouse button builds power, releasing it strikes —
// takeShootRelease reports the release, shootHeld reports the hold. Mouse clicks are
// reported in logical pitch coordinates: left click passes toward the click, Shift+click
// shoots toward it at once (a quick shot), right click (hold) charges a shot toward it.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_PASS = 4;
export const ACTION_SHOOT = 8;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Enter']);
const PASS = new Set(['Space', 'KeyX']);
const SHOOT = new Set(['KeyC', 'KeyZ']);
const PAUSE = new Set(['KeyP', 'Escape']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);

/** `toLogical` turns a pointer event's client coordinates into logical game coordinates. */
export function createInput(target, toLogical) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let sprint = false;
  let actions = 0;
  /** The last click's logical point and whether it was a shot (Shift+click only now). */
  let click = null;
  /** A charged shot in progress: the shoot key or the right button held down. */
  let shootKeyHeld = false;
  let mouseShoot = null;
  /** A released charged shot waiting to be taken: {x, y} aim, or null for a keyboard release. */
  let shootRelease = null;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (SPRINT.has(event.code)) sprint = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PASS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PASS;
    } else if (SHOOT.has(event.code)) {
      // Hold to charge: the shot fires on release, not on the press.
      if (!event.repeat) shootKeyHeld = true;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (SPRINT.has(event.code)) sprint = false;
    else if (SHOOT.has(event.code)) {
      if (shootKeyHeld) {
        shootKeyHeld = false;
        shootRelease = { x: null, y: null };
      }
    }
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur
  // (a charge held across the blur is cancelled, never fired).
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    sprint = false;
    shootKeyHeld = false;
    mouseShoot = null;
  });
  target.addEventListener('pointerdown', (event) => {
    const point = toLogical(event.clientX, event.clientY);
    if (event.button === 2) {
      // Right button: hold to charge a shot toward the press point, fire on release.
      mouseShoot = { x: point.x, y: point.y };
    } else {
      click = { x: point.x, y: point.y, shoot: event.shiftKey };
    }
    // A click also confirms (starts the game from the title or full-time screen).
    actions |= ACTION_CONFIRM;
    event.preventDefault();
  });
  target.addEventListener('pointerup', (event) => {
    if (event.button === 2 && mouseShoot) {
      shootRelease = { x: mouseShoot.x, y: mouseShoot.y };
      mouseShoot = null;
    }
  });
  target.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** Steering as a unit-ish vector {x, y} (diagonals are normalised by the caller). */
    move() {
      return { x: (right ? 1 : 0) - (left ? 1 : 0), y: (down ? 1 : 0) - (up ? 1 : 0) };
    },
    /** True while a sprint key is held. */
    sprinting() {
      return sprint;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last click since the last call, or null; {x, y, shoot}. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
    /** True while the shoot key or the right mouse button is held (charging). */
    shootHeld() {
      return shootKeyHeld || mouseShoot !== null;
    },
    /** A released charged shot since the last call, or null; {x, y} aim, nulls for keyboard. */
    takeShootRelease() {
      const taken = shootRelease;
      shootRelease = null;
      return taken;
    },
  };
}
