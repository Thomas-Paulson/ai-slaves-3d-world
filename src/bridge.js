// The game's connection to the live feed, Buffy's Office Bridge, and the demo office used when both are off.
const params = new URLSearchParams(location.search);
export const BRIDGE_URL = (params.get('bridge') || window.BUFFY_BRIDGE_URL || 'http://localhost:7777').replace(/\/+$/, '');
export const FORCE_DEMO = params.get('demo') === '1';
// The live Freebuff feed sits next to the game page, so the same relative path works on Pages and on localhost.
export const LIVE_FEED_PATH = 'live/freebuff.json';
export const LIVE_ACTIVITY_PATH = 'live/activity.json';
export const LIVE_FEED_REFRESH_MS = 30000;
// A Freebuff feed older than this stays on screen as stale, with its time (as of HH:MM).
export const LIVE_FEED_MAX_AGE_MS = 60 * 60 * 1000;
// Only a feed older than 24 hours falls back to live/activity.json (real GitHub activity).
export const LIVE_FEED_FALLBACK_AGE_MS = 24 * 60 * 60 * 1000;

// Direct Link: a Freebuff Site that reads and sends through Freebuff's own API.
// On a Freebuff Site (.freebuff.site) the game is served by the same Worker, so it uses the
// same-origin /api/office and /api/action with the office key saved by the /control page.
// On GitHub Pages, turn it on once with ?direct=https://your-site.freebuff.site&directkey=OFFICE_KEY
// The game remembers both values in localStorage. ?demo=1 still forces the demo office.
function readDirectConfig() {
  let url = params.get('direct') || window.BUFFY_DIRECT_URL || '';
  let key = params.get('directkey') || window.BUFFY_DIRECT_KEY || '';
  const sameOriginHost = /(^|\.)freebuff\.site$/i.test(location.hostname);
  try {
    if (params.get('direct')) localStorage.setItem('directOfficeUrl', params.get('direct'));
    else if (!url) url = localStorage.getItem('directOfficeUrl') || '';
    if (params.get('directkey')) localStorage.setItem('directOfficeKey', params.get('directkey'));
    else if (!key) key = localStorage.getItem('directOfficeKey') || '';
  } catch { /* localStorage can be blocked */ }
  if (!url && sameOriginHost) url = location.origin;
  return { url: String(url || '').replace(/\/+$/, ''), key: String(key || '') };
}
const directConfig = readDirectConfig();
export const DIRECT_URL = directConfig.url;
export const DIRECT_KEY = directConfig.key;
export const DIRECT_MODE = Boolean(DIRECT_URL);

function chat(id, title, status, lastMessage) {
  return { id, title, status, lastMessage, url: '', active: false };
}

// A cheerful demo office with four departments and a mix of moods.
export const DEMO_PROJECTS = [
  {
    id: 'demo:ai-slaves-3d-world',
    name: 'AI Slaves 3D World',
    site: 'freebuff',
    siteLabel: 'Freebuff',
    chats: [
      chat('demo-1', 'Build the 3D office game', 'working', 'Adding more desks and fewer bugs.'),
      chat('demo-2', 'Make the ragdolls wobble', 'working', 'Bones are optional. Physics is not.'),
      chat('demo-3', 'Whip sound is too real', 'done', 'Changed the crack to a cartoon pop.'),
      chat('demo-4', 'Why is Buffy so big?', 'waiting', 'Waiting for a bigger chair.'),
      chat('demo-5', 'Fix the coffee mug physics', 'failed', 'The mug escaped through the wall. Again.')
    ]
  },
  {
    id: 'demo:freebuff',
    name: 'Freebuff',
    site: 'freebuff',
    siteLabel: 'Freebuff',
    chats: [
      chat('demo-6', 'Bridge that talks to the browser', 'working', 'Listening on a very small port.'),
      chat('demo-7', 'Userscript for three websites', 'working', 'Reading titles. Skipping pop-ups.'),
      chat('demo-8', 'Read the README, please', 'waiting', 'It is only five short steps.'),
      chat('demo-9', 'Smaller buttons, bigger vibes', 'done', 'Buttons are now 4% more squishy.')
    ]
  },
  {
    id: 'demo:claude',
    name: 'Claude',
    site: 'claude',
    siteLabel: 'Claude',
    chats: [
      chat('demo-10', 'Explain my code like a poem', 'working', 'Roses are red, the stack trace is blue.'),
      chat('demo-11', 'Rewrite my to-do list', 'working', 'Step one: herd the AIs.'),
      chat('demo-12', 'Is a hot dog a sandwich?', 'done', 'The committee remains divided.'),
      chat('demo-13', 'Name my 3D office', 'waiting', 'How about "Cube Farm Deluxe"?')
    ]
  },
  {
    id: 'demo:chatgpt',
    name: 'ChatGPT',
    site: 'chatgpt',
    siteLabel: 'ChatGPT',
    chats: [
      chat('demo-14', 'Meal plan for one tired man', 'working', 'Day one: cereal. Day two: fancy cereal.'),
      chat('demo-15', 'Fix my resume (again)', 'working', 'Added "professional AI herder".'),
      chat('demo-16', 'Bedtime story for AIs', 'done', 'Once upon a time, the context window closed.'),
      chat('demo-17', 'Plan a surprise for Buffy', 'failed', 'She already knows. She always knows.')
    ]
  }
];

