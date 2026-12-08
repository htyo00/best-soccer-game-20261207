// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 view
// is scaled to fit the window and centred. A ringed pitch with marked areas, two goals with
// nets, readable kits, a ball that lifts off its shadow, a crowd that bounces when it roars,
// and a scoreboard with the clock. Flat canvas shapes and text, no images, no network.

import { FONT, GOAL, PALETTE, PITCH, STAMINA, TEAMS, VIEW } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME, PHASE_KICKOFF } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FULLTIME = 'fulltime';

const CENTRE = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };
const CROWD_COLORS = ['#e8b48a', '#c98d64', '#8a5a3b', '#f2c94c', '#e8442e', '#1f6fd6', '#f2f5f2', '#7fd4ff', '#ffd23f', '#3fae6a'];
const HINT = 'WASD / Arrows move  •  Shift sprint  •  Space pass  •  C shoot  •  Click pass  •  Right-click shoot  •  P pause';

function roundRect(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();
  const crowd = buildCrowd();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  /** Crowd dots: fixed seats with a seeded shuffle of shirt colours, all four stands. */
  function buildCrowd() {
    let seed = 20261207;
    const next = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const dots = [];
    const band = (x0, y0, x1, y1, stepX, stepY) => {
      for (let y = y0; y <= y1; y += stepY) {
        for (let x = x0; x <= x1; x += stepX) {
          dots.push({
            x: x + (next() - 0.5) * 9,
            y: y + (next() - 0.5) * 6,
            r: 3.4 + next() * 1.6,
            color: CROWD_COLORS[Math.floor(next() * CROWD_COLORS.length)],
            phase: next() * Math.PI * 2,
          });
        }
      }
    };
    band(10, 10, 1270, 88, 17, 15);
    band(10, 624, 1270, 710, 17, 15);
    band(10, 112, 82, 606, 15, 15);
    band(1198, 112, 1270, 606, 15, 15);
    return dots;
  }

  function text(value, x, y, size, color, align, weight = 400) {
    const key = `${weight}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  /** Logical coordinates of a pointer event, for clicks that aim a pass or a shot. */
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / rect.width * VIEW.width,
      y: (clientY - rect.top) / rect.height * VIEW.height,
    };
  }

  function drawCrowd(state, now) {
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, VIEW.width, PITCH.y - 6);
    context.fillRect(0, PITCH.y + PITCH.h + 6, VIEW.width, VIEW.height - PITCH.y - PITCH.h - 6);
    context.fillRect(0, PITCH.y - 6, PITCH.x - 6, PITCH.h + 12);
    context.fillRect(PITCH.x + PITCH.w + 6, PITCH.y - 6, VIEW.width - PITCH.x - PITCH.w - 6, PITCH.h + 12);
    for (let i = 0; i < crowd.length; i += 1) {
      const dot = crowd[i];
      const wave = Math.sin(now * 2.1 + dot.x * 0.018 + dot.phase) * 1.6;
      const jump = state.crowd > 0.3 ? -Math.abs(Math.sin(now * 9 + dot.phase)) * state.crowd * 8 : 0;
      context.fillStyle = dot.color;
      context.beginPath();
      context.arc(dot.x, dot.y + wave + jump, dot.r, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPitch() {
    const stripes = 12;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.x + (PITCH.w / stripes) * i, PITCH.y, PITCH.w / stripes + 1, PITCH.h);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    // Halfway line, centre circle and spot.
    context.beginPath();
    context.moveTo(CENTRE.x, PITCH.y);
    context.lineTo(CENTRE.x, PITCH.y + PITCH.h);
    context.stroke();
    context.beginPath();
    context.arc(CENTRE.x, CENTRE.y, 80, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(CENTRE.x, CENTRE.y, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty and six-yard boxes, spots and arcs, both ends.
    for (const side of [0, 1]) {
      const edgeX = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(Math.min(edgeX, edgeX + dir * 150), CENTRE.y - 150, 150, 300);
      context.strokeRect(Math.min(edgeX, edgeX + dir * 64), CENTRE.y - 95, 64, 190);
      context.beginPath();
      context.arc(edgeX + dir * 108, CENTRE.y, 4, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(edgeX + dir * 108, CENTRE.y, 92, side === 0 ? -Math.PI / 3 : Math.PI * 2 / 3, side === 0 ? Math.PI / 3 : Math.PI * 4 / 3);
      context.stroke();
    }
    // Corner arcs.
    for (const cx of [PITCH.x, PITCH.x + PITCH.w]) {
      for (const cy of [PITCH.y, PITCH.y + PITCH.h]) {
        context.beginPath();
        context.arc(cx, cy, 16, cx === PITCH.x ? (cy === PITCH.y ? 0 : -Math.PI / 2) : (cy === PITCH.y ? Math.PI / 2 : Math.PI), cx === PITCH.x ? (cy === PITCH.y ? Math.PI / 2 : 0) : (cy === PITCH.y ? Math.PI : Math.PI * 3 / 2));
        context.stroke();
      }
    }
  }

  function drawGoals() {
    for (const side of [0, 1]) {
      const edgeX = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
      const dir = side === 0 ? -1 : 1;
      const top = CENTRE.y - GOAL.mouth / 2;
      const bottom = CENTRE.y + GOAL.mouth / 2;
      // The net, behind the line.
      context.fillStyle = 'rgba(255,255,255,0.08)';
      context.fillRect(Math.min(edgeX, edgeX + dir * GOAL.depth), top, GOAL.depth, GOAL.mouth);
      context.strokeStyle = PALETTE.net;
      context.lineWidth = 1;
      for (let x = 0; x <= GOAL.depth; x += 8) {
        context.beginPath();
        context.moveTo(edgeX + dir * x, top);
        context.lineTo(edgeX + dir * x, bottom);
        context.stroke();
      }
      for (let y = top; y <= bottom; y += 8) {
        context.beginPath();
        context.moveTo(edgeX, y);
        context.lineTo(edgeX + dir * GOAL.depth, y);
        context.stroke();
      }
      // Posts and crossbar.
      context.fillStyle = PALETTE.post;
      context.beginPath();
      context.arc(edgeX, top, 5, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(edgeX, bottom, 5, 0, Math.PI * 2);
      context.fill();
      context.lineWidth = 3;
      context.strokeStyle = PALETTE.post;
      context.beginPath();
      context.moveTo(edgeX, top);
      context.lineTo(edgeX, bottom);
      context.stroke();
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    const lift = Math.min(ball.z, 120);
    context.fillStyle = 'rgba(0,0,0,0.28)';
    context.beginPath();
    context.ellipse(ball.x, ball.y + 5, 9 - lift * 0.03, 3.5, 0, 0, Math.PI * 2);
    context.fill();
    const r = 7 + lift * 0.05;
    const by = ball.y - lift;
    context.fillStyle = '#f8faf8';
    context.beginPath();
    context.arc(ball.x, by, r, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#20242a';
    context.lineWidth = 1;
    context.stroke();
    context.fillStyle = '#20242a';
    context.beginPath();
    context.arc(ball.x, by, 2.4, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(ball.x - r * 0.55, by - r * 0.4, 1.5, 0, Math.PI * 2);
    context.arc(ball.x + r * 0.55, by + r * 0.35, 1.5, 0, Math.PI * 2);
    context.fill();
  }

  function drawPlayers(state) {
    for (const player of state.players) {
      const team = TEAMS[player.team];
      context.fillStyle = 'rgba(0,0,0,0.30)';
      context.beginPath();
      context.ellipse(player.x, player.y + 11, 12, 4.5, 0, 0, Math.PI * 2);
      context.fill();
      if (player.controlled) {
        context.strokeStyle = PALETTE.gold;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(player.x, player.y, 18, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = PALETTE.gold;
        context.beginPath();
        context.moveTo(player.x - 7, player.y - 30);
        context.lineTo(player.x + 7, player.y - 30);
        context.lineTo(player.x, player.y - 21);
        context.closePath();
        context.fill();
      }
      // Facing tick, so a run's direction reads at a glance.
      context.strokeStyle = team.trim;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(player.x, player.y);
      context.lineTo(player.x + player.dirX * 17, player.y + player.dirY * 17);
      context.stroke();
      context.fillStyle = team.primary;
      context.beginPath();
      context.arc(player.x, player.y, 13, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = team.trim;
      context.lineWidth = 2;
      context.stroke();
      text(String(player.number), player.x, player.y + 4, 11, team.number, 'center', 700);
      if (player.controlled) {
        // Stamina bar under the controlled shirt.
        const frac = player.stamina / STAMINA.max;
        context.fillStyle = 'rgba(0,0,0,0.55)';
        context.fillRect(player.x - 17, player.y + 22, 34, 5);
        context.fillStyle = frac > 0.4 ? PALETTE.gold : '#ff5a3c';
        context.fillRect(player.x - 17, player.y + 22, 34 * frac, 5);
      }
    }
  }

  /** The clock as a match minute: 75 real seconds a half stand for 45 minutes. */
  function clockText(state) {
    if (state.phase === PHASE_FULLTIME) return 'FT';
    if (state.phase === PHASE_HALFTIME) return 'HT';
    const minutes = Math.floor((state.clock / 75) * 45) + (state.half - 1) * 45;
    return `${minutes}'`;
  }

  function drawScoreboard(state) {
    const w = 640;
    const h = 74;
    const x = (VIEW.width - w) / 2;
    const y = 10;
    context.fillStyle = PALETTE.panel;
    roundRect(context, x, y, w, h, 10);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    roundRect(context, x, y, w, h, 10);
    context.stroke();
    // Home chip (left), away chip (right), clock between the score and the away chip.
    context.fillStyle = TEAMS[0].primary;
    roundRect(context, x + 12, y + 10, 148, 38, 6);
    context.fill();
    text(TEAMS[0].name, x + 86, y + 35, 18, '#ffffff', 'center', 700);
    context.fillStyle = TEAMS[1].primary;
    roundRect(context, x + w - 160, y + 10, 148, 38, 6);
    context.fill();
    text(TEAMS[1].name, x + w - 86, y + 35, 18, '#ffffff', 'center', 700);
    // Score and clock.
    text(`${state.score[0]}  -  ${state.score[1]}`, VIEW.width / 2 - 14, y + 36, 30, PALETTE.text, 'center', 800);
    text(clockText(state), x + w - 172, y + 35, 20, PALETTE.gold, 'right', 700);
    // Small labels on the panel's bottom row, clear of the chips.
    text('KAMPUNG CUP', x + 12, y + 68, 10, PALETTE.muted, 'left', 600);
    text(state.half === 1 ? '1ST HALF' : '2ND HALF', x + w - 12, y + 68, 10, PALETTE.muted, 'right', 600);
  }

  function drawStamina(state) {
    const player = state.players[state.controlled];
    if (!player) return;
    // A dark strip along the bottom, so the bar and the hints read over the crowd.
    context.fillStyle = 'rgba(8,16,12,0.85)';
    context.fillRect(0, VIEW.height - 40, VIEW.width, 40);
    const x = 24;
    text('SPRINT — SHIFT', x, VIEW.height - 24, 11, PALETTE.muted, 'left', 600);
    context.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(context, x, VIEW.height - 18, 170, 10, 5);
    context.fill();
    const frac = player.stamina / STAMINA.max;
    context.fillStyle = frac > 0.4 ? PALETTE.gold : '#ff5a3c';
    roundRect(context, x, VIEW.height - 18, 170 * frac, 10, 5);
    context.fill();
    text(HINT, x + 196, VIEW.height - 10, 12, 'rgba(242,245,242,0.8)', 'left', 400);
  }

  function drawBanner(title, sub, color) {
    const now = performance.now() / 1000;
    const pop = 1 + Math.sin(Math.min(now * 6, Math.PI / 2)) * 0.04;
    context.save();
    context.translate(VIEW.width / 2, 300);
    context.scale(pop, pop);
    context.shadowColor = 'rgba(0,0,0,0.6)';
    context.shadowBlur = 18;
    text(title, 0, 0, 84, color, 'center', 900);
    context.restore();
    if (sub) text(sub, VIEW.width / 2, 348, 24, PALETTE.text, 'center', 600);
  }

  function drawPanel(title, lines, prompt, accent) {
    const w = 780;
    const h = 150 + lines.length * 32 + 64;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(context, x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    roundRect(context, x, y, w, h, 14);
    context.stroke();
    text(title, VIEW.width / 2, y + 72, 46, accent || PALETTE.text, 'center', 800);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 118 + i * 32, 18, PALETTE.muted, 'center', 400);
    }
    text(prompt, VIEW.width / 2, y + h - 30, 20, PALETTE.gold, 'center', 600);
  }

  function resultLine(state) {
    if (state.score[0] > state.score[1]) return `${TEAMS[0].name} win the Kampung Cup!`;
    if (state.score[1] > state.score[0]) return `${TEAMS[1].name} win the Kampung Cup!`;
    return 'Honours even — a draw in the Kampung Cup.';
  }

  /** Paint one frame: stands, pitch, shirts, ball, scoreboard, then the screen's overlay. */
  function draw(state, screen, ui) {
    const now = performance.now() / 1000;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawCrowd(state, now);
    drawPitch();
    drawGoals();
    drawPlayers(state);
    drawBall(state);
    drawScoreboard(state);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'Kancil FC  vs  Komodo FC  —  5-a-side street soccer, two 45-minute halves.',
        'You are Kancil FC (red). Control the ringed shirt — the nearest to the ball.',
        'WASD / Arrows move  •  Shift sprint (watch stamina)',
        'Space pass  •  C shoot  •  Click to pass  •  Right-click to shoot  •  P pause',
      ];
      if (ui.lastResult) lines.push(`Last result: ${ui.lastResult}`);
      drawPanel('KAMPUNG CUP', lines, 'Press Enter or click to kick off', PALETTE.gold);
      return;
    }
    if (state.phase === PHASE_GOAL && screen === SCREEN_PLAY) {
      const team = TEAMS[state.goalTeam];
      drawBanner('GOOOL!', `${team.name} score — ${state.score[0]} : ${state.score[1]}`, team.primary);
    } else if (state.phase === PHASE_KICKOFF && screen === SCREEN_PLAY) {
      text(state.half === 1 ? 'KICK-OFF' : 'SECOND HALF — KICK-OFF', VIEW.width / 2, 300, 40, PALETTE.text, 'center', 800);
    } else if (state.phase === PHASE_HALFTIME && screen === SCREEN_PLAY) {
      drawPanel('HALF TIME', [`${TEAMS[0].name} ${state.score[0]}  –  ${state.score[1]} ${TEAMS[1].name}`, 'Second half kicks off in a moment.'], 'Get ready…', PALETTE.text);
    }
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The match waits for you.'], 'Press P to resume', PALETTE.text);
    } else if (screen === SCREEN_FULLTIME) {
      const lines = [
        `${TEAMS[0].name}  ${state.score[0]}  –  ${state.score[1]}  ${TEAMS[1].name}`,
        resultLine(state),
        `Shots ${state.stats.shots[0]} – ${state.stats.shots[1]}    Passes ${state.stats.passes[0]} – ${state.stats.passes[1]}    Saves ${state.stats.saves[0]} – ${state.stats.saves[1]}`,
      ];
      drawPanel('FULL TIME', lines, 'Press Enter to play again', PALETTE.gold);
    } else if (screen === SCREEN_PLAY) {
      drawStamina(state);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toLogical };
}
