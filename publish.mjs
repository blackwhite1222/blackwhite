// 记忆星象馆 · 发布上线（用 GitHub API 把本地改动推到 main）
// 双击 发布网站.bat 运行；不需要装 git。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.dirname(fileURLToPath(import.meta.url));
const OWNER = 'blackwhite1222';
const REPO = 'blackwhite';
const BRANCH = 'main';
const API = 'https://api.github.com';
const TOKEN_FILE = path.join(os.homedir(), '.config', 'github_token.txt');
const SITE_URL = 'https://blackwhite1222.github.io/blackwhite/';

function log(s) { console.log(s); }
function normProxy(p) {
  if (!p) return null;
  p = p.trim();
  if (!/^[a-z]+:\/\//i.test(p)) p = 'http://' + p;
  return p.replace(/\/$/, '');
}

function regProxies() {
  try {
    const out = spawnSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], { encoding: 'utf8', windowsHide: true }).stdout || '';
    const out2 = spawnSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], { encoding: 'utf8', windowsHide: true });
    void out;
    const txt = (out2.stdout || '') + '';
    const en = /ProxyEnable\s+REG_DWORD\s+0x(\d+)/.exec(txt);
    const sv = /ProxyServer\s+REG_SZ\s+([^\r\n]+)/.exec(txt);
    const res = [];
    if (sv) {
      for (const part of sv[1].split(';')) {
        const m = /^(https?|socks)=\s*(.+)$/i.exec(part.trim());
        if (m) { if (/^https?$/i.test(m[1])) res.push(normProxy(m[2])); } else if (part.trim()) res.push(normProxy(part.trim()));
      }
    }
    void en;
    return res.filter(Boolean);
  } catch { return []; }
}

function portOpen(port, host = '127.0.0.1', timeout = 350) {
  return new Promise((resolve) => {
    const s = net.connect({ port, host });
    let done = false;
    const fin = (ok) => { if (done) return; done = true; try { s.destroy(); } catch {} resolve(ok); };
    s.setTimeout(timeout, () => fin(false));
    s.on('connect', () => fin(true));
    s.on('error', () => fin(false));
  });
}

async function collectProxies() {
  const list = [];
  const push = (p) => { p = normProxy(p); if (p && !list.includes(p)) list.push(p); };
  for (const k of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy']) push(process.env[k]);
  for (const p of regProxies()) push(p);
  for (const port of [7890, 7897, 7891, 10808, 10809, 1080, 8080, 8889, 20171, 33210]) {
    if (await portOpen(port)) push('http://127.0.0.1:' + port);
  }
  return list;
}

async function connectivityOk() {
  try {
    const r = await fetch(API + '/rate_limit', { signal: AbortSignal.timeout(8000) });
    return r.status > 0;
  } catch { return false; }
}

// 第一层：先试直连；不通再找本机代理，带着环境代理重启自己（Node 26 的 NODE_USE_ENV_PROXY）。
if (process.env.GH_PUBLISH_CHILD) {
  if (!(await connectivityOk())) process.exit(1);
}
if (!process.env.GH_PUBLISH_CHILD) {
  if (await connectivityOk()) {
    // 直连就行，直接往下走
  } else {
    const proxies = await collectProxies();
    let ok = false;
    for (const proxy of proxies) {
      log('直连不通，试试代理 ' + proxy + ' …');
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], {
        stdio: 'inherit',
        env: { ...process.env, GH_PUBLISH_CHILD: '1', NODE_USE_ENV_PROXY: '1', HTTPS_PROXY: proxy, HTTP_PROXY: proxy, ALL_PROXY: proxy, NO_PROXY: '' },
      });
      if (r.status === 0) { ok = true; break; }
      if (r.status === 2) { process.exit(2); } // 已经连上、只是发布出错，不再换代理重试
    }
    if (!ok) {
      log('连不上 GitHub，也没找到能用的代理。');
      log('把代理开着再试一次，或者跟霁说一声。');
      process.exit(3);
    }
    process.exit(0);
  }
}

function fail(msg) { log(msg); process.exit(2); }

const token = (() => {
  try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); }
  catch { fail('没找到 GitHub 登录令牌（' + TOKEN_FILE + '）。告诉霁重新授权一次就好。'); }
  return '';
})();
if (!token) fail('登录令牌是空的，告诉霁重新授权一次。');

