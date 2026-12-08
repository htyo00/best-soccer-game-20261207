// The brains for every shirt the human does not drive: the carrier dribbles, shoots and
// passes; team-mates spread into space; the nearest opponents press the ball; the rest hold
// a goal-side shape; the keeper guards his line and rushes a loose ball. One function per
// job, each returning a steering command {mx, my, sprint, pass, shoot, passTarget, shootTarget}.

import { PITCH } from './config.js';

const CENTRE = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** A steering command toward a point, optionally sprinting. */
function steer(player, tx, ty, sprint = false) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 6) return { mx: 0, my: 0, sprint: false };
  return { mx: dx / dist, my: dy / dist, sprint };
}

export function createAi(world, random) {
  const { state } = world;

  function foesOf(player) {
    return state.players.filter((other) => other.team !== player.team);
  }

  function matesOf(player) {
    return state.players.filter((other) => other.team === player.team && other !== player);
  }

  function nearestFoe(player) {
    let best = null;
    let bestDistance = Infinity;
    for (const foe of foesOf(player)) {
      const d = distance(player.x, player.y, foe.x, foe.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = foe;
      }
    }
    return { foe: best, distance: bestDistance };
  }

  /** The team-mate most worth passing to: forward, open, and at a sensible distance. */
  function pickReceiver(player) {
    const dir = world.attackDir(player.team);
    let best = null;
    let bestScore = -Infinity;
    for (const mate of matesOf(player)) {
      const dx = mate.x - player.x;
      const dy = mate.y - player.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 50) continue;
      let nearestFoeDistance = Infinity;
      for (const foe of foesOf(player)) {
        nearestFoeDistance = Math.min(nearestFoeDistance, distance(mate.x, mate.y, foe.x, foe.y));
      }
      const forward = (dx * dir) / dist;
      const score = forward * 1.4 + Math.min(nearestFoeDistance, 240) / 240 - Math.abs(dist - 320) / 800;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  /** The carrier: dribble at the goal, steer around the nearest defender, shoot or pass. */
  function driveCarrier(player) {
    const goalX = world.attackGoalX(player.team);
    const distGoal = distance(player.x, player.y, goalX, CENTRE.y);
    const { foe, distance: foeDistance } = nearestFoe(player);
    // Steer around a defender standing in the way.
    let tx = goalX;
    let ty = CENTRE.y + clamp(player.y - CENTRE.y, -180, 180) * 0.35;
    if (foe && foeDistance < 70) {
      const away = Math.atan2(player.y - foe.y, player.x - foe.x);
      tx = player.x + Math.cos(away) * 90 + (goalX - player.x) * 0.4;
      ty = player.y + Math.sin(away) * 90;
    }
    const cmd = steer(player, tx, ty, foeDistance < 120 && player.stamina > 30);
    if (player.cool > 0) return cmd;
    if (distGoal < 340 && foeDistance > 26) {
      // Close enough and not smothered: have a shot (more likely the closer we are).
      if (random.next() < clamp(1.15 - distGoal / 420, 0.25, 0.9)) {
        player.cool = 0.95;
        return { ...cmd, shoot: true };
      }
    }
    if (foeDistance < 70) {
      const receiver = pickReceiver(player);
      if (receiver) {
        player.cool = 0.8;
        return { ...cmd, pass: true, passTarget: { x: receiver.x, y: receiver.y } };
      }
    }
    return cmd;
  }

  /** A team-mate while we have the ball: hold the shape, push up when there is space. */
  function supportRun(player) {
    const spot = world.anchor(player);
    const dir = world.attackDir(player.team);
    const ball = state.ball;
    const ahead = ball.owner && ball.owner.team === player.team;
    const tx = clamp(spot.x + (ahead ? dir * 70 : 0), PITCH.x + 16, PITCH.x + PITCH.w - 16);
    const ty = clamp(spot.y, PITCH.y + 16, PITCH.y + PITCH.h - 16);
    return steer(player, tx, ty, false);
  }

  /** The x of `team`'s own goal line. */
  function ownGoalX(team) {
    return world.attackDir(team) > 0 ? PITCH.x : PITCH.x + PITCH.w;
  }

  /** The keeper: guard the line, track the ball, rush a loose ball, chase a fast shot. */
  function guardGoal(player) {
    const ball = state.ball;
    const ownX = ownGoalX(player.team);
    const lineX = ownX + (ownX < CENTRE.x ? 22 : -22);
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const headingHome = (ownX - ball.x) * ball.vx > 0;
    if (!ball.owner && ballSpeed > 480 && headingHome && distance(ball.x, ball.y, player.x, player.y) < 300) {
      return steer(player, ball.x, ball.y, true);
    }
    if (!ball.owner && distance(ball.x, ball.y, player.x, player.y) < 130) {
      return steer(player, ball.x, ball.y, player.stamina > 30);
    }
    const guardY = clamp(CENTRE.y + (ball.y - CENTRE.y) * 0.45, CENTRE.y - 62, CENTRE.y + 62);
    return steer(player, lineX, guardY, false);
  }

  /** Defending outfielders: the nearest presses, the next covers, the rest hold shape. */
  function defend(player) {
    const carrier = state.ball.owner;
    if (!carrier) {
      // A loose ball: the nearest shirt chases it, the rest hold their shape.
      let nearest = null;
      let bestDistance = Infinity;
      for (const mate of state.players) {
        if (mate.team !== player.team || mate.role === 'GK') continue;
        const d = distance(mate.x, mate.y, state.ball.x, state.ball.y);
        if (d < bestDistance) {
          bestDistance = d;
          nearest = mate;
        }
      }
      if (nearest === player) return steer(player, state.ball.x, state.ball.y, player.stamina > 30);
      return supportRun(player);
    }
    const pressers = state.players
      .filter((mate) => mate.team === player.team && mate.role !== 'GK')
      .map((mate) => ({ mate, d: distance(mate.x, mate.y, carrier.x, carrier.y) }))
      .sort((a, b) => a.d - b.d);
    if (pressers[0] && pressers[0].mate === player) {
      // Press: meet the carrier a step goal-side of him, so the tackle sticks.
      const goalX = ownGoalX(player.team);
      const dx = goalX - carrier.x;
      const dy = CENTRE.y - carrier.y;
      const dist = Math.hypot(dx, dy) || 1;
      return steer(player, carrier.x + (dx / dist) * 14, carrier.y + (dy / dist) * 14, player.stamina > 25);
    }
    if (pressers[1] && pressers[1].mate === player) {
      // Cover: sit between the carrier and our goal, cutting the through pass.
      const goalX = ownGoalX(player.team);
      return steer(player, carrier.x + (goalX - carrier.x) * 0.45, carrier.y + (CENTRE.y - carrier.y) * 0.45, false);
    }
    return supportRun(player);
  }

  /** A keeper with the ball distributes it upfield instead of standing on it. */
  function distributeKeeper(player) {
    if (player.cool <= 0) {
      const receiver = pickReceiver(player);
      if (receiver) {
        player.cool = 1.2;
        return { mx: 0, my: 0, sprint: false, pass: true, passTarget: { x: receiver.x, y: receiver.y } };
      }
    }
    // Nobody open yet (or waiting to pass): step upfield a touch, then try again.
    const dir = world.attackDir(player.team);
    return steer(player, player.x + dir * 60, CENTRE.y, false);
  }

  /** One command for one AI-driven shirt. */
  function decide(player) {
    if (state.ball.owner === player) {
      if (player.role === 'GK') return distributeKeeper(player);
      return driveCarrier(player);
    }
    if (player.role === 'GK') return guardGoal(player);
    if (state.ball.owner && state.ball.owner.team === player.team) return supportRun(player);
    return defend(player);
  }

  return { decide };
}
