// One command that starts everything: the game server (port 3000) and the bridge (port 7777).
// Start with: npm start
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const children = [];
let stopping = false;

function start(script, label) {
  const child = spawn(process.execPath, [path.join(ROOT, script)], {
    cwd: ROOT,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const pipe = (stream, out) => {
    let buffer = '';
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (line.trim()) out.write(`[${label}] ${line}\n`);
      }
    });
    stream.on('end', () => {
      if (buffer.trim()) out.write(`[${label}] ${buffer}\n`);
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code, signal) => {
    if (stopping) return;
    stopping = true;
    console.error(`\n[${label}] stopped (${signal || code}). Closing the other part too.`);
    for (const other of children) {
      if (other !== child && other.exitCode === null && other.signalCode === null) {
        try { other.kill(); } catch { /* already gone */ }
      }
    }
    process.exitCode = code && code !== 0 ? code : 1;
  });
  child.on('error', (err) => {
    console.error(`[${label}] could not start:`, err && err.message ? err.message : err);
  });
  children.push(child);
  return child;
}

function stopAll() {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      try { child.kill(); } catch { /* already gone */ }
    }
  }
  setTimeout(() => process.exit(0), 300).unref();
}

process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);

start('server.mjs', 'game');
start('bridge.mjs', 'bridge');

console.log('');
console.log('  Starting the game server (http://localhost:3000) and the bridge (http://localhost:7777).');
console.log('  Press Ctrl+C to stop both.');
console.log('');
