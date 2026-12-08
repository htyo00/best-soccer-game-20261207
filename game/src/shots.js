// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real rules
// forward from a fresh world, steered by the same AI that drives both teams in a live game,
// so the frame is what a real match looks like and the same seed always gives the same frame.

import { PITCH, STEP } from './config.js';
import { createAi } from './ai.js';
import { EVENT_FULLTIME, EVENT_GOAL, PHASE_PLAY } from './world.js';
import { SCREEN_FULLTIME, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const CENTRE = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };
const START_SECONDS = 2;
const PLAY_SECONDS = 45;
const GOAL_LIMIT_SECONDS = 300;
const END_LIMIT_SECONDS = 600;

/** Run the match forward until `until(events)` is true or `limitSeconds` pass. */
function simulate(world, decide, limitSeconds, until) {
  for (let index = 0; index < limitSeconds / STEP; index += 1) {
    const events = world.step(STEP, null, decide);
    if (until && until(events)) return true;
  }
  return false;
}

/**
 * If open play never produced a goal, stage one honestly: put a Kancil forward on the ball
 * 220 px out and let the real shooting, keeping and goal rules decide it, aiming at a
 * different corner each try. The frame is still the game's own code playing itself.
 */
function forceGoal(world, decide) {
  const state = world.state;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (state.phase !== PHASE_PLAY) simulate(world, decide, 3, () => state.phase === PHASE_PLAY);
    const shooter = state.players[3];
    const dir = world.attackDir(0);
    const goalX = world.attackGoalX(0);
    shooter.x = goalX - dir * 220;
    shooter.y = CENTRE.y + (attempt - 2) * 22;
    shooter.vx = 0;
    shooter.vy = 0;
    state.ball.owner = shooter;
    state.ball.x = shooter.x;
    state.ball.y = shooter.y;
    state.ball.z = 0;
    state.ball.lastTouch = 0;
    const corner = attempt % 2 === 0 ? CENTRE.y - 58 : CENTRE.y + 58;
    let shot = false;
    const shooterDecide = (player) => {
      if (player === shooter && !shot) {
        shot = true;
        return { mx: dir, my: 0, sprint: false, shoot: true, shootTarget: { x: goalX, y: corner } };
      }
      return decide(player);
    };
    if (simulate(world, shooterDecide, 4, (events) => (events & EVENT_GOAL) !== 0)) return true;
  }
  return false;
}

/**
 * Set `world` to the named scene (start, play, goal or end; any other name is start) and
 * return the screen to draw over it and the last result to show.
 */
export function stageShot(name, world, lastResult) {
  const decide = createAi(world, world.random).decide;
  world.reset();
  if (name !== 'play' && name !== 'goal' && name !== 'end') {
    simulate(world, decide, START_SECONDS);
    return { screen: SCREEN_TITLE, lastResult };
  }
  if (name === 'play') {
    simulate(world, decide, PLAY_SECONDS);
    if (world.state.phase !== PHASE_PLAY) simulate(world, decide, 3, () => world.state.phase === PHASE_PLAY);
    return { screen: SCREEN_PLAY, lastResult };
  }
  if (name === 'goal') {
    const scored = simulate(world, decide, GOAL_LIMIT_SECONDS, (events) => (events & EVENT_GOAL) !== 0)
      || forceGoal(world, decide);
    if (scored) {
      // Freeze inside the celebration, while the banner is up.
      simulate(world, decide, 0.9);
    }
    return { screen: SCREEN_PLAY, lastResult };
  }
  simulate(world, decide, END_LIMIT_SECONDS, (events) => (events & EVENT_FULLTIME) !== 0);
  return { screen: SCREEN_FULLTIME, lastResult };
}