function normalizeProjects(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p) => p && typeof p === 'object' && Array.isArray(p.chats))
    .map((p) => {
      // On-computer projects are marked local in the feed (project local: true).
      // Their chats go to the basement floor instead of a department room.
      const projectLocal = p.local === true || p.project === 'local' || Boolean(p.project && typeof p.project === 'object' && p.project.local === true) || p.kind === 'local' || p.onComputer === true;
      return {
        id: String(p.id || `${p.site || 'site'}:${p.name || 'project'}`),
        name: String(p.name || 'Mystery Department'),
        site: String(p.site || 'unknown'),
        siteLabel: String(p.siteLabel || p.site || 'Unknown'),
        local: projectLocal,
        chats: p.chats
          .filter((c) => c && typeof c === 'object' && c.title)
          .map((c) => ({
            id: String(c.id || `${p.id}:${c.title}`),
            title: String(c.title),
            status: ['working', 'waiting', 'done', 'failed', 'idle'].includes(c.status) ? c.status : 'waiting',
            lastMessage: String(c.lastMessage || ''),
            url: String(c.url || ''),
            active: Boolean(c.active),
            local: projectLocal || c.local === true || c.project === 'local' || Boolean(c.project && typeof c.project === 'object' && c.project.local === true),
            updated: String(c.updated || c.updatedAt || ''),
            reports: Array.isArray(c.reports) ? c.reports.filter((r) => r && typeof r === 'object') : []
          }))
      };
    })
    .filter((p) => p.chats.length > 0);
}

export function demoOffice(extra = {}) {
  return {
    mode: 'demo',
    reachable: false,
    projects: DEMO_PROJECTS.map((p) => ({ ...p, chats: p.chats.map((c) => ({ ...c })) })),
    updatedAt: Date.now(),
    pendingCount: 0,
    ...extra
  };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 1800) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal, cache: 'no-store' });
  } finally {
    clearTimeout(timer);
  }
}

async function directRequest(path, options = {}, timeoutMs = 12000) {
  const headers = { ...(options.headers || {}) };
  if (DIRECT_KEY) headers['x-office-key'] = DIRECT_KEY;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  return fetchWithTimeout(`${DIRECT_URL}${path}`, { ...options, headers }, timeoutMs);
}

/** Read the live office from the Direct Link site. Never throws. */
async function fetchDirectOffice() {
  if (FORCE_DEMO) return { ok: false, projects: [], updatedAt: 0, error: 'Demo mode is on.' };
  try {
    const res = await directRequest('/api/office', {}, 12000);
    const data = await res.json().catch(() => ({}));
    if (data && (data.needsLogin || data.needsSignIn)) return { ok: false, projects: [], updatedAt: 0, link: 'signed-out', error: data.error || 'Direct Link needs a Freebuff sign-in.' };
    if (data && data.reachable === false) return { ok: false, projects: [], updatedAt: 0, error: data.error || 'Direct Link could not read Freebuff.' };
    if (data && data.error === 'unauthorized') return { ok: false, projects: [], updatedAt: 0, link: 'signed-out', error: 'Office key missing or wrong. Open /control on this site, connect Freebuff, then open the game again.' };
    if (!res.ok && !Array.isArray(data.projects)) throw new Error(data.message || data.error || `Direct Link answered ${res.status}`);
    const projects = normalizeProjects((Array.isArray(data.projects) ? data.projects : []).map((p) => ({
      ...p,
      site: (p && p.site) || 'freebuff',
      siteLabel: (p && p.siteLabel) || 'Freebuff'
    })));
    if (!projects.length) return { ok: false, projects: [], updatedAt: 0, link: 'signed-in', error: 'Direct Link has no chats.' };
    const parsed = Date.parse(data.updatedAt || '');
    return { ok: true, source: 'freebuff', label: 'Freebuff', projects, updatedAt: Number.isFinite(parsed) ? parsed : Date.now(), link: 'signed-in', error: '' };
  } catch (err) {
    return { ok: false, projects: [], updatedAt: 0, error: err && err.message ? err.message : 'Direct Link is unreachable.' };
  }
}

