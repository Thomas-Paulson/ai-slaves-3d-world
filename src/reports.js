// Workers get a name and a job for their desk sign, and every chat has reports the player can
// read at a monitor: a picture, a file name, a date and a status such as Verified or Stopped early.
// Everything is made in code from the chat data, so it works with the live feed and the demo office.

const FIRST_NAMES = [
  'Milo', 'Nova', 'Bram', 'Pip', 'Tessa', 'Otis', 'Wren', 'Hugo', 'Ivy', 'Dexter',
  'Lola', 'Finn', 'Mabel', 'Remy', 'Suki', 'Arlo', 'Cleo', 'Juno', 'Nico', 'Opal',
  'Gus', 'Hazel', 'Theo', 'Vera', 'Bolt', 'Dottie', 'Ezra', 'Greta', 'Ike', 'Jules',
  'Kit', 'Lena', 'Moss', 'Nell', 'Ollie', 'Pearl', 'Quin', 'Rosa', 'Sid', 'Tilly',
  'Ugo', 'Vince', 'Willa', 'Xena', 'Yuki', 'Zane', 'Bea', 'Cody'
];

const LAST_NAMES = [
  'Ashby', 'Bramble', 'Cobb', 'Dunlop', 'Everett', 'Frost', 'Gable', 'Holt', 'Ingram', 'Jolly',
  'Kettle', 'Larkin', 'Moss', 'Nibble', 'Oakley', 'Pike', 'Quill', 'Rumble', 'Sprocket', 'Tuttle',
  'Udder', 'Vance', 'Wobble', 'Yates', 'Zipper', 'Button', 'Crumb', 'Doodle', 'Fizz', 'Gadget',
  'Hiccup', 'Jinx', 'Klink', 'Loaf', 'Muddle', 'Noodle', 'Puddle', 'Quirk', 'Rattle', 'Snooze',
  'Tinker', 'Waffle', 'Wiggle', 'Zigzag', 'Biscuit', 'Crumble', 'Pickle', 'Sprout'
];

// A short job title for the desk sign, taken from what the chat is about.
const JOB_RULES = [
  [/publish|deploy|release|prove/i, 'Release Manager'],
  [/sound|whip|music|lyric|karaoke|song|phone/i, 'Sound & Music Dev'],
  [/ragdoll|character|people/i, 'Character Tech'],
  [/building|elevator|floors/i, 'Building Dev'],
  [/bridge|link/i, 'Bridge Engineer'],
  [/chatter|writer|readme/i, 'Writer'],
  [/look|easter|egg|art|sign/i, 'Art Director'],
  [/finder|field test|sandbox|lua/i, 'Field Tester'],
  [/repair|troubleshoot|elrs|\brx\b|receiver/i, 'Hardware Tech'],
  [/engine|parametric|cad|print/i, 'CAD Engineer'],
  [/scan|photoreal|burnt|burn/i, '3D Scanner'],
  [/boot|\bpc\b|update|slow/i, 'IT Support'],
  [/buy|buying|options|price/i, 'Buyer'],
  [/watch/i, 'App Dev'],
  [/game|office/i, 'Game Dev']
];

