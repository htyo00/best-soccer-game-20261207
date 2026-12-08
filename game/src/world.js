// The game's rules and state, with no drawing and no browser in it: two five-a-side teams, a
// ball with height, passing, shooting, pressing, stamina, throw-ins, corners, goal kicks, two
// halves and a full-time whistle. step() advances one fixed step and returns what happened as
// bit flags, so the caller can react (sounds, banners) without the world knowing about screens.
// `decide` supplies a command for every AI-driven player; the human's command drives the
// controlled player (the shirt nearest the ball on Kancil FC).

import {
  BALL, CLUBS, FORMATION, GOAL, GOAL_SECONDS, HALF_SECONDS, HALFTIME_SECONDS, KEEPER,
  KICKOFF_SECONDS, PITCH, PRESS_RADIUS, PRESS_SECONDS, RESTART_SECONDS, STAMINA, TEAMS,
  TRAP_MAX_SPEED, TRAP_RADIUS,
} from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_HALFTIME = 2;
export const EVENT_FULLTIME = 4;
export const EVENT_SAVE = 8;
export const EVENT_PASS = 16;
export const EVENT_SHOOT = 32;
export const EVENT_KICKOFF = 64;
export const EVENT_RESTART = 128;

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_HALFTIME = 'halftime';
export const PHASE_FULLTIME = 'fulltime';
export const PHASE_RESTART = 'restart';

