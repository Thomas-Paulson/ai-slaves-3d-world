// The game's connection to the live feed, Buffy's Office Bridge, and the demo office used when both are off.
const params = new URLSearchParams(location.search);
export const BRIDGE_URL = (params.get('bridge') || window.BUFFY_BRIDGE_URL || 'http://localhost:7777').replace(/\/+$/, '');
export const FORCE_DEMO = params.get('demo') === '1';
// The live Freebuff feed sits next to the game page, so the same relative path works on Pages and on localhost.
export const LIVE_FEED_PATH = 'live/freebuff.json';
export const LIVE_FEED_REFRESH_MS = 30000;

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
    .map((p) => ({
      id: String(p.id || `${p.site || 'site'}:${p.name || 'project'}`),
      name: String(p.name || 'Mystery Department'),
      site: String(p.site || 'unknown'),
      siteLabel: String(p.siteLabel || p.site || 'Unknown'),
      chats: p.chats
        .filter((c) => c && typeof c === 'object' && c.title)
        .map((c) => ({
          id: String(c.id || `${p.id}:${c.title}`),
          title: String(c.title),
          status: ['working', 'waiting', 'done', 'failed', 'idle'].includes(c.status) ? c.status : 'waiting',
          lastMessage: String(c.lastMessage || ''),
          url: String(c.url || ''),
          active: Boolean(c.active),
          updated: String(c.updated || c.updatedAt || ''),
          reports: Array.isArray(c.reports) ? c.reports.filter((r) => r && typeof r === 'object') : []
        }))
    }))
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

/** Read the live Freebuff chat feed from this site. Never throws. */
export async function fetchLiveFeed() {
  if (FORCE_DEMO) return { ok: false, projects: [], updatedAt: 0, error: 'Demo mode is on.' };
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
    if (!projects.length) return { ok: false, projects: [], updatedAt: 0, error: 'Live feed has no chats.' };
    const parsed = Date.parse(data.updatedAt || '');
    return {
      ok: true,
      source,
      label: 'Freebuff',
      projects,
      updatedAt: Number.isFinite(parsed) ? parsed : Date.now(),
      error: ''
    };
  } catch (err) {
    return { ok: false, projects: [], updatedAt: 0, error: err && err.message ? err.message : 'Live feed is off.' };
  }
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