const REPORT_STATUS = {
  done: 'Verified',
  failed: 'Stopped early',
  working: 'In progress',
  waiting: 'Waiting',
  idle: 'Idle'
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function hash32(text) {
  let h = 2166136261;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable worker name and job for one chat. The same chat always gets the same worker. */
export function workerIdentity(chat, project) {
  const key = `${project?.id || project?.name || ''}:${chat?.id || chat?.title || ''}`;
  const h = hash32(key);
  const first = FIRST_NAMES[h % FIRST_NAMES.length];
  const last = LAST_NAMES[(h >>> 8) % LAST_NAMES.length];
  const hay = `${chat?.title || ''} ${project?.name || ''}`;
  let job = 'AI Worker';
  for (const [re, role] of JOB_RULES) {
    if (re.test(hay)) {
      job = role;
      break;
    }
  }
  return { name: `${first} ${last}`, job };
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function ymd(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function slugify(text, max = 30) {
  const s = String(text || 'report')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const cut = (s || 'report').slice(0, max).replace(/-+$/g, '');
  return cut || 'report';
}

function parseDate(value, fallbackIso) {
  let t = Date.parse(str(value));
  if (!Number.isFinite(t)) t = Date.parse(str(fallbackIso));
  if (!Number.isFinite(t)) t = Date.now();
  return new Date(t);
}

function str(v) {
  return v === undefined || v === null ? '' : String(v);
}

/** "30 Dec 2026 · 10:41" in the player's local time. */
export function formatReportDate(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return 'Date unknown';
    return `${pad2(value.getDate())} ${MONTHS[value.getMonth()]} ${value.getFullYear()} · ${pad2(value.getHours())}:${pad2(value.getMinutes())}`;
  }
  const t = Date.parse(str(value));
  if (!Number.isFinite(t)) return str(value) || 'Date unknown';
  const d = new Date(t);
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()} · ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function reportStatusClass(status) {
  const s = str(status).toLowerCase();
  if (/verif|done|pass|ok/.test(s)) return 'verified';
  if (/stop|early|fail|error/.test(s)) return 'stopped';
  if (/progress|working|run/.test(s)) return 'progress';
  if (/wait/.test(s)) return 'waiting';
  return 'idle';
}

function normalizeReport(raw, chat, project, fallbackDate, index) {
  const date = parseDate(raw?.date, fallbackDate);
  const title = str(raw?.title) || str(chat?.title) || 'Untitled report';
  const file = str(raw?.file) || `reports/${ymd(date)}-${slugify(title)}.html`;
  const status = str(raw?.status) || REPORT_STATUS[chat?.status] || 'Verified';
  const summary = str(raw?.summary) || str(raw?.text) || str(chat?.lastMessage) ||
    (chat?.status === 'failed' ? 'The run stopped before it finished. The notes are in the report.' : 'The worker wrote up this run. Read it on the monitor.');
  return {
    key: `${file}|${date.toISOString()}|${index}`,
    project: str(project?.name) || str(chat?.project) || 'Office',
    title,
    file,
    date: date.toISOString(),
    status,
    summary,
    image: str(raw?.image)
  };
}

/**
 * Reports for one chat, newest first. A chat can carry its own `reports` list in the feed.
 * When it has none, one report is made from the chat's own status, date and last message.
 */
export function reportsForChat(chat, project) {
  const fallbackDate = str(chat?.updated) || str(chat?.updatedAt) || '';
  const given = Array.isArray(chat?.reports) ? chat.reports.filter((r) => r && typeof r === 'object') : [];
  if (given.length) return given.map((raw, i) => normalizeReport(raw, chat, project, fallbackDate, i));
  return [normalizeReport(null, chat, project, fallbackDate, 0)];
}

function fitFont(ctx, text, maxWidth, startPx, weight = 900) {
  let size = startPx;
  while (size > 10) {
    ctx.font = `${weight} ${size}px "Trebuchet MS", Verdana, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function shortText(text, max) {
  const s = str(text);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** Draw a small game-style picture for a report on the monitor. */
export function drawReportPicture(canvas, report, style, seedText = '') {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const s = style || { main: '#ff8a3d', dark: '#b34a12', light: '#ffe0c2' };
  const rng = mulberry(hash32(`${seedText}|${report?.key || ''}|${report?.file || ''}|${report?.title || ''}`));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // Sky and sun.
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#8fdcff');
  sky.addColorStop(0.6, s.light);
  sky.addColorStop(1, s.light);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffd447';
  ctx.beginPath();
  ctx.arc(w - 74 - rng() * 46, 50 + rng() * 14, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  for (let i = 0; i < 3; i++) {
    const cx = 60 + rng() * (w - 190);
    const cy = 28 + rng() * 48;
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.arc(cx + 17, cy - 6, 17, 0, Math.PI * 2);
    ctx.arc(cx + 36, cy, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Two hills in the room's colours.
  ctx.fillStyle = s.main;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h * 0.64);
  ctx.quadraticCurveTo(w * 0.25, h * 0.44, w * 0.5, h * 0.64);
  ctx.quadraticCurveTo(w * 0.75, h * 0.48, w, h * 0.6);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = s.dark;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h * 0.78);
  ctx.quadraticCurveTo(w * 0.3, h * 0.64, w * 0.62, h * 0.78);
  ctx.quadraticCurveTo(w * 0.82, h * 0.7, w, h * 0.78);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Jump blocks, like a little platform game.
  const blockCols = [s.main, '#ffd447', '#ff5d8f', '#4b8dff', '#45c96b', s.light];
  for (let i = 0; i < 9; i++) {
    const size = 16 + Math.floor(rng() * 22);
    const bx = 22 + rng() * (w - 120);
    const by = h * 0.4 + rng() * (h * 0.3);
    ctx.fillStyle = '#1f2340';
    ctx.beginPath();
    ctx.roundRect(bx - 2, by - 2, size + 4, size + 4, 5);
    ctx.fill();
    ctx.fillStyle = blockCols[Math.floor(rng() * blockCols.length)];
    ctx.beginPath();
    ctx.roundRect(bx, by, size, size, 4);
    ctx.fill();
  }

  // The little worker hero.
  const hx = w * 0.34 + rng() * w * 0.34;
  const hy = h - 104;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.beginPath();
  ctx.ellipse(hx, hy + 42, 30, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1f2340';
  ctx.beginPath();
  ctx.roundRect(hx - 18, hy - 8, 36, 46, 10);
  ctx.fill();
  ctx.fillStyle = s.main;
  ctx.beginPath();
  ctx.roundRect(hx - 13, hy - 3, 26, 36, 8);
  ctx.fill();
  ctx.fillStyle = '#ffd447';
  ctx.beginPath();
  ctx.arc(hx + 7, hy + 12, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd1a3';
  ctx.beginPath();
  ctx.arc(hx, hy - 26, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1f2340';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = ['#3a2a24', '#6b3e26', '#f2c14e', '#22223b', '#b5482a'][Math.floor(rng() * 5)];
  ctx.beginPath();
  ctx.arc(hx, hy - 32, 20, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#1f2340';
  ctx.beginPath();
  ctx.arc(hx - 7, hy - 27, 3, 0, Math.PI * 2);
  ctx.arc(hx + 7, hy - 27, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6f2d3f';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(hx, hy - 22, 8, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Footer strip with the project and report name.
  ctx.fillStyle = 'rgba(31, 35, 64, 0.86)';
  ctx.fillRect(0, h - 50, w, 50);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff9e8';
  const left = shortText(report?.project || 'Office report', 26);
  const leftSize = fitFont(ctx, left, w * 0.52, 20);
  ctx.font = `900 ${leftSize}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillText(left, 16, h - 25);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd447';
  const right = shortText(report?.title || 'Report', 30);
  const rightSize = fitFont(ctx, right, w * 0.42, 18);
  ctx.font = `900 ${rightSize}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillText(right, w - 16, h - 25);

  // Small "REPORT" chip in the corner.
  ctx.fillStyle = s.main;
  ctx.beginPath();
  ctx.roundRect(14, 12, 92, 28, 14);
  ctx.fill();
  ctx.strokeStyle = '#1f2340';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#17172e';
  ctx.textAlign = 'center';
  ctx.font = '900 16px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('REPORT', 60, 27);

  // Frame.
  ctx.strokeStyle = '#1f2340';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);
}
