// ==UserScript==
// @name         Buffy's Office Bridge
// @namespace    https://local.buffy.office/
// @version      1.0.0
// @description  Sends visible chats to the local 3D office. Delivers Thomas's notes into the open chat when it can.
// @author       Buffy
// @match        https://freebuff.com/*
// @match        https://*.freebuff.com/*
// @match        https://claude.ai/*
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @grant        GM_xmlhttpRequest
// @noframes
// @connect      localhost
// @connect      127.0.0.1
// @run-at       document-idle
// ==/UserScript==

/* ===================== WHERE TO FIX A BROKEN PAGE LOOKUP =====================
   Websites change their HTML. If a site stops showing chats in the game, fix only this file.
   1. ADAPTERS (right below this comment, at the top of the file) holds the CSS selectors for each site:
        - rootSelectors: where the left sidebar lives
        - chatHref: which link paths are chats
        - workingSelectors: a visible Stop / Working / Streaming button or badge
        - messageSelectors: the last assistant message in the open chat
        - composerSelectors / sendSelectors: the message box and its Send button
   2. collectAnchors() and findChatAnchors() decide what counts as a chat link.
   3. findProjectName() decides which sidebar heading is a project name.
   Every lookup is wrapped in try/catch. A failed selector is skipped; the page is never changed,
   except when a player note is typed into an EMPTY composer in the currently open chat.
   ============================================================================= */

// ===================== ADAPTERS (fix selectors here) =====================
// The ONLY place to change when a site changes its page. One entry per site.
const ADAPTERS = {
    freebuff: {
      key: 'freebuff',
      label: 'Freebuff',
      defaultProject: 'Freebuff',
      rootSelectors: [
        'aside',
        'nav',
        '[role="navigation"]',
        '[data-testid*="sidebar" i]',
        '[data-testid*="history" i]',
        '[class*="sidebar" i]',
        '[class*="Sidebar" i]'
      ],
      // Strong guess first. If no chat-like links are found, the script falls back to all
      // left-side navigation links (see fallbackHref) and skips normal app navigation words.
      chatHref: /(?:^|\/)(?:chat|chats|c|conversation|conversations|thread|threads|session|sessions|task|tasks)\/[^/]+/i,
      fallbackHref: /^\/.+/,
      workingSelectors: [
        'button[aria-label*="Stop" i]',
        '[data-testid*="stop" i]',
        '[data-state="working" i]',
        '[data-status="working" i]',
        '[data-testid*="working" i]',
        '[data-testid*="streaming" i]'
      ],
      messageSelectors: [
        '[data-message-author-role="assistant"]',
        '[data-role="assistant"]',
        '[data-testid*="assistant" i]',
        '[class*="assistant" i][class*="message" i]',
        '.assistant-message'
      ],
      composerSelectors: [
        'textarea[placeholder]',
        '[contenteditable="true"][role="textbox"]',
        'form [contenteditable="true"]',
        'textarea',
        '[contenteditable="true"]'
      ],
      sendSelectors: [
        'button[type="submit"]',
        'button[aria-label*="Send" i]',
        '[data-testid*="send" i]',
        'button[title*="Send" i]'
      ]
    },

    claude: {
      key: 'claude',
      label: 'Claude',
      defaultProject: 'Claude',
      rootSelectors: [
        'nav',
        'aside',
        '[role="navigation"]',
        '[data-testid*="sidebar" i]',
        '[class*="sidebar" i]',
        '[class*="Sidebar" i]'
      ],
      chatHref: /^\/chat\/[^/]+/i,
      fallbackHref: null,
      workingSelectors: [
        'button[aria-label*="Stop" i]',
        '[data-testid*="stop" i]',
        '[data-is-streaming="true"]',
        '[data-state="streaming" i]',
        '[data-status="working" i]'
      ],
      messageSelectors: [
        '[data-testid="assistant-message"]',
        '[data-testid*="assistant" i]',
        '.font-claude-message',
        '[data-is-streaming="true"]',
        '[class*="assistant" i][class*="message" i]'
      ],
      composerSelectors: [
        'div[contenteditable="true"].ProseMirror',
        '[data-testid="chat-input"]',
        '[contenteditable="true"][role="textbox"]',
        'form [contenteditable="true"]',
        'textarea',
        '[contenteditable="true"]'
      ],
      sendSelectors: [
        'button[aria-label*="Send" i]',
        'button[type="submit"]',
        '[data-testid*="send" i]',
        'button[title*="Send" i]'
      ]
    },

    chatgpt: {
      key: 'chatgpt',
      label: 'ChatGPT',
      defaultProject: 'ChatGPT',
      rootSelectors: [
        'nav[aria-label*="Chat" i]',
        'nav[aria-label*="history" i]',
        '#history',
        'aside',
        'nav',
        '[data-testid*="sidebar" i]',
        '[class*="sidebar" i]'
      ],
      // Matches /c/<id> and project chats such as /g/<project>/c/<id>.
      chatHref: /(?:^|\/)c\/[^/]+/i,
      fallbackHref: null,
      workingSelectors: [
        'button[data-testid="stop-button"]',
        'button[aria-label*="Stop" i]',
        '[data-testid*="stop-button" i]',
        '[data-is-streaming="true"]',
        '[data-state="streaming" i]'
      ],
      messageSelectors: [
        '[data-message-author-role="assistant"]',
        '[data-testid^="conversation-turn-"] .markdown',
        'article[data-testid*="conversation-turn" i]'
      ],
      composerSelectors: [
        '#prompt-textarea',
        'div[contenteditable="true"]#prompt-textarea',
        '[contenteditable="true"][role="textbox"]',
        'form [contenteditable="true"]',
        'textarea[name="prompt"]',
        'textarea',
        '[contenteditable="true"]'
      ],
      sendSelectors: [
        'button[data-testid="send-button"]',
        'button[aria-label*="Send" i]',
        '[data-testid*="send-button" i]',
        'button[type="submit"]',
        'button[title*="Send" i]'
      ]
    }
};