async function api(method, p, body) {
  const res = await fetch(API + p, {
    method,
    headers: {
      'Authorization': 'Bearer ' + token,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'blackwhite-publish',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(180000),
  });
  if (!res.ok) {
    const t = await res.text();
    fail('GitHub API ' + method + ' ' + p + ' 失败：' + res.status + ' ' + t.slice(0, 300));
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function walk(dir, base = dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (dir === base && (name === '.git' || name === 'node_modules' || name === 'Thumbs.db' || name === '.DS_Store')) continue;
    if (name === 'Thumbs.db' || name === '.DS_Store' || name.endsWith('.bak-local')) continue;
    const full = path.join(dir, name);
    const st = fs.lstatSync(full);
    if (st.isDirectory()) walk(full, base, out);
    else if (st.isFile()) out.push({ full, rel: path.relative(base, full).split(path.sep).join('/'), size: st.size });
  }
  return out;
}

function blobSha(buf) {
  return crypto.createHash('sha1').update('blob ' + buf.length + '\0').update(buf).digest('hex');
}

log('正在比较本地文件和 GitHub 上的版本…');
const ref = await api('GET', `/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}`);
const headSha = ref.object.sha;
const headCommit = await api('GET', `/repos/${OWNER}/${REPO}/git/commits/${headSha}`);
const baseTreeSha = headCommit.tree.sha;
const remoteTree = await api('GET', `/repos/${OWNER}/${REPO}/git/trees/${baseTreeSha}?recursive=1`);
const remote = new Map();
for (const e of remoteTree.tree || []) if (e.type === 'blob') remote.set(e.path, e.sha);

const files = walk(root);
const local = new Map();
for (const f of files) {
  const buf = fs.readFileSync(f.full);
  local.set(f.rel, { sha: blobSha(buf), size: f.size, full: f.full });
}
const changed = [];
for (const [rel, info] of local) {
  if (remote.get(rel) !== info.sha) changed.push({ rel, ...info, kind: remote.has(rel) ? '改' : '加' });
}
const deleted = [];
for (const rel of remote.keys()) if (!local.has(rel)) deleted.push(rel);

if (!changed.length && !deleted.length) {
  log('没有新的改动，网站已经是最新的。');
  log('线上地址：' + SITE_URL);
  process.exit(0);
}
log('这次要更新 ' + changed.length + ' 个文件' + (deleted.length ? '，删掉 ' + deleted.length + ' 个' : '') + '：');
for (const c of changed.slice(0, 30)) log('  ' + c.kind + ' ' + c.rel);
if (changed.length > 30) log('  ……还有 ' + (changed.length - 30) + ' 个');

const tree = [];
for (const c of changed) {
  const buf = fs.readFileSync(c.full);
  if (buf.length > 95 * 1024 * 1024) fail('文件太大（超过 95MB），GitHub 单文件放不下：' + c.rel);
  const blob = await api('POST', `/repos/${OWNER}/${REPO}/git/blobs`, { content: buf.toString('base64'), encoding: 'base64' });
  tree.push({ path: c.rel, mode: '100644', type: 'blob', sha: blob.sha });
  log('  已上传 ' + c.rel + '（' + (buf.length / 1048576).toFixed(1) + ' MB）');
}
for (const rel of deleted) tree.push({ path: rel, mode: '100644', type: 'blob', sha: null });

const newTree = await api('POST', `/repos/${OWNER}/${REPO}/git/trees`, { base_tree: baseTreeSha, tree });
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
const ident = { name: 'blackwhite1222', email: 'blackwhite1222@users.noreply.github.com', date: now.toISOString() };
const commit = await api('POST', `/repos/${OWNER}/${REPO}/git/commits`, {
  message: '更新网站 ' + stamp,
  tree: newTree.sha,
  parents: [headSha],
  author: ident,
  committer: ident,
});
await api('PATCH', `/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, { sha: commit.sha, force: false });

log('');
log('推上去了。GitHub Pages 大概一两分钟后更新好：');
log(SITE_URL);
log('（发布提交 ' + commit.sha.slice(0, 7) + '）');
process.exit(0);