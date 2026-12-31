#!/usr/bin/env node
// 记忆星象馆 · 本地保存服务
// 在黑色窗口里运行；浏览器页面（file:// 打开的那个）通过 ?localSave=端口 连上来后，
// 每次编辑会把 memories.js 和新增的图片/音频直接写回 blackwhite 文件夹。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const BASE_PORT = Number(process.env.BW_PORT || 4173);
const MAX_STATE = 8 * 1024 * 1024;
const MAX_ASSET = 256 * 1024 * 1024;

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (origin === 'null' || (typeof origin === 'string' && /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Local-Editor');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'X-Compressed-Path, X-Original-Bytes, X-Compressed-Bytes');
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => { total += chunk.length; if (total > limit) { reject(new Error('too large')); req.destroy(); return; } chunks.push(chunk); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function resolveAssetPath(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  const rel = raw.split('\\').join('/');
  const m = /^(assets\/notes|assets\/videos|audio)\/([^/]+)$/.exec(rel);
  if (!m) return null;
  const name = m[2];
  if (!name || name === '.' || name === '..' || /[\\:*?"<>|\u0000-\u001f]/.test(name)) return null;
  const dir = path.resolve(ROOT, m[1]);
  const abs = path.resolve(dir, name);
  if (path.dirname(abs) !== dir) return null;
  return { rel: m[1] + '/' + name, abs };
}

let ffmpegChecked = false;
let ffmpegFound = '';

function findFfmpeg() {
  const home = process.env.USERPROFILE || os.homedir();
  const candidates = [
    process.env.BW_FFMPEG,
    'ffmpeg',
    path.join(home, '.dsh', 'tools', 'ffmpeg', 'bin', 'ffmpeg.exe'),
    'C:/ffmpeg/bin/ffmpeg.exe',
    'C:/Program Files/ffmpeg/bin/ffmpeg.exe'
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      const result = spawnSync(candidate, ['-version'], { stdio: 'ignore', windowsHide: true });
      if (!result.error && result.status === 0) return candidate;
    } catch (error) {}
  }
  return '';
}

function getFfmpeg() {
  if (!ffmpegChecked) {
    ffmpegChecked = true;
    ffmpegFound = findFfmpeg();
  }
  return ffmpegFound;
}

async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  let url;
  try { url = new URL(req.url, 'http://127.0.0.1'); } catch (error) { sendJson(res, 400, { ok: false, error: 'bad url' }); return; }
  if (req.method === 'GET' && url.pathname === '/__save/ping') {
    sendJson(res, 200, { ok: true, app: 'blackwhite-local-save', root: ROOT });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/__save/file') {
    if (req.headers['x-local-editor'] !== '1') { sendJson(res, 403, { ok: false, error: 'missing editor header' }); return; }
    const rawRel = String(url.searchParams.get('path') || '').split('\\').join('/');
    const isSiteFile = ['index.html', 'style.css', 'site.js', 'favicon.svg', 'memories.js'].includes(rawRel);
    const isMediaFile = /^(assets|audio)\/.+/ .test(rawRel) && !rawRel.split('/').some((part) => part === '..' || part === '.' || part === '');
    if (!isSiteFile && !isMediaFile) { sendJson(res, 400, { ok: false, error: 'invalid file path' }); return; }
    const absFile = path.resolve(ROOT, rawRel);
    if (!(absFile === ROOT || absFile.startsWith(ROOT + path.sep)) || !fs.existsSync(absFile) || !fs.statSync(absFile).isFile()) { sendJson(res, 404, { ok: false, error: 'file not found' }); return; }
    const ext = path.extname(absFile).toLowerCase();
    const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.aac': 'audio/aac', '.opus': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska' };
    const stat = fs.statSync(absFile);
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': 'no-store' });
    fs.createReadStream(absFile).pipe(res);
    return;
  }
  if (req.method !== 'POST') { sendJson(res, 404, { ok: false, error: 'not found' }); return; }
  if (req.headers['x-local-editor'] !== '1') { sendJson(res, 403, { ok: false, error: 'missing editor header' }); return; }
  if (url.pathname === '/__save/state') {
    try {
      const raw = await readBody(req, MAX_STATE);
      const data = JSON.parse(raw.toString('utf8'));
      if (!data || typeof data !== 'object' || !Array.isArray(data.people)) throw new Error('state must contain people');
      const content = '// 记忆星象馆 · 内容文件（由页面里的本地保存直接写入）\nwindow.STAR_MEMORIES = ' + JSON.stringify(data, null, 2) + ';\n';
      const file = path.join(ROOT, 'memories.js');
      if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak-local');
      const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
      fs.writeFileSync(tmp, content, 'utf8');
      fs.renameSync(tmp, file);
      const entries = data.people.reduce((n, p) => n + (Array.isArray(p.entries) ? p.entries.length : 0), 0);
      console.log('[' + new Date().toLocaleTimeString() + '] 已写入 memories.js（' + data.people.length + ' 人 · ' + entries + ' 段 · ' + (Array.isArray(data.songs) ? data.songs.length : 0) + ' 首歌）');
      sendJson(res, 200, { ok: true, bytes: Buffer.byteLength(content) });
    } catch (error) {
      sendJson(res, 400, { ok: false, error: String((error && error.message) || error) });
    }
    return;
  }
  if (url.pathname === '/__save/video') {
    const ffmpeg = getFfmpeg();
    if (!ffmpeg) { sendJson(res, 503, { ok: false, error: '没找到 ffmpeg，这台电脑暂时不能自动压缩视频' }); return; }
    const rawName = url.searchParams.get('name') || '';
    const q = url.searchParams.get('quality');
    const maxSide = q === '360' ? 360 : (q === '480' ? 480 : 720);
    let base = rawName.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^[-_]+|[-_]+$/g, '').slice(0, 48);
    if (!base) base = 'video-' + Date.now().toString(36);
    const dir = path.join(ROOT, 'assets', 'videos');
    fs.mkdirSync(dir, { recursive: true });
    let outName = base + '.mp4';
    let n = 2;
    while (fs.existsSync(path.join(dir, outName))) { outName = base + '-' + n + '.mp4'; n += 1; }
    const rel = 'assets/videos/' + outName;
    const absOut = path.join(dir, outName);
    const tag = process.pid + '-' + Date.now();
    const tmpIn = path.join(os.tmpdir(), 'bw-video-in-' + tag);
    const tmpOut = path.join(dir, '.tmp-video-' + tag + '.mp4');
    try {
      const MAX_VIDEO = 4096 * 1024 * 1024;
      let total = 0;
      const out = fs.createWriteStream(tmpIn, { flags: 'wx' });
      try {
        for await (const chunk of req) {
          total += chunk.length;
          if (total > MAX_VIDEO) throw new Error('视频太大了，单个上限 4 GB');
          if (!out.write(chunk)) await new Promise((resolve, reject) => { out.once('drain', resolve); out.once('error', reject); });
        }
        await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
      } catch (error) {
        out.destroy();
        throw error;
      }
      console.log('[' + new Date().toLocaleTimeString() + '] 收到视频 ' + base + '（' + (total / 1048576).toFixed(1) + ' MB），正在压缩…');
      const args = [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-i', tmpIn,
        '-vf', "scale=w='if(gte(iw,ih),-2,min(" + maxSide + ",iw))':h='if(gte(iw,ih),min(" + maxSide + ",ih),-2)':flags=lanczos",
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-maxrate', maxSide >= 720 ? '2200k' : (maxSide >= 480 ? '1100k' : '600k'), '-bufsize', maxSide >= 720 ? '4400k' : (maxSide >= 480 ? '2200k' : '1200k'), '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k',
        '-movflags', '+faststart',
        tmpOut
      ];
      await new Promise((resolve, reject) => {
        const ff = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
        let errText = '';
        ff.stderr.on('data', (chunk) => { errText += chunk.toString(); if (errText.length > 3000) errText = errText.slice(-3000); });
        ff.on('error', reject);
        ff.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error('ffmpeg 压缩失败' + (errText.trim() ? '：' + errText.trim().split('\n').pop() : '')));
        });
      });
      fs.renameSync(tmpOut, absOut);
      const outStat = fs.statSync(absOut);
      console.log('[' + new Date().toLocaleTimeString() + '] 视频已压缩到 ' + maxSide + 'p 写入 ' + rel + '（' + (total / 1048576).toFixed(1) + ' MB → ' + (outStat.size / 1048576).toFixed(1) + ' MB）');
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Content-Length': outStat.size,
        'Cache-Control': 'no-store',
        'X-Compressed-Path': rel,
        'X-Original-Bytes': String(total),
        'X-Compressed-Bytes': String(outStat.size)
      });
      fs.createReadStream(absOut).pipe(res);
    } catch (error) {
      try { fs.rmSync(tmpOut, { force: true }); } catch (ignored) {}
      try { fs.rmSync(absOut, { force: true }); } catch (ignored) {}
      console.log('[' + new Date().toLocaleTimeString() + '] 视频压缩失败：' + String((error && error.message) || error));
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: String((error && error.message) || error) });
    } finally {
      try { fs.rmSync(tmpIn, { force: true }); } catch (ignored) {}
    }
    return;
  }
  if (url.pathname === '/__save/asset') {
    const target = resolveAssetPath(url.searchParams.get('path') || '');
    if (!target) { sendJson(res, 400, { ok: false, error: 'invalid asset path' }); return; }
    fs.mkdirSync(path.dirname(target.abs), { recursive: true });
    const tmp = target.abs + '.tmp-' + process.pid + '-' + Date.now();
    let total = 0;
    try {
      const out = fs.createWriteStream(tmp, { flags: 'wx' });
      try {
        for await (const chunk of req) {
          total += chunk.length;
          if (total > MAX_ASSET) throw new Error('asset too large');
          if (!out.write(chunk)) await new Promise((resolve, reject) => { out.once('drain', resolve); out.once('error', reject); });
        }
        await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
      } catch (error) {
        out.destroy();
        throw error;
      }
      fs.renameSync(tmp, target.abs);
      console.log('[' + new Date().toLocaleTimeString() + '] 已写入 ' + target.rel + '（' + (total / 1048576).toFixed(2) + ' MB）');
      sendJson(res, 200, { ok: true, path: target.rel, bytes: total });
    } catch (error) {
      try { fs.rmSync(tmp, { force: true }); } catch (ignored) {}
      sendJson(res, 500, { ok: false, error: String((error && error.message) || error) });
    }
    return;
  }
  sendJson(res, 404, { ok: false, error: 'not found' });
}