(function () {
  'use strict';

  if (globalThis.__buffyOfficeBridgeLoaded) return;
  globalThis.__buffyOfficeBridgeLoaded = true;

  const BRIDGE = 'http://localhost:7777';
  const REPORT_EVERY_MS = 4000;
  const OUTBOX_EVERY_MS = 3800;
  const RETRY_FAILED_NOTE_MS = 10000;
  const NOTE_MAX_AGE_MS = 15 * 60 * 1000;
  const MAX_CHATS_PER_PROJECT = 25;

  const NAV_DENY = /(?:^|\/)(?:new|login|log-in|signin|sign-in|signup|sign-up|register|pricing|settings?|account|billing|upgrade|downloads?|docs?|help|support|terms|privacy|about|blog|careers|home|explore|discover|invite|refer|logout|log-out|auth|api|status|community)(?:\/|$)/i;
  // Whole labels only, so a real chat called "New office plan" or "Project kickoff" is not thrown away.
  // An optional keyboard shortcut at the end (for example "New chat Ctrl K") is allowed.
  const TITLE_DENY = /^(?:new chat|new conversation|new project|new workspace|new thread|new|settings?|projects?|home|explore|discover|search|help|login|log in|sign in|sign up|upgrade|pricing|billing|account|invite|downloads?|docs?|privacy|terms|toggle|close|open|menu)(?:\s*(?:ctrl|cmd|⌘|⌥|\+)\s*[a-z])?$/i;
  const PROJECT_PATH = /(?:^|\/)(?:projects?|workspaces?)\/[^/]+\/?$/i;
  const GENERIC_HEADING = /^(chats?|recents?|recent chats?|today|yesterday|previous 7 days|previous 30 days|older|pinned|starred|projects?|your chats?|all chats?|history|more|favorites|favourites|threads?|conversations?|last week|last month|this week|earlier|workspace|my projects?|claude|chatgpt|freebuff|openai|sidebar|navigation|menu)$/i;
  function getSiteConfig() {
    const host = location.hostname.toLowerCase();
    if (host === 'freebuff.com' || host.endsWith('.freebuff.com')) return ADAPTERS.freebuff;
    if (host === 'claude.ai' || host.endsWith('.claude.ai')) return ADAPTERS.claude;
    if (host === 'chatgpt.com' || host.endsWith('.chatgpt.com') || host === 'chat.openai.com') return ADAPTERS.chatgpt;
    return null;
  }

  const cfg = getSiteConfig();
  if (!cfg) return;

  // ===================== Small safe helpers =====================
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function cleanText(value) {
    return String(value == null ? '' : value)
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normPath(pathname) {
    const p = String(pathname || '/').replace(/\/+$/, '');
    return p || '/';
  }

  function normUrl(url) {
    try {
      const u = new URL(url, location.origin);
      return `${u.origin}${normPath(u.pathname)}`;
    } catch {
      return '';
    }
  }

  function normTitle(value) {
    return cleanText(value).toLowerCase().replace(/(?:…|\.\.\.)$/u, '').trim();
  }

  function isRendered(el) {
    if (!el || !el.getClientRects) return false;
    try {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    } catch {
      return false;
    }
  }

  function isInSidebar(el) {
    try {
      return Boolean(el.closest('nav, aside, [role="navigation"], [data-testid*="sidebar" i], [class*="sidebar" i], [class*="Sidebar" i]'));
    } catch {
      return false;
    }
  }

  function unique(list) {
    return [...new Set(list)];
  }

  function sidebarRoots() {
    const roots = [];
    for (const sel of cfg.rootSelectors) {
      try {
        for (const el of document.querySelectorAll(sel)) {
          if (isRendered(el)) roots.push(el);
        }
      } catch { /* a bad selector is skipped */ }
    }
    return unique(roots);
  }

  // ===================== Reading the page =====================
  function stopButtonVisible() {
    for (const sel of cfg.workingSelectors) {
      try {
        for (const el of document.querySelectorAll(sel)) {
          if (isRendered(el) && !el.disabled) return true;
        }
      } catch { /* skip bad selector */ }
    }
    return false;
  }

  function readLastMessage() {
    for (const sel of cfg.messageSelectors) {
      let nodes;
      try {
        nodes = [...document.querySelectorAll(sel)];
      } catch {
        continue;
      }
      nodes = nodes.filter((el) => {
        try {
          return isRendered(el) && !isInSidebar(el) && !el.closest('form');
        } catch {
          return false;
        }
      });
      if (!nodes.length) continue;
      const text = cleanText(nodes[nodes.length - 1].innerText || nodes[nodes.length - 1].textContent || '');
      if (text) return text.length > 220 ? `${text.slice(0, 219)}…` : text;
    }
    return '';
  }

  function cleanDocTitle() {
    let t = cleanText(document.title || '');
    t = t.replace(/\s*[-|·—]\s*(Claude|ChatGPT|Freebuff|OpenAI)(\s.*)?$/i, '').trim();
    t = t.replace(/^(Claude|ChatGPT|Freebuff|OpenAI)\s*[-|·—]\s*/i, '').trim();
    if (t.length < 2 || t.length > 120) return '';
    const low = t.toLowerCase();
    if (['claude', 'chatgpt', 'freebuff', 'openai', 'new chat', 'new conversation', 'untitled', 'home', 'loading'].some((x) => low === x)) return '';
    if (TITLE_DENY.test(t)) return '';
    return t;
  }

  function anchorTitle(a) {
    let aria = '';
    try {
      aria = cleanText(a.getAttribute('aria-label') || a.getAttribute('title') || '');
    } catch { /* ignore */ }
    let firstLine = '';
    try {
      const raw = a.innerText || a.textContent || '';
      firstLine = raw.split(/\n+/).map(cleanText).find(Boolean) || '';
    } catch { /* ignore */ }
    let title = aria && aria.length >= 2 && aria.length <= 120 ? aria : firstLine;
    title = cleanText(title);
    if (!title || title.length < 2) return '';
    if (TITLE_DENY.test(title)) return '';
    if (/^(chat|conversation) history$/i.test(title)) return '';
    if (title.length > 120) title = `${title.slice(0, 119)}…`;
    return title;
  }

  function isActiveAnchor(a, pathname) {
    if (normPath(pathname) === normPath(location.pathname)) return true;
    try {
      const cur = a.getAttribute('aria-current');
      if (cur === 'page' || cur === 'true') return true;
      if (a.closest('[data-active="true"], [data-state="active"], [aria-current="page"]')) return true;
    } catch { /* ignore */ }
    return false;
  }

  /**
   * Collect chat-like anchors. Primary pass uses the site's chatHref pattern.
   * Freebuff fallback pass uses left-side links when no chat-like path is found.
   */
  function collectAnchors(hrefPattern, fallback) {
    const roots = sidebarRoots();
    const scopes = roots.length ? roots : [document.body];
    const useLeftSideFilter = fallback && roots.length === 0;
    const found = new Map();

    for (const scope of scopes) {
      let anchors;
      try {
        anchors = scope.querySelectorAll('a[href]');
      } catch {
        continue;
      }
      for (const a of anchors) {
        try {
          if (!isRendered(a)) continue;
          const raw = a.getAttribute('href') || '';
          if (!raw || raw.startsWith('#') || raw.startsWith('javascript:')) continue;
          let href;
          try {
            href = new URL(raw, location.origin);
          } catch {
            continue;
          }
          if (href.origin !== location.origin) continue;
          const path = href.pathname;
          if (!path || path === '/') continue;
          if (!hrefPattern.test(path)) continue;
          if (NAV_DENY.test(path)) continue;
          if (PROJECT_PATH.test(path)) continue;
          if (a.hasAttribute('download')) continue;
          if (fallback) {
            try {
              if (a.closest('[data-testid*="project-item" i], [data-testid*="project-sidebar" i], [data-testid*="project-link" i]')) continue;
              if (useLeftSideFilter) {
                if (a.closest('main, article, header, footer, [role="main"]')) continue;
                const rect = a.getBoundingClientRect();
                if (rect.left > Math.min(430, window.innerWidth * 0.45)) continue;
              }
            } catch { /* ignore */ }
          }
          const title = anchorTitle(a);
          if (!title) continue;
          const key = normPath(path);
          if (found.has(key)) continue;
          found.set(key, {
            anchor: a,
            title,
            url: href.href,
            path: key,
            active: isActiveAnchor(a, path)
          });
        } catch { /* skip one broken anchor and keep going */ }
      }
    }
    return [...found.values()];
  }

  function findChatAnchors() {
    let primary = [];
    try {
      primary = collectAnchors(cfg.chatHref, false);
    } catch { /* ignore */ }
    if (primary.length) return primary;
    if (cfg.fallbackHref) {
      try {
        return collectAnchors(cfg.fallbackHref, true);
      } catch { /* ignore */ }
    }
    return [];
  }

  function normalizeStatus(value) {
    const t = cleanText(value).toLowerCase();
    if (!t) return null;
    if (/fail|error|crash/.test(t)) return 'failed';
    if (/work|run|stream|think|generat|loading|busy|in progress|starting|queued/.test(t)) return 'working';
    if (/idle/.test(t)) return 'idle';
    if (/wait|pause|needs|your turn|await/.test(t)) return 'waiting';
    if (/done|complete|finish|ready|success|sent/.test(t)) return 'done';
    return null;
  }

  function rowFor(a) {
    try {
      return a.closest('li, [role="listitem"], [data-testid*="history-item" i], [data-testid*="chat-item" i]') || a.parentElement || a;
    } catch {
      return a;
    }
  }

  function rowStatus(row, a, active) {
    let explicit = null;
    const targets = [a, row, row && row.parentElement].filter(Boolean);
    for (const el of targets) {
      for (const attr of ['data-status', 'data-chat-status', 'data-state']) {
        try {
          const n = normalizeStatus(el.getAttribute(attr));
          if (n) {
            explicit = n;
            break;
          }
        } catch { /* ignore */ }
      }
      if (explicit) break;
    }
    if (!explicit) {
      try {
        const badges = row.querySelectorAll('[data-status], [class*="status" i], [class*="badge" i]');
        for (const el of badges) {
          if (!isRendered(el)) continue;
          const n = normalizeStatus(el.textContent || '');
          if (n) {
            explicit = n;
            break;
          }
        }
      } catch { /* ignore */ }
    }
    if (!explicit) {
      try {
        const hint = row.querySelector('.animate-spin, [class*="spinner" i], [class*="loading" i], [aria-label*="working" i], [aria-label*="loading" i], [aria-label*="running" i]');
        if (hint) explicit = 'working';
      } catch { /* ignore */ }
    }
    if (explicit) return explicit;
    if (active) return stopButtonVisible() ? 'working' : 'waiting';
    return 'done';
  }

  function cleanProjectName(value) {
    let s = cleanText(value || '');
    s = s.replace(/[:→>]+$/u, '').trim();
    if (s.length < 2 || s.length > 48) return '';
    if (GENERIC_HEADING.test(s)) return '';
    if (TITLE_DENY.test(s)) return '';
    if (/^\d+$/.test(s)) return '';
    return s;
  }

  function projectAttr(el) {
    if (!el) return '';
    try {
      return cleanProjectName(el.getAttribute('data-project-name') || el.getAttribute('data-project') || '');
    } catch {
      return '';
    }
  }

  function isProjectHeading(el) {
    if (!el || !el.tagName) return false;
    try {
      if (/^H[1-6]$/i.test(el.tagName)) return true;
      if (el.getAttribute('role') === 'heading') return true;
      if (el.hasAttribute('data-project-name')) return true;
      const tid = (el.getAttribute('data-testid') || '').toLowerCase();
      return /project-(name|header|title)/.test(tid);
    } catch {
      return false;
    }
  }

  /** Tries to find a project group heading around a sidebar link. Filters out words like Today and Chats. */
  function findProjectName(anchor) {
    try {
      const explicit = anchor.closest('[data-project-name], [data-project]');
      if (explicit) {
        const v = projectAttr(explicit);
        if (v) return v;
      }
    } catch { /* ignore */ }

    let node = anchor.parentElement;
    let depth = 0;
    while (node && node !== document.body && depth < 7) {
      try {
        for (const child of node.children) {
          if (child === anchor || child.contains(anchor)) continue;
          if (!isProjectHeading(child)) continue;
          const text = child.hasAttribute('data-project-name')
            ? projectAttr(child)
            : cleanProjectName(child.innerText || child.textContent || '');
          if (text) return text;
        }
        const prev = node.previousElementSibling;
        if (prev) {
          if (isProjectHeading(prev)) {
            const text = prev.hasAttribute('data-project-name')
              ? projectAttr(prev)
              : cleanProjectName(prev.innerText || prev.textContent || '');
            if (text) return text;
          } else {
            const attr = projectAttr(prev);
            if (attr) return attr;
          }
        }
      } catch { /* ignore this level */ }
      node = node.parentElement;
      depth++;
    }
    return '';
  }

  function scrapeOffice() {
    const items = findChatAnchors();
    const groups = new Map();

    for (const item of items) {
      try {
        const projectName = findProjectName(item.anchor) || cfg.defaultProject || cfg.label;
        const row = rowFor(item.anchor);
        const status = rowStatus(row, item.anchor, item.active);
        let lastMessage = '';
        if (item.active) {
          lastMessage = readLastMessage();
        } else {
          try {
            const attr = row.getAttribute('data-last-message') || item.anchor.getAttribute('data-last-message') || '';
            if (attr) lastMessage = cleanText(attr).slice(0, 220);
          } catch { /* ignore */ }
        }
        if (!groups.has(projectName)) groups.set(projectName, []);
        const arr = groups.get(projectName);
        const cleanUrl = normUrl(item.url);
        if (arr.length >= MAX_CHATS_PER_PROJECT) continue;
        if (arr.some((c) => c.url === cleanUrl)) continue;
        arr.push({
          title: item.title,
          status,
          lastMessage,
          url: cleanUrl,
          active: Boolean(item.active)
        });
      } catch { /* skip one bad row */ }
    }

    // If the sidebar link for the open chat was not found (collapsed sidebar, new layout),
    // add the open chat from the page title so it still appears at a desk.
    const hasActive = [...groups.values()].some((arr) => arr.some((c) => c.active));
    const docTitle = cleanDocTitle();
    if (!hasActive && docTitle) {
      const projectName = cfg.defaultProject || cfg.label;
      if (!groups.has(projectName)) groups.set(projectName, []);
      const arr = groups.get(projectName);
      const already = [...groups.values()].some((list) => list.some((c) => normTitle(c.title) === normTitle(docTitle)));
      if (!already && arr.length < MAX_CHATS_PER_PROJECT) {
        arr.push({
          title: docTitle,
          status: stopButtonVisible() ? 'working' : 'waiting',
          lastMessage: readLastMessage(),
          url: normUrl(location.href),
          active: true
        });
      }
    }

    const projects = [];
    for (const [name, chats] of groups) {
      if (chats.length) projects.push({ name, chats });
    }
    return { projects, itemCount: items.length };
  }

  function currentActiveChat() {
    try {
      const items = findChatAnchors();
      const active = items.find((item) => item.active);
      if (active) return { title: active.title, url: normUrl(active.url) };
    } catch { /* ignore */ }
    const docTitle = cleanDocTitle();
    if (docTitle) return { title: docTitle, url: normUrl(location.href) };
    return null;
  }

  // ===================== Talking to the bridge =====================
  function httpRequest(method, path, body) {
    const url = `${BRIDGE}${path}`;
    const payload = body === undefined ? undefined : JSON.stringify(body);

    if (typeof GM_xmlhttpRequest === 'function') {
      return new Promise((resolve, reject) => {
        try {
          const options = {
            method,
            url,
            timeout: 3500,
            headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
            data: payload,
            onload: (res) => {
              try {
                const data = res.responseText ? JSON.parse(res.responseText) : {};
                if (res.status >= 200 && res.status < 300) resolve(data);
                else reject(new Error(data.error || `Bridge answered ${res.status}`));
              } catch (err) {
                reject(err);
              }
            },
            onerror: () => reject(new Error('Bridge is not running.')),
            ontimeout: () => reject(new Error('Bridge timed out.'))
          };
          GM_xmlhttpRequest(options);
        } catch (err) {
          reject(err);
        }
      });
    }

    return fetch(url, {
      method,
      cache: 'no-store',
      headers: body === undefined ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: payload
    }).then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Bridge answered ${res.status}`);
      return data;
    });
  }

  let reporting = false;
  let reportedOnce = false;
  let reportFailures = 0;

  async function reportNow() {
    if (reporting) return;
    reporting = true;
    try {
      const data = scrapeOffice();
      // Do not send an empty report: a half-loaded page should not wipe the real office.
      if (!data.projects.length) return;
      await httpRequest('POST', '/ingest', {
        site: cfg.key,
        siteLabel: cfg.label,
        pageUrl: normUrl(location.href),
        projects: data.projects
      });
      reportFailures = 0;
      if (!reportedOnce) {
        reportedOnce = true;
        console.info(`[Buffy Office] Reporting ${cfg.label} chats to the local office bridge.`);
      }
    } catch (err) {
      reportFailures++;
      // Quiet unless the bridge has been missing for a while. Never throw into the page.
      if (reportFailures === 1 || reportFailures % 20 === 0) {
        console.info('[Buffy Office] Bridge not reachable yet. Start it with "npm start".');
      }
    } finally {
      reporting = false;
    }
  }

  // ===================== Pending note badge =====================
  let badgeHost = null;
  let badgeWrap = null;
  let badgeTitle = null;
  let badgeText = null;
  let badgeHint = null;
  let badgeKicker = null;

  function ensureBadge() {
    if (badgeHost) return;
    try {
      badgeHost = document.createElement('div');
      badgeHost.id = 'buffy-office-note-host';
      badgeHost.style.cssText = 'all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; pointer-events: none;';
      const root = badgeHost.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `
        :host { all: initial; }
        .note { display: none; box-sizing: border-box; width: min(360px, calc(100vw - 32px)); padding: 10px 12px 11px;
          font-family: "Trebuchet MS", Verdana, system-ui, sans-serif; color: #fff; background: #1f2340;
          border: 3px solid #ffd447; border-radius: 14px; box-shadow: 0 6px 0 rgba(31,35,64,.88), 0 14px 34px rgba(0,0,0,.35);
          pointer-events: none; }
        .note.on { display: block; }
        .kicker { font-size: 10px; font-weight: 900; letter-spacing: 1px; color: #ffd447; margin-bottom: 2px; }
        .title { font-size: 11px; font-weight: 800; color: #c9d4ff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .text { font-size: 14px; font-weight: 700; line-height: 1.3; margin: 4px 0 5px; overflow-wrap: anywhere; }
        .hint { font-size: 10px; font-weight: 700; line-height: 1.35; color: #bfc8e6; }
      `;
      badgeWrap = document.createElement('div');
      badgeWrap.className = 'note';
      badgeKicker = document.createElement('div');
      badgeKicker.className = 'kicker';
      badgeTitle = document.createElement('div');
      badgeTitle.className = 'title';
      badgeText = document.createElement('div');
      badgeText.className = 'text';
      badgeHint = document.createElement('div');
      badgeHint.className = 'hint';
      badgeWrap.append(badgeKicker, badgeTitle, badgeText, badgeHint);
      root.append(style, badgeWrap);
      (document.body || document.documentElement).appendChild(badgeHost);
    } catch {
      badgeHost = null;
    }
  }

  function activeChatMatches(entry) {
    const active = currentActiveChat();
    const currentUrl = normUrl(location.href);
    if (entry.chatUrl) {
      const entryUrl = normUrl(entry.chatUrl);
      if (entryUrl && (entryUrl === currentUrl || (active && entryUrl === active.url))) return { match: true, active };
      return { match: false, active };
    }
    // No URL was known: title matching is the only option.
    if (active && normTitle(entry.chatTitle) && normTitle(entry.chatTitle) === normTitle(active.title)) return { match: true, active };
    return { match: false, active };
  }

  function updateNoteBadge(entries) {
    ensureBadge();
    if (!badgeWrap) return;
    const fresh = entries.filter((entry) => entry && entry.status === 'pending' && (!entry.createdAt || Date.now() - entry.createdAt <= NOTE_MAX_AGE_MS));
    if (!fresh.length) {
      badgeWrap.classList.remove('on');
      return;
    }
    let chosen = fresh[0];
    let chosenMatch = null;
    for (const entry of fresh) {
      const m = activeChatMatches(entry);
      if (m.match) {
        chosen = entry;
        chosenMatch = m;
        break;
      }
    }
    if (!chosenMatch) chosenMatch = activeChatMatches(chosen);
    ensureBadge();
    badgeKicker.textContent = fresh.length > 1 ? `OFFICE NOTE WAITING · 1 OF ${fresh.length}` : 'OFFICE NOTE WAITING';
    badgeTitle.textContent = `For: ${chosen.chatTitle || 'a worker'}`;
    badgeText.textContent = `“${chosen.text}”`;
    let hint;
    if (chosenMatch.match) {
      if (chosen.lastError) hint = chosen.lastError;
      else hint = 'This chat is open. The script is trying to deliver the note.';
    } else {
      hint = `Open “${chosen.chatTitle || 'this chat'}” on ${cfg.label} to deliver it. It is delivered only into an empty message box.`;
    }
    badgeHint.textContent = hint;
    badgeWrap.classList.add('on');
  }

  // ===================== Delivering a note =====================
  function composerCandidates(selectors) {
    const all = [];
    for (const sel of selectors) {
      let nodes;
      try {
        nodes = [...document.querySelectorAll(sel)];
      } catch {
        continue;
      }
      for (const el of nodes) {
        try {
          if (all.includes(el) || !isRendered(el)) continue;
          if (el.disabled || el.readOnly) continue;
          if (el.getAttribute('aria-disabled') === 'true') continue;
          const tag = el.tagName;
          const editable = tag === 'TEXTAREA' || tag === 'INPUT' || el.isContentEditable;
          if (!editable) continue;
          all.push(el);
        } catch { /* ignore */ }
      }
    }
    return all;
  }

  function findComposer() {
    let candidates = composerCandidates(cfg.composerSelectors).filter((el) => !isInSidebar(el));
    if (!candidates.length) candidates = composerCandidates(cfg.composerSelectors);
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
    return candidates[0];
  }

  function composerText(el) {
    try {
      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return String(el.value || '');
      return String(el.innerText || el.textContent || '');
    } catch {
      return '';
    }
  }

  function setNativeValue(el, value) {
    try {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, value);
      else el.value = value;
    } catch {
      el.value = value;
    }
  }

  async function typeIntoComposer(el, text) {
    try {
      el.focus({ preventScroll: true });
    } catch {
      try { el.focus(); } catch { /* ignore */ }
    }

    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      setNativeValue(el, text);
      try {
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      } catch {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(60);
      return;
    }

    // contenteditable (ProseMirror, Lexical, Slate and friends)
    let inserted = false;
    try {
      inserted = document.execCommand('insertText', false, text);
    } catch { /* ignore */ }
    await sleep(70);
    if (!inserted || !composerText(el).trim()) {
      try {
        el.textContent = text;
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      } catch { /* ignore */ }
      await sleep(70);
    }
    // Last resort: fire a beforeinput/input pair in case the editor needs it.
    if (!composerText(el).trim()) {
      try {
        el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
        el.textContent = text;
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      } catch { /* ignore */ }
    }
  }

  function findSendButton(composer) {
    const candidates = [];
    for (const sel of cfg.sendSelectors) {
      let nodes;
      try {
        nodes = [...document.querySelectorAll(sel)];
      } catch {
        continue;
      }
      for (const el of nodes) {
        try {
          if (!isRendered(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
          if (isInSidebar(el)) continue;
          if (!candidates.includes(el)) candidates.push(el);
        } catch { /* ignore */ }
      }
    }
    if (!candidates.length) return null;
    const cr = composer.getBoundingClientRect();
    const cx = cr.left + cr.width / 2;
    const cy = cr.top + cr.height / 2;
    candidates.sort((a, b) => {
      const ar = a.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      const da = Math.abs(ar.left + ar.width / 2 - cx) + Math.abs(ar.top + ar.height / 2 - cy);
      const db = Math.abs(br.left + br.width / 2 - cx) + Math.abs(br.top + br.height / 2 - cy);
      return da - db;
    });
    return candidates[0];
  }

  function pressEnter(el) {
    try {
      const init = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
      el.dispatchEvent(new KeyboardEvent('keydown', init));
      el.dispatchEvent(new KeyboardEvent('keypress', init));
      el.dispatchEvent(new KeyboardEvent('keyup', init));
    } catch { /* ignore */ }
  }

  async function deliverToComposer(text) {
    const clean = cleanText(text);
    if (!clean) return { ok: false, error: 'The note is empty.' };
    const composer = findComposer();
    if (!composer) return { ok: false, error: 'Message box not found on this page. The note is still waiting.' };

    const existing = cleanText(composerText(composer));
    if (existing) {
      return { ok: false, error: 'The message box already has a draft. Clear it or send it, then the office note will arrive.' };
    }

    try {
      await typeIntoComposer(composer, clean);
      await sleep(320);
      const typed = cleanText(composerText(composer));
      if (!typed) return { ok: false, error: 'This page did not accept the note text. The note is still waiting.' };

      const button = findSendButton(composer);
      if (button) {
        try { button.click(); } catch { pressEnter(composer); }
      } else {
        pressEnter(composer);
      }
      await sleep(450);

      // If the text is still sitting in the composer, try Enter once, then admit defeat.
      let left = cleanText(composerText(composer));
      if (left && left.includes(clean.slice(0, Math.min(14, clean.length)))) {
        pressEnter(composer);
        await sleep(450);
        left = cleanText(composerText(composer));
        if (left && left.includes(clean.slice(0, Math.min(14, clean.length)))) {
          return { ok: false, error: 'The page did not send the note. Press Send yourself, or fix sendSelectors in the userscript.' };
        }
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `Could not use the message box: ${(err && err.message) || err}` };
    }
  }

  let checkingOutbox = false;
  let outboxFailures = 0;
  const attemptedAt = new Map();

  async function checkOutbox() {
    if (checkingOutbox) return;
    checkingOutbox = true;
    try {
      const data = await httpRequest('GET', `/notes?site=${encodeURIComponent(cfg.key)}`);
      let entries = Array.isArray(data.notes) ? data.notes.filter((e) => e && e.site === cfg.key) : [];
      let sentAny = false;

      for (const entry of entries) {
        if (entry.status !== 'pending') continue;
        if (entry.createdAt && Date.now() - entry.createdAt > NOTE_MAX_AGE_MS) continue;
        let m;
        try { m = activeChatMatches(entry); } catch { m = { match: false }; }
        if (!m.match) continue;

        const lastTry = attemptedAt.get(entry.id) || 0;
        const wait = entry.attempts > 0 ? RETRY_FAILED_NOTE_MS : 0;
        if (Date.now() - lastTry < wait) continue;
        attemptedAt.set(entry.id, Date.now());

        let result;
        try {
          result = await deliverToComposer(entry.text);
        } catch (err) {
          result = { ok: false, error: (err && err.message) || 'Could not deliver the note.' };
        }
        try {
          await httpRequest('POST', '/note-result', {
            id: entry.id,
            status: result.ok ? 'sent' : 'failed',
            error: result.ok ? '' : (result.error || 'Not delivered yet.')
          });
          if (!result.ok) {
            // Keep the local copy current so the badge can explain the draft right away.
            entry.lastError = result.error || 'Not delivered yet.';
            entry.attempts = (entry.attempts || 0) + 1;
          }
        } catch { /* bridge may have stopped; try again next cycle */ }
        if (result.ok) {
          sentAny = true;
          console.info('[Buffy Office] Delivered a note to the open chat.');
        }
        // Only try one note per page per cycle. This keeps the site calm.
        break;
      }

      if (sentAny) {
        await sleep(500);
        try {
          const again = await httpRequest('GET', `/notes?site=${encodeURIComponent(cfg.key)}`);
          entries = Array.isArray(again.notes) ? again.notes.filter((e) => e && e.site === cfg.key) : [];
        } catch { /* keep the previous list */ }
        setTimeout(safeReport, 500);
      }
      updateNoteBadge(entries);
      outboxFailures = 0;
    } catch (err) {
      outboxFailures++;
      if (outboxFailures === 1 || outboxFailures % 20 === 0) {
        console.info('[Buffy Office] Waiting for the local bridge to read notes.');
      }
    } finally {
      checkingOutbox = false;
    }
  }

  function safeReport() {
    try {
      reportNow();
    } catch { /* never break the page */ }
  }

  function safeCheckOutbox() {
    try {
      checkOutbox();
    } catch { /* never break the page */ }
  }

  // ===================== Start =====================
  let lastHref = location.href;

  try {
    ensureBadge();
    setTimeout(safeReport, 1000);
    setTimeout(safeCheckOutbox, 1500);
    setInterval(() => {
      try {
        if (location.href !== lastHref) {
          lastHref = location.href;
          setTimeout(safeReport, 900);
          setTimeout(safeCheckOutbox, 1200);
        } else {
          safeReport();
        }
      } catch { /* never break the page */ }
    }, REPORT_EVERY_MS);
    setInterval(safeCheckOutbox, OUTBOX_EVERY_MS);
    window.addEventListener('focus', () => {
      setTimeout(safeReport, 800);
      setTimeout(safeCheckOutbox, 1000);
    });
    console.info(`[Buffy Office] Userscript ready on ${cfg.label} (${cfg.key}).`);
  } catch (err) {
    console.info('[Buffy Office] Userscript could not start on this page:', err);
  }

  // Handy for debugging from the Tampermonkey console or the browser console.
  globalThis.__buffyOfficeBridge = {
    reportNow: safeReport,
    checkOutbox: safeCheckOutbox,
    scrape: () => {
      try { return scrapeOffice(); } catch (err) { return { error: String(err) }; }
    },
    config: cfg
  };
})();
