// Every tuning number, colour and team in one place. The game draws on a fixed 1280x720
// logical pitch; the renderer scales it to the window, so no rule below depends on the screen.

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const VIEW = { width: 1280, height: 720 };

/** The pitch rectangle, in logical pixels. Stands and the scoreboard live outside it. */
export const PITCH = { x: 96, y: 104, w: 1088, h: 512 };

/** Goal mouth height (along the goal line) and how deep the net is drawn. */
export const GOAL = { mouth: 150, depth: 26, barZ: 26 };

/** Real seconds of play in each half; the clock shows 45' a half. */
export const HALF_SECONDS = 75;
/** Seconds the kick-off countdown, a goal celebration and half-time last. */
export const KICKOFF_SECONDS = 1.4;
export const GOAL_SECONDS = 2.6;
export const HALFTIME_SECONDS = 3.0;
export const RESTART_SECONDS = 0.8;

/** Ball pickup radius, in pixels, and the fastest loose ball a player can trap. */
export const TRAP_RADIUS = 17;
export const TRAP_MAX_SPEED = 520;
/** How long an opponent must stay glued to the carrier to win the ball. */
export const PRESS_SECONDS = 0.55;
export const PRESS_RADIUS = 17;

export const BALL = {
  radius: 7,
  friction: 0.55,
  stopSpeed: 8,
  passSpeed: 560,
  gravity: 620,
  bounceDamp: 0.45,
};

/** The keeper's parry reach and how soon he can parry again (v2: stronger keeping than v1). */
export const KEEPER = { saveRadius: 48, saveCool: 0.55 };

/** The four original clubs. No real club or player names anywhere in this game. */
export const CLUBS = [
  {
    name: 'KANCIL FC',
    short: 'KAN',
    primary: '#e8442e',
    trim: '#ffd23f',
    socks: '#7a1608',
    number: '#ffffff',
    colorWord: 'red',
  },
  {
    name: 'KOMODO FC',
    short: 'KOM',
    primary: '#1f6fd6',
    trim: '#7fd4ff',
    socks: '#0a2a52',
    number: '#ffffff',
    colorWord: 'blue',
  },
  {
    name: 'GARUDA FC',
    short: 'GAR',
    primary: '#15924a',
    trim: '#ffffff',
    socks: '#0b3d20',
    number: '#ffffff',
    colorWord: 'green',
  },
  {
    name: 'BADAK FC',
    short: 'BAD',
    primary: '#e07b1f',
    trim: '#fff3d6',
    socks: '#5a2d05',
    number: '#ffffff',
    colorWord: 'orange',
  },
];

/** The default pairing (home Kancil, away Komodo); the title screen can pick another. */
export const TEAMS = [CLUBS[0], CLUBS[1]];

/** Geometry of the club-picker chips on the title screen (shared by renderer and input). */
export const CHIP_ROW = { y: 292, h: 44, w: 150, gap: 12 };

/**
 * Where each shirt lines up at kick-off, as a fraction of the pitch measured from its own
 * goal line (x) and from the top touchline (y). Five a side: a keeper, two defenders, two forwards.
 */
export const FORMATION = [
  { role: 'GK', x: 0.045, y: 0.5, speed: 238, number: 1 },
  { role: 'DF', x: 0.27, y: 0.26, speed: 246, number: 4 },
  { role: 'DF', x: 0.27, y: 0.74, speed: 246, number: 5 },
  { role: 'FW', x: 0.58, y: 0.3, speed: 262, number: 9 },
  { role: 'FW', x: 0.58, y: 0.7, speed: 262, number: 11 },
];

/** Stamina: sprint drains, walking restores a little, standing still restores fastest. */
export const STAMINA = {
  max: 100,
  sprintDrain: 24,
  walkRegen: 13,
  idleRegen: 22,
  sprintFloor: 14,
  tiredSpeed: 0.82,
};

export const PALETTE = {
  backdrop: '#08130d',
  stand: '#0e2015',
  standEdge: '#16291c',
  grassA: '#2b8f49',
  grassB: '#277f42',
  line: 'rgba(255,255,255,0.92)',
  net: 'rgba(255,255,255,0.55)',
  post: '#f4f6f8',
  panel: 'rgba(10,18,14,0.88)',
  panelEdge: 'rgba(255,255,255,0.16)',
  text: '#f2f5f2',
  muted: '#a9b8ad',
  gold: '#ffd23f',
  banner: '#ffd23f',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the last result is kept between visits (this browser only). */
export const RESULT_KEY = 'kampung-cup.last-result';
