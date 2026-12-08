// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is there.
// The game moves between four screens: title, play, paused and full time.
//
// ?seed=N fixes the random bounces and AI choices. ?shot=start|play|goal|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot. window.__game exposes the live state for automated play-testing.
import { CHIP_ROW, CLUBS, RESULT_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULLTIME, EVENT_GOAL, EVENT_HALFTIME, EVENT_KICKOFF, EVENT_PASS, EVENT_SAVE, EVENT_SHOOT, PHASE_FULLTIME } from './world.js';
import { createAi } from './ai.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, createInput } from './input.js';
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
    // A staged shot has no club picked: show the default pairing (Kancil vs Komodo).
    renderer.draw(world.state, scene.screen, { lastResult: scene.lastResult, selHome: 0, selAway: 1 });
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
  /** Charged-shot power, 0..1: builds while the shoot key or right button is held. */
  let charge = 0;
  /** The picked home club (index into CLUBS); the away club is the next one along. */
  let selHome = 0;
  const selAway = () => (selHome + 1) % CLUBS.length;
  /** Last title-screen steering direction, for edge-detecting club changes. */
  let lastTitleMoveX = 0;

  /** Which club chip (index) a title-screen click landed on, or -1. */
  function chipHit(point) {
    const total = CLUBS.length * CHIP_ROW.w + (CLUBS.length - 1) * CHIP_ROW.gap;
    const x0 = (1280 - total) / 2;
    if (point.y < CHIP_ROW.y || point.y > CHIP_ROW.y + CHIP_ROW.h) return -1;
    for (let i = 0; i < CLUBS.length; i += 1) {
      const x = x0 + i * (CHIP_ROW.w + CHIP_ROW.gap);
      if (point.x >= x && point.x <= x + CHIP_ROW.w) return i;
    }
    return -1;
  }

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    input.takeClick();
    world.setClubs(selHome, selAway());
    world.reset();
    accumulator = 0;
    charge = 0;
    screen = SCREEN_PLAY;
    announce(`Playing. ${world.teams[0].name} versus ${world.teams[1].name}. You control the ringed shirt.`);
  }

  function endGame() {
    screen = SCREEN_FULLTIME;
    const result = `${world.teams[0].name} ${world.state.score[0]}-${world.state.score[1]} ${world.teams[1].name}`;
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
      const team = world.teams[world.state.goalTeam].name;
      announce(`${team} score. ${world.state.score[0]} to ${world.state.score[1]}.`);
    }
  }

  /** One frame's actions, taken once: confirm/pause handled here, pass/shoot in step(). */
  function handleActions(actions) {
    if (screen === SCREEN_TITLE) {
      // A click on a club chip picks the club instead of kicking off.
      const click = input.takeClick();
      if (click && chipHit(click) >= 0) {
        selHome = chipHit(click);
        return;
      }
      // Arrow keys / A/D step through the clubs while on the title screen.
      const moveX = input.move().x;
      if (moveX !== 0 && moveX !== lastTitleMoveX) {
        selHome = (selHome + (moveX > 0 ? 1 : CLUBS.length - 1)) % CLUBS.length;
      }
      lastTitleMoveX = moveX;
      if (actions & ACTION_CONFIRM) startGame();
      return;
    }
    if (actions & ACTION_CONFIRM && screen === SCREEN_FULLTIME) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  /** The human's command for this frame, from keys and the last click. */
  function humanCommand(actions, release) {
    const move = input.move();
    const command = {
      mx: move.x,
      my: move.y,
      sprint: input.sprinting(),
      pass: (actions & ACTION_PASS) !== 0,
      shoot: false,
      power: 0.55,
      passTarget: null,
      shootTarget: null,
    };
    const click = input.takeClick();
    if (click && screen === SCREEN_PLAY) {
      audio.unlock();
      if (click.shoot) {
        // Shift+click: a quick aimed shot, fixed power.
        command.shootTarget = { x: click.x, y: click.y };
        command.shoot = true;
        command.power = 0.55;
      } else {
        command.passTarget = { x: click.x, y: click.y };
        command.pass = true;
      }
    }
    if (release && screen === SCREEN_PLAY) {
      // A released charged shot: aim where the mouse was pressed, or the far post.
      if (release.x !== null) command.shootTarget = { x: release.x, y: release.y };
      command.shoot = true;
      command.power = charge;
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
    const frameDt = Math.min((now - last) / 1000, MAX_FRAME);
    accumulator += frameDt;
    last = now;
    const actions = input.takeActions();
    const release = input.takeShootRelease();
    handleActions(actions);
    if (screen === SCREEN_PLAY) {
      // Charge builds while the shoot key or right button is held and we have the ball;
      // it fires (and resets) on release, so a tap is a weak shot and a hold is a rocket.
      const carrier = world.state.ball.owner;
      const iAmCarrier = carrier && world.state.players[world.state.controlled] === carrier;
      if (input.shootHeld() && iAmCarrier) charge = Math.min(1, charge + frameDt / 0.7);
      else if (!input.shootHeld()) charge = 0;
      // One command per frame: the world clears its one-shot pass/shoot flags after the
      // first step, so a press fires exactly once however many steps this frame runs.
      const command = humanCommand(actions, release);
      if (command.shoot) charge = 0;
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step(command);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      charge = 0;
    }
    renderer.draw(world.state, screen, { lastResult, charge, selHome, selAway: selAway() });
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

  announce('Kampung Cup. Press Enter or click to kick off. Arrow keys choose your club.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