function listen(port) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => { void handler(req, res); });
    server.once('error', reject);
    server.listen(port, HOST, () => resolve(server));
  });
}

let server = null;
let port = 0;
for (let p = BASE_PORT; p < BASE_PORT + 20; p += 1) {
  try { server = await listen(p); port = p; break; } catch (error) { if (error.code !== 'EADDRINUSE') throw error; }
}
if (!server) { console.error('本地保存端口 ' + BASE_PORT + '-' + (BASE_PORT + 19) + ' 都被占用了'); process.exit(1); }
const url = pathToFileURL(path.join(ROOT, 'index.html')).href + '?localSave=' + port;
console.log('记忆星象馆 · 本地保存已启动');
console.log('  保存位置：' + ROOT);
console.log('  服务地址：http://' + HOST + ':' + port);
console.log('  这个窗口别关；页面里点「编辑」，改完会自动写进 memories.js、assets/notes/、audio/。');
console.log('  写完想停就关掉这个窗口（或按 Ctrl+C）。');
if (!process.argv.includes('--no-open')) {
  try {
    if (process.platform === 'win32') spawn('cmd.exe', ['/c', 'start', '', url], { stdio: 'ignore', detached: true, windowsHide: true }).unref();
    else if (process.platform === 'darwin') spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
    else spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
  } catch (error) { console.log('  请手动在浏览器打开：' + url); }
}
