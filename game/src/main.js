// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is there.
// The game moves between four screens: title, play, paused and full time.
//
// ?seed=N fixes the random bounces and AI choices. ?shot=start|play|goal|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot. window.__game exposes the live state for automated play-testing.
import { RESULT_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULLTIME, EVENT_GOAL, EVENT_HALFTIME, EVENT_KICKOFF, EVENT_PASS, EVENT_SAVE, EVENT_SHOOT, PHASE_FULLTIME } from './world.js';
import { createAi } from './ai.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, createInput } from './input.js';
import { createRenderer, SCREEN_FULLTIME, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const ai = createAi(world, world.random);
const audio = createAudio();
const renderer = createRenderer(canvas);

function readLastResult() {
  try {
    return window.localStorage.getItem(RESULT_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveLastResult(value) {
  try {
    window.localStorage.setItem(RESULT_KEY, value);
  } catch {
    // Storage can be off (private windows): the result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, readLastResult());
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, { lastResult: scene.lastResult });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => renderer.toLogical(x, y));
  let screen = SCREEN_TITLE;
  let lastResult = readLastResult();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    input.takeClick();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Kancil FC versus Komodo FC. You control the ringed shirt.');
  }

  function endGame() {
    screen = SCREEN_FULLTIME;
    const result = `Kancil FC ${world.state.score[0]}-${world.state.score[1]} Komodo FC`;
    lastResult = result;
    saveLastResult(result);
    announce(`Full time. ${result}.`);
  }

  /** Sounds for what one step did: a goal roars, a save thuds, a whistle ends a half. */
  function playEvents(events) {
    if (events & EVENT_GOAL) audio.cheer();
    else if (events & EVENT_SAVE) audio.kick(0.9);
    if (events & EVENT_SHOOT) audio.kick(1);
    else if (events & EVENT_PASS) audio.pass();
    if (events & EVENT_HALFTIME) audio.whistle(true);
    else if (events & EVENT_FULLTIME) audio.whistle(true);
    else if (events & EVENT_KICKOFF) audio.whistle(false);
    if (events & EVENT_GOAL) {
      const team = world.state.goalTeam === 0 ? 'Kancil FC' : 'Komodo FC';
      announce(`${team} score. ${world.state.score[0]} to ${world.state.score[1]}.`);
    }
  }

  /** One frame's actions, taken once: confirm/pause handled here, pass/shoot in step(). */
  function handleActions(actions) {
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_FULLTIME)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  /** The human's command for this frame, from keys and the last click. */
  function humanCommand(actions) {
    const move = input.move();
    const command = {
      mx: move.x,
      my: move.y,
      sprint: input.sprinting(),
      pass: (actions & ACTION_PASS) !== 0,
      shoot: (actions & ACTION_SHOOT) !== 0,
      passTarget: null,
      shootTarget: null,
    };
    const click = input.takeClick();
    if (click && screen === SCREEN_PLAY) {
      audio.unlock();
      if (click.shoot) command.shootTarget = { x: click.x, y: click.y };
      else command.passTarget = { x: click.x, y: click.y };
      if (click.shoot) command.shoot = true;
      else command.pass = true;
    }
    return command;
  }

  function step(command) {
    if (screen !== SCREEN_PLAY) return;
    const events = world.step(STEP, command, ai.decide);
    playEvents(events);
    if (events & EVENT_FULLTIME) endGame();
    else if (events & EVENT_HALFTIME) announce(`Half time. ${world.state.score[0]} to ${world.state.score[1]}.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    handleActions(actions);
    if (screen === SCREEN_PLAY) {
      // One command per frame: the world clears its one-shot pass/shoot flags after the
      // first step, so a press fires exactly once however many steps this frame runs.
      const command = humanCommand(actions);
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step(command);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, { lastResult });
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A handle for automated play-testing: the live state and screen, read-only.
  window.__game = {
    get state() {
      return world.state;
    },
    get screen() {
      return screen;
    },
  };

  announce('Kampung Cup. Kancil FC versus Komodo FC. Press Enter or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
