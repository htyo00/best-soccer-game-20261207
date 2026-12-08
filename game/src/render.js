// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 view
// is scaled to fit the window and centred. A ringed pitch with marked areas, two goals with
// nets, readable kits, a ball that lifts off its shadow, a crowd that bounces when it roars,
// and a scoreboard with the clock. Flat canvas shapes and text, no images, no network.

import { CHIP_ROW, CLUBS, FONT, GOAL, PALETTE, PITCH, STAMINA, VIEW } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME, PHASE_KICKOFF } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FULLTIME = 'fulltime';

const CENTRE = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };
const HINT = 'WASD / Arrows move  •  Shift sprint  •  Space pass  •  Hold C to charge a shot  •  Click pass  •  Shift+click shoot  •  P pause';

function roundRect(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

/** A hex colour darkened (factor < 1) or lightened (factor > 1), for kit shading. */
function shade(hex, factor) {
  const r = Math.min(255, Math.round(parseInt(hex.slice(1, 3), 16) * factor));
  const g = Math.min(255, Math.round(parseInt(hex.slice(3, 5), 16) * factor));
  const b = Math.min(255, Math.round(parseInt(hex.slice(5, 7), 16) * factor));
  return `rgb(${r},${g},${b})`;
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

  /**
   * The crowd: tiered stands, three rows of seats a tier with walkway gaps between
   * them, colours mostly muted shirts and skin tones with a few bright team colours
   * and flags. Fixed seats from a seeded shuffle, so every render agrees.
   */
  function buildCrowd() {
    let seed = 20261207;
    const next = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const SEAT = ['#c98d64', '#8a5a3b', '#e8b48a', '#5a6b62', '#3d4a44', '#7a6a55', '#4a5a70', '#6b4a5a'];
    const BRIGHT = ['#e8442e', '#1f6fd6', '#15924a', '#e07b1f', '#f2f5f2', '#ffd23f'];
    const dots = [];
    const seat = (x, y) => {
      const bright = next() < 0.14;
      dots.push({
        x: x + (next() - 0.5) * 3,
        y: y + (next() - 0.5) * 2.5,
        r: 3.1 + next() * 1.3,
        color: bright ? BRIGHT[Math.floor(next() * BRIGHT.length)] : SEAT[Math.floor(next() * SEAT.length)],
        phase: next() * Math.PI * 2,
        flag: next() < 0.03,
      });
    };
    // Top and bottom stands: three tiers each, rows of seats with walkway gaps.
    for (const tier of [0, 1, 2]) {
      const y0 = 12 + tier * 26;
      for (let y = y0; y <= y0 + 16; y += 9) {
        for (let x = 12; x <= 1268; x += 13) seat(x, y);
      }
      const y1 = 640 + tier * 26;
      for (let y = y1; y <= y1 + 16; y += 9) {
        for (let x = 12; x <= 1268; x += 13) seat(x, y);
      }
    }
    // Left and right stands: three tiers each, vertical rows.
    for (const tier of [0, 1, 2]) {
      const x0 = 12 + tier * 24;
      for (let x = x0; x <= x0 + 12; x += 10) {
        for (let y = 114; y <= 604; y += 11) seat(x, y);
      }
      const x1 = 1224 + tier * 24;
      for (let x = x1; x <= x1 + 12; x += 10) {
        for (let y = 114; y <= 604; y += 11) seat(x, y);
      }
    }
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
    // Walkway gaps between the tiers, so the stands read as rows, not noise.
    context.fillStyle = PALETTE.standEdge;
    for (const tier of [1, 2]) {
      const y0 = 8 + tier * 26;
      context.fillRect(0, y0, VIEW.width, 3);
      const y1 = 636 + tier * 26;
      context.fillRect(0, y1, VIEW.width, 3);
    }
    for (const tier of [1, 2]) {
      const x0 = 8 + tier * 24;
      context.fillRect(x0, PITCH.y - 6, 3, PITCH.h + 12);
      const x1 = 1220 + tier * 24;
      context.fillRect(x1, PITCH.y - 6, 3, PITCH.h + 12);
    }
    for (let i = 0; i < crowd.length; i += 1) {
      const dot = crowd[i];
      const wave = Math.sin(now * 2.1 + dot.x * 0.018 + dot.phase) * 1.6;
      const jump = state.crowd > 0.3 ? -Math.abs(Math.sin(now * 9 + dot.phase)) * state.crowd * 8 : 0;
      context.fillStyle = dot.color;
      if (dot.flag) {
        // A flag: a bigger patch that waves hardest when the crowd roars.
        const flap = Math.sin(now * 6 + dot.phase) * (2 + state.crowd * 5);
        context.fillRect(dot.x - 4, dot.y + wave + jump - 3 + flap * 0.3, 8, 6);
      } else {
        context.beginPath();
        context.arc(dot.x, dot.y + wave + jump, dot.r, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  /** Four floodlight masts at the corners, with soft cones of light over the pitch. */
  function drawFloodlights(ctx) {
    const masts = [
      { x: 52, y: 64 }, { x: 1228, y: 64 }, { x: 52, y: 656 }, { x: 1228, y: 656 },
    ];
    for (const mast of masts) {
      // The cone: a soft triangle from the mast head toward the centre spot.
      const grad = ctx.createLinearGradient(mast.x, mast.y, CENTRE.x, CENTRE.y);
      grad.addColorStop(0, 'rgba(255,248,214,0.13)');
      grad.addColorStop(1, 'rgba(255,248,214,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(mast.x, mast.y);
      ctx.lineTo(CENTRE.x - 130, CENTRE.y - 90);
      ctx.lineTo(CENTRE.x + 130, CENTRE.y + 90);
      ctx.closePath();
      ctx.fill();
      // The mast head: a bright lamp bar.
      ctx.fillStyle = '#fff8d6';
      ctx.fillRect(mast.x - 14, mast.y - 4, 28, 8);
      ctx.fillStyle = 'rgba(255,248,214,0.5)';
      ctx.beginPath();
      ctx.arc(mast.x, mast.y, 12, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** A soft vignette: bright in the middle, darker at the edges, for the night match. */
  function drawVignette(ctx) {
    const grad = ctx.createRadialGradient(
      CENTRE.x, CENTRE.y, 320, CENTRE.x, CENTRE.y, 760,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  /**
   * The night lighting never changes, so it is painted once to an offscreen canvas
   * and blitted each frame instead of rebuilding five gradients sixty times a second.
   */
  const lightLayer = document.createElement('canvas');
  lightLayer.width = VIEW.width;
  lightLayer.height = VIEW.height;
  drawFloodlights(lightLayer.getContext('2d'));
  drawVignette(lightLayer.getContext('2d'));

  function drawPitch() {
    const stripes = 12;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.x + (PITCH.w / stripes) * i, PITCH.y, PITCH.w / stripes + 1, PITCH.h);
    }
    // The floodlights pool brightest in the middle of the pitch.
    const glow = context.createRadialGradient(
      CENTRE.x, CENTRE.y, 60, CENTRE.x, CENTRE.y, 620,
    );
    glow.addColorStop(0, 'rgba(255,248,214,0.10)');
    glow.addColorStop(1, 'rgba(255,248,214,0)');
    context.fillStyle = glow;
    context.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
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
    const speed = Math.hypot(ball.vx, ball.vy);
    // A motion trail on a fast loose ball, so a driven shot reads in a still frame.
    if (!ball.owner && speed > 480) {
      for (let i = 1; i <= 3; i += 1) {
        const f = i / 4;
        context.fillStyle = `rgba(248,250,248,${0.22 - f * 0.05})`;
        context.beginPath();
        context.arc(ball.x - ball.vx * 0.012 * i, ball.y - ball.vy * 0.012 * i, 7 - i, 0, Math.PI * 2);
        context.fill();
      }
    }
    const lift = Math.min(ball.z, 120);
    context.fillStyle = 'rgba(0,0,0,0.28)';
    context.beginPath();
    context.ellipse(ball.x, ball.y + 5, 10 - lift * 0.03, 4, 0, 0, Math.PI * 2);
    context.fill();
    const r = 8.5 + lift * 0.05;
    const by = ball.y - lift;
    context.fillStyle = '#f8faf8';
    context.beginPath();
    context.arc(ball.x, by, r, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#20242a';
    context.lineWidth = 1.2;
    context.stroke();
    // Pentagons: a centre patch and five around it, like a real ball.
    context.fillStyle = '#20242a';
    context.beginPath();
    context.arc(ball.x, by, 2.6, 0, Math.PI * 2);
    context.fill();
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      context.beginPath();
      context.arc(ball.x + Math.cos(a) * r * 0.62, by + Math.sin(a) * r * 0.62, 1.7, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPlayers(state, ui) {
    for (const player of state.players) {
      const team = state.teams[player.team];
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
        // Shot power, charging above the controlled shirt (green to red).
        if (ui && ui.charge > 0.02) {
          const bw = 36;
          context.fillStyle = 'rgba(0,0,0,0.6)';
          context.fillRect(player.x - bw / 2 - 1, player.y - 42, bw + 2, 7);
          context.fillStyle = ui.charge < 0.5 ? '#3fae6a' : ui.charge < 0.8 ? '#ffd23f' : '#e8442e';
          context.fillRect(player.x - bw / 2, player.y - 41, bw * ui.charge, 5);
        }
      }
      // Facing tick, so a run's direction reads at a glance.
      context.strokeStyle = team.trim;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(player.x, player.y);
      context.lineTo(player.x + player.dirX * 17, player.y + player.dirY * 17);
      context.stroke();
      // Shaded kit: light from above, dark socks at the bottom, so the flat circle
      // reads as a shirt with shorts instead of a coloured dot.
      const kit = context.createRadialGradient(player.x - 4, player.y - 5, 2, player.x, player.y, 15);
      kit.addColorStop(0, shade(team.primary, 1.25));
      kit.addColorStop(0.7, team.primary);
      kit.addColorStop(1, shade(team.primary, 0.7));
      context.fillStyle = kit;
      context.beginPath();
      context.arc(player.x, player.y, 13, 0, Math.PI * 2);
      context.fill();
      context.save();
      context.beginPath();
      context.arc(player.x, player.y, 13, 0, Math.PI * 2);
      context.clip();
      context.fillStyle = team.socks;
      context.fillRect(player.x - 13, player.y + 4, 26, 9);
      context.restore();
      context.strokeStyle = team.trim;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(player.x, player.y, 13, 0, Math.PI * 2);
      context.stroke();
      // The keeper wears a white ring, so he is findable at a glance.
      if (player.role === 'GK') {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(player.x, player.y, 16.5, 0, Math.PI * 2);
        context.stroke();
      }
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
    context.fillStyle = state.teams[0].primary;
    roundRect(context, x + 12, y + 10, 148, 38, 6);
    context.fill();
    text(state.teams[0].name, x + 86, y + 35, 18, '#ffffff', 'center', 700);
    context.fillStyle = state.teams[1].primary;
    roundRect(context, x + w - 160, y + 10, 148, 38, 6);
    context.fill();
    text(state.teams[1].name, x + w - 86, y + 35, 18, '#ffffff', 'center', 700);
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
    if (state.score[0] > state.score[1]) return `${state.teams[0].name} win the Kampung Cup!`;
    if (state.score[1] > state.score[0]) return `${state.teams[1].name} win the Kampung Cup!`;
    return 'Honours even — a draw in the Kampung Cup.';
  }

  /** The match feed: the last three events with their minute, top-left under the scoreboard. */
  function drawFeed(state) {
    if (state.events.length === 0) return;
    const w = 300;
    const h = 30 + state.events.length * 22;
    const x = 12;
    const y = 96;
    context.fillStyle = PALETTE.panel;
    roundRect(context, x, y, w, h, 8);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    roundRect(context, x, y, w, h, 8);
    context.stroke();
    text('MATCH FEED', x + 12, y + 19, 11, PALETTE.gold, 'left', 700);
    for (let i = 0; i < state.events.length; i += 1) {
      const event = state.events[i];
      text(`${event.minute}'  ${event.text}`, x + 12, y + 19 + (i + 1) * 22, 13, PALETTE.text, 'left', 600);
    }
  }

  /** The title screen: a compact panel, the pitch visible behind it, and the club picker. */
  function drawTitle(state, ui) {
    const x = 220;
    const y = 104;
    const w = 840;
    const h = 452;
    context.fillStyle = PALETTE.panel;
    roundRect(context, x, y, w, h, 16);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    roundRect(context, x, y, w, h, 16);
    context.stroke();
    text('KAMPUNG CUP', VIEW.width / 2, 168, 54, PALETTE.gold, 'center', 800);
    text('Night match under the floodlights — 5-a-side street soccer', VIEW.width / 2, 200, 19, PALETTE.muted, 'center', 400);
    text('CHOOSE YOUR CLUB  —  click a chip or use ← →', VIEW.width / 2, 248, 13, PALETTE.gold, 'center', 700);
    // The four club chips, in the row main.js hit-tests (CHIP_ROW).
    const total = CLUBS.length * CHIP_ROW.w + (CLUBS.length - 1) * CHIP_ROW.gap;
    const x0 = (VIEW.width - total) / 2;
    for (let i = 0; i < CLUBS.length; i += 1) {
      const club = CLUBS[i];
      const cx = x0 + i * (CHIP_ROW.w + CHIP_ROW.gap);
      const selected = ui.selHome === i;
      context.fillStyle = selected ? club.primary : 'rgba(255,255,255,0.07)';
      roundRect(context, cx, CHIP_ROW.y, CHIP_ROW.w, CHIP_ROW.h, 8);
      context.fill();
      context.strokeStyle = selected ? PALETTE.gold : club.primary;
      context.lineWidth = selected ? 3 : 1.5;
      roundRect(context, cx, CHIP_ROW.y, CHIP_ROW.w, CHIP_ROW.h, 8);
      context.stroke();
      text(club.short, cx + CHIP_ROW.w / 2, CHIP_ROW.y + 29, 18, '#ffffff', 'center', 800);
      if (selected) text('▼ YOU', cx + CHIP_ROW.w / 2, CHIP_ROW.y + 60, 12, PALETTE.gold, 'center', 700);
    }
    const home = CLUBS[ui.selHome];
    const away = CLUBS[ui.selAway];
    text(`${home.name}  vs  ${away.name}`, VIEW.width / 2, 398, 24, PALETTE.text, 'center', 800);
    text(`You are ${home.name} (${home.colorWord}). Control the ringed shirt — nearest to the ball.`, VIEW.width / 2, 430, 17, PALETTE.muted, 'center', 400);
    text('WASD move  •  Shift sprint  •  Space pass  •  Hold C to charge a shot  •  Click pass  •  Shift+click shoot  •  P pause', VIEW.width / 2, 462, 15, PALETTE.muted, 'center', 400);
    if (ui.lastResult) text(`Last result: ${ui.lastResult}`, VIEW.width / 2, 494, 15, PALETTE.muted, 'center', 400);
    text('Press Enter or click to kick off', VIEW.width / 2, 532, 20, PALETTE.gold, 'center', 600);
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
    drawPlayers(state, ui);
    drawBall(state);
    context.drawImage(lightLayer, 0, 0);
    drawScoreboard(state);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, ui);
      return;
    }
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawFeed(state);
    if (state.phase === PHASE_GOAL && screen === SCREEN_PLAY) {
      const team = state.teams[state.goalTeam];
      drawBanner('GOOOL!', `${team.name} score — ${state.score[0]} : ${state.score[1]}`, team.primary);
    } else if (state.phase === PHASE_KICKOFF && screen === SCREEN_PLAY) {
      text(state.half === 1 ? 'KICK-OFF' : 'SECOND HALF — KICK-OFF', VIEW.width / 2, 300, 40, PALETTE.text, 'center', 800);
    } else if (state.phase === PHASE_HALFTIME && screen === SCREEN_PLAY) {
      drawPanel('HALF TIME', [`${state.teams[0].name} ${state.score[0]}  –  ${state.score[1]} ${state.teams[1].name}`, 'Second half kicks off in a moment.'], 'Get ready…', PALETTE.text);
    }
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The match waits for you.'], 'Press P to resume', PALETTE.text);
    } else if (screen === SCREEN_FULLTIME) {
      const lines = [
        `${state.teams[0].name}  ${state.score[0]}  –  ${state.score[1]}  ${state.teams[1].name}`,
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