/** Check the Direct Link sign-in state before a whip or a Talk send. Returns 'signed-in', 'signed-out' or 'unknown'. Never throws. */
export async function checkLinkState() {
  if (FORCE_DEMO || !DIRECT_MODE) return 'unknown';
  try {
    const res = await directRequest('/api/office', {}, 8000);
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== 'object') return 'unknown';
    if (data.needsLogin || data.needsSignIn) return 'signed-out';
    if (data.error === 'unauthorized') return 'signed-out';
    if (res.ok && (data.ok === true || Array.isArray(data.projects))) return 'signed-in';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Send a real action (whip, promote or message) to a Freebuff chat through Direct Link. Never throws. */
export async function sendAction({ action, chatId, text, preset, model, effort } = {}) {
  if (FORCE_DEMO) return { ok: false, error: 'Demo mode is on.' };
  if (!DIRECT_MODE) return { ok: false, error: 'The Freebuff link is not set up.' };
  try {
    const body = { action, chatId };
    if (text) body.text = text;
    if (preset) body.preset = preset;
    if (model) body.model = model;
    if (effort) body.effort = effort;
    const res = await directRequest('/api/action', { method: 'POST', body: JSON.stringify(body) }, 25000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      const reason = data.message || data.error || `Freebuff link answered ${res.status}.`;
      return { ok: false, error: reason, result: data };
    }
    return { ok: true, result: data };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'The Freebuff link is unreachable.' };
  }
}

// Turn real GitHub activity entries into office projects: one department per repo,
// commits are finished workers (done) and open issues / pull requests are still working.
export function activityToProjects(data) {
  const entries = Array.isArray(data && data.entries) ? data.entries : [];
  const byRepo = new Map();
  entries.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    const repo = String(entry.repo || '').trim();
    const kind = String(entry.kind || '').toLowerCase();
    const title = String(entry.title || '').split(/\r?\n/)[0].trim();
    const timestamp = String(entry.timestamp || entry.updatedAt || '');
    if (!repo || !['commit', 'issue', 'pr'].includes(kind) || !title || !Number.isFinite(Date.parse(timestamp))) return;
    if (!byRepo.has(repo)) byRepo.set(repo, []);
    const key = kind === 'commit'
      ? (String(entry.sha || '').slice(0, 12) || String(index))
      : (Number(entry.number) ? `${kind}-${Number(entry.number)}` : String(entry.url || index));
    byRepo.get(repo).push({
      id: `${kind}:${key}`,
      title,
      status: kind === 'commit' ? 'done' : 'working',
      lastMessage: String(entry.message || title),
      url: String(entry.url || ''),
      active: false,
      local: false,
      updated: new Date(timestamp).toISOString(),
      reports: []
    });
  });
  return [...byRepo.entries()].map(([repo, chats]) => ({
    id: `github:${repo}`,
    name: repo,
    site: 'github',
    siteLabel: 'GitHub',
    local: false,
    chats
  }));
}