const CENTRE = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let index = 0; index < FORMATION.length; index += 1) {
      const slot = FORMATION[index];
      players.push({
        team, index, role: slot.role, number: slot.number,
        x: 0, y: 0, vx: 0, vy: 0, dirX: team === 0 ? 1 : -1, dirY: 0,
        stamina: STAMINA.max, speed: slot.speed,
        pressTimer: 0, trapCool: 0, saveCool: 0, cool: 0, controlled: false,
        homeX: 0, homeY: 0,
      });
    }
  }

  const ball = { x: CENTRE.x, y: CENTRE.y, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: 0 };
  const state = {
    players, ball,
    score: [0, 0],
    clock: 0,
    half: 1,
    phase: PHASE_KICKOFF,
    phaseTimer: KICKOFF_SECONDS,
    kickoffTeam: 0,
    goalTeam: -1,
    restartKind: '',
    restartTeam: 0,
    crowd: 0.2,
    stats: { shots: [0, 0], passes: [0, 0], saves: [0, 0] },
    controlled: 3,
    time: 0,
    /** The two clubs playing (default Kancil vs Komodo; the title screen can pick others). */
    teams: TEAMS.slice(),
    homeIdx: 0,
    awayIdx: 1,
    /** The match feed: newest first, at most 3 lines of {minute, text}. */
    events: [],
  };

  /** The clock as a match minute: 75 real seconds a half stand for 45 minutes. */
  function matchMinute() {
    return Math.floor((state.clock / HALF_SECONDS) * 45) + (state.half - 1) * 45;
  }

  /** Add one line to the match feed, newest first, keeping at most 3. */
  function logEvent(text) {
    state.events.unshift({ minute: matchMinute(), text });
    if (state.events.length > 3) state.events.length = 3;
  }

  /** Pick the clubs for the next kick-off (home first). Call before reset(). */
  function setClubs(homeIdx, awayIdx) {
    state.homeIdx = homeIdx;
    state.awayIdx = awayIdx;
    state.teams = [CLUBS[homeIdx], CLUBS[awayIdx]];
  }

  /** +1 when `team` attacks the right-hand goal, -1 when it attacks the left. */
  function attackDir(team) {
    return (team === 0) === (state.half === 1) ? 1 : -1;
  }

  /** The x of the goal line `team` attacks. */
  function attackGoalX(team) {
    return attackDir(team) > 0 ? PITCH.x + PITCH.w : PITCH.x;
  }

  /** The x of `team`'s own goal line. */
  function ownGoalX(team) {
    return attackDir(team) > 0 ? PITCH.x : PITCH.x + PITCH.w;
  }

  /** A player's formation anchor, shifted toward the ball so the shape follows play. */
  function anchor(player) {
    const slot = FORMATION[player.index];
    const dir = attackDir(player.team);
    const baseX = ownGoalX(player.team) + dir * slot.x * PITCH.w;
    const baseY = PITCH.y + slot.y * PITCH.h;
    const shift = player.role === 'GK' ? 0.12 : 0.34;
    return {
      x: clamp(baseX + (ball.x - CENTRE.x) * shift, PITCH.x + 14, PITCH.x + PITCH.w - 14),
      y: clamp(baseY + (ball.y - CENTRE.y) * shift, PITCH.y + 14, PITCH.y + PITCH.h - 14),
    };
  }

  function placeFormation() {
    for (const player of players) {
      const spot = anchor(player);
      player.x = spot.x;
      player.y = spot.y;
      player.vx = 0;
      player.vy = 0;
      player.dirX = attackDir(player.team);
      player.dirY = 0;
      player.pressTimer = 0;
      player.homeX = spot.x;
      player.homeY = spot.y;
    }
  }

  function giveBall(player) {
    ball.owner = player;
    ball.lastTouch = player.team;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.z = 0;
  }

  /** Kick-off: both teams on their spots, one forward on the centre spot with the ball. */
  function setupKickoff(team) {
    placeFormation();
    const kicker = players[team * FORMATION.length + 3];
    kicker.x = CENTRE.x - attackDir(team) * 12;
    kicker.y = CENTRE.y;
    giveBall(kicker);
    state.kickoffTeam = team;
    state.phase = PHASE_KICKOFF;
    state.phaseTimer = KICKOFF_SECONDS;
    pickControlled();
  }

  function reset() {
    state.score = [0, 0];
    state.clock = 0;
    state.half = 1;
    state.goalTeam = -1;
    state.crowd = 0.2;
    state.stats = { shots: [0, 0], passes: [0, 0], saves: [0, 0] };
    state.time = 0;
    state.events = [];
    for (const player of players) player.stamina = STAMINA.max;
    setupKickoff(0);
  }

  /** The controlled shirt is the Kancil player nearest the ball (the owner when we have it). */
  function pickControlled() {
    if (ball.owner && ball.owner.team === 0) {
      state.controlled = players.indexOf(ball.owner);
      return;
    }
    let best = null;
    let bestDistance = Infinity;
    for (let index = 0; index < FORMATION.length; index += 1) {
      const player = players[index];
      if (player.role === 'GK' && ball.owner) continue;
      const d = distance(player.x, player.y, ball.x, ball.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = index;
      }
    }
    state.controlled = best === null ? 3 : best;
  }

  function nearestTeammate(player, point) {
    let best = null;
    let bestDistance = Infinity;
    for (const mate of players) {
      if (mate.team !== player.team || mate === player) continue;
      const d = distance(mate.x, mate.y, point.x, point.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = mate;
      }
    }
    return best;
  }

  /** Pick the pass receiver: best mix of direction, distance and space around them. */
  function chooseReceiver(player, hintX, hintY) {
    let best = null;
    let bestScore = -Infinity;
    for (const mate of players) {
      if (mate.team !== player.team || mate === player) continue;
      const dx = mate.x - player.x;
      const dy = mate.y - player.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 40) continue;
      const align = (dx * hintX + dy * hintY) / dist;
      let nearestFoe = Infinity;
      for (const foe of players) {
        if (foe.team === player.team) continue;
        nearestFoe = Math.min(nearestFoe, distance(mate.x, mate.y, foe.x, foe.y));
      }
      const forward = (dx * attackDir(player.team)) / dist;
      const score = align * 1.6 + forward * 0.7 + Math.min(nearestFoe, 220) / 220 - Math.abs(dist - 300) / 700;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  function doPass(player, target) {
    let receiver = null;
    let aimX;
    let aimY;
    if (target) {
      receiver = nearestTeammate(player, target);
      aimX = target.x;
      aimY = target.y;
    } else {
      const hintX = player.dirX;
      const hintY = player.dirY;
      receiver = chooseReceiver(player, hintX, hintY);
      if (receiver) {
        aimX = receiver.x;
        aimY = receiver.y;
      } else {
        aimX = player.x + player.dirX * 200;
        aimY = player.y + player.dirY * 200;
      }
    }
    const dx = aimX - player.x;
    const dy = aimY - player.y;
    const dist = Math.hypot(dx, dy) || 1;
    const flight = dist / BALL.passSpeed;
    const leadX = receiver ? receiver.vx * flight * 0.7 : 0;
    const leadY = receiver ? receiver.vy * flight * 0.7 : 0;
    const tx = aimX + leadX;
    const ty = aimY + leadY;
    const total = Math.hypot(tx - player.x, ty - player.y) || 1;
    ball.owner = null;
    ball.x = player.x + player.dirX * 14;
    ball.y = player.y + player.dirY * 14;
    ball.z = 0;
    ball.vx = ((tx - player.x) / total) * BALL.passSpeed;
    ball.vy = ((ty - player.y) / total) * BALL.passSpeed;
    ball.vz = 65;
    ball.lastTouch = player.team;
    state.stats.passes[player.team] += 1;
    return EVENT_PASS;
  }

  /**
   * Shoot at the goal. `power` is 0..1 (a held, charged shot): the ball leaves at
   * 620 + 360 * power. A harder shot stays flatter — a high ball clears the bar
   * (barZ 26), so the lift stays small and grows only slightly with power. No power
   * given means a quick shot, the AI's usual (0.38: slower than a charged strike,
   * so the rushing keeper reaches more of them). The aim is never perfect: a
   * ±32 px error means some shots miss the mouth entirely, like real shooting.
   */
  function doShoot(player, target, power) {
    const p = power === undefined ? 0.38 : Math.max(0, Math.min(1, power));
    const goalX = attackGoalX(player.team);
    const centreY = CENTRE.y;
    let aimX = goalX;
    let aimY = centreY;
    if (target) {
      aimX = goalX;
      aimY = clamp(target.y, centreY - GOAL.mouth / 2 + 12, centreY + GOAL.mouth / 2 - 12);
    } else {
      // Aim at the far post from the keeper: the side the keeper is not covering.
      const keeper = players[(1 - player.team) * FORMATION.length];
      const farSide = keeper.y > centreY ? -1 : 1;
      aimY = centreY + farSide * (GOAL.mouth / 2 - 16);
    }
    // Imperfect aim: the shot can drift wide of the mouth (a goal kick follows).
    aimY = clamp(aimY + random.range(-32, 32), centreY - GOAL.mouth / 2 - 12, centreY + GOAL.mouth / 2 + 12);
    const dx = aimX - player.x;
    const dy = aimY - player.y;
    const dist = Math.hypot(dx, dy) || 1;
    const speed = 620 + 360 * p;
    ball.owner = null;
    ball.x = player.x + player.dirX * 14;
    ball.y = player.y + player.dirY * 14;
    ball.z = 0;
    ball.vx = (dx / dist) * speed;
    ball.vy = (dy / dist) * speed;
    ball.vz = 80 + p * 30 + random.next() * 50;
    ball.lastTouch = player.team;
    state.stats.shots[player.team] += 1;
    return EVENT_SHOOT;
  }

  /** Move one player toward a steering command, spending and recovering stamina. */
  function movePlayer(player, cmd, dt) {
    let mx = cmd.mx || 0;
    let my = cmd.my || 0;
    const length = Math.hypot(mx, my);
    if (length > 1) {
      mx /= length;
      my /= length;
    }
    const moving = length > 0.05;
    const wantSprint = cmd.sprint && player.stamina > STAMINA.sprintFloor && moving;
    if (wantSprint) player.stamina = Math.max(0, player.stamina - STAMINA.sprintDrain * dt);
    else if (moving) player.stamina = Math.min(STAMINA.max, player.stamina + STAMINA.walkRegen * dt);
    else player.stamina = Math.min(STAMINA.max, player.stamina + STAMINA.idleRegen * dt);
    let speed = player.speed * (wantSprint ? 1.45 : 1);
    if (player.stamina < STAMINA.sprintFloor) speed *= STAMINA.tiredSpeed;
    const targetVx = mx * speed;
    const targetVy = my * speed;
    const blend = 1 - Math.exp(-10 * dt);
    player.vx += (targetVx - player.vx) * blend;
    player.vy += (targetVy - player.vy) * blend;
    player.x = clamp(player.x + player.vx * dt, PITCH.x - 10, PITCH.x + PITCH.w + 10);
    player.y = clamp(player.y + player.vy * dt, PITCH.y - 10, PITCH.y + PITCH.h + 10);
    if (Math.hypot(player.vx, player.vy) > 30) {
      const speedNow = Math.hypot(player.vx, player.vy);
      player.dirX = player.vx / speedNow;
      player.dirY = player.vy / speedNow;
    }
    if (player.cool > 0) player.cool -= dt;
    if (player.saveCool > 0) player.saveCool -= dt;
    if (player.trapCool > 0) player.trapCool -= dt;
  }

  /** During a stoppage the shirts walk back to their shape and the ball stays put. */
  function driftToShape(dt) {
    for (const player of players) {
      const spot = anchor(player);
      const dx = spot.x - player.x;
      const dy = spot.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) continue;
      movePlayer(player, { mx: (dx / dist) * 0.6, my: (dy / dist) * 0.6, sprint: false }, dt);
    }
  }

  function scoreGoal(team) {
    state.score[team] += 1;
    state.goalTeam = team;
    state.crowd = 1;
    state.phase = PHASE_GOAL;
    state.phaseTimer = GOAL_SECONDS;
    ball.vx *= 0.15;
    ball.vy *= 0.15;
    ball.vz = 0;
    logEvent(`GOAL ${state.teams[team].short}`);
    return EVENT_GOAL;
  }

  function startRestart(kind, team, x, y) {
    state.restartKind = kind;
    state.restartTeam = team;
    state.phase = PHASE_RESTART;
    state.phaseTimer = RESTART_SECONDS;
    const taker = nearestTeammate(players[team * FORMATION.length], { x, y });
    const spotX = clamp(x, PITCH.x + 16, PITCH.x + PITCH.w - 16);
    const spotY = clamp(y, PITCH.y + 16, PITCH.y + PITCH.h - 16);
    taker.x = spotX;
    taker.y = spotY;
    taker.vx = 0;
    taker.vy = 0;
    giveBall(taker);
    return EVENT_RESTART;
  }

  /** The ball left the pitch without a goal: throw-in, corner or goal kick. */
  function handleOutOfBounds() {
    const leftOut = ball.x < PITCH.x - GOAL.depth;
    const rightOut = ball.x > PITCH.x + PITCH.w + GOAL.depth;
    const topOut = ball.y < PITCH.y - 16;
    const bottomOut = ball.y > PITCH.y + PITCH.h + 16;
    if (!leftOut && !rightOut && !topOut && !bottomOut) return 0;
    const last = ball.lastTouch;
    if (leftOut || rightOut) {
      // Behind a goal: the team that touched it last decides corner or goal kick.
      const endTeam = leftOut ? (attackDir(0) < 0 ? 0 : 1) : (attackDir(0) > 0 ? 0 : 1);
      const attackingEnd = last === endTeam;
      if (attackingEnd) {
        const cornerY = ball.y < CENTRE.y ? PITCH.y + 14 : PITCH.y + PITCH.h - 14;
        const cornerX = leftOut ? PITCH.x + 14 : PITCH.x + PITCH.w - 14;
        return startRestart('corner', last, cornerX, cornerY);
      }
      const gk = players[(1 - last) * FORMATION.length];
      return startRestart('goalkick', 1 - last, gk.x + attackDir(1 - last) * 60, gk.y);
    }
    // Over a touchline: a throw-in to the team that did not touch it last.
    const team = 1 - last;
    const x = clamp(ball.x, PITCH.x + 20, PITCH.x + PITCH.w - 20);
    const y = topOut ? PITCH.y + 16 : PITCH.y + PITCH.h - 16;
    return startRestart('throwin', team, x, y);
  }

  function stepBall(dt) {
    if (ball.owner) {
      const owner = ball.owner;
      ball.x = owner.x + owner.dirX * 15;
      ball.y = owner.y + owner.dirY * 15;
      ball.z = 0;
      ball.vx = owner.vx;
      ball.vy = owner.vy;
      return 0;
    }
    const prevX = ball.x;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    ball.vz -= BALL.gravity * dt;
    if (ball.z < 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 90) {
        ball.vz = -ball.vz * BALL.bounceDamp;
      } else {
        ball.vz = 0;
      }
    }
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 0) {
      const drag = Math.max(0, 1 - BALL.friction * dt);
      ball.vx *= drag;
      ball.vy *= drag;
      if (Math.hypot(ball.vx, ball.vy) < BALL.stopSpeed) {
        ball.vx = 0;
        ball.vy = 0;
      }
    }
    // A goal: across the line, inside the mouth, under the bar.
    const inMouth = Math.abs(ball.y - CENTRE.y) < GOAL.mouth / 2;
    if (inMouth && ball.z < GOAL.barZ) {
      if (prevX >= PITCH.x && ball.x < PITCH.x) return scoreGoal(attackDir(0) < 0 ? 0 : 1);
      if (prevX <= PITCH.x + PITCH.w && ball.x > PITCH.x + PITCH.w) return scoreGoal(attackDir(0) > 0 ? 0 : 1);
    }
    // The keeper parries a fast ball heading for his goal.
    if (speed > 480) {
      for (let team = 0; team < 2; team += 1) {
        const keeper = players[team * FORMATION.length];
        if (keeper.saveCool > 0) continue;
        const goalX = ownGoalX(team);
        const headingHome = (goalX - ball.x) * ball.vx > 0;
        if (!headingHome) continue;
        if (distance(ball.x, ball.y, keeper.x, keeper.y) < KEEPER.saveRadius) {
          keeper.saveCool = KEEPER.saveCool;
          ball.vx = -ball.vx * 0.42 + random.range(-90, 90);
          ball.vy = random.range(-260, 260);
          ball.vz = 210;
          ball.lastTouch = team;
          state.stats.saves[team] += 1;
          logEvent(`SAVE ${state.teams[team].short}`);
          return EVENT_SAVE;
        }
      }
    }
    // Anyone can trap a loose ball that is slow enough (keepers reach faster ones).
    let best = null;
    let bestDistance = Infinity;
    for (const player of players) {
      if (player.trapCool > 0) continue;
      const limit = player.role === 'GK' ? 22 : TRAP_RADIUS;
      const maxSpeed = player.role === 'GK' ? 950 : TRAP_MAX_SPEED;
      if (speed > maxSpeed) continue;
      const d = distance(ball.x, ball.y, player.x, player.y);
      if (d < limit && d < bestDistance) {
        bestDistance = d;
        best = player;
      }
    }
    if (best) giveBall(best);
    return handleOutOfBounds();
  }

  /** Pressing: an opponent glued to the carrier wins the ball after a short wrestle. */
  function stepPress(dt) {
    const carrier = ball.owner;
    if (!carrier) return;
    let pressed = false;
    for (const foe of players) {
      if (foe.team === carrier.team) continue;
      if (distance(foe.x, foe.y, carrier.x, carrier.y) < PRESS_RADIUS) {
        pressed = true;
        break;
      }
    }
    if (!pressed) {
      carrier.pressTimer = 0;
      return;
    }
    carrier.pressTimer += dt;
    if (carrier.pressTimer >= PRESS_SECONDS) {
      carrier.pressTimer = 0;
      // The tackled shirt cannot win the loose ball straight back: the presser
      // (or a team-mate) gets a beat to take it, or the press means nothing.
      carrier.trapCool = 0.8;
      ball.owner = null;
      const away = Math.atan2(carrier.y - CENTRE.y, carrier.x - CENTRE.x);
      ball.vx = Math.cos(away) * 150 + random.range(-60, 60);
      ball.vy = Math.sin(away) * 150 + random.range(-60, 60);
      ball.vz = 80;
    }
  }

  /**
   * One fixed step. `human` is the controlled player's command (null in shot mode, where the
   * autopilot drives every shirt); `decide(player)` returns a command for any other shirt.
   * Commands: {mx, my, sprint, pass, shoot, passTarget, shootTarget}. One-shot pass/shoot
   * flags on `human` are cleared once acted on, so a frame's press fires exactly once.
   */
  function step(dt, human, decide) {
    let events = 0;
    state.time += dt;
    state.crowd = Math.max(0.2, state.crowd - dt * 0.25);

    if (state.phase === PHASE_FULLTIME) return 0;

    if (state.phase === PHASE_HALFTIME) {
      state.phaseTimer -= dt;
      driftToShape(dt);
      if (state.phaseTimer <= 0) {
        state.half = 2;
        state.clock = 0;
        setupKickoff(1 - state.kickoffTeam);
        events |= EVENT_KICKOFF;
      }
      return events;
    }

    if (state.phase === PHASE_GOAL) {
      state.phaseTimer -= dt;
      driftToShape(dt);
      if (state.phaseTimer <= 0) {
        setupKickoff(1 - state.goalTeam);
        events |= EVENT_KICKOFF;
      }
      return events;
    }

    if (state.phase === PHASE_KICKOFF || state.phase === PHASE_RESTART) {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        state.phase = PHASE_PLAY;
        events |= EVENT_KICKOFF;
      }
      return events;
    }

    // PHASE_PLAY
    state.clock += dt;
    for (const player of players) {
      const isControlled = player.controlled && human;
      const cmd = isControlled ? human : decide(player);
      if (!cmd) continue;
      movePlayer(player, cmd, dt);
      if (ball.owner === player) {
        if (cmd.pass) {
          events |= doPass(player, cmd.passTarget || null);
        } else if (cmd.shoot) {
          events |= doShoot(player, cmd.shootTarget || null, cmd.power);
        }
      }
    }
    if (human) {
      human.pass = false;
      human.shoot = false;
      human.passTarget = null;
      human.shootTarget = null;
    }
    stepPress(dt);
    events |= stepBall(dt);
    pickControlled();

    if (state.clock >= HALF_SECONDS) {
      if (state.half === 1) {
        state.phase = PHASE_HALFTIME;
        state.phaseTimer = HALFTIME_SECONDS;
        state.clock = HALF_SECONDS;
        logEvent('HALF TIME');
        events |= EVENT_HALFTIME;
      } else {
        state.phase = PHASE_FULLTIME;
        state.clock = HALF_SECONDS;
        logEvent('FULL TIME');
        events |= EVENT_FULLTIME;
      }
    }
    return events;
  }

  reset();
  return {
    state, reset, step, attackDir, attackGoalX, anchor, setupKickoff, random, setClubs,
    /** The clubs playing, live: setClubs swaps them, the renderer reads this. */
    get teams() {
      return state.teams;
    },
  };
}
