// Collect real GitHub activity for Thomas's repos into live/activity.json.
// Uses the public GitHub API. With GITHUB_TOKEN set (the Actions workflow token) the
// rate limit is higher. Private, missing or renamed repos are skipped quietly.
//
//   node scripts/collect-activity.mjs [output-path]
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const OWNER = 'Thomas-Paulson';
const REPOS = [
  'Massive-Betaflight-FPV-Sim',
  'whoopsim',
  'watch-inbox',
  'betaflight-esp',
  'RangeLab',
  'Liftoff-Micro-Drones-Lyrics-Mod',
  'RM-Pocket-Lua-Finder',
  'ai-slaves-3d-world'
];
const MAX_COMMITS = 5;
const MAX_OPEN_ITEMS = 8;
const API = 'https://api.github.com';
const OUT = process.argv[2] || path.join('live', 'activity.json');
const TOKEN = process.env.GITHUB_TOKEN || '';

const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'ai-slaves-office-activity',
  'X-GitHub-Api-Version': '2022-11-28'
};
if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;

async function getJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    return { ok: true, status: res.status, data: await res.json() };
  } catch (err) {
    return { ok: false, status: 0, data: null, error: err && err.message ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

function iso(value) {
  const text = String(value || '');
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
}

function firstLine(message) {
  return String(message || '').split(/\r?\n/)[0].trim();
}

const entries = [];
const skipped = [];

for (const repo of REPOS) {
  const commitsUrl = `${API}/repos/${OWNER}/${encodeURIComponent(repo)}/commits?per_page=${MAX_COMMITS}`;
  const commits = await getJson(commitsUrl);
  if (!commits.ok) {
    if (commits.status !== 404 && commits.status !== 403 && commits.status !== 451) {
      skipped.push({ repo, status: commits.status, error: commits.error || '' });
    } else {
      skipped.push({ repo, status: commits.status });
    }
    // Skip this repo completely (private, missing or blocked).
    continue;
  }
  if (Array.isArray(commits.data)) {
    for (const item of commits.data) {
      const message = item && item.commit && item.commit.message ? item.commit.message : '';
      const title = firstLine(message);
      const timestamp = iso((item.commit && item.commit.committer && item.commit.committer.date) || (item.commit && item.commit.author && item.commit.author.date));
      if (!title || !timestamp) continue;
      entries.push({
        repo,
        kind: 'commit',
        title,
        author: String((item.author && item.author.login) || (item.commit && item.commit.author && item.commit.author.name) || 'unknown'),
        timestamp,
        sha: String(item.sha || ''),
        url: String(item.html_url || '')
      });
    }
  }

  const issuesUrl = `${API}/repos/${OWNER}/${encodeURIComponent(repo)}/issues?state=open&sort=updated&direction=desc&per_page=30`;
  const issues = await getJson(issuesUrl);
  if (Array.isArray(issues.data)) {
    let taken = 0;
    for (const item of issues.data) {
      if (taken >= MAX_OPEN_ITEMS) break;
      const title = String(item && item.title ? item.title : '').trim();
      const timestamp = iso((item && (item.updated_at || item.created_at)) || '');
      if (!title || !timestamp) continue;
      const isPr = Boolean(item.pull_request);
      entries.push({
        repo,
        kind: isPr ? 'pr' : 'issue',
        title,
        author: String((item.user && item.user.login) || 'unknown'),
        timestamp,
        number: Number(item.number) || 0,
        url: String(item.html_url || '')
      });
      taken++;
    }
  }
}

entries.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
const collectedAt = new Date().toISOString();
const payload = {
  updatedAt: collectedAt,
  collectedAt,
  source: 'github',
  note: 'Real GitHub activity from the public GitHub API, collected by the github-activity workflow every 15 minutes.',
  repos: [...new Set(entries.map((e) => e.repo))],
  skipped,
  entries
};

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
console.log(`Collected ${entries.length} real GitHub activity entries from ${payload.repos.length} repo(s) at ${collectedAt} -> ${OUT}`);
for (const e of entries.slice(0, 8)) {
  console.log(`  ${e.kind.padEnd(6)} ${e.repo}  ${e.sha ? e.sha.slice(0, 10) : `#${e.number}`}  ${e.author}  ${e.title}`);
}