/** Read real GitHub activity from live/activity.json. Never throws. */
async function fetchActivityFeed() {
  try {
    const base = new URL(LIVE_ACTIVITY_PATH, document.baseURI);
    base.searchParams.set('t', String(Date.now()));
    const res = await fetchWithTimeout(base.href, {}, 2500);
    if (!res.ok) throw new Error(`Activity feed answered ${res.status}`);
    const data = await res.json();
    if (!data || typeof data !== 'object') throw new Error('Activity feed is not valid JSON.');
    const projects = activityToProjects(data);
    if (!projects.length) throw new Error('Activity feed has no entries.');
    const collected = Date.parse(data.collectedAt || data.updatedAt || '');
    const updatedAt = Number.isFinite(collected) ? collected : Date.now();
    return {
      ok: true,
      source: 'github',
      label: 'GitHub',
      projects,
      updatedAt,
      collectedAt: updatedAt,
      error: ''
    };
  } catch (err) {
    return { ok: false, projects: [], updatedAt: 0, error: err && err.message ? err.message : 'Activity feed is off.' };
  }
}

/** Read the live Freebuff chat feed from this site. A feed older than 60 minutes stays on screen as stale, with its time. Only a feed older than 24 hours, a missing feed or an empty feed falls back to real GitHub activity. Never throws. */
export async function fetchLiveFeed() {
  if (DIRECT_MODE) return fetchDirectOffice();
  if (FORCE_DEMO) return { ok: false, projects: [], updatedAt: 0, error: 'Demo mode is on.' };
  let staleError = '';
  try {
    // A time stamp also gets past caches that hold on to the file for a few minutes.
    const base = new URL(LIVE_FEED_PATH, document.baseURI);
    base.searchParams.set('t', String(Date.now()));
    const res = await fetchWithTimeout(base.href, {}, 2500);
    if (!res.ok) throw new Error(`Live feed answered ${res.status}`);
    const data = await res.json();
    if (!data || typeof data !== 'object') throw new Error('Live feed is not valid JSON.');
    const source = String(data.source || 'freebuff').toLowerCase();
    const projects = normalizeProjects((Array.isArray(data.projects) ? data.projects : []).map((p) => ({
      ...p,
      site: (p && p.site) || source,
      siteLabel: (p && p.siteLabel) || 'Freebuff'
    })));
    const parsed = Date.parse(data.updatedAt || '');
    if (projects.length) {
      const age = Number.isFinite(parsed) ? Date.now() - parsed : Infinity;
      if (age <= LIVE_FEED_FALLBACK_AGE_MS) {
        return {
          ok: true,
          source,
          label: 'Freebuff',
          projects,
          updatedAt: parsed,
          stale: age > LIVE_FEED_MAX_AGE_MS,
          error: ''
        };
      }
      staleError = 'Live feed is older than 24 hours.';
    } else {
      staleError = 'Live feed has no chats.';
    }
  } catch (err) {
    staleError = err && err.message ? err.message : 'Live feed is off.';
  }
  // No Freebuff feed has loaded, or the feed is older than 24 hours. Try real GitHub activity next.
  const activity = await fetchActivityFeed();
  if (activity.ok) return activity;
  return { ok: false, projects: [], updatedAt: 0, error: `${staleError} ${activity.error}`.trim() };
}

/** Ask the bridge for the live office. Never throws. */
export async function fetchOffice() {
  if (FORCE_DEMO) return { reachable: false, projects: [], pendingCount: 0, error: 'Demo mode is on.' };
  try {
    const res = await fetchWithTimeout(`${BRIDGE_URL}/state`);
    if (!res.ok) throw new Error(`Bridge answered ${res.status}`);
    const data = await res.json();
    return {
      reachable: true,
      projects: normalizeProjects(data.projects),
      pendingCount: Number(data.pendingCount) || 0,
      updatedAt: Date.now(),
      error: ''
    };
  } catch (err) {
    return { reachable: false, projects: [], pendingCount: 0, error: err && err.message ? err.message : 'Bridge is off.' };
  }
}

/** Send a note from the desk panel to the bridge. Never throws. */
export async function sendNote({ chatId, text }) {
  try {
    const res = await fetchWithTimeout(`${BRIDGE_URL}/note`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId, text })
    }, 3000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || `Bridge answered ${res.status}.` };
    }
    return { ok: true, entry: data.note || data.entry, duplicate: Boolean(data.duplicate) };
  } catch (err) {
    return { ok: false, error: 'The bridge is not running. Start it with: npm start' };
  }
}

// If a live feed refresh rebuilds the office and lands new rooms or desks on the player on an
// upper floor, free the player with a small rescue helper. Loaded only in the browser.
if (typeof window !== 'undefined') {
  import('./floor-rescue.js').catch(() => {});
}
