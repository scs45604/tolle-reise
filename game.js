'use strict';
/* ==========================================================================
   FREUNDIN AUF GROSSER REISE – Spiel-Engine
   Texte, Figuren, Laden: story.js   ·   Karten: maps.js
   ========================================================================== */

// Sichtfenster: immer 160 Pixel hoch, Breite passt sich dem Bildschirm an (Querformat).
const TILE = 16, VH = 160, S = 4, CH = VH * S;
let VW = 240, CW = VW * S;
const SAVE_KEY = 'grosseReise_save_v3';
const HP_PRO_HERZ = 4; // Lebenspunkte pro Herz: 1 Schaden = ein Viertelherz
const FONT = '"Trebuchet MS", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const cvs = document.getElementById('screen');
cvs.width = CW; cvs.height = CH;
const ctx = cvs.getContext('2d');

// ------------------------------------------------------------ Hilfsfunktionen
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => a + Math.random() * (b - a);
const rndi = (a, b) => Math.floor(rnd(a, b + 1));
const DIRV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };

function mk(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
  if (fn) fn(x, c);
  return c;
}
function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function seeded(seed) { let s = (seed * 9301 + 49297) % 233280; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16), f = v => clamp(Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt), 0, 255);
  return '#' + ((1 << 24) | (f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).slice(1);
}
function R(x, a, b, w, h, c) { x.fillStyle = c; x.fillRect(a, b, w, h); }
function ell(x, cx, cy, rx, ry, c) {
  x.fillStyle = c;
  for (let yy = Math.floor(cy - ry); yy <= Math.ceil(cy + ry); yy++)
    for (let xx = Math.floor(cx - rx); xx <= Math.ceil(cx + rx); xx++) {
      const dx = (xx + 0.5 - cx) / rx, dy = (yy + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) x.fillRect(xx, yy, 1, 1);
    }
}
function outline(src, col = '#140c1c') {
  const w = src.width, h = src.height, d = src.getContext('2d').getImageData(0, 0, w, h).data;
  const on = (a, b) => a >= 0 && b >= 0 && a < w && b < h && d[(b * w + a) * 4 + 3] > 0;
  return mk(w, h, x => {
    x.fillStyle = col;
    for (let y = 0; y < h; y++) for (let i = 0; i < w; i++)
      if (!on(i, y) && (on(i - 1, y) || on(i + 1, y) || on(i, y - 1) || on(i, y + 1))) x.fillRect(i, y, 1, 1);
    x.drawImage(src, 0, 0);
  });
}
function mirror(src) { return mk(src.width, src.height, x => { x.translate(src.width, 0); x.scale(-1, 1); x.drawImage(src, 0, 0); }); }
function pat(rows, pal) {
  return mk(rows[0].length, rows.length, x => rows.forEach((r, y) => [...r].forEach((c, i) => { if (pal[c]) R(x, i, y, 1, 1, pal[c]); })));
}
function fmt(t, vars) {
  return String(t).replace(/\{(\w+)\}/g, (m, k) => {
    if (vars && k in vars) return vars[k];
    if (k === 'heldin') return CONFIG.heldin.name;
    if (k === 'mentor') return CONFIG.mentor.name;
    if (k === 'haendler') return CONFIG.haendler.name;
    if (CONFIG[k] && CONFIG[k].name) return CONFIG[k].name;          // {schmied}, {wirt}, ... aus CONFIG in story.js
    if (k.startsWith('laden_') && LAEDEN[k.slice(6)]) return fmt(LAEDEN[k.slice(6)].titel); // {laden_schmied} = Ladenname
    return m;
  });
}
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

// ================================================================ KACHELN
// Innenräume benutzen eigene Kachelnamen (über die Legende INNEN in maps.js)
const INNEN_BODEN = ['bett1', 'bett2', 'tisch', 'kerze', 'stuhl', 'hocker', 'kessel', 'theke', 'trog', 'puppe', 'naehtisch', 'pflanze', 'baeumchen', 'iteppich', 'iausgang'];
const INNEN_WAND = ['ifenster', 'regal', 'trankregal', 'kraeuter', 'waffen', 'stoff', 'spiegel', 'schrank', 'kamin1', 'kamin2', 'esse1', 'esse2', 'uhr'];
const INNEN_FEST = ['iwand', 'iwando', 'iseite', ...INNEN_BODEN.filter(n => n !== 'iteppich' && n !== 'iausgang'), ...INNEN_WAND];
const SOLID = new Set([...'T#~bRFrqHWSkXctGKwMfgYQo_IlnuaihjzEx123456UV!?NLJZ', ...INNEN_FEST]);
const FLY_PASS = new Set(['~', 'M', 'I']);
const UNDERLAY = new Set('SGKwcolnuaihjzExTbRFYk123456OUV!?:;NLJZ'.split(''));
const UNDER_BODEN = new Set(INNEN_BODEN.filter(n => n !== 'iteppich')), UNDER_WAND = new Set(INNEN_WAND), UNDER_OBEN = new Set(['ifenster', 'kraeuter']);
const tileCache = {};
const SN = '#e9eff7', SN2 = '#d6dfeb', SN3 = '#bfcadb', SNW = '#ffffff';

function tileImg(ch, floor, v) {
  const key = ch + '|' + floor + v;
  if (!tileCache[key]) tileCache[key] = mk(16, 16, x => {
    if (UNDER_BODEN.has(ch)) paintTile(x, 'iboden', v);
    else if (UNDER_OBEN.has(ch)) paintTile(x, 'iwando', v);
    else if (UNDER_WAND.has(ch)) paintTile(x, 'iwand', v);
    else if (UNDERLAY.has(ch)) paintTile(x, floor, v);
    paintTile(x, ch, v);
  });
  return tileCache[key];
}
// Dächer bekommen Kanten und First, je nachdem, wo das Dach endet
function roofImg(ch, m, v) {
  const key = 'roof' + ch + m + v;
  if (!tileCache[key]) tileCache[key] = mk(16, 16, x => {
    paintTile(x, ch, v);
    const h = ch === 'q' ? 12 : 16;
    if (m & 4) { R(x, 0, 0, 16, 1, '#3a2614'); R(x, 0, 1, 16, 2, '#f6f9fd'); R(x, 0, 3, 16, 1, '#b04a30'); }
    if (m & 1) { R(x, 0, 0, 1, h, '#3a2614'); R(x, 1, 0, 2, h, '#9a4630'); R(x, 1, 0, 1, h, '#b85a3a'); }
    if (m & 2) { R(x, 15, 0, 1, h, '#3a2614'); R(x, 13, 0, 2, h, '#7a3020'); }
  });
  return tileCache[key];
}
// passende Kachel für Position (tx, ty) einer Kartenzeilen-Liste
function tileFor(rows, tx, ty, floor) {
  const ch = rows[ty][tx], v = Math.floor(hash(tx, ty) * 4);
  if (ch !== 'e' && UNDERLAY.has(ch)) {   // Felsen mitten im Eis stehen auf Eis
    const n = [rows[ty - 1] && rows[ty - 1][tx], rows[ty + 1] && rows[ty + 1][tx], rows[ty][tx - 1], rows[ty][tx + 1]];
    if (n.filter(c => c === 'e').length >= 2) floor = 'e';
  }
  if (ch === 'r' || ch === 'q') {
    const isR = (a, b) => { const c = rows[b] && rows[b][a]; return c === 'r' || c === 'q'; };
    const m = (isR(tx - 1, ty) ? 0 : 1) | (isR(tx + 1, ty) ? 0 : 2) | (ch === 'r' && !isR(tx, ty - 1) ? 4 : 0);
    return roofImg(ch, m, v);
  }
  return tileImg(ch, floor, v);
}

// Der Weihnachtsbaum ist 2x3 Kacheln groß (Zeichen 1-6 in der Karte)
let XMAS = null;
const XMAS_BULBS = [[11, 10], [20, 12], [8, 18], [23, 20], [14, 23], [5, 28], [26, 28], [17, 31], [10, 34], [22, 35], [4, 38], [28, 38], [16, 16], [13, 29]];
function xmasTree() {
  if (XMAS) return XMAS;
  XMAS = outline(mk(32, 48, x => {
    ell(x, 16, 45, 12, 2.6, SN3);
    R(x, 14, 38, 4, 7, '#4a2e18'); R(x, 15, 38, 1, 7, '#6e4a2a');
    const tiers = [[6, 16, 2, 7], [13, 25, 4, 11], [21, 33, 6, 14], [28, 40, 8, 15]];
    for (const [y0, y1, w0, w1] of tiers) {
      for (let y = y0; y <= y1; y++) {
        const hw = Math.round(w0 + (w1 - w0) * (y - y0) / (y1 - y0));
        R(x, 16 - hw, y, hw * 2, 1, '#1d5236'); R(x, 17, y, hw - 1, 1, '#164429'); R(x, 16 - hw, y, 2, 1, '#2a6e48');
      }
      for (let i = -w1; i < w1; i += 3) R(x, 16 + i, y1, 2, 1, SN);
      R(x, 16 - w0, y0, w0 * 2, 1, SN);
    }
    for (let i = 0; i < 16; i++) R(x, 9 + i, 17 + Math.round(i * 0.4), 1, 1, '#f0d060');
    for (let i = 0; i < 22; i++) R(x, 5 + i, 31 + Math.round(Math.sin(i / 3) * 1.5), 1, 1, '#f0d060');
    const balls = [[12, 13, '#e03040'], [19, 15, '#f0c040'], [10, 21, '#4a8ae0'], [21, 23, '#e03040'], [15, 26, '#f0c040'], [8, 29, '#e03040'], [24, 31, '#4a8ae0'], [13, 35, '#4a8ae0'], [19, 37, '#e03040'], [26, 36, '#f0c040'], [6, 36, '#f0c040']];
    for (const [bx, by, c] of balls) { R(x, bx, by, 2, 2, c); R(x, bx, by, 1, 1, '#ffffff'); }
    R(x, 15, 0, 2, 7, '#ffd84a'); R(x, 13, 2, 6, 2, '#ffd84a'); R(x, 14, 1, 4, 4, '#ffd84a'); R(x, 15, 2, 1, 1, '#fffbe0');
  }));
  return XMAS;
}

function paintTile(x, ch, v) {
  const r = seeded(ch.charCodeAt(0) * 31 + v * 7 + 3);
  const ri = n => Math.floor(r() * n);
  const dots = (n, col, w = 1, h = 1) => { for (let i = 0; i < n; i++) R(x, ri(16), ri(16), w, h, col); };
  const snow = () => { R(x, 0, 0, 16, 16, SN); dots(7, '#dfe7f1'); dots(3, SNW); for (let i = 0; i < 2; i++) R(x, ri(13), ri(15), 3, 1, '#dce4ef'); };
  const cap = (cx, cy, rx, ry) => { ell(x, cx, cy, rx, ry, SN); ell(x, cx - 1, cy - 0.5, rx * 0.55, ry * 0.55, SNW); };
  const shadow = (rx = 6) => ell(x, 8, 14.6, rx, 1.5, 'rgba(40,50,90,0.22)');
  const fog = () => { ell(x, 8, 8, 8.2, 7.8, 'rgba(208,216,226,0.92)'); ell(x, 5, 6, 4, 3, 'rgba(240,244,250,0.95)'); ell(x, 11, 10, 4, 3, 'rgba(236,240,248,0.9)'); };
  const swamp = () => {
    R(x, 0, 0, 16, 16, '#5a6450'); dots(9, '#4e5844'); dots(6, '#6c7660'); dots(2, '#434c3a', 3, 1);
    if (v % 2 === 0) ell(x, 4 + ri(8), 4 + ri(8), 3, 1.5, '#d4dce6');
    dots(3, '#c8d2de', 2, 1);
  };
  switch (ch) {
    case '.': snow(); break;
    case ',':
      snow();
      for (let i = 0; i < 2; i++) { const bx = 2 + ri(11), by = 3 + ri(10); R(x, bx, by, 3, 1, '#6b5440'); R(x, bx + 1, by - 1, 1, 1, '#6b5440'); }
      if (v % 2 === 0) { const bx = 3 + ri(9), by = 3 + ri(9); R(x, bx - 1, by + 1, 3, 1, '#2e5a3a'); R(x, bx, by, 1, 1, '#c83040'); R(x, bx + 1, by + 1, 1, 1, '#c83040'); }
      break;
    case '"':
      snow();
      for (let i = 0; i < 5; i++) { const bx = 1 + ri(13), by = 3 + ri(10); R(x, bx, by, 1, 3, '#55734c'); R(x, bx + 1, by + 1, 1, 2, '#6e8e62'); R(x, bx, by, 1, 1, '#f4f8fc'); }
      break;
    case 'T': {
      shadow(6); R(x, 7, 12, 2, 4, '#4a2e18');
      const tiers = [[0, 5, 1, 3], [3, 9, 2, 5], [7, 13, 3, 7]];
      for (const [y0, y1, w0, w1] of tiers) {
        for (let y = y0; y <= y1; y++) {
          const hw = Math.round(w0 + (w1 - w0) * (y - y0) / (y1 - y0));
          R(x, 8 - hw, y, hw * 2, 1, '#1f5038'); R(x, 9, y, hw - 1, 1, '#173f2c'); R(x, 8 - hw, y, 1, 1, '#2c6a4a');
        }
        R(x, 8 - w0, y0, w0 * 2, 1, SN); R(x, 8 - w0 - 1, y0 + 1, w0 + 1, 1, SN);
        R(x, 8 - w1, y1, 2, 1, SN); R(x, 8 + w1 - 2, y1, 2, 1, SN2);
      }
      R(x, 7, 0, 2, 1, SNW);
      break;
    }
    case '=':
      R(x, 0, 0, 16, 16, '#d3c9bb'); dots(10, '#c0b3a0'); dots(8, '#e8e2da'); dots(3, '#a8977f', 2, 1); dots(2, SNW, 2, 1);
      break;
    case 'p':
      // Pflaster, das unter festgetretenem Schnee hervorschaut
      R(x, 0, 0, 16, 16, '#d9dde7'); dots(6, '#cdd2de'); dots(3, SNW);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        if (hash(i + v * 3, j + v) < 0.35) continue;
        const sx = j * 5 + (i % 2 ? 2 : 0) + ri(2), sy = i * 5 + 1 + ri(2);
        R(x, sx, sy, 4, 3, '#9692a2'); R(x, sx, sy, 4, 1, '#b4b0c0'); R(x, sx, sy + 3, 4, 1, '#bcc2d0');
      }
      break;
    case '~':
      R(x, 0, 0, 16, 16, '#284a78'); dots(4, '#21406a', 2, 1);
      R(x, 2 + v, 4, 4, 1, '#5a86c0'); R(x, 9 - v, 10, 4, 1, '#5a86c0');
      if (v % 2) { ell(x, 11, 5, 3, 1.6, '#c8dcef'); R(x, 10, 4, 2, 1, SNW); } else { ell(x, 5, 12, 3.4, 1.8, '#c8dcef'); R(x, 4, 11, 2, 1, SNW); }
      break;
    case 'I':
      R(x, 0, 0, 16, 16, '#a9cde8'); dots(4, '#c4e0f2', 3, 1);
      for (let i = 0; i < 5; i++) R(x, 2 + i + v, 9 - i, 1, 1, '#86b2d4');
      R(x, 9, 12, 4, 1, '#86b2d4'); R(x, 3, 3, 3, 1, '#eaf6ff'); R(x, 10, 6, 2, 1, '#eaf6ff'); R(x, 12 - v, 13, 2, 1, '#eaf6ff');
      break;
    case 'B':
      R(x, 0, 0, 16, 16, '#8a6038');
      for (let i = 0; i < 4; i++) R(x, 0, i * 4 + 3, 16, 1, '#5e3e20');
      R(x, 0, 0, 2, 16, '#4a2e16'); R(x, 14, 0, 2, 16, '#4a2e16');
      dots(5, SN, 3, 1); R(x, 0, 2 + v, 2, 3, SN); R(x, 14, 9 - v, 2, 3, SN);
      break;
    case '#':
      R(x, 0, 0, 16, 16, '#8a8a92'); R(x, 0, 7, 16, 1, '#66666e'); R(x, 0, 15, 16, 1, '#66666e');
      R(x, 7, 0, 1, 7, '#66666e'); R(x, 3, 8, 1, 7, '#66666e'); R(x, 11, 8, 1, 7, '#66666e'); R(x, 0, 0, 16, 2, SN);
      break;
    case 'b':
      shadow(7);
      ell(x, 8, 10, 7, 5.5, '#1a4430'); ell(x, 8, 9.5, 6.3, 4.8, '#2a6044'); ell(x, 6, 9.5, 2.5, 2, '#367454');
      cap(8, 6.5, 5.8, 2.6);
      R(x, 4, 11, 1, 1, '#d03040'); R(x, 11, 10, 1, 1, '#d03040'); R(x, 9, 12, 1, 1, '#d03040'); R(x, 6, 12, 1, 1, '#e05060');
      break;
    case 'R':
      shadow(7);
      ell(x, 8, 10, 7, 5.5, '#34343e'); ell(x, 8, 9.5, 6.3, 4.8, '#6e6e7c'); ell(x, 6.5, 9, 3, 2, '#8a8a98'); R(x, 9, 12, 3, 1, '#55555f');
      cap(8, 6.3, 5.5, 2.4);
      break;
    case 'F':
      R(x, 0, 6, 16, 2, '#8a5a30'); R(x, 0, 11, 16, 2, '#8a5a30'); R(x, 0, 8, 16, 1, '#5a3a1c'); R(x, 0, 13, 16, 1, '#5a3a1c');
      R(x, 2, 3, 3, 12, '#74481f'); R(x, 11, 3, 3, 12, '#74481f');
      R(x, 0, 5, 16, 1, SN); R(x, 0, 10, 16, 1, SN); R(x, 2, 2, 3, 1, SN); R(x, 11, 2, 3, 1, SN);
      break;
    case 'r':
      R(x, 0, 0, 16, 16, '#d6deec'); R(x, 0, 3, 16, 1, '#c3cddf'); R(x, 0, 7, 16, 1, '#c3cddf'); R(x, 0, 11, 16, 1, '#c3cddf'); R(x, 0, 15, 16, 1, '#c3cddf');
      dots(4, '#eef3fa', 2, 1); dots(2, SNW);
      if (v === 1) R(x, 3 + ri(8), 8, 3, 2, '#9a4630');
      break;
    case 'q':
      R(x, 0, 0, 16, 9, '#d6deec'); R(x, 0, 3, 16, 1, '#c3cddf'); R(x, 0, 7, 16, 1, '#c3cddf'); dots(3, '#eef3fa', 2, 1);
      R(x, 0, 9, 16, 3, '#8c3825'); R(x, 0, 9, 16, 1, '#b04a30');
      for (let i = 0; i < 16; i += 2) R(x, i, 9, 1, (i + v) % 3 ? 1 : 2, SN);
      R(x, 0, 12, 16, 4, '#b8a47c'); R(x, 0, 12, 16, 1, '#8a7656');
      for (let i = 0; i < 5; i++) R(x, 1 + i * 3 + (v % 2), 12, 1, 2 + ((i + v) % 3), '#dff2ff');
      break;
    case 'H': case 'W': case 'D':
      R(x, 0, 0, 16, 16, '#e6d9bc'); dots(5, '#d8c9a8');
      R(x, 0, 0, 16, 2, '#4e321c'); R(x, 0, 14, 16, 2, '#4e321c');
      if (ch === 'H') {
        R(x, 0, 0, 2, 16, '#4e321c'); R(x, 14, 0, 2, 16, '#4e321c');
        for (let i = 0; i < 12; i++) R(x, v % 2 ? 2 + i : 13 - i, 2 + i, 1, 1, '#4e321c');
      } else if (ch === 'W') {
        R(x, 3, 3, 10, 9, '#4e321c'); R(x, 4, 4, 8, 7, '#ffcf6a'); R(x, 4, 4, 8, 2, '#ffe6a0');
        R(x, 7, 4, 2, 7, '#4e321c'); R(x, 4, 7, 8, 1, '#4e321c');
        R(x, 2, 12, 12, 2, SN); R(x, 2, 12, 12, 1, SNW);
      } else {
        R(x, 3, 2, 10, 14, '#3a2210'); R(x, 4, 3, 8, 13, '#6e4020'); R(x, 6, 3, 1, 13, '#5a3418'); R(x, 9, 3, 1, 13, '#5a3418');
        ell(x, 8, 7, 3.4, 3.4, '#245e34'); ell(x, 8, 7, 1.6, 1.6, '#6e4020');
        R(x, 5, 6, 1, 1, '#d03040'); R(x, 10, 8, 1, 1, '#d03040'); R(x, 7, 4, 1, 1, '#f0d060'); R(x, 7, 10, 2, 2, '#d03040');
        R(x, 10, 12, 1, 1, '#f0d050');
      }
      break;
    case 'S':
      R(x, 7, 9, 2, 7, '#5a3a1c'); R(x, 2, 3, 12, 7, '#4a2e16'); R(x, 3, 4, 10, 5, '#b8874c');
      R(x, 4, 5, 8, 1, '#7a5530'); R(x, 4, 7, 6, 1, '#7a5530');
      R(x, 2, 2, 12, 2, SN); R(x, 3, 2, 7, 1, SNW);
      break;
    case 'k':
      R(x, 0, 6, 16, 10, '#7a4a22'); R(x, 0, 6, 16, 2, '#a8743e'); R(x, 0, 10, 16, 1, '#5a3418');
      for (let i = 0; i < 4; i++) { R(x, i * 4, 0, 2, 5, '#c42e3a'); R(x, i * 4 + 2, 0, 2, 5, '#f2f2f2'); }
      R(x, 0, 5, 16, 1, '#8a2020'); R(x, 0, 0, 16, 1, SN);
      R(x, 2, 7, 2, 2, '#e04040'); R(x, 6, 7, 3, 2, '#c88040'); R(x, 11, 7, 2, 2, '#f0c040');
      break;
    case 'l':
      ell(x, 8, 15, 4, 1.2, SN2);
      R(x, 7, 6, 2, 9, '#26262e'); R(x, 5, 14, 6, 2, '#26262e'); R(x, 5, 1, 6, 6, '#26262e');
      R(x, 6, 2, 4, 4, '#ffcf6a'); R(x, 7, 3, 2, 2, '#fff4c0'); R(x, 4, 0, 8, 1, SN); R(x, 5, 7, 6, 1, '#26262e');
      break;
    case 'n':
      shadow(5);
      ell(x, 8, 11.5, 5.2, 4, '#dfe7f1'); ell(x, 7.5, 11, 4.6, 3.4, SNW);
      ell(x, 8, 6, 3.6, 3.2, '#dfe7f1'); ell(x, 7.6, 5.6, 3, 2.7, SNW);
      R(x, 5, 3, 7, 1, '#1a1a22'); R(x, 6, 0, 5, 3, '#1a1a22'); R(x, 6, 2, 5, 1, '#c83040');
      R(x, 7, 5, 1, 1, '#1a1a1a'); R(x, 9, 5, 1, 1, '#1a1a1a'); R(x, 9, 6, 3, 1, '#f08020');
      R(x, 5, 8, 7, 2, '#c83040'); R(x, 9, 10, 2, 2, '#a02030');
      R(x, 8, 11, 1, 1, '#2a2a2a'); R(x, 8, 13, 1, 1, '#2a2a2a');
      R(x, 1, 8, 4, 1, '#6b4a2a'); R(x, 0, 7, 1, 1, '#6b4a2a'); R(x, 12, 9, 3, 1, '#6b4a2a'); R(x, 15, 8, 1, 1, '#6b4a2a');
      break;
    case 'u':
      shadow(7);
      ell(x, 8, 11, 7, 4.5, '#55555f'); ell(x, 8, 10.5, 6.3, 3.8, '#7a7a88'); ell(x, 8, 10.5, 4.2, 2.3, '#9cc4e0'); R(x, 6, 10, 3, 1, '#d8eefc');
      R(x, 2, 1, 1, 10, '#5a3a1c'); R(x, 13, 1, 1, 10, '#5a3a1c');
      R(x, 1, 0, 14, 3, '#8c3825'); R(x, 1, 0, 14, 1, SN); R(x, 3, 4, 10, 1, '#5a3a1c');
      R(x, 8, 5, 1, 3, '#c8b088'); R(x, 7, 7, 3, 2, '#8a6038');
      break;
    case 'a':
      shadow(5);
      R(x, 3, 4, 10, 11, '#7a4a24'); R(x, 2, 6, 12, 7, '#7a4a24'); R(x, 4, 4, 2, 11, '#94603a'); R(x, 11, 5, 2, 10, '#5e3618');
      R(x, 2, 6, 12, 1, '#3a3a44'); R(x, 2, 12, 12, 1, '#3a3a44');
      ell(x, 8, 4, 5, 1.6, '#9a6a3a'); ell(x, 8, 3.8, 3.6, 1, '#b07a48');
      break;
    case 'i':
      shadow(6);
      R(x, 2, 4, 12, 11, '#5a3a1c'); R(x, 3, 5, 10, 9, '#a0703c'); R(x, 3, 9, 10, 1, '#5a3a1c');
      for (let k = 0; k < 9; k++) R(x, 3 + k, 5 + k, 1, 1, '#7a5028');
      R(x, 2, 3, 12, 2, '#b8885a'); R(x, 2, 3, 12, 1, '#d0a070');
      break;
    case 'h':
      shadow(7);
      for (const [lx, ly] of [[3, 13], [8, 13], [13, 13], [5.5, 9.5], [10.5, 9.5], [8, 6]]) { ell(x, lx, ly, 2.5, 2.3, '#7a4a24'); ell(x, lx, ly, 1.4, 1.3, '#d0a468'); R(x, Math.round(lx), Math.round(ly) - 1, 1, 1, '#a07040'); }
      ell(x, 8, 4.2, 3.6, 1.3, SN); R(x, 3, 7.5, 3, 1, SN); R(x, 10, 7.5, 3, 1, SN);
      break;
    case 'j':
      R(x, 2, 11, 2, 4, '#4a2e16'); R(x, 12, 11, 2, 4, '#4a2e16'); R(x, 1, 9, 14, 2, '#8a5a30'); R(x, 1, 4, 14, 2, '#7a4a24');
      R(x, 2, 6, 1, 3, '#4a2e16'); R(x, 13, 6, 1, 3, '#4a2e16'); R(x, 1, 8, 14, 1, SN); R(x, 1, 3, 14, 1, SN);
      break;
    case 'z':
      ell(x, 8, 11, 7.8, 4.6, SN3); ell(x, 8, 10.2, 7.2, 3.9, SN); ell(x, 6, 9, 3.5, 1.8, SNW);
      break;
    case 'E':
      shadow(5);
      R(x, 5, 11, 6, 4, '#2a2a32'); R(x, 4, 14, 8, 2, '#2a2a32'); R(x, 6, 9, 4, 2, '#3a3a44');
      R(x, 2, 6, 12, 3, '#4a4a56'); R(x, 0, 7, 2, 1, '#4a4a56'); R(x, 2, 6, 12, 1, '#7a7a88');
      R(x, 10, 2, 1, 4, '#6b4424'); R(x, 9, 1, 3, 2, '#5a5a66');
      break;
    case 'x':
      shadow(7);
      R(x, 1, 8, 7, 7, '#c82838'); R(x, 4, 8, 1, 7, '#f0c040'); R(x, 1, 11, 7, 1, '#f0c040'); R(x, 3, 7, 3, 1, '#f0c040');
      R(x, 8, 4, 7, 11, '#2e6ad0'); R(x, 11, 4, 1, 11, '#f0f0f0'); R(x, 8, 8, 7, 1, '#f0f0f0'); R(x, 10, 3, 3, 1, '#f0f0f0');
      R(x, 5, 12, 5, 4, '#2e9a4a'); R(x, 7, 12, 1, 4, '#e04050');
      break;
    case '1': case '2': case '3': case '4': case '5': case '6': {
      const i = +ch - 1;
      x.drawImage(xmasTree(), (i % 2) * 16, Math.floor(i / 2) * 16, 16, 16, 0, 0, 16, 16);
      break;
    }
    case 'C':
      R(x, 0, 0, 16, 16, '#463c38'); dots(10, '#3c3430'); dots(6, '#564a44'); dots(3, '#64748a'); dots(2, '#2e2622', 2, 1);
      break;
    case 'X': case 't':
      R(x, 0, 0, 16, 16, '#221c1e');
      for (let i = 0; i < 3; i++) ell(x, ri(16), ri(16), 3 + ri(3), 2 + ri(2), '#302830');
      dots(5, '#433a40'); dots(3, '#4a5a70'); R(x, 0, 15, 16, 1, '#161012');
      if (v === 2 && ch === 'X') { R(x, 4, 13, 1, 3, '#8ab4d4'); R(x, 9, 14, 1, 2, '#8ab4d4'); R(x, 12, 13, 1, 3, '#a8d0ec'); }
      if (ch === 't') {
        R(x, 7, 8, 2, 6, '#6b4424'); R(x, 6, 7, 4, 2, '#3a2a1a');
        R(x, 6, 3, 4, 4, '#ff8a20'); R(x, 7, 1, 2, 6, '#ffc040'); R(x, 7, 4, 2, 2, '#fff4a0');
      }
      break;
    case 'c':
      R(x, 4, 14, 9, 1, '#1a4a54'); R(x, 5, 6, 3, 8, '#2aa8b8'); R(x, 6, 3, 2, 11, '#5ee0e8'); R(x, 9, 7, 3, 7, '#3cc0d0');
      R(x, 10, 5, 1, 2, '#a8fff8'); R(x, 6, 3, 1, 1, '#e0ffff'); R(x, 9, 7, 1, 1, '#e0ffff');
      break;
    case 'o':
      ell(x, 8, 9.5, 7, 6, '#1e1a16'); ell(x, 8, 9, 6.2, 5.2, '#6a625a'); ell(x, 6.5, 7.5, 2.6, 2, '#8a8278');
      ell(x, 8, 5.6, 4, 1.5, '#b8c6d8');
      break;
    case 'G':
      R(x, 0, 0, 16, 2, '#2a2a34'); R(x, 0, 14, 16, 2, '#2a2a34'); R(x, 0, 7, 16, 2, '#3a3a46');
      for (let i = 0; i < 4; i++) { R(x, 1 + i * 4, 0, 2, 16, '#5a5a66'); R(x, 1 + i * 4, 0, 1, 16, '#9a9aa8'); }
      break;
    case 'K':
      R(x, 0, 0, 16, 16, '#2a2a34'); R(x, 1, 1, 14, 14, '#8a8a96'); R(x, 2, 2, 12, 11, '#a2a2ae'); R(x, 1, 14, 14, 1, '#5a5a66');
      R(x, 5, 4, 6, 8, '#a07818'); R(x, 6, 5, 4, 6, '#f0c850'); R(x, 7, 6, 2, 2, '#1a1020'); R(x, 7, 8, 2, 2, '#1a1020');
      R(x, 1, 0, 14, 2, SN);
      break;
    case 'w':
      for (let i = 0; i < 3; i++) { R(x, 1, 2 + i * 5, 14, 3, '#8a5a2a'); R(x, 1, 2 + i * 5, 14, 1, '#a8743e'); R(x, 1, 4 + i * 5, 14, 1, '#5a3418'); }
      for (let i = 0; i < 13; i++) R(x, 1 + i, 1 + i, 2, 1, '#4a2a12');
      R(x, 2, 3, 1, 1, '#c0c0c0'); R(x, 13, 8, 1, 1, '#c0c0c0');
      break;
    case 'm': case 'f': swamp(); if (ch === 'f') fog(); break;
    case 'y':
      swamp();
      for (let i = 0; i < 5; i++) { const bx = 2 + ri(12), by = 4 + ri(4); R(x, bx, by, 1, 9, '#8a8a5a'); R(x, bx, by - 1, 1, 3, '#6b4a2a'); R(x, bx, by - 1, 1, 1, '#eef2f8'); }
      break;
    case 'Y':
      shadow(5);
      R(x, 4, 15, 8, 1, '#2e241c'); R(x, 6, 6, 4, 10, '#3a3028'); R(x, 7, 6, 1, 10, '#4e4236');
      R(x, 3, 3, 4, 1, '#3a3028'); R(x, 3, 1, 1, 3, '#3a3028'); R(x, 5, 4, 2, 2, '#3a3028');
      R(x, 9, 2, 5, 1, '#3a3028'); R(x, 12, 0, 1, 3, '#3a3028'); R(x, 9, 3, 2, 3, '#3a3028');
      R(x, 3, 2, 4, 1, SN); R(x, 9, 1, 5, 1, SN); R(x, 6, 5, 4, 1, SN); R(x, 3, 0, 1, 1, SN);
      break;
    case 'g': paintTile(x, 'B', v); fog(); break;
    case 'M':
      R(x, 0, 0, 16, 16, '#22384a'); dots(5, '#2a4256', 3, 1); R(x, 3 + v, 5, 4, 1, '#3a5a72'); R(x, 10 - v, 12, 3, 1, '#34526a');
      if (v === 0) { const fx = 4 + ri(7), fy = 4 + ri(8); ell(x, fx, fy, 3.2, 1.6, '#86a2b8'); R(x, fx - 2, fy - 1, 2, 1, '#c4d6e6'); }
      if (v === 2) R(x, 2 + ri(8), 9, 5, 1, '#5a7a92');
      break;
    case 'P':
      R(x, 0, 0, 16, 16, '#544a64'); R(x, 0, 0, 16, 1, '#463d55'); R(x, 0, 8, 16, 1, '#463d55');
      R(x, 0, 0, 1, 8, '#463d55'); R(x, 8, 8, 1, 8, '#463d55'); dots(4, '#5f5470'); dots(3, '#4a4058');
      break;
    case 'Q': case 'd':
      R(x, 0, 0, 16, 16, '#2e2840'); R(x, 0, 5, 16, 1, '#221d30'); R(x, 0, 11, 16, 1, '#221d30');
      R(x, 5, 0, 1, 5, '#221d30'); R(x, 11, 6, 1, 5, '#221d30'); R(x, 2, 12, 1, 4, '#221d30'); R(x, 0, 0, 16, 1, '#40385a'); dots(3, '#3a3350');
      if (ch === 'd') { R(x, 3, 1, 10, 15, '#0e0a16'); R(x, 4, 0, 8, 1, '#0e0a16'); R(x, 2, 1, 1, 15, '#4c4466'); R(x, 13, 1, 1, 15, '#4c4466'); }
      break;
    // ---------------------------------------------------------------- Rätsel & Deko
    case 'e': // glattes Eis (man rutscht darauf)
      R(x, 0, 0, 16, 16, '#b2d2ec'); dots(5, '#c8e2f6', 3, 1); dots(3, '#9ec4e2', 2, 1);
      R(x, 1 + v * 2, 3, 6, 1, '#eaf7ff'); R(x, 2 + v * 2, 4, 3, 1, '#d6eefc'); R(x, 9 - v, 11, 5, 1, '#eaf7ff');
      for (let i = 0; i < 4; i++) R(x, 11 - i + (v % 2), 5 + i, 1, 1, '#8cb6d8');
      R(x, 0, 15, 16, 1, '#a4c6e2'); R(x, 15, 0, 1, 16, '#a4c6e2');
      break;
    case 'O': // Druckplatte
      R(x, 2, 2, 12, 12, '#3a3a46'); R(x, 3, 3, 10, 10, '#8a8a98'); R(x, 3, 3, 10, 1, '#b0b0be'); R(x, 3, 3, 1, 10, '#a0a0ae');
      R(x, 6, 6, 4, 4, '#6a6a78'); R(x, 7, 7, 2, 2, '#c8b060');
      break;
    case 'U': case 'V': // Feuerschale aus / an
      shadow(5);
      R(x, 6, 9, 4, 5, '#3a3a44'); R(x, 7, 9, 1, 5, '#55555f'); R(x, 4, 13, 8, 2, '#2a2a32');
      ell(x, 8, 7.5, 6.2, 2.8, '#2a2a32'); ell(x, 8, 7, 5.4, 2.1, '#6a6a76'); ell(x, 8, 6.6, 4.2, 1.3, ch === 'V' ? '#ffb040' : '#1a1418');
      if (ch === 'V') { R(x, 5, 2, 6, 4, '#ff7a20'); R(x, 6, 0, 4, 6, '#ffb040'); R(x, 7, 2, 2, 3, '#fff2a0'); R(x, 4, 4, 1, 2, '#ff7a20'); R(x, 11, 3, 1, 2, '#ff7a20'); }
      else { R(x, 6, 6, 4, 1, '#4a3a30'); R(x, 7, 5, 2, 1, '#5a4a3a'); }
      break;
    case '!': case '?': { // Pfosten oben (rot / blau)
      const c = ch === '!' ? ['#a8283a', '#e8566a', '#5a1020'] : ['#2a4ab8', '#6a98f0', '#122660'];
      R(x, 2, 4, 12, 11, c[2]); R(x, 2, 1, 12, 11, c[0]); R(x, 2, 1, 12, 2, c[1]); R(x, 3, 3, 2, 7, c[1]); R(x, 2, 12, 12, 3, c[2]);
      R(x, 6, 5, 4, 4, c[2]); R(x, 7, 6, 2, 2, c[1]);
      break;
    }
    case ':': case ';': { // Pfosten unten (begehbar)
      const c = ch === ':' ? ['#5a1020', '#a8283a'] : ['#122660', '#2a4ab8'];
      R(x, 2, 5, 12, 9, c[0]); R(x, 3, 6, 10, 7, c[1]); R(x, 3, 6, 10, 1, shade(c[1], 0.25)); R(x, 6, 8, 4, 3, c[0]);
      break;
    }
    case '%': // Treppe nach oben
      R(x, 0, 0, 16, 16, '#14101e');
      for (let i = 0; i < 4; i++) { const yy = 12 - i * 4; R(x, 1 + i, yy, 14 - i * 2, 4, shade('#7a7090', -0.15 * i)); R(x, 1 + i, yy, 14 - i * 2, 1, shade('#a49ac0', -0.12 * i)); }
      break;
    case 'N': // Ork-Zelt
      shadow(7);
      for (let yy = 1; yy <= 14; yy++) { const hw = Math.round((yy - 1) * 0.52); R(x, 8 - hw, yy, hw * 2 + 1, 1, yy % 3 ? '#6e4e2e' : '#5a3e22'); }
      for (let yy = 7; yy <= 14; yy++) { const hw = Math.round((yy - 7) * 0.35); R(x, 8 - hw, yy, hw * 2 + 1, 1, '#1e140c'); }
      R(x, 7, 0, 3, 2, '#4a3018'); R(x, 6, 0, 1, 1, '#4a3018'); R(x, 10, 0, 1, 1, '#4a3018');
      R(x, 6, 2, 5, 1, SN); R(x, 5, 3, 2, 1, SN); R(x, 2, 12, 2, 1, '#8a3020'); R(x, 12, 11, 2, 1, '#8a3020');
      break;
    case 'L': // Lagerfeuer
      ell(x, 8, 12, 6.5, 3, '#3a2a20');
      for (const [sx, sy] of [[2, 11], [5, 14], [11, 14], [14, 11], [4, 9], [12, 9]]) { ell(x, sx, sy, 1.6, 1.2, '#6a6a76'); R(x, sx - 1, sy - 1, 1, 1, SN); }
      R(x, 4, 11, 8, 2, '#5a3418'); R(x, 6, 10, 2, 4, '#6e4420'); R(x, 9, 10, 2, 4, '#4a2a12');
      R(x, 5, 5, 6, 6, '#ff7a20'); R(x, 6, 3, 4, 7, '#ffb040'); R(x, 7, 2, 2, 3, '#ffd870'); R(x, 7, 6, 2, 3, '#fff4b0');
      break;
    case 'J': // Grabstein
      shadow(6);
      R(x, 3, 4, 10, 11, '#4a4a56'); R(x, 4, 2, 8, 3, '#4a4a56'); R(x, 5, 1, 6, 1, '#4a4a56');
      R(x, 4, 4, 8, 10, '#7a7a88'); R(x, 5, 2, 6, 3, '#7a7a88'); R(x, 4, 4, 2, 10, '#8a8a98');
      R(x, 7, 5, 2, 6, '#4a4a56'); R(x, 5, 7, 6, 2, '#4a4a56');
      R(x, 5, 1, 6, 2, SN); R(x, 4, 2, 1, 1, SN); R(x, 11, 2, 1, 1, SN);
      break;
    case 'Z': // Wächterstatue
      shadow(6);
      R(x, 3, 12, 10, 4, '#3a3448'); R(x, 4, 11, 8, 1, '#5a5470');
      R(x, 5, 5, 6, 6, '#6a6480'); R(x, 4, 6, 1, 4, '#5a5470'); R(x, 11, 6, 1, 4, '#5a5470');
      ell(x, 8, 3.5, 2.6, 2.4, '#7a7490'); R(x, 6, 3, 1, 1, '#c060ff'); R(x, 9, 3, 1, 1, '#c060ff');
      R(x, 5, 0, 1, 3, '#5a5470'); R(x, 10, 0, 1, 3, '#5a5470'); R(x, 12, 2, 1, 9, '#4a4460'); R(x, 11, 1, 3, 2, '#8a84a0');
      break;
    // ---------------------------------------------------------------- Innenräume
    case 'iboden':
      R(x, 0, 0, 16, 16, '#8e5c34');
      for (let i = 0; i < 4; i++) { R(x, 0, i * 4 + 3, 16, 1, '#6a4024'); R(x, 0, i * 4, 16, 1, '#a06c40'); R(x, (i * 7 + v * 3) % 16, i * 4, 1, 3, '#6a4024'); }
      dots(3, '#7a4c2a', 2, 1);
      break;
    case 'iteppich':
      R(x, 0, 0, 16, 16, '#9a2a30'); R(x, 0, 0, 16, 1, '#e0b040'); R(x, 0, 15, 16, 1, '#e0b040');
      for (let i = 0; i < 4; i++) { R(x, 2 + i * 4, 4, 2, 2, '#e0b040'); R(x, i * 4, 10, 2, 2, '#e0b040'); }
      R(x, 0, 7, 16, 1, '#7a1a20');
      break;
    case 'iausgang':
      R(x, 2, 3, 12, 10, '#5a3a20'); R(x, 3, 4, 10, 8, '#8a6a3a');
      for (let i = 0; i < 5; i++) R(x, 4 + i * 2, 5, 1, 6, '#6a4a28');
      R(x, 0, 14, 16, 2, 'rgba(255,255,255,0.18)');
      break;
    case 'iwand': // untere Wandreihe mit Fußleiste
      R(x, 0, 0, 16, 16, '#e2d2b0'); dots(5, '#d4c29c'); dots(2, '#efe2c8');
      R(x, 0, 13, 16, 3, '#5a3a20'); R(x, 0, 13, 16, 1, '#7a5230');
      if (v === 1) R(x, 0, 0, 2, 13, '#5e3e22');
      break;
    case 'iwando': // obere Wandreihe mit Deckenbalken
      R(x, 0, 0, 16, 16, '#e2d2b0'); dots(5, '#d4c29c'); dots(2, '#efe2c8');
      R(x, 0, 0, 16, 4, '#4e321c'); R(x, 0, 4, 16, 1, '#6e4a2a');
      if (v === 1) R(x, 0, 5, 2, 11, '#5e3e22');
      break;
    case 'iseite':
      R(x, 0, 0, 16, 16, '#2e1c10'); R(x, 0, 0, 16, 1, '#4a2e18'); dots(4, '#3a2414', 3, 1); R(x, 0, 15, 16, 1, '#1a0e06');
      break;
    case 'ifenster':
      R(x, 3, 3, 10, 9, '#4e321c'); R(x, 4, 4, 8, 7, '#1c2a5a'); R(x, 4, 4, 8, 2, '#2a3a74');
      R(x, 5, 5, 1, 1, '#ffffff'); R(x, 9, 7, 1, 1, '#ffffff'); R(x, 6, 9, 1, 1, '#dfe8ff'); R(x, 10, 5, 1, 1, '#dfe8ff');
      R(x, 4, 10, 8, 1, '#e8f0fa'); R(x, 7, 4, 2, 7, '#4e321c'); R(x, 4, 7, 8, 1, '#4e321c');
      R(x, 2, 3, 2, 10, '#a82a30'); R(x, 12, 3, 2, 10, '#a82a30'); R(x, 2, 3, 12, 1, '#7a1a20');
      break;
    case 'regal': case 'trankregal': case 'stoff': {
      R(x, 1, 1, 14, 15, '#4a2c16'); R(x, 2, 2, 12, 13, '#6a4224');
      for (let s = 0; s < 3; s++) {
        const yy = 2 + s * 4; R(x, 2, yy + 3, 12, 1, '#3a2010');
        for (let i = 0; i < 6; i++) {
          const rr = hash(i + s * 7, v + (ch === 'regal' ? 1 : ch === 'stoff' ? 5 : 9));
          if (ch === 'regal') { const c = ['#a83a3a', '#3a6aa8', '#4a8a3a', '#c8a040', '#7a3a8a'][Math.floor(rr * 5)]; const t = rr > 0.6 ? 1 : 0; R(x, 2 + i * 2, yy + t, 2, 3 - t, c); R(x, 2 + i * 2, yy + t, 1, 1, shade(c, 0.3)); }
          else if (ch === 'trankregal') { if (i % 2) continue; const c = ['#e04050', '#3a8ae0', '#50d070', '#c060ff', '#f0c040'][Math.floor(rr * 5)]; R(x, 3 + i * 2, yy + 1, 2, 2, c); R(x, 3 + i * 2, yy, 1, 1, '#d8e8f0'); R(x, 3 + i * 2, yy + 1, 1, 1, '#ffffff'); }
          else { if (i % 3) continue; const c = ['#c83a4a', '#3a6ad0', '#e0c050', '#4aa060', '#f0f0f0'][Math.floor(rr * 5)]; R(x, 2 + i * 2, yy, 5, 3, c); R(x, 2 + i * 2, yy, 5, 1, shade(c, 0.3)); R(x, 6 + i * 2, yy + 1, 1, 1, shade(c, -0.3)); }
        }
      }
      break;
    }
    case 'kraeuter':
      R(x, 0, 2, 16, 1, '#5a3a20');
      for (let i = 0; i < 4; i++) { const hx = 1 + i * 4, c = ['#5a8a3a', '#8a7a3a', '#3a6a3a', '#e8e0c8'][(i + v) % 4]; R(x, hx + 1, 3, 1, 2, '#6a4a2a'); R(x, hx, 5, 3, 5, c); R(x, hx + 1, 10, 1, 2, shade(c, -0.3)); }
      break;
    case 'waffen':
      R(x, 1, 3, 14, 2, '#5a3a20'); R(x, 1, 11, 14, 2, '#5a3a20');
      R(x, 3, 1, 1, 13, '#c8d0dc'); R(x, 3, 1, 1, 1, '#ffffff'); R(x, 2, 10, 3, 1, '#c8a040');
      R(x, 7, 2, 2, 12, '#9aa4b0'); R(x, 7, 2, 1, 12, '#dfe6ee'); R(x, 6, 11, 4, 1, '#c8a040'); R(x, 7, 12, 2, 2, '#6b4424');
      R(x, 12, 4, 1, 10, '#6b4424'); R(x, 10, 3, 4, 3, '#8a929e'); R(x, 10, 3, 1, 3, '#dfe6ee');
      break;
    case 'spiegel':
      ell(x, 8, 7.5, 5, 6.5, '#c8a040'); ell(x, 8, 7.5, 4, 5.5, '#9cc8e8'); R(x, 6, 3, 1, 5, '#e8f6ff'); R(x, 7, 4, 1, 2, '#e8f6ff');
      break;
    case 'schrank':
      R(x, 1, 0, 14, 16, '#3a2210'); R(x, 2, 1, 12, 14, '#7a4a28'); R(x, 7, 1, 2, 14, '#3a2210');
      R(x, 3, 2, 3, 12, '#8a5a32'); R(x, 10, 2, 3, 12, '#8a5a32'); R(x, 6, 7, 1, 2, '#e0c060'); R(x, 9, 7, 1, 2, '#e0c060');
      break;
    case 'uhr':
      R(x, 4, 0, 8, 16, '#3a2210'); R(x, 5, 1, 6, 14, '#6a3e20'); ell(x, 8, 4.5, 2.6, 2.6, '#f0e6c8'); R(x, 8, 3, 1, 2, '#1a1010'); R(x, 8, 4, 2, 1, '#1a1010');
      R(x, 7, 9, 2, 5, '#c8a040'); ell(x, 8, 13, 1.4, 1.4, '#e0c060');
      break;
    case 'kamin1': case 'kamin2': {
      const L = ch === 'kamin1';
      R(x, 0, 2, 16, 14, '#6a6a76'); for (let i = 0; i < 4; i++) R(x, 0, 2 + i * 4, 16, 1, '#4a4a56');
      R(x, 0, 1, 16, 2, '#4e321c');
      if (L) { R(x, 5, 6, 11, 10, '#140c0c'); R(x, 8, 11, 8, 5, '#ff7a20'); R(x, 10, 8, 5, 5, '#ffb040'); R(x, 12, 10, 3, 3, '#fff2a0'); R(x, 2, 4, 3, 5, '#c83040'); R(x, 2, 8, 4, 2, '#f0f0f0'); }
      else { R(x, 0, 6, 11, 10, '#140c0c'); R(x, 0, 11, 8, 5, '#ff7a20'); R(x, 1, 8, 5, 5, '#ffb040'); R(x, 1, 10, 3, 3, '#fff2a0'); R(x, 11, 4, 3, 5, '#2a8a4a'); R(x, 10, 8, 4, 2, '#f0f0f0'); }
      break;
    }
    case 'esse1': case 'esse2': {
      const L = ch === 'esse1';
      R(x, 0, 3, 16, 13, '#4a4048'); for (let i = 0; i < 3; i++) R(x, 0, 3 + i * 4, 16, 1, '#2e262c');
      R(x, L ? 3 : 0, 7, 13, 6, '#1a0e0a'); for (let i = 0; i < 6; i++) R(x, (L ? 4 : 0) + i * 2, 9 + (i % 2), 2, 2, i % 2 ? '#ff5a10' : '#ffa030');
      R(x, L ? 3 : 0, 1, 13, 2, '#2a2228');
      if (!L) { R(x, 11, 10, 5, 4, '#6a4a2a'); R(x, 12, 11, 3, 2, '#8a6a3a'); }
      break;
    }
    case 'bett1': // Kopfende mit Kissen
      R(x, 1, 1, 14, 15, '#4a2c16'); R(x, 2, 2, 12, 14, '#e8e0d0'); R(x, 3, 3, 10, 5, '#ffffff'); R(x, 3, 7, 10, 1, '#d0c8b8');
      R(x, 2, 10, 12, 6, '#3a6ab8'); R(x, 2, 10, 12, 1, '#6a9ae0');
      break;
    case 'bett2': // Fußende mit Decke
      R(x, 1, 0, 14, 15, '#4a2c16'); R(x, 2, 0, 12, 13, '#3a6ab8'); for (let i = 0; i < 3; i++) R(x, 2, 2 + i * 4, 12, 1, '#2a5aa0');
      R(x, 4, 4, 2, 2, '#f0c040'); R(x, 9, 8, 2, 2, '#f0c040'); R(x, 1, 13, 14, 2, '#3a2010');
      break;
    case 'tisch': case 'kerze':
      shadow(7); R(x, 2, 12, 2, 3, '#3a2210'); R(x, 12, 12, 2, 3, '#3a2210');
      R(x, 1, 4, 14, 9, '#6a3e20'); R(x, 1, 4, 14, 7, '#9a6438'); R(x, 1, 4, 14, 1, '#b07a48');
      if (ch === 'kerze') { R(x, 7, 2, 2, 5, '#f0e8d8'); R(x, 7, 0, 2, 2, '#ffb040'); R(x, 7, 1, 1, 1, '#fff4a0'); R(x, 6, 7, 4, 1, '#c8a040'); }
      else if (v % 2) { ell(x, 5, 7, 2.2, 1.6, '#e8e0d0'); R(x, 10, 6, 3, 3, '#8a5a30'); R(x, 10, 6, 3, 1, '#c09060'); }
      else { R(x, 4, 6, 4, 3, '#c83040'); R(x, 9, 7, 3, 2, '#e8c070'); }
      break;
    case 'stuhl':
      shadow(5); R(x, 4, 4, 8, 3, '#5a3418'); R(x, 4, 3, 8, 1, '#7a4a24'); R(x, 4, 7, 8, 5, '#8a5a30'); R(x, 4, 7, 8, 1, '#a87040'); R(x, 4, 12, 1, 3, '#3a2210'); R(x, 11, 12, 1, 3, '#3a2210');
      break;
    case 'hocker':
      shadow(5); ell(x, 8, 9, 4.5, 2.6, '#6a3e20'); ell(x, 8, 8.5, 4, 2, '#9a6438'); R(x, 5, 11, 1, 4, '#3a2210'); R(x, 10, 11, 1, 4, '#3a2210');
      break;
    case 'kessel':
      shadow(7); ell(x, 8, 10, 7, 5, '#1a1a20'); ell(x, 8, 9, 6.4, 4.2, '#2e2e36'); ell(x, 8, 7.6, 5.4, 2.2, '#3aa84a'); ell(x, 7, 7.2, 3, 1, '#7aea7a');
      R(x, 5, 6, 2, 1, '#bfffbf'); R(x, 10, 7, 1, 1, '#bfffbf'); R(x, 3, 14, 2, 2, '#1a1a20'); R(x, 11, 14, 2, 2, '#1a1a20');
      break;
    case 'theke':
      R(x, 0, 3, 16, 13, '#5a3418'); R(x, 0, 3, 16, 4, '#a87040'); R(x, 0, 3, 16, 1, '#c89060'); R(x, 0, 7, 16, 1, '#3a2010');
      for (let i = 0; i < 4; i++) R(x, 1 + i * 4, 8, 2, 7, '#6a4022');
      if (v === 1) { R(x, 3, 1, 3, 3, '#c8c8d0'); R(x, 4, 0, 1, 1, '#e8e8f0'); } else if (v === 2) R(x, 9, 1, 4, 3, '#e8c070');
      break;
    case 'trog':
      shadow(7); R(x, 1, 5, 14, 9, '#4a2c16'); R(x, 2, 6, 12, 6, '#2a4a7a'); R(x, 3, 7, 6, 1, '#6a9ad0'); R(x, 1, 5, 14, 1, '#6a4224');
      break;
    case 'puppe':
      shadow(5); R(x, 7, 12, 2, 3, '#3a2210'); R(x, 4, 14, 8, 1, '#3a2210');
      R(x, 5, 4, 6, 8, '#c83a5a'); R(x, 4, 8, 8, 4, '#c83a5a'); R(x, 5, 4, 6, 1, '#f0f0f0'); R(x, 4, 11, 8, 1, '#f0f0f0'); R(x, 6, 6, 1, 4, '#e8667a');
      ell(x, 8, 2.5, 2, 2, '#d8c8a8');
      break;
    case 'naehtisch':
      shadow(7); R(x, 2, 12, 2, 3, '#3a2210'); R(x, 12, 12, 2, 3, '#3a2210'); R(x, 1, 4, 14, 8, '#9a6438'); R(x, 1, 4, 14, 1, '#b07a48');
      R(x, 2, 5, 7, 5, '#3a6ad0'); R(x, 2, 5, 7, 1, '#6a9ae0'); R(x, 10, 5, 1, 4, '#c8c8d0'); R(x, 12, 5, 1, 4, '#c8c8d0'); R(x, 10, 9, 3, 1, '#c83040'); ell(x, 12, 10.5, 1.4, 1.2, '#e0c050');
      break;
    case 'pflanze':
      shadow(5); R(x, 5, 10, 6, 5, '#a8583a'); R(x, 4, 10, 8, 1, '#c87050');
      ell(x, 8, 7, 5, 4, '#2a6a3a'); ell(x, 6, 5, 2.4, 2.4, '#3a8a4a'); ell(x, 10, 6, 2.4, 2, '#3a8a4a'); R(x, 8, 2, 1, 3, '#3a8a4a');
      break;
    case 'baeumchen':
      shadow(5); R(x, 6, 12, 4, 3, '#a8583a');
      for (let yy = 1; yy < 12; yy++) { const hw = Math.round(yy * 0.45); R(x, 8 - hw, yy, hw * 2 + 1, 1, '#1d5236'); }
      R(x, 7, 0, 2, 2, '#ffd84a'); R(x, 6, 5, 1, 1, '#e03040'); R(x, 9, 7, 1, 1, '#f0c040'); R(x, 5, 10, 1, 1, '#4a8ae0'); R(x, 10, 10, 1, 1, '#e03040'); R(x, 8, 9, 1, 1, '#ffffff');
      break;
    case '_': R(x, 0, 0, 16, 16, '#000'); break;
    default: R(x, 0, 0, 16, 16, '#f0f');
  }
}

// ================================================================ SPRITES
// pose: 0 normal, 1 Arme/Waffe hoch (Ausholen), 2 Arme nach vorn (Schlag)
// coat / scarf / hat: Kleidung der Heldin (siehe heroLook)
function humanFrame(dir, f, o) {
  return mk(16, 16, x => {
    const P = (a, b, w, h, c) => R(x, a, b, w, h, c);
    const coat = o.coat, pose = o.pose || 0;
    const sk = o.skin, hr = o.hair, tp = coat ? coat.col : o.top, pt = o.pants, sh = o.shoes || '#2a1a10';
    const tpD = shade(tp, -0.3), skD = shade(sk, -0.15), hrL = shade(hr, 0.2), belt = shade(pt, -0.3);
    const eye = o.eyeCol || '#1a1020', eyeD = o.eyeCol ? shade(o.eyeCol, -0.45) : eye;
    const hooded = o.hairStyle === 'hood' && o.eyeCol, face = hooded ? '#120c18' : sk;
    const tusk = '#efe6cc', horn = '#d8d0b8', metal = '#9aa0aa', edge = '#e2e8ee', wood = '#5a3a1c';
    const hat = side => {
      const h = o.hat; if (!h) return;
      const c = h.col, cD = shade(c, -0.28), cL = shade(c, 0.22), c2 = h.col2 || '#f4f4f4';
      if (h.stil === 'muetze') {
        if (!side) { P(7, 0, 2, 1, c2); P(5, 1, 6, 1, c); P(4, 2, 8, 1, c); P(4, 3, 8, 1, cD); P(5, 1, 2, 1, cL); }
        else { P(8, 0, 2, 1, c2); P(6, 1, 5, 1, c); P(5, 2, 7, 1, c); P(5, 3, 7, 1, cD); }
      } else if (h.stil === 'zipfel') {
        if (!side) { P(4, 1, 8, 2, c); P(6, 0, 4, 1, c); P(5, 1, 2, 1, cL); P(10, 0, 2, 1, cD); P(12, 1, 1, 2, cD); P(12, 3, 2, 2, c2); P(4, 3, 8, 1, c2); }
        else { P(5, 1, 7, 2, c); P(6, 0, 5, 1, c); P(4, 1, 1, 2, cD); P(3, 3, 2, 2, c2); P(5, 3, 7, 1, c2); }
      } else if (h.stil === 'fell') {
        if (!side) { P(4, 0, 8, 4, c); P(4, 3, 8, 1, cD); P(3, 3, 1, 3, c); P(12, 3, 1, 3, c); P(5, 0, 2, 1, cL); P(9, 1, 1, 1, cD); P(6, 2, 1, 1, cD); }
        else { P(5, 0, 7, 4, c); P(5, 3, 7, 1, cD); P(5, 3, 2, 3, c); P(6, 0, 2, 1, cL); P(9, 1, 1, 1, cD); }
      } else {
        if (!side) { P(4, 1, 8, 3, c); P(5, 0, 6, 1, c); P(4, 3, 8, 1, cD); P(7, 0, 2, 4, cL); }
        else { P(5, 1, 7, 3, c); P(6, 0, 5, 1, c); P(5, 3, 7, 1, cD); P(10, 4, 1, 2, cD); P(7, 0, 2, 3, cL); }
      }
    };
    if (dir === 'down' || dir === 'up') {
      if (o.robe) {
        P(4, 8, 8, 6, tp); P(4, 13, 8, 1, tpD); P(5, 14, 2, 1, sh); P(9, 14, 2, 1, sh);
        if (f === 1) P(5, 13, 2, 2, tpD); if (f === 2) P(9, 13, 2, 2, tpD);
      } else {
        P(5, 12, 6, 1, pt);
        if (f === 1) { P(5, 13, 2, 1, sh); P(9, 13, 2, 1, pt); P(9, 14, 2, 1, sh); }
        else if (f === 2) { P(5, 13, 2, 1, pt); P(5, 14, 2, 1, sh); P(9, 13, 2, 1, sh); }
        else { P(5, 13, 2, 1, pt); P(9, 13, 2, 1, pt); P(5, 14, 2, 1, sh); P(9, 14, 2, 1, sh); }
        P(5, 8, 6, 4, tp); if (!coat) P(5, 11, 6, 1, belt);
      }
      if (coat) {
        P(5, 12, 6, 1, tp);
        if (coat.stil === 'harnisch') { P(5, 11, 6, 1, shade(tp, -0.45)); P(7, 11, 2, 1, '#d0b050'); for (let i = 0; i < 3; i++) P(dir === 'down' ? 5 + i : 10 - i, 8 + i, 1, 1, coat.trim); P(4, 8, 2, 1, coat.trim); P(10, 8, 2, 1, coat.trim); }
        else { P(5, 8, 6, 1, coat.trim); P(5, 12, 6, 1, coat.trim); if (dir === 'down') { P(7, 9, 2, 3, shade(tp, -0.16)); P(8, 9, 1, 3, coat.trim); } }
      }
      if (o.skel) { P(6, 9, 4, 1, tpD); P(6, 11, 4, 1, tpD); P(7, 8, 2, 4, shade(tp, -0.12)); }
      if (pose === 2) {
        if (dir === 'down') { P(4, 9, 2, 2, tpD); P(10, 9, 2, 2, tpD); P(5, 11, 2, 1, sk); P(9, 11, 2, 1, sk); }
        else { P(4, 8, 1, 2, tpD); P(11, 8, 1, 2, tpD); }
      } else if (pose === 0) {
        P(4, 8, 1, 3, tpD); P(11, 8, 1, 3, tpD);
        P(4, f === 1 ? 10 : 11, 1, 1, sk); P(11, f === 2 ? 10 : 11, 1, 1, sk);
      }
      if (o.cape) {
        const c = o.cape, cD = shade(c, -0.3);
        if (dir === 'down') { P(3, 8, 1, 6, c); P(12, 8, 1, 6, c); P(3, 13, 1, 1, cD); P(12, 13, 1, 1, cD); P(4, 8, 8, 1, c); P(7, 8, 2, 1, '#d8b040'); }
        else { P(4, 8, 8, 6, c); P(4, 8, 8, 1, cD); P(5, 13, 6, 1, cD); P(6, 9, 1, 4, shade(c, 0.15)); }
      }
      if (dir === 'down') {
        P(5, 3, 6, 5, face); P(5, 7, 6, 1, hooded ? face : skD);
        if (o.skel) { P(6, 4, 2, 2, '#000'); P(9, 4, 2, 2, '#000'); if (o.eyeCol) { P(6, 5, 1, 1, eye); P(10, 5, 1, 1, eye); } P(7, 7, 3, 1, '#8a8270'); }
        else { P(6, 5, 1, 1, eye); P(9, 5, 1, 1, eye); P(6, 6, 1, 1, eyeD); P(9, 6, 1, 1, eyeD); if (!hooded) P(7, 7, 2, 1, shade(sk, -0.25)); }
        if (o.tusks) { P(7, 7, 2, 1, '#2a1a10'); P(6, 7, 1, 1, tusk); P(9, 7, 1, 1, tusk); }
        if (o.beard) P(5, 7, 6, 2, o.beard);
        if (o.scarf) { P(5, 7, 6, 2, o.scarf); P(5, 7, 6, 1, shade(o.scarf, 0.25)); P(9, 9, 2, 2, shade(o.scarf, -0.12)); }
        if (o.hairStyle === 'hood') { P(4, 1, 8, 3, hr); P(4, 3, 1, 6, hr); P(11, 3, 1, 6, hr); P(5, 1, 6, 1, hrL); }
        else if (o.hairStyle === 'helm') {
          P(4, 1, 8, 3, hr); P(4, 4, 1, 2, hr); P(11, 4, 1, 2, hr); P(5, 1, 6, 1, hrL); P(4, 3, 8, 1, shade(hr, -0.3)); P(7, 4, 2, 1, hr);
          P(3, 0, 1, 2, horn); P(12, 0, 1, 2, horn);
        } else if (o.hairStyle !== 'bald') {
          P(5, 1, 6, 1, hr); P(4, 2, 8, 2, hr); P(4, 4, 1, 2, hr); P(11, 4, 1, 2, hr); P(5, 4, 2, 1, hr); P(9, 4, 2, 1, hr); P(6, 2, 3, 1, hrL);
          if (o.hairStyle === 'long') { P(3, 3, 2, 7, hr); P(11, 3, 2, 7, hr); P(3, 9, 1, 1, shade(hr, -0.25)); P(12, 9, 1, 1, shade(hr, -0.25)); }
        } else { P(5, 1, 6, 2, sk); P(4, 2, 8, 2, sk); }
      } else {
        if (o.hairStyle === 'bald') { P(5, 1, 6, 7, sk); P(4, 2, 8, 5, sk); }
        else if (o.hairStyle === 'helm') { P(5, 3, 6, 5, sk); P(4, 1, 8, 5, hr); P(5, 1, 6, 1, hrL); P(4, 5, 8, 1, shade(hr, -0.3)); P(3, 0, 1, 2, horn); P(12, 0, 1, 2, horn); }
        else {
          P(5, 1, 6, 1, hr); P(4, 2, 8, 6, hr); P(6, 2, 3, 1, hrL);
          if (o.hairStyle === 'short') P(6, 7, 4, 1, sk);
          if (o.hairStyle === 'long') { P(4, 7, 8, 4, hr); P(5, 11, 6, 1, shade(hr, -0.2)); }
          if (o.hairStyle === 'hood') P(4, 7, 8, 2, hr);
        }
      }
      if (o.staff) { P(12, 2, 1, 12, '#3a2a1a'); P(11, 1, 3, 2, '#c08cff'); P(12, 1, 1, 1, '#f0e0ff'); }
      if (o.axe && pose === 0) {
        if (dir === 'down') { P(12, 5, 1, 9, wood); P(13, 5, 2, 4, metal); P(14, 5, 1, 4, edge); }
        else { P(3, 5, 1, 9, wood); P(1, 5, 2, 4, metal); P(1, 5, 1, 4, edge); }
      }
      hat(false);
      if (pose === 1) { P(3, 4, 1, 5, tpD); P(12, 4, 1, 5, tpD); P(3, 3, 1, 1, sk); P(12, 3, 1, 1, sk); }
    } else {
      if (o.robe) {
        P(5, 8, 6, 6, tp); P(5, 13, 6, 1, tpD);
        if (f === 0) P(6, 14, 4, 1, sh); else { P(4, 14, 3, 1, sh); P(9, 14, 3, 1, sh); }
      } else {
        if (f === 0) { P(6, 12, 4, 2, pt); P(6, 14, 4, 1, sh); }
        else { P(6, 12, 4, 1, pt); P(5, 13, 2, 1, pt); P(9, 13, 2, 1, pt); P(4, 14, 2, 1, sh); P(10, 14, 2, 1, sh); if (f === 2) P(5, 13, 2, 1, shade(pt, -0.25)); }
        P(6, 8, 4, 4, tp); if (!coat) P(6, 11, 4, 1, belt);
      }
      if (coat) {
        P(6, 12, 4, 1, tp);
        if (coat.stil === 'harnisch') { P(6, 11, 4, 1, shade(tp, -0.45)); P(6, 8, 4, 1, coat.trim); }
        else { P(6, 8, 4, 1, coat.trim); P(6, 12, 4, 1, coat.trim); P(9, 9, 1, 3, coat.trim); }
      }
      if (o.cape) { P(4, 8, 2, 6, o.cape); P(4, 13, 2, 1, shade(o.cape, -0.3)); P(6, 8, 3, 1, o.cape); }
      if (pose === 0) { const ax = f === 1 ? 8 : f === 2 ? 6 : 7; P(ax, 8, 2, 3, tpD); P(ax, 11, 2, 1, sk); }
      else if (pose === 2) { P(9, 9, 4, 2, tpD); P(13, 9, 1, 2, sk); }
      P(6, 3, 5, 5, face); P(11, 5, 1, 1, face);
      if (o.skel) { P(8, 4, 2, 2, '#000'); if (o.eyeCol) P(9, 5, 1, 1, eye); }
      else { P(9, 5, 1, 1, eye); P(9, 6, 1, 1, eyeD); }
      if (o.tusks) P(10, 7, 1, 1, tusk);
      if (o.beard) P(7, 7, 4, 2, o.beard);
      if (o.scarf) { P(6, 7, 6, 2, o.scarf); P(6, 7, 6, 1, shade(o.scarf, 0.25)); P(5, 9, 2, 2, shade(o.scarf, -0.12)); }
      if (o.hairStyle === 'hood') { P(5, 1, 6, 3, hr); P(5, 3, 2, 6, hr); P(6, 1, 4, 1, hrL); }
      else if (o.hairStyle === 'helm') { P(5, 1, 6, 3, hr); P(5, 4, 2, 2, hr); P(6, 1, 4, 1, hrL); P(5, 3, 6, 1, shade(hr, -0.3)); P(10, 0, 1, 2, horn); P(5, 0, 1, 1, horn); }
      else if (o.hairStyle !== 'bald') {
        P(6, 1, 5, 1, hr); P(5, 2, 6, 2, hr); P(5, 4, 2, 3, hr); P(7, 2, 3, 1, hrL);
        if (o.hairStyle === 'long') { P(4, 3, 3, 7, hr); P(4, 9, 2, 1, shade(hr, -0.25)); }
      } else { P(6, 1, 5, 2, sk); P(5, 2, 1, 4, sk); }
      if (o.staff) { P(11, 2, 1, 12, '#3a2a1a'); P(10, 1, 3, 2, '#c08cff'); }
      if (o.axe && pose === 0) { P(11, 6, 1, 8, wood); P(12, 5, 3, 3, metal); P(14, 5, 1, 3, edge); }
      hat(true);
      if (pose === 1) { P(5, 3, 2, 5, tpD); P(5, 2, 2, 1, sk); }
    }
  });
}
// Frames je Richtung: 0-2 Laufen, 3 Ausholen, 4 Zuschlagen
function humanSet(o) {
  const set = {};
  for (const d of ['down', 'up', 'right']) {
    set[d] = [0, 1, 2].map(f => outline(humanFrame(d, f, o)));
    for (const p of [1, 2]) set[d].push(outline(humanFrame(d, 0, Object.assign({}, o, { pose: p }))));
  }
  set.left = set.right.map(mirror);
  return set;
}

// Wolf in Seitenansicht (schaut nach links). f: 0 stehen, 1 laufen, 2 Sprung, 3 geduckt, 4 heulen
function wolfFrame(f, c, k = 1) {
  return mk(16 * k, 16 * k, x => {
    const P = (a, b, w, h, col) => R(x, a * k, b * k, w * k, h * k, col);
    const dy = f === 3 ? 2 : f === 2 ? -1 : 0, hy = f === 4 ? -3 : 0;
    // Beine
    const legs = f === 1 ? [[4, 12], [8, 13], [10, 13], [14, 12]] : f === 3 ? [[5, 14], [7, 14], [11, 14], [13, 14]] : [[5, 12], [7, 12], [11, 12], [13, 12]];
    if (f === 2) { P(1, 9, 3, 1, c.d); P(2, 10, 3, 1, c.f); P(12, 11, 3, 1, c.d); P(13, 12, 3, 1, c.f); }
    else for (const [lx, ly] of legs) { P(lx, 11 + dy, 1, 15 - (11 + dy), lx % 2 ? c.s : c.d); P(lx, 14, 1, 1, c.d); }
    // Schwanz
    if (f === 2) P(14, 7 + dy, 2, 2, c.f); else { P(13, 7 + dy, 2, 2, c.f); P(14, 6 + dy, 2, 2, c.f); P(15, 5 + dy, 1, 1, c.l); }
    // Körper
    ell(x, 9 * k, (9 + dy) * k, 5 * k, 3 * k, c.f);
    ell(x, 9 * k, (8 + dy) * k, 4.2 * k, 1.4 * k, c.l);
    P(6, 11 + dy, 7, 1, c.s);
    P(7, 6 + dy, 1, 1, c.d); P(9, 6 + dy, 1, 1, c.d); P(11, 6 + dy, 1, 1, c.d);
    // Kopf
    const hx = 0, hyy = dy + hy;
    ell(x, (4.5 + hx) * k, (7 + hyy) * k, 2.8 * k, 2.6 * k, c.f);
    if (f === 4) { P(2, 2 + dy, 2, 3, c.f); P(2, 2 + dy, 1, 1, '#1a1020'); P(4, 1 + dy, 1, 2, c.s); }
    else {
      P(0, 7 + hyy, 3, 2, c.f); P(0, 7 + hyy, 1, 1, '#1a1020');
      P(4, 3 + hyy, 1, 2, c.f); P(6, 3 + hyy, 1, 2, c.s);
      if (f === 2) { P(1, 9 + hyy, 3, 1, '#3a0a10'); P(1, 9 + hyy, 1, 1, '#ffffff'); P(3, 9 + hyy, 1, 1, '#ffffff'); }
      else P(1, 9 + hyy, 3, 1, c.s);
    }
    P(3, 6 + hyy, 1, 1, c.e);
    if (c.frost) { P(8, 5 + dy, 1, 2, c.frost); P(10, 5 + dy, 1, 1, c.frost); P(12, 6 + dy, 1, 1, c.frost); P(6, 5 + hyy, 1, 1, c.frost); }
  });
}
function wolfSet(c, k = 1, n = 4) {
  const left = [];
  for (let f = 0; f < n; f++) left.push(outline(wolfFrame(f, c, k)));
  return { left, right: left.map(mirror) };
}

function trollFrame(f) {
  return outline(mk(32, 32, x => {
    const sk = '#8298b2', skD = '#5c6e88', skL = '#a8bcd2', ice = '#d8f4ff', fur = '#5a4632', furD = '#3e2e20';
    const st = f ? 1 : 0;
    R(x, 9, 24, 5, 6 - st, skD); R(x, 18, 24, 5, 5 + st, skD);
    R(x, 8, 29 - st, 7, 2, '#3e4a5e'); R(x, 17, 28 + st, 7, 2, '#3e4a5e');
    ell(x, 16, 17, 10, 8.5, sk); ell(x, 15, 14, 7, 4.5, skL); ell(x, 16, 21, 7, 3, skD);
    R(x, 9, 20, 14, 5, fur); R(x, 9, 24, 14, 1, furD);
    for (let i = 0; i < 7; i++) R(x, 9 + i * 2, 25, 1, 1 + (i % 2), furD);
    R(x, 2, 10, 5, 11, skD); R(x, 25, 10, 5, 11, skD); R(x, 3, 10, 2, 9, sk); R(x, 26, 10, 2, 9, sk);
    ell(x, 4.5, 23 - st, 3.4, 3, sk); ell(x, 27.5, 22 + st, 3.4, 3, sk);
    ell(x, 16, 7.5, 6, 5, sk); R(x, 11, 9, 10, 3, skD); R(x, 11, 5, 10, 2, skD);
    R(x, 12, 7, 2, 1, '#ffd040'); R(x, 18, 7, 2, 1, '#ffd040');
    R(x, 13, 11, 6, 1, '#2a1a20'); R(x, 12, 10, 1, 2, '#efe6cc'); R(x, 19, 10, 1, 2, '#efe6cc');
    R(x, 6, 6, 2, 5, ice); R(x, 7, 4, 1, 2, ice); R(x, 24, 6, 2, 5, ice); R(x, 24, 4, 1, 2, ice);
    R(x, 15, 1, 2, 3, ice); R(x, 10, 3, 1, 2, ice); R(x, 21, 3, 1, 2, ice); R(x, 7, 6, 1, 1, '#ffffff'); R(x, 25, 6, 1, 1, '#ffffff');
  }));
}

function slimeFrames(c1, c2, c3) {
  return [0, 1].map(f => outline(mk(16, 16, x => {
    if (f === 0) { ell(x, 8, 10, 6.5, 5, c1); ell(x, 8, 9.6, 5.5, 4, c2); }
    else { ell(x, 8, 11, 7.5, 4, c1); ell(x, 8, 10.6, 6.5, 3, c2); }
    const y = f ? 9 : 8;
    R(x, 5, y, 2, 1, c3); R(x, 5, y + 1, 1, 1, c3);
    R(x, 6, y + 2, 1, 2, '#1a1020'); R(x, 10, y + 2, 1, 2, '#1a1020');
  })));
}

const SPR = {}, ICON = {};
function buildSprites() {
  for (const k in LOOKS) SPR[k] = humanSet(LOOKS[k]);
  SPR.slime = slimeFrames('#2a4a6a', '#5a8ab8', '#d0f0ff');
  SPR.wolf = wolfSet({ f: '#9aa4b6', l: '#c8d0dc', s: '#6e788c', d: '#424a5c', e: '#ff3030' });
  SPR.alpha = wolfSet({ f: '#56607a', l: '#8a96ae', s: '#3c4458', d: '#23283a', e: '#ff2020', frost: '#dff4ff' }, 2, 5);
  SPR.troll = [0, 1].map(trollFrame);
  SPR.bat = [0, 1].map(f => outline(mk(16, 16, x => {
    const c = '#2c3652', d = '#161c30', m = '#3e4c72';
    ell(x, 8, 8, 3, 3, c);
    if (f === 0) { R(x, 1, 3, 2, 2, d); R(x, 2, 4, 3, 3, m); R(x, 4, 6, 2, 2, c); R(x, 13, 3, 2, 2, d); R(x, 11, 4, 3, 3, m); R(x, 10, 6, 2, 2, c); R(x, 2, 4, 1, 1, '#bfe8ff'); R(x, 13, 4, 1, 1, '#bfe8ff'); }
    else { R(x, 0, 9, 3, 2, d); R(x, 2, 8, 4, 2, m); R(x, 13, 9, 3, 2, d); R(x, 10, 8, 4, 2, m); R(x, 1, 9, 1, 1, '#bfe8ff'); R(x, 14, 9, 1, 1, '#bfe8ff'); }
    R(x, 6, 4, 1, 2, c); R(x, 9, 4, 1, 2, c); R(x, 7, 7, 1, 1, '#80e8ff'); R(x, 9, 7, 1, 1, '#80e8ff'); R(x, 7, 10, 1, 1, '#fff'); R(x, 9, 10, 1, 1, '#fff');
  })));
  SPR.wraith = [0, 1].map(f => outline(mk(16, 16, x => {
    const c = '#241a34', d = '#0c0814', l = '#3a2c50';
    R(x, 4, 3, 8, 9, c); R(x, 3, 6, 10, 6, c); R(x, 5, 2, 6, 2, c); R(x, 4, 3, 2, 7, l); R(x, 6, 1, 4, 1, c);
    for (let i = 0; i < 5; i++) R(x, 3 + i * 2 + f, 12, 1, 2 + (i % 2), c);
    R(x, 6, 4, 4, 4, d); R(x, 6, 5, 1, 1, '#7af0ff'); R(x, 9, 5, 1, 1, '#7af0ff');
    R(x, 2, 8 + f, 2, 1, '#b8c8d0'); R(x, 12, 9 - f, 2, 1, '#b8c8d0'); R(x, 1, 9 + f, 1, 1, '#b8c8d0'); R(x, 14, 10 - f, 1, 1, '#b8c8d0');
  }), '#05030a'));
  const chest = (open, big) => outline(mk(16, 16, x => {
    const w = '#8a5426', wl = '#a8683a', wd = '#5e3616', g = big ? '#f0c840' : '#d0a030', gd = '#a07818';
    if (!open) {
      R(x, 2, 5, 12, 10, w); R(x, 2, 5, 12, 4, wl); R(x, 2, 9, 12, 1, wd);
      R(x, 2, 5, 1, 10, g); R(x, 13, 5, 1, 10, g); R(x, 2, 5, 12, 1, g); R(x, 2, 14, 12, 1, gd);
      R(x, 7, 8, 2, 3, g); R(x, 7, 9, 2, 1, '#3a2410');
      if (big) { R(x, 4, 8, 2, 3, g); R(x, 10, 8, 2, 3, g); R(x, 4, 9, 2, 1, '#3a2410'); R(x, 10, 9, 2, 1, '#3a2410'); R(x, 3, 6, 10, 1, '#c83030'); R(x, 2, 4, 12, 1, SN); }
    } else {
      R(x, 2, 2, 12, 2, wl); R(x, 2, 4, 12, 3, '#1a1008'); R(x, 2, 7, 12, 8, w); R(x, 2, 9, 12, 1, wd);
      R(x, 2, 7, 1, 8, g); R(x, 13, 7, 1, 8, g); R(x, 2, 14, 12, 1, gd); R(x, 2, 2, 12, 1, g);
    }
  }));
  SPR.chest = [chest(false), chest(true)];
  SPR.bigchest = [chest(false, true), chest(true, true)];
  const leverImg = (on, knob) => outline(mk(16, 16, x => {
    R(x, 4, 11, 8, 4, '#3a3a44'); R(x, 5, 12, 6, 2, '#8a8a96');
    for (let i = 0; i < 6; i++) R(x, on ? 8 + i * 0.6 | 0 : 8 - i * 0.6 | 0, 11 - i, 1, 1, '#6b4424');
    R(x, on ? 10 : 4, 4, 3, 3, knob || (on ? '#40d060' : '#e04040')); R(x, on ? 10 : 4, 4, 1, 1, '#ffffff');
  }));
  SPR.lever = [leverImg(false), leverImg(true)];
  SPR.leverFarbe = {};
  for (const [k, c] of Object.entries(HEBEL_FARBEN)) SPR.leverFarbe[k] = [leverImg(false, c), leverImg(true, c)];
  // Schiebestein
  SPR.block = outline(mk(16, 16, x => {
    R(x, 1, 2, 14, 13, '#5a5a6a'); R(x, 1, 2, 14, 10, '#8a8a9c'); R(x, 1, 2, 14, 1, '#b0b0c2'); R(x, 1, 2, 1, 10, '#a0a0b2');
    R(x, 3, 4, 10, 6, '#7a7a8c'); R(x, 5, 6, 6, 2, '#6a6a7c'); R(x, 1, 1, 14, 2, SN); R(x, 3, 0, 9, 1, SN);
  }));
  // Runenstein (aus / an)
  SPR.rune = [0, 1].map(on => outline(mk(16, 16, x => {
    R(x, 3, 3, 10, 12, '#3a3448'); R(x, 4, 2, 8, 1, '#3a3448'); R(x, 4, 3, 8, 11, on ? '#4a6080' : '#5a5470'); R(x, 4, 3, 2, 11, on ? '#5a7090' : '#6a6480');
    const c = on ? '#8af8ff' : '#2a2438';
    R(x, 7, 5, 2, 7, c); R(x, 5, 7, 6, 1, c); R(x, 6, 10, 1, 2, c); R(x, 9, 10, 1, 2, c);
    if (on) { R(x, 7, 5, 1, 1, '#ffffff'); R(x, 3, 14, 10, 1, '#4ad8ff'); }
  })));
  // Kristallschalter: rot oder blau
  SPR.kristall = ['#e8566a', '#6a98f0'].map(c => outline(mk(16, 16, x => {
    R(x, 4, 12, 8, 3, '#3a3448'); R(x, 5, 11, 6, 1, '#5a5470');
    for (let i = 0; i < 9; i++) { const hw = i < 4 ? i + 1 : 8 - i; R(x, 8 - hw, 2 + i, hw * 2, 1, i % 3 === 0 ? shade(c, 0.3) : c); }
    R(x, 6, 4, 1, 3, '#ffffff'); R(x, 9, 6, 2, 3, shade(c, -0.35));
  })));
  // Wächterstein (setzt Schiebesteine zurück)
  SPR.waechter = outline(mk(16, 16, x => {
    R(x, 3, 12, 10, 3, '#3a3448'); R(x, 4, 3, 8, 9, '#6a6480'); R(x, 5, 2, 6, 1, '#6a6480'); R(x, 4, 3, 2, 9, '#7a7490');
    R(x, 6, 5, 4, 4, '#2a2438'); R(x, 7, 6, 2, 2, '#c060ff'); R(x, 5, 1, 6, 2, SN);
  }));

  const K = '#1a0f14';
  const heart = ['.kk.kk.', 'kRRkRWk', 'kRRRRRk', '.kRRRk.', '..kRk..', '...k...'];
  ICON.heart = pat(heart, { k: K, R: '#e83a4a', W: '#ffd0d0' });
  ICON.heartHalf = pat(['.kk.kk.', 'kRRkGGk', 'kRRRGGk', '.kRRGk.', '..kRk..', '...k...'], { k: K, R: '#e83a4a', G: '#5a4650' });
  ICON.heartEmpty = pat(heart, { k: K, R: '#5a4650', W: '#5a4650' });
  // Herzanzeige mit Viertelherzen: ICON.hud[0..4] = 0 bis 4 Viertel gefüllt (verliert oben rechts zuerst)
  const heart9 = ['.kk...kk.', 'kWRk.kRRk', 'kRRRkRRRk', 'kRRRRRRRk', '.kRRRRRk.', '..kRRRk..', '...kRk...', '....k....'];
  const quarter = (r, c) => (r <= 2 ? (c <= 3 ? 'TL' : 'TR') : (c <= 4 ? 'BL' : 'BR'));
  ICON.hud = [0, 1, 2, 3, 4].map(n => {
    const keep = ['TL', 'BL', 'BR', 'TR'].slice(0, n);
    return pat(heart9.map((row, r) => row.replace(/[RW]/g, (ch, c) => (keep.includes(quarter(r, c)) ? ch : 'G'))), { k: K, R: '#e83a4a', W: '#ffd0d0', G: '#5a4650' });
  });
  const orb = ['..kkk..', '.kYYYk.', 'kYWYYOk', 'kYYYYOk', 'kYYYOOk', '.kOOOk.', '..kkk..'];
  ICON.coin = pat(orb, { k: '#3a2a08', Y: '#f0c830', W: '#fff8c0', O: '#c08a18' });
  ICON.mana = pat(orb, { k: '#0a1a3a', Y: '#4aa0ff', W: '#d0f0ff', O: '#2a6ad0' });
  const key = ['.kkk..........', 'kYYYk.........', 'kYkYkkkkkkkkk.', 'kYkYYYYYYYYYYk', 'kYYYkkkkkkYkYk', '.kkk......k.k.'];
  ICON.key = pat(key, { k: '#3a2a08', Y: '#f8d040' });
  ICON.keyGray = pat(key, { k: '#1a1420', Y: '#4a4458' });
  ICON.smallKey = pat(['.kkk.', 'kYkYk', 'kYYYk', '.kYk.', '.kYk.', '.kYYk', '.kYk.', '.kYYk', '.kkk.'], { k: '#2a1a08', Y: '#d8d8e0' });
  const sword = ['........kk', '.......kBk', '......kBk.', '.....kBk..', '.k..kBk...', '.kkkBk....', '..kHk.....', '.kHkk.....', 'kHk.k.....', 'kk........'];
  ICON.swordWood = pat(sword, { k: K, B: '#c09060', H: '#6b4424' });
  ICON.swordIron = pat(sword, { k: K, B: '#dfe6ee', H: '#6b4424' });
  ICON.swordRune = pat(sword, { k: K, B: '#7af0ff', H: '#4a2a72' });
  const potion = ['..kkk..', '..kWk..', '..kWk..', '.kkWkk.', 'kPPPPPk', 'kPWPPPk', 'kPPPPPk', 'kPPPPPk', '.kkkkk.'];
  ICON.potionRed = pat(potion, { k: K, W: '#d8e8f0', P: '#e04050' });
  ICON.potionBlue = pat(potion, { k: K, W: '#d8e8f0', P: '#3a8ae0' });
  const armor = ['.kk...kk.', 'kAAkkkAAk', 'kAAAAAAAk', '.kAAAAAk.', '.kALAAAk.', '.kAAAAAk.', '.kAAAAAk.', '..kkkkk..'];
  ICON.armorLeather = pat(armor, { k: K, A: '#9a6a3a', L: '#e8e0d0' });
  ICON.armorChain = pat(armor, { k: K, A: '#a0a8b4', L: '#e0e8f0' });
  ICON.fire = pat(['...k...', '..kOk..', '.kOOk..', '.kOYOk.', 'kOYYYOk', 'kOYWYOk', '.kOYOk.', '..kkk..'], { k: '#3a0a04', O: '#ff6a20', Y: '#ffc040', W: '#fff8c0' });
  ICON.light = pat(['...Y...', '.Y.Y.Y.', '..YWY..', 'YYWWWYY', '..YWY..', '.Y.Y.Y.', '...Y...'], { Y: '#ffe060', W: '#ffffff' });
  ICON.heal = pat(['..kkk..', '..kGk..', 'kkkGkkk', 'kGGGGGk', 'kkkGkkk', '..kGk..', '..kkk..'], { k: '#0a2a10', G: '#50e070' });
  ICON.amulet = pat(['k.....k', '.k...k.', '..k.k..', '..kkk..', '.kBBBk.', 'kBWBBBk', '.kBBBk.', '..kkk..'], { k: '#6a5a20', B: '#8ac0ff', W: '#ffffff' });
  ICON.swordFrost = pat(sword, { k: K, B: '#ff9a4a', H: '#3a2a3a' });
  ICON.elixier = pat(potion, { k: K, W: '#d8e8f0', P: '#c060ff' });
  ICON.potionBig = pat(['.kkkkk.', '..kWk..', '.kkWkk.', 'kPPPPPk', 'kPWPPPk', 'kPPPPPk', 'kPPPPPk', 'kPPPPPk', '.kkkkk.'], { k: K, W: '#d8e8f0', P: '#ff5a7a' });
  // Kleidung: Icons werden in der Farbe des Gegenstands erzeugt
  const coat = ['.kk...kk.', 'kSSkkkSSk', 'kAAAWAAAk', '.kAAWAAk.', '.kAAWAAk.', '.kAAWAAk.', '.kSSSSSk.', '..kkkkk..'];
  const scarf = ['.kkkkkk.', 'kAWAAAAk', 'kAAAAAAk', 'kSSSSSSk', 'kAWAAAAk', 'kAAAAAAk', 'kSSSSSSk', '.kkkkkk.'];
  const hats = {
    muetze: ['...kk...', '..kWWk..', '.kkkkkk.', 'kAAAAAAk', 'kALAAAAk', 'kAAAAAAk', 'kWWWWWWk', '.kkkkkk.'],
    zipfel: ['.....kk.', '....kAWk', '...kAk..', '..kAAk..', '.kALAAk.', 'kAAAAAAk', 'kWWWWWWk', '.kkkkkk.'],
    fell:   ['.kkkkkk.', 'kALAAAAk', 'kAAAAAAk', 'kAAAAAAk', 'kSSSSSSk', 'kA.kk.Ak', 'kk....kk', '........'],
    helm:   ['..kkkk..', '.kALAAk.', 'kALAAAAk', 'kAAAAAAk', 'kSSSSSSk', 'kA....Ak', 'kk....kk', '........'],
  };
  ICON.kleidung = id => {
    const it = ITEMS[id]; if (!it) return ICON.coin;
    const key = 'icon_' + id; if (ICON[key]) return ICON[key];
    const A = it.farbe || '#8a5a32', pal = { k: K, A, L: shade(A, 0.3), S: shade(A, -0.3), W: it.saum || it.farbe2 || shade(A, 0.45) };
    let img;
    if (it.typ === 'koerper') img = pat(coat, Object.assign(pal, it.stil === 'harnisch' ? { W: it.saum } : {}));
    else if (it.typ === 'gesicht') img = pat(scarf, Object.assign(pal, { W: shade(A, 0.4), S: shade(A, -0.25) }));
    else img = pat(hats[it.stil] || hats.muetze, pal);
    return (ICON[key] = img);
  };
}
function itemIcon(id) {
  const it = ITEMS[id] || {};
  if (it.typ === 'koerper' || it.typ === 'gesicht' || it.typ === 'kopf') return ICON.kleidung(id);
  return ({
    holzschwert: ICON.swordWood, eisenschwert: ICON.swordIron, runenklinge: ICON.swordRune, frostbrecher: ICON.swordFrost, mondamulett: ICON.amulet,
    feuerball: ICON.fire, licht: ICON.light, heilung: ICON.heal, heiltrank: ICON.potionRed, manatrank: ICON.potionBlue,
    grosser_heiltrank: ICON.potionBig, elixier: ICON.elixier,
  })[id] || ({ waffe: ICON.swordIron, zauber: ICON.light, trank: ICON.potionRed, schmuck: ICON.amulet })[it.typ] || ICON.coin;
}

// Hebelfarben für Reihenfolge-Rätsel
const HEBEL_FARBEN = { rot: '#e04040', blau: '#4070e0', gruen: '#40c050', gelb: '#f0d040' };
// Die Heldin wird mit ihrer aktuellen Kleidung gezeichnet (Körper, Gesicht, Kopf)
function heroLook() {
  const s = G.state || {}, L = Object.assign({}, LOOKS.heldin);
  const k = ITEMS[s.koerper], g = ITEMS[s.gesicht], h = ITEMS[s.kopf];
  if (k) { if (k.stil === 'umhang') L.cape = k.farbe; else L.coat = { col: k.farbe, trim: k.saum || shade(k.farbe, 0.4), stil: k.stil || 'mantel' }; }
  if (g) L.scarf = g.farbe;
  if (h) L.hat = { col: h.farbe, col2: h.farbe2, stil: h.stil };
  return L;
}
function heroSpr() {
  const s = G.state || {}, key = [s.koerper, s.gesicht, s.kopf].join('|');
  if (!SPR._hero || SPR._hero.key !== key) SPR._hero = { key, set: humanSet(heroLook()) };
  return SPR._hero.set;
}
const KLEIDUNG = { koerper: 'Körper', gesicht: 'Gesicht', kopf: 'Kopf' };
function schutzWert(s) { return ((ITEMS[s.koerper] || {}).schutz || 0) + ((ITEMS[s.kopf] || {}).schutz || 0); }

// ================================================================ SOUND
const SONGS = {
  dorf: { bpm: 104,
    mel: 'E4 G4 C5 - B4 - G4 - A4 - F4 A4 G4 - - - E4 G4 C5 - D5 - C5 B4 A4 - G4 F4 E4 - - - F4 A4 C5 - A4 - F4 - G4 B4 D5 - B4 - G4 - E4 G4 C5 - B4 A4 G4 F4 E4 - D4 - C4 - - -',
    bass: 'C3 - G2 - C3 - G2 - F2 - C3 - G2 - B2 - C3 - G2 - E3 - G2 - F2 - G2 - C3 - G2 - F2 - C3 - F2 - C3 - G2 - D3 - G2 - B2 - C3 - E3 - G2 - B2 - C3 - G2 - C3 - - -' },
  wald: { bpm: 120,
    mel: 'A4 - E4 - A4 B4 C5 - B4 - G4 - E4 - - - F4 - A4 - C5 - B4 A4 G#4 - E4 - - - - - A4 - E4 - A4 B4 C5 D5 E5 - D5 C5 B4 - G4 - F4 G4 A4 - G4 F4 E4 D4 E4 - - - A3 - - -',
    bass: 'A2 - A3 - A2 - A3 - E2 - E3 - E2 - E3 - F2 - F3 - F2 - F3 - E2 - E3 - E2 - G#2 - A2 - A3 - A2 - A3 - C3 - C4 - G2 - G3 - D3 - D4 - D3 - B2 - E2 - E3 - A2 - - -' },
  mine: { bpm: 80,
    mel: 'A3 - - C4 E4 - D4 - C4 - B3 - - - - - A3 - - C4 E4 - F4 - E4 - D4 - - - - - D4 - - F4 A4 - G4 - F4 - E4 - - - - - E4 - D4 - C4 - B3 - G#3 - - - - - - -',
    bass: 'A2 - - - - - - - G2 - - - - - - - F2 - - - - - - - E2 - - - - - - - D2 - - - - - - - A2 - - - - - - - F2 - - - - - - - E2 - - - E2 - - -' },
  sumpf: { bpm: 72,
    mel: 'E4 - - - F4 - - - E4 - - - B3 - - - C4 - - - D#4 - - - E4 - - - - - - - G4 - - - F#4 - - - E4 - - - B3 - - - C4 - D4 - D#4 - F#4 - E4 - - - - - - -',
    bass: 'E2 - B2 - E2 - B2 - E2 - B2 - E2 - B2 - A2 - E3 - A2 - E3 - E2 - B2 - E2 - B2 - C3 - G2 - C3 - G2 - E2 - B2 - E2 - B2 - A2 - E3 - B2 - F#3 - E2 - B2 - E2 - - -' },
  boss: { bpm: 150,
    mel: 'A4 A4 C5 A4 D5 C5 A4 G4 A4 A4 E5 D5 C5 B4 A4 - F4 F4 A4 F4 G4 A4 B4 G4 E4 E4 G#4 B4 E5 - - -',
    bass: 'A2 A3 A2 A3 A2 A3 A2 A3 A2 A3 A2 A3 A2 A3 A2 A3 F2 F3 F2 F3 G2 G3 G2 G3 E2 E3 E2 E3 E2 E3 E2 E3' },
  ende: { bpm: 84,
    mel: 'G4 - E4 - C5 - - - B4 A4 G4 - E4 - - - F4 - A4 - D5 - - - C5 B4 C5 - - - - - E5 - D5 - C5 - A4 - G4 - E4 - C4 - - - D4 - F4 - B4 - D5 - C5 - - - - - - -',
    bass: 'C3 - G3 - C4 - G3 - E3 - B3 - E3 - B3 - F3 - C4 - F3 - C4 - C3 - G3 - C4 - G3 - A2 - E3 - A3 - E3 - C3 - G3 - C4 - G3 - G2 - D3 - G3 - D3 - C3 - G3 - C3 - - -' },
};
const NOTE_IDX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function noteFreq(n) { const m = /^([A-G])(#?)(\d)$/.exec(n); if (!m) return 0; const midi = 12 * (+m[3] + 1) + NOTE_IDX[m[1]] + (m[2] ? 1 : 0); return 440 * Math.pow(2, (midi - 69) / 12); }
function parseTrack(str) {
  const tk = str.trim().split(/\s+/), ev = [];
  for (let i = 0; i < tk.length; i++) {
    if (tk[i] === '-' || tk[i] === '.') { ev.push(null); continue; }
    let len = 1; while (tk[i + len] === '-') len++;
    ev.push({ f: noteFreq(tk[i]), len });
  }
  return ev;
}
for (const k in SONGS) { SONGS[k].m = parseTrack(SONGS[k].mel); SONGS[k].b = parseTrack(SONGS[k].bass); }

const Snd = {
  ac: null, on: true, song: null, name: '', step: 0, next: 0,
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    try {
      this.ac = new (window.AudioContext || window.webkitAudioContext)();
      this.out = this.ac.createGain(); this.out.gain.value = 0.55; this.out.connect(this.ac.destination);
      const len = this.ac.sampleRate * 0.5; this.noiseBuf = this.ac.createBuffer(1, len, this.ac.sampleRate);
      const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      setInterval(() => this.tick(), 40);
      if (this.name) this.next = this.ac.currentTime + 0.05;
    } catch (e) { this.ac = null; }
  },
  tone(f, dur, type = 'square', vol = 0.08, t0 = 0, slide = 0) {
    if (!this.ac || !f) return;
    const t = this.ac.currentTime + t0, o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol = 0.1, t0 = 0) {
    if (!this.ac) return;
    const t = this.ac.currentTime + t0, s = this.ac.createBufferSource(), g = this.ac.createGain();
    s.buffer = this.noiseBuf; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(g); g.connect(this.out); s.start(t); s.stop(t + dur);
  },
  sfx(n) {
    if (!this.ac || !this.on) return;
    const T = (f, d, ty, v, t0, sl) => this.tone(f, d, ty, v, t0, sl);
    switch (n) {
      case 'sword': this.noise(0.07, 0.08); T(420, 0.08, 'square', 0.04, 0, 180); break;
      case 'hit': T(240, 0.1, 'square', 0.08, 0, 70); break;
      case 'kill': T(500, 0.2, 'square', 0.07, 0, 60); this.noise(0.15, 0.06); break;
      case 'hurt': T(180, 0.25, 'sawtooth', 0.08, 0, 50); break;
      case 'coin': T(988, 0.06, 'square', 0.05); T(1319, 0.16, 'square', 0.05, 0.06); break;
      case 'heart': T(660, 0.08, 'triangle', 0.1); T(880, 0.12, 'triangle', 0.1, 0.08); break;
      case 'blip': T(560, 0.025, 'square', 0.02); break;
      case 'select': T(760, 0.05, 'square', 0.04); break;
      case 'chest': [523, 659, 784, 1047].forEach((f, i) => T(f, 0.1, 'square', 0.05, i * 0.08)); break;
      case 'fanfare': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => T(f, i === 5 ? 0.5 : 0.12, 'square', 0.06, i * 0.11)); break;
      case 'fire': this.noise(0.25, 0.08); T(200, 0.25, 'sawtooth', 0.04, 0, 600); break;
      case 'light': T(800, 0.5, 'sine', 0.12, 0, 1800); T(1200, 0.4, 'triangle', 0.05, 0.05); break;
      case 'heal': [523, 659, 784, 1047].forEach((f, i) => T(f, 0.15, 'sine', 0.1, i * 0.07)); break;
      case 'door': T(110, 0.3, 'square', 0.08, 0, 70); this.noise(0.2, 0.05); break;
      case 'nope': T(200, 0.08, 'square', 0.05); T(150, 0.14, 'square', 0.05, 0.09); break;
      case 'boom': this.noise(0.45, 0.2); T(90, 0.4, 'sine', 0.2, 0, 30); break;
      case 'pling': T(1600, 0.1, 'triangle', 0.08); T(2100, 0.08, 'triangle', 0.05, 0.04); break;
      case 'magic': T(300, 0.4, 'triangle', 0.06, 0, 900); break;
      case 'jump': T(200, 0.25, 'square', 0.05, 0, 500); break;
      case 'die': [400, 300, 220, 150].forEach((f, i) => T(f, 0.2, 'square', 0.06, i * 0.15)); break;
      case 'bossdie': this.noise(0.8, 0.15); [300, 250, 200, 150, 100].forEach((f, i) => T(f, 0.2, 'square', 0.06, i * 0.12)); break;
      case 'howl': T(330, 0.5, 'triangle', 0.1, 0, 560); T(560, 0.8, 'triangle', 0.09, 0.45, 290); break;
      case 'growl': this.noise(0.22, 0.06); T(95, 0.25, 'sawtooth', 0.06, 0, 60); break;
      case 'swing': this.noise(0.12, 0.07); T(260, 0.12, 'sawtooth', 0.03, 0, 90); break;
      case 'push': this.noise(0.18, 0.05); T(70, 0.18, 'square', 0.05, 0, 55); break;
      case 'click': T(900, 0.04, 'square', 0.05); T(600, 0.06, 'square', 0.04, 0.04); break;
      case 'slide': T(1400, 0.18, 'sine', 0.03, 0, 900); break;
      case 'crystal': T(1200, 0.12, 'triangle', 0.08); T(1800, 0.2, 'triangle', 0.06, 0.06); T(900, 0.2, 'sine', 0.05, 0.12); break;
      case 'wrong': T(300, 0.12, 'square', 0.06); T(220, 0.12, 'square', 0.06, 0.12); T(160, 0.25, 'square', 0.06, 0.24); break;
      case 'solve': [659, 784, 988, 1319].forEach((f, i) => T(f, 0.14, 'triangle', 0.08, i * 0.1)); break;
    }
  },
  play(name) {
    if (this.name === name) return;
    this.name = name; this.song = SONGS[name] || null; this.step = 0;
    if (this.ac) this.next = this.ac.currentTime + 0.08;
  },
  tick() {
    if (!this.ac || !this.song) return;
    const sp = 60 / this.song.bpm / 2;
    if (this.next < this.ac.currentTime - 0.5) this.next = this.ac.currentTime + 0.05;
    while (this.next < this.ac.currentTime + 0.25) {
      if (this.on) {
        const t0 = this.next - this.ac.currentTime;
        const m = this.song.m[this.step % this.song.m.length], b = this.song.b[this.step % this.song.b.length];
        if (m) this.tone(m.f, m.len * sp * 0.92, 'square', 0.035, t0);
        if (b) this.tone(b.f, b.len * sp * 0.95, 'triangle', 0.09, t0);
      }
      this.step++; this.next += sp;
    }
  },
};

// ================================================================ EINGABE
const held = { up: 0, down: 0, left: 0, right: 0, a: 0, b: 0, start: 0 };
const pressed = {};
function press(k) { if (!held[k]) pressed[k] = true; held[k] = 1; }
function release(k) { held[k] = 0; }
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'a', KeyJ: 'a', KeyX: 'b', KeyK: 'b', Enter: 'start', Escape: 'start', KeyM: 'start',
};
addEventListener('keydown', e => { const k = KEYMAP[e.code]; if (!k) return; e.preventDefault(); Snd.init(); if (!e.repeat) press(k); });
addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) release(k); });
addEventListener('blur', () => { for (const k in held) held[k] = 0; });

const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
let firstTouchDone = false;
function firstGesture() {
  // Beim ersten Tippen: Ton starten, auf dem Handy Vollbild + Querformat versuchen
  Snd.init();
  if (firstTouchDone) return; firstTouchDone = true;
  const app = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  if (!IS_TOUCH || app) return;
  try {
    const el = document.documentElement, rq = el.requestFullscreen || el.webkitRequestFullscreen;
    const lock = () => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* egal */ } };
    if (rq) { const pr = rq.call(el, { navigationUI: 'hide' }); if (pr && pr.then) pr.then(lock).catch(() => {}); }
  } catch (e) { /* Vollbild nicht erlaubt */ }
}

(function touch() {
  const zone = document.getElementById('padZone'), dpad = document.getElementById('dpad');
  let pid = null;
  const setDirs = (u, d, l, r) => { [['up', u], ['down', d], ['left', l], ['right', r]].forEach(([k, v]) => v ? press(k) : release(k)); };
  const fromEvent = e => {
    const b = dpad.getBoundingClientRect(), dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2);
    if (Math.hypot(dx, dy) < b.width * 0.12) return setDirs(0, 0, 0, 0);
    const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
    setDirs(a === -1 || a === -2 || a === -3, a === 1 || a === 2 || a === 3, a === 3 || a === 4 || a === -4 || a === -3, a === 0 || a === 1 || a === -1);
  };
  zone.addEventListener('pointerdown', e => {
    e.preventDefault(); firstGesture(); vib();
    if (G.dialog) { press('a'); return; }          // im Dialog: Tippen = weiter
    pid = e.pointerId; capture(zone, pid); dpad.classList.add('on'); fromEvent(e);
  });
  zone.addEventListener('pointermove', e => { if (e.pointerId === pid) fromEvent(e); });
  const end = e => { release('a'); if (e.pointerId === pid) { pid = null; setDirs(0, 0, 0, 0); dpad.classList.remove('on'); } };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  document.querySelectorAll('[data-k]').forEach(el => {
    const k = el.dataset.k;
    el.addEventListener('pointerdown', e => { e.preventDefault(); press(k); el.classList.add('on'); capture(el, e.pointerId); firstGesture(); vib(); });
    const up = () => { release(k); el.classList.remove('on'); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  // Tippen aufs Bild: Dialog weiter / Titel & Ende bestätigen
  cvs.addEventListener('pointerdown', e => {
    e.preventDefault(); firstGesture();
    if (G.mode === 'play' && !G.dialog) return;
    if (G.mode === 'title') {
      const r = cvs.getBoundingClientRect(), y = (e.clientY - r.top) * CH / r.height;
      titleOptions().forEach((o, i) => { if (y >= TITLE_Y + i * 56 - 10 && y < TITLE_Y + i * 56 + 46 && G.title.i !== i) { G.title.i = i; G.title.confirm = false; } });
    }
    press('a');
  });
  cvs.addEventListener('pointerup', () => release('a'));
  document.addEventListener('contextmenu', e => e.preventDefault());
  function vib() { try { navigator.vibrate && navigator.vibrate(8); } catch (e) { /* egal */ } }
  function capture(el, id) { try { el.setPointerCapture(id); } catch (e) { /* egal */ } }
})();

function layout() {
  const vw = innerWidth, vh = innerHeight;
  const nvw = clamp(Math.round(VH * vw / vh / 2) * 2, 240, 400);
  if (nvw !== VW) {
    VW = nvw; CW = VW * S; cvs.width = CW;
    G.lightCanvas = mk(VW, VH); G.lightCtx = G.lightCanvas.getContext('2d');
  }
  let w = vw, h = vw * VH / VW;
  if (h > vh) { h = vh; w = vh * VW / VH; }
  cvs.style.width = Math.floor(w) + 'px'; cvs.style.height = Math.floor(h) + 'px';
  document.body.classList.toggle('portrait', vh > vw * 1.05);
  document.body.classList.toggle('touch', IS_TOUCH);
}
addEventListener('resize', layout);
addEventListener('orientationchange', () => setTimeout(layout, 200));

// ================================================================ SPIELZUSTAND
const G = {
  mode: 'title', frame: 0, busy: 0, timers: [], fade: 0, shake: 0, flash: 0,
  dialog: null, menu: null, shop: null, banner: null, floats: [], xmas: null,
  enemies: [], shots: [], pickups: [], parts: [], solids: [], npcs: [], lights: [],
  camX: 0, camY: 0, title: { i: 0 }, lightBoost: 0,
};
G.lightCanvas = mk(VW, VH); G.lightCtx = G.lightCanvas.getContext('2d');

function freshState() {
  return {
    map: 'dorf', px: 17 * 16, py: 14 * 16, dir: 'up',
    hp: 3 * HP_PRO_HERZ, maxHp: 3 * HP_PRO_HERZ, hpProHerz: HP_PRO_HERZ, mp: 6, maxMp: 6, gold: 0,
    weapons: [], weapon: null, kleidung: [], koerper: null, gesicht: null, kopf: null, spells: [], spell: null, schmuck: [],
    items: { heiltrank: 1, manatrank: 0, grosser_heiltrank: 0, elixier: 0 }, smallKeys: {}, keys: { k1: false, k2: false, k3: false },
    flags: {}, opened: {}, tiles: {},
  };
}
function save() {
  const st = G.state, p = G.player; if (!st) return;
  if (p && G.mapId) { st.map = G.mapId; st.px = Math.round(p.x); st.py = Math.round(p.y); st.dir = p.dir; }
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(st)); } catch (e) { /* Speicher nicht verfügbar */ }
}
function loadSave() { try { const s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }

// ------------------------------------------------------------ Skripte
function wait(n) { return new Promise(r => G.timers.push({ t: n, r })); }
async function script(fn) { G.busy++; try { await fn(); } catch (e) { console.error(e); } finally { G.busy--; } }
async function fadeTo(target, frames = 14) { const s = G.fade; for (let i = 1; i <= frames; i++) { G.fade = s + (target - s) * i / frames; await wait(1); } }

function speaker(who) {
  if (!who) return null;
  if (who === 'heldin') return { name: CONFIG.heldin.name, look: 'heldin', col: '#a6ec96' };
  if (who === 'mentor') return { name: CONFIG.mentor.name, look: 'mentor', col: '#9fd0ff' };
  if (who === 'haendler') return { name: CONFIG.haendler.name, look: 'haendler', col: '#ffcf7a' };
  return { name: who, look: SPRECHER[who], col: '#ffcf7a' };
}
function wrapText(str, maxW) {
  const out = [];
  for (const para of str.split('\n')) {
    let line = '';
    for (const w of para.split(' ')) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    }
    out.push(line);
  }
  return out;
}
function say(lines, vars) {
  if (!lines) return Promise.resolve();
  if (!Array.isArray(lines)) lines = [['', lines]];
  ctx.font = `bold 30px ${FONT}`;
  const pages = [];
  const bw = dialogW();
  for (const l of lines) {
    const [who, txt] = Array.isArray(l) ? l : ['', l];
    const sp = speaker(who), wrapped = wrapText(fmt(txt, vars), sp && sp.look ? bw - 170 : bw - 70);
    for (let i = 0; i < wrapped.length; i += 3) pages.push({ sp, lines: wrapped.slice(i, i + 3) });
  }
  if (G.dialog) { const old = G.dialog; G.dialog = null; old.res(); }
  return new Promise(res => { G.dialog = { pages, i: 0, n: 0, res }; });
}
function dialogW() { return Math.min(CW - 40, 1160); }
function resetRuntime() {
  // laufende Skripte verwerfen (nicht fortsetzen)
  G.timers = []; G.dialog = null;
  G.busy = 0; G.menu = null; G.shop = null; G.banner = null; G.fade = 0;
}
async function getItem(icon, text, vars) {
  const p = G.player; p.hold = icon; p.dir = 'down'; Snd.sfx('fanfare');
  for (let i = 0; i < 16; i++) { if (i % 3 === 0) sparkle(p.x + 8, p.y - 6, '#fff6a0', 2); await wait(2); }
  await say(text, vars); p.hold = null;
}
function float(text, x, y, col = '#ffffff') { G.floats.push({ text, x, y, t: 70, col }); }
function sparkle(x, y, col, n = 6) { for (let i = 0; i < n; i++) G.parts.push({ x, y, vx: rnd(-1, 1), vy: rnd(-1.4, 0.2), t: rndi(15, 30), col, s: 1 }); }
function burst(x, y, col, n = 12, sp = 1.6) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), v = rnd(0.4, sp); G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: rndi(14, 28), col, s: rndi(1, 2) }); } }

// ================================================================ KARTE LADEN
function baseTile(x, y) { const ch = (G.state.tiles[G.mapId] || {})[x + ',' + y]; return ch !== undefined ? ch : G.mapTpl[y][x]; }
function tileAt(tx, ty) { return tx < 0 || ty < 0 || tx >= G.W || ty >= G.H ? 'T' : G.tiles[ty][tx]; }
function drawTileAt(x, tx, ty) { x.drawImage(tileFor(G.tiles, tx, ty, G.map.floor), tx * 16, ty * 16); }
function setTile(tx, ty, ch, persist) {
  G.tiles[ty][tx] = ch;
  const x = G.mapCanvas.getContext('2d'); x.clearRect(tx * 16, ty * 16, 16, 16); drawTileAt(x, tx, ty);
  if (persist) { const t = G.state.tiles; (t[G.mapId] = t[G.mapId] || {})[tx + ',' + ty] = ch; }
  if (ch === 't' || ch === 'c' || ch === 'U' || ch === 'V') computeLights();
}
function computeLights() {
  G.lights = []; G.xmas = null;
  for (let y = 0; y < G.H; y++) for (let x = 0; x < G.W; x++) {
    const ch = G.tiles[y][x];
    if (ch === 't') G.lights.push({ x: x * 16 + 8, y: y * 16 + 6, r: 46, warm: 1 });
    else if (ch === 'c') G.lights.push({ x: x * 16 + 8, y: y * 16 + 8, r: 26, cold: 1 });
    else if (ch === 'l') G.lights.push({ x: x * 16 + 8, y: y * 16 + 4, r: 36, warm: 1 });
    else if (ch === 'W') G.lights.push({ x: x * 16 + 8, y: y * 16 + 9, r: 24, warm: 1 });
    else if (ch === 'V') G.lights.push({ x: x * 16 + 8, y: y * 16 + 4, r: 46, warm: 1 });
    else if (ch === 'L') G.lights.push({ x: x * 16 + 8, y: y * 16 + 6, r: 50, warm: 1 });
    else if (ch === '1') { G.xmas = { x: x * 16, y: y * 16 }; G.lights.push({ x: x * 16 + 16, y: y * 16 + 22, r: 58, warm: 1 }); }
  }
}

// Kartenzeilen als Kachel-Raster (Innenräume übersetzen ihre Zeichen über die Legende)
function mapRows(m) {
  const lg = m.legend || {}, W = Math.max(...m.tiles.map(r => r.length));
  return m.tiles.map(r => [...r.padEnd(W, ' ')].map(c => (c === ' ' ? m.rand || 'T' : lg[c] || c)));
}
function loadMap(id, x, y, dir, pixel) {
  const m = MAPS[id], st = G.state;
  G.map = m; G.mapId = id;
  G.mapTpl = mapRows(m); G.H = G.mapTpl.length; G.W = G.mapTpl[0].length;
  (m.signs || []).forEach(s => { G.mapTpl[s.y][s.x] = 'S'; });
  G.tiles = G.mapTpl.map(r => r.slice());
  const ch = st.tiles[id] || {};
  for (const k in ch) { const [a, b] = k.split(',').map(Number); G.tiles[b][a] = ch[k]; }
  // Rätsel-Zwischenstände gelten nur, solange man auf der Karte bleibt (Tod oder Verlassen setzt sie zurück)
  G.kristall = false; G.postenWarten = []; G.feuerT = {}; G.reiheSeq = {}; G.teilFortschritt = false;
  G.mapCanvas = mk(G.W * 16, G.H * 16, c => { for (let ty = 0; ty < G.H; ty++) for (let tx = 0; tx < G.W; tx++) drawTileAt(c, tx, ty); });
  computeLights();

  G.enemies = []; G.shots = []; G.pickups = []; G.parts = []; G.solids = []; G.npcs = []; G.floats = []; G.boss = null; G.hinted = {};
  (m.npcs || []).forEach(n => { const e = Object.assign({ kind: 'npc' }, n, { x: n.x * 16, y: n.y * 16, hx: n.x * 16, hy: n.y * 16, t: rndi(30, 120), anim: 0, moving: false }); G.npcs.push(e); G.solids.push(e); });
  (m.chests || []).forEach(c => G.solids.push(Object.assign({ kind: 'chest' }, c, { x: c.x * 16, y: c.y * 16, open: !c.falle && !!st.opened[c.id] })));
  (m.levers || []).forEach(l => G.solids.push(Object.assign({ kind: 'lever' }, l, { x: l.x * 16, y: l.y * 16, on: !!st.flags[l.reihe || l.id] })));
  const pl = (m.plates || [])[0], plDone = pl && st.flags[pl.id];
  (m.blocks || []).forEach((b, i) => { const [bx, by] = plDone && pl.tiles[i] ? pl.tiles[i] : b; G.solids.push({ kind: 'block', i, x: bx * 16, y: by * 16, tx: bx, ty: by }); });
  if (m.waechter) G.solids.push({ kind: 'waechter', x: m.waechter.x * 16, y: m.waechter.y * 16 });
  (m.kristalle || []).forEach(k => G.solids.push({ kind: 'kristall', x: k.x * 16, y: k.y * 16 }));
  (m.runen || []).forEach(rg => {
    const done = !!st.flags[rg.id];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) G.solids.push({ kind: 'rune', grp: rg.id, gx: i, gy: j, x: (rg.x + i * rg.gap) * 16, y: (rg.y + j * rg.gap) * 16, on: done || rg.start[j][i] === '1' });
  });
  if (m.bigchest) G.solids.push({ kind: 'bigchest', x: m.bigchest.x * 16, y: m.bigchest.y * 16, open: !!st.flags.ende });
  (m.enemies || []).forEach(([t, ex, ey]) => spawnEnemy(t, ex * 16, ey * 16));

  const px = pixel ? x : x * 16, py = pixel ? y : y * 16;
  G.player = { x: px, y: py, dir: dir || 'down', anim: 0, moving: false, atk: 0, cast: 0, inv: 0, kbt: 0, kbx: 0, kby: 0, hold: null, hit: new Set(), slide: null, push: 0 };
  if (!pixel) G.entry = { x, y, dir };
  else G.entry = { x: m.start[0], y: m.start[1], dir: m.start[2] };
  st.map = id;
  Snd.play(m.music);
}

async function warpTo(id, tx, ty, dir) {
  await fadeTo(1, 12);
  loadMap(id, tx, ty, dir);
  save();
  await fadeTo(0, 12);
  const m = MAPS[id], st = G.state;
  G.banner = { text: fmt(m.name), t: m.innen ? 110 : 160 };
  if (m.firstVisit && !st.flags['besucht_' + id]) { st.flags['besucht_' + id] = true; save(); await wait(20); await say(DIALOGE[m.firstVisit]); }
}

// ================================================================ GEGNER
// Gegner-Werte: hp = Lebenspunkte, dmg = Schaden (1 = Viertelherz, 2 = halbes Herz, 4 = ganzes Herz), speed = Tempo
// Der Nebelmagier trifft auch mit seinen Zauberkugeln mit seinem dmg-Wert.
const ETYPES = {
  schneewolf:      { hp: 3, dmg: 1, spr: 'wolf', ai: 'wolf', speed: 0.5, gold: [1, 3], puff: '#c8d0dc' },
  ork:             { hp: 4, dmg: 1, spr: 'ork', ai: 'chase', speed: 0.4, gold: [2, 4], human: true, puff: '#6a7a3a' },
  frostfledermaus: { hp: 2, dmg: 2, spr: 'bat', ai: 'bat', speed: 0.7, fly: true, gold: [1, 3], puff: '#5a6a9a' },
  orkkrieger:      { hp: 6, dmg: 2, spr: 'orkkrieger', ai: 'chase', speed: 0.5, gold: [3, 6], human: true, puff: '#5a6a2a' },
  skelett:         { hp: 5, dmg: 2, spr: 'skelett', ai: 'chase', speed: 0.4, gold: [2, 5], human: true, puff: '#e8e0d0' },
  schattengeist:   { hp: 3, dmg: 2, spr: 'wraith', ai: 'wisp', speed: 0.5, fly: true, gold: [2, 4], puff: '#3a2a5a' },
  moorghul:        { hp: 5, dmg: 2, spr: 'ghul', ai: 'chase', speed: 0.4, gold: [2, 5], human: true, puff: '#7e8c72' },
  frostwolf:       { hp: 20, dmg: 2, spr: 'alpha', ai: 'bossWolf', size: 32, boss: true, name: 'Frostwolf-Alpha', minion: 'schneewolf', puff: '#dfe8f4' },
  eistroll:        { hp: 22, dmg: 3, spr: 'troll', ai: 'bossGolem', size: 32, boss: true, name: 'Eistroll', puff: '#c8f0ff' },
  nebelmagier:     { hp: 22, dmg: 2, spr: 'magier', ai: 'bossMage', size: 32, boss: true, human: true, name: 'Nebelmagier', puff: '#c08cff' },
};
// Welche Gegner schwingen Waffen (Axt) oder Arme? (Werte in ETYPES bleiben unverändert)
const ANGRIFF = { ork: 'axt', orkkrieger: 'axt', skelett: 'arme', moorghul: 'arme' };
function enemySwingBox(e) {
  switch (e.dir) {
    case 'up': return { x: e.x, y: e.y - 8, w: 16, h: 14 };
    case 'down': return { x: e.x, y: e.y + 10, w: 16, h: 14 };
    case 'left': return { x: e.x - 9, y: e.y + 2, w: 14, h: 14 };
    default: return { x: e.x + 11, y: e.y + 2, w: 14, h: 14 };
  }
}
function spawnEnemy(type, x, y) {
  const T = ETYPES[type], size = T.size || 16;
  const e = { kind: 'enemy', type, T, x, y, size, hp: T.hp, t: rndi(20, 80), state: 'idle', vx: 0, vy: 0, z: 0, inv: 0, kbt: 0, dir: 'down', anim: rndi(0, 50), alpha: 1, shieldOff: 0, jumps: 0,
    hb: size === 32 ? { ox: 4, oy: 12, w: 24, h: 18 } : { ox: 2, oy: 6, w: 12, h: 9 } };
  G.enemies.push(e);
  return e;
}
function ebox(e) { return { x: e.x + e.hb.ox, y: e.y + e.hb.oy - (e.size === 32 ? 6 : 2), w: e.hb.w, h: e.hb.h + (e.size === 32 ? 6 : 2) }; }
function pbox(p) { return { x: p.x + 3, y: p.y + 4, w: 10, h: 11 }; }
const PHB = { ox: 3, oy: 8, w: 10, h: 8 };

function blocked(x, y, w, h, fly, self) {
  const x0 = Math.floor(x / 16), x1 = Math.floor((x + w - 0.01) / 16), y0 = Math.floor(y / 16), y1 = Math.floor((y + h - 0.01) / 16);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (tx < 0 || ty < 0 || tx >= G.W || ty >= G.H) return true;
    const ch = G.tiles[ty][tx];
    if (SOLID.has(ch) && !(fly && FLY_PASS.has(ch))) return true;
  }
  for (const e of G.solids) if (e !== self && x < e.x + 15 && x + w > e.x + 1 && y < e.y + 15 && y + h > e.y + 4) return true;
  if (self && self.kind === 'npc') { const p = G.player; if (x < p.x + 13 && x + w > p.x + 3 && y < p.y + 16 && y + h > p.y + 6) return true; }
  return false;
}
function moveEnt(e, dx, dy, hb, fly) {
  e.bumpX = e.bumpY = false;
  if (dx) {
    if (!blocked(e.x + dx + hb.ox, e.y + hb.oy, hb.w, hb.h, fly, e)) e.x += dx;
    else { e.bumpX = true; if (e === G.player && !dy) nudge(e, hb, 'y', dx); }
  }
  if (dy) {
    if (!blocked(e.x + hb.ox, e.y + dy + hb.oy, hb.w, hb.h, fly, e)) e.y += dy;
    else { e.bumpY = true; if (e === G.player && !dx) nudge(e, hb, 'x', dy); }
  }
}
function nudge(e, hb, axis, d) {
  if (e === G.player) { const [fx, fy] = frontPoint(e), b = entAt(fx, fy); if (b && b.kind === 'block') return; } // Steine werden geschoben, nicht umrundet
  for (let s = 1; s <= 7; s++) for (const sg of [-1, 1]) {
    const tx = e.x + hb.ox + (axis === 'x' ? sg * s : d), ty = e.y + hb.oy + (axis === 'x' ? d : sg * s);
    if (!blocked(tx, ty, hb.w, hb.h, false, e)) {
      if (axis === 'x' && !blocked(e.x + hb.ox + sg, e.y + hb.oy, hb.w, hb.h, false, e)) e.x += sg * 0.9;
      if (axis === 'y' && !blocked(e.x + hb.ox, e.y + hb.oy + sg, hb.w, hb.h, false, e)) e.y += sg * 0.9;
      return;
    }
  }
}

function hurtEnemy(e, dmg, sx, sy) {
  if (e.inv > 0 || e.dead) return false;
  const cx = e.x + e.size / 2, cy = e.y + e.size / 2;
  if (e.T.ai === 'bossGolem') {
    if (e.state !== 'stun') { Snd.sfx('pling'); e.inv = 12; burst(cx, cy, '#d0d0d8', 4, 1); if (!G.hinted.hart) { G.hinted.hart = 1; float(DIALOGE.hint_hart, cx, e.y); } return false; }
    dmg *= 2;
  }
  if (e.T.ai === 'bossMage') {
    if (e.alpha < 0.6) return false;
    if (e.shieldOff <= 0) { Snd.sfx('pling'); e.inv = 12; burst(cx, cy, '#c08cff', 5, 1.2); if (!G.hinted.schild || G.frame - G.hinted.schild > 240) { G.hinted.schild = G.frame; float(DIALOGE.hint_schild, cx, e.y); } return false; }
  }
  e.hp -= dmg; e.inv = e.T.boss ? 26 : 16;
  if (ANGRIFF[e.type] && (e.state === 'windup' || e.state === 'swing')) { e.state = 'recover'; e.t = 24; } // Treffer unterbricht den Schlag
  if (!e.T.boss) { const a = Math.atan2(cy - sy, cx - sx); e.kbx = Math.cos(a) * 2.6; e.kby = Math.sin(a) * 2.6; e.kbt = 7; }
  Snd.sfx('hit'); burst(cx, cy, '#ffffff', 5, 1.2);
  if (e.hp <= 0) killEnemy(e);
  return true;
}
function killEnemy(e, silent) {
  e.dead = true; G.enemies = G.enemies.filter(o => o !== e);
  const cx = e.x + e.size / 2, cy = e.y + e.size / 2;
  burst(cx, cy, e.T.puff || '#e8e0d0', e.T.boss ? 40 : 12, e.T.boss ? 2.6 : 1.6);
  if (!e.T.boss) burst(cx, cy, '#1a1424', 5, 1);
  if (silent) return;
  Snd.sfx('kill');
  if (e.T.boss) return bossDefeated(e);
  const r = Math.random(), st = G.state;
  if (r < 0.55) G.pickups.push({ kind: 'coin', v: rndi(e.T.gold[0], e.T.gold[1]), x: cx - 4, y: cy - 4, t: 600, z: 0, vz: -2 });
  else if (r < 0.72 && st.hp < st.maxHp) G.pickups.push({ kind: 'heart', x: cx - 4, y: cy - 4, t: 600, z: 0, vz: -2 });
  else if (r < 0.82 && st.spells.length && st.mp < st.maxMp) G.pickups.push({ kind: 'mana', x: cx - 4, y: cy - 4, t: 600, z: 0, vz: -2 });
}
function bossDefeated(e) {
  const b = G.map.boss, st = G.state;
  st.flags[b.flag] = true; G.boss = null;
  for (const [x, y] of b.gates) setTile(x, y, baseTile(x, y));
  G.enemies.slice().forEach(o => killEnemy(o, true));
  G.shots = G.shots.filter(s => s.friendly);
  G.pickups.push({ kind: 'bigkey', key: b.key, x: e.x + 12, y: e.y + 12, t: Infinity, z: 0, vz: -3 });
  Snd.sfx('bossdie'); Snd.play(G.map.music); G.shake = 24; G.flash = 12;
  save();
}

function updateEnemy(e) {
  const p = G.player, T = e.T, hb = e.hb;
  const ecx = e.x + e.size / 2, ecy = e.y + e.size / 2, pcx = p.x + 8, pcy = p.y + 10;
  const dx = pcx - ecx, dy = pcy - ecy, dist = Math.hypot(dx, dy) || 1;
  e.anim++; if (e.inv > 0) e.inv--;
  if (e.kbt > 0) { moveEnt(e, e.kbx, e.kby, hb, T.fly); e.kbt--; return; }
  switch (T.ai) {
    case 'hop':
      if (e.state === 'idle') {
        if (--e.t <= 0) {
          const a = dist < 100 ? Math.atan2(dy, dx) + rnd(-0.4, 0.4) : rnd(0, 6.28);
          e.vx = Math.cos(a) * T.speed; e.vy = Math.sin(a) * T.speed; e.state = 'hop'; e.t = 22;
        }
      } else {
        moveEnt(e, e.vx, e.vy, hb); e.z = -Math.sin((1 - e.t / 22) * Math.PI) * 4;
        if (--e.t <= 0) { e.state = 'idle'; e.t = rndi(30, 80); e.z = 0; }
      }
      break;
    case 'chase': {
      const atk = ANGRIFF[e.type];
      if (atk && e.state === 'windup') { e.moving = false; if (--e.t <= 0) { e.state = 'swing'; e.t = 12; e.swingHit = false; Snd.sfx('swing'); } break; }
      if (atk && e.state === 'swing') {
        e.moving = false;
        if (!e.swingHit && e.t <= 10 && e.t >= 3 && overlap(enemySwingBox(e), pbox(p))) { e.swingHit = true; hurtPlayer(T.dmg, ecx, ecy); }
        if (--e.t <= 0) { e.state = 'recover'; e.t = 32; }
        break;
      }
      if (atk && e.state === 'recover') { e.moving = false; if (--e.t <= 0) e.state = 'idle'; break; }
      if (dist < 110) { e.vx = dx / dist * T.speed; e.vy = dy / dist * T.speed; }
      else if (--e.t <= 0) { const a = rnd(0, 6.28), go = Math.random() < 0.6; e.vx = go ? Math.cos(a) * T.speed * 0.6 : 0; e.vy = go ? Math.sin(a) * T.speed * 0.6 : 0; e.t = rndi(50, 120); }
      moveEnt(e, e.vx, e.vy, hb);
      if (e.vx || e.vy) e.dir = Math.abs(e.vx) > Math.abs(e.vy) ? (e.vx > 0 ? 'right' : 'left') : (e.vy > 0 ? 'down' : 'up');
      e.moving = !!(e.vx || e.vy);
      // nah dran: ausholen (kurz sichtbar) und zuschlagen
      if (atk && dist < 26 && !G.busy && !p.dead) {
        e.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        e.state = 'windup'; e.t = 22; e.vx = e.vy = 0; e.moving = false;
      }
      break;
    }
    case 'bat': {
      const w = Math.sin(e.anim / 9) * 0.9;
      if (dist < 100) { e.vx = dx / dist * T.speed - dy / dist * w; e.vy = dy / dist * T.speed + dx / dist * w; }
      else { if (--e.t <= 0) { const a = rnd(0, 6.28); e.vx = Math.cos(a) * 0.5; e.vy = Math.sin(a) * 0.5; e.t = rndi(40, 90); } }
      moveEnt(e, e.vx, e.vy, hb, true);
      if (e.bumpX) e.vx *= -1; if (e.bumpY) e.vy *= -1;
      break;
    }
    case 'wisp': {
      const w = Math.sin(e.anim / 20);
      if (dist < 90) { e.vx = dx / dist * T.speed + w * 0.4; e.vy = dy / dist * T.speed + Math.cos(e.anim / 17) * 0.4; }
      else { e.vx = w * 0.4; e.vy = Math.cos(e.anim / 25) * 0.4; }
      moveEnt(e, e.vx, e.vy, hb, true);
      e.alpha = 0.62 + Math.sin(e.anim / 7) * 0.22 + (Math.random() < 0.04 ? -0.3 : 0);
      break;
    }
    case 'wolf': {
      // schleicht heran, duckt sich kurz und springt dann zu
      if (e.state === 'lunge') {
        moveEnt(e, e.vx, e.vy, hb); e.moving = true;
        if (--e.t <= 0 || e.bumpX || e.bumpY) { e.state = 'rest'; e.t = rndi(35, 60); }
      } else if (e.state === 'crouch') {
        e.moving = false; e.face = dx > 0 ? 'right' : 'left';
        if (--e.t <= 0) { const a = Math.atan2(dy, dx); e.vx = Math.cos(a) * 2.6; e.vy = Math.sin(a) * 2.6; e.state = 'lunge'; e.t = 16; Snd.sfx('growl'); }
      } else if (e.state === 'rest') {
        e.moving = false; if (--e.t <= 0) { e.state = 'idle'; e.t = 0; }
      } else {
        if (dist < 110) {
          e.vx = dx / dist * T.speed; e.vy = dy / dist * T.speed;
          if (dist < 56 && Math.random() < 0.035) { e.state = 'crouch'; e.t = 22; e.vx = e.vy = 0; }
        } else if (--e.t <= 0) { const a = rnd(0, 6.28), go = Math.random() < 0.6; e.vx = go ? Math.cos(a) * T.speed * 0.6 : 0; e.vy = go ? Math.sin(a) * T.speed * 0.6 : 0; e.t = rndi(50, 120); }
        moveEnt(e, e.vx, e.vy, hb); e.moving = !!(e.vx || e.vy);
      }
      if (e.state !== 'crouch' && Math.abs(e.vx) > 0.05) e.face = e.vx > 0 ? 'right' : 'left';
      break;
    }
    case 'bossWolf': {
      const low = e.hp < T.hp / 2;
      if (e.state === 'idle') {
        e.face = dx > 0 ? 'right' : 'left'; e.moving = true;
        moveEnt(e, -dy / dist * 0.4, dx / dist * 0.4, hb);
        if (--e.t <= 0) { e.state = 'crouch'; e.t = low ? 16 : 26; e.moving = false; }
      } else if (e.state === 'crouch') {
        e.wob = G.frame % 4 < 2 ? 1 : -1;
        if (--e.t <= 0) {
          e.wob = 0; const n = 34, tx = pcx - 16, ty = pcy - 20;
          e.vx = clamp((tx - e.x) / n, -2.6, 2.6); e.vy = clamp((ty - e.y) / n, -2.6, 2.6);
          e.state = 'leap'; e.t = n; e.face = e.vx > 0 ? 'right' : 'left'; Snd.sfx('growl');
        }
      } else if (e.state === 'leap') {
        moveEnt(e, e.vx, e.vy, hb); e.z = -Math.sin((1 - e.t / 34) * Math.PI) * 14;
        if (--e.t <= 0) {
          e.z = 0; G.shake = 8; Snd.sfx('boom'); burst(ecx, e.y + 28, '#e8eef6', 14, 2);
          const pack = G.enemies.filter(o => o !== e && Math.hypot(o.x - e.x, o.y - e.y) < 150).length;
          if (++e.jumps % 3 === 0 && pack < 3) { e.state = 'howl'; e.t = 50; Snd.sfx('howl'); }
          else { e.state = 'idle'; e.t = low ? rndi(25, 45) : rndi(45, 75); }
        }
      } else if (e.state === 'howl') {
        if (G.frame % 6 === 0) sparkle(ecx - 10, e.y + 4, '#dff4ff', 2);
        if (--e.t <= 0) {
          for (const ox of [-12, 28]) { const sx = e.x + ox, sy = e.y + 10; if (!blocked(sx + 2, sy + 6, 12, 9, false)) { spawnEnemy(T.minion, sx, sy); burst(sx + 8, sy + 8, '#e8eef6', 10, 1.4); } }
          e.state = 'idle'; e.t = rndi(40, 60);
        }
      }
      break;
    }
    case 'bossGolem':
      if (e.state === 'idle' || e.state === 'walk') {
        e.state = 'walk';
        moveEnt(e, dx / dist * 0.4, dy / dist * 0.4, hb); e.moving = true;
        if (--e.t <= 0) { e.state = 'prep'; e.t = 45; const a = Math.atan2(dy, dx); e.vx = Math.cos(a) * 2.8; e.vy = Math.sin(a) * 2.8; }
      } else if (e.state === 'prep') {
        e.wob = (G.frame % 4 < 2) ? 1 : -1; if (--e.t <= 0) { e.state = 'charge'; e.t = 160; e.wob = 0; }
      } else if (e.state === 'charge') {
        moveEnt(e, e.vx, e.vy, hb);
        if (G.frame % 4 === 0) burst(ecx, e.y + 30, '#6a625a', 2, 0.8);
        if (e.bumpX || e.bumpY) { e.state = 'stun'; e.t = 160; G.shake = 14; Snd.sfx('boom'); burst(ecx, ecy, '#8a8278', 16, 2.2); }
        else if (--e.t <= 0) { e.state = 'walk'; e.t = 90; }
      } else if (e.state === 'stun') { if (--e.t <= 0) { e.state = 'walk'; e.t = rndi(90, 150); } }
      break;
    case 'bossMage':
      if (e.shieldOff > 0) e.shieldOff--;
      e.z = Math.sin(G.frame / 18) * 2;
      if (e.state === 'idle') { e.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'); if (--e.t <= 0) { e.state = 'cast'; e.t = 36; Snd.sfx('magic'); } }
      else if (e.state === 'cast') {
        if (G.frame % 3 === 0) sparkle(ecx, e.y + 4, '#c08cff', 1);
        if (--e.t <= 0) {
          const n = e.hp < T.hp / 2 ? 5 : 3, a0 = Math.atan2(dy, dx);
          for (let i = 0; i < n; i++) { const a = a0 + (i - (n - 1) / 2) * 0.32; G.shots.push({ kind: 'orb', x: ecx, y: ecy, vx: Math.cos(a) * 1.5, vy: Math.sin(a) * 1.5, t: 240, dmg: T.dmg }); }
          e.state = 'fadeout'; e.t = 26;
        }
      } else if (e.state === 'fadeout') {
        e.alpha = e.t / 26; if (--e.t <= 0) {
          const pts = G.map.boss.points.filter(q => Math.hypot(q[0] * 16 + 8 - pcx, q[1] * 16 + 8 - pcy) > 50);
          const q = pts[rndi(0, pts.length - 1)] || G.map.boss.points[0];
          e.x = q[0] * 16 - 8; e.y = q[1] * 16 - 8; e.state = 'fadein'; e.t = 26;
        }
      } else if (e.state === 'fadein') { e.alpha = 1 - e.t / 26; if (--e.t <= 0) { e.state = 'idle'; e.t = rndi(70, 110); e.alpha = 1; } }
      break;
  }
  // Berührungsschaden
  if ((e.alpha >= 0.6 || T.ai === 'wisp') && e.z > -10 && overlap(ebox(e), pbox(p))) hurtPlayer(T.dmg, ecx, ecy);
}

// ================================================================ SPIELERIN
function hurtPlayer(dmg, sx, sy) {
  const p = G.player, st = G.state;
  if (p.inv > 0 || G.busy || p.dead || G.god) return;
  const def = schutzWert(st);
  dmg = Math.max(1, dmg - def); st.hp = Math.max(0, st.hp - dmg);
  p.slide = null;
  p.inv = 60; const a = Math.atan2(p.y + 8 - sy, p.x + 8 - sx); p.kbx = Math.cos(a) * 2.4; p.kby = Math.sin(a) * 2.4; p.kbt = 8;
  Snd.sfx('hurt'); G.shake = 4;
  if (st.hp <= 0) script(die);
}
async function die() {
  const p = G.player; p.dead = true; Snd.sfx('die');
  const dirs = ['down', 'left', 'up', 'right'];
  for (let i = 0; i < 32; i++) { p.dir = dirs[(i >> 2) % 4]; await wait(1); }
  await fadeTo(1, 20);
  const st = G.state; st.hp = st.maxHp; st.mp = st.maxMp;
  // Rätselbereich noch nicht gelöst? Dann dort neu beginnen; alle Schalter springen zurück.
  const ber = aktuellerBereich(), entry = G.entry, teil = G.teilFortschritt;
  if (ber) { loadMap(G.mapId, ber.start[0], ber.start[1], ber.start[2]); G.entry = entry; }
  else loadMap(G.mapId, entry.x, entry.y, entry.dir);
  await fadeTo(0, 20);
  await say(DIALOGE.ohnmacht);
  if (ber || teil) await say(DIALOGE.ohnmacht_raetsel);
}
function aktuellerBereich() {
  const p = G.player, st = G.state, tx = Math.floor((p.x + 8) / 16), ty = Math.floor((p.y + 12) / 16);
  return (G.map.bereiche || []).find(b => {
    const [x, y, w, h] = b.rect;
    return tx >= x && ty >= y && tx < x + w && ty < y + h && !(b.ziel && (st.flags[b.ziel] || st.opened[b.ziel]));
  });
}

function swordBox(p) {
  switch (p.dir) {
    case 'up': return { x: p.x + 1, y: p.y - 9, w: 14, h: 15 };
    case 'down': return { x: p.x + 1, y: p.y + 10, w: 14, h: 15 };
    case 'left': return { x: p.x - 10, y: p.y + 2, w: 15, h: 14 };
    default: return { x: p.x + 11, y: p.y + 2, w: 15, h: 14 };
  }
}
function controlPlayer() {
  const p = G.player, st = G.state;
  if (pressed.start) { G.menu = { i: 0 }; Snd.sfx('select'); return; }
  if (p.slide) { slideStep(p); return; }
  let dx = (held.right ? 1 : 0) - (held.left ? 1 : 0), dy = (held.down ? 1 : 0) - (held.up ? 1 : 0);
  if (p.atk > 0 || p.cast > 0 || p.kbt > 0) dx = dy = 0;
  if (dx || dy) {
    const want = []; if (dy < 0) want.push('up'); if (dy > 0) want.push('down'); if (dx < 0) want.push('left'); if (dx > 0) want.push('right');
    if (!want.includes(p.dir)) p.dir = want[0];
    if (onIce(p)) { startSlide(p, p.dir); p.moving = false; }
    else {
      const sp = 1.25 * (dx && dy ? Math.SQRT1_2 : 1);
      moveEnt(p, dx * sp, dy * sp, PHB); p.moving = true; p.anim++;
      if (onIce(p)) startSlide(p, p.dir);
      // gegen einen Schiebestein drücken
      else if (!dx !== !dy && (p.bumpX || p.bumpY)) {
        const [fx, fy] = frontPoint(p), b = entAt(fx, fy);
        if (b && b.kind === 'block' && !b.mv) { if (++p.push > 16) { p.push = 0; tryPush(b, p.dir); } } else p.push = 0;
      } else p.push = 0;
    }
  } else { p.moving = false; p.push = 0; }
  if (pressed.a && !p.atk) actionA();
  else if (pressed.b && !p.cast && !p.atk) castSpell();
}
// ------------------------------------------------------------ Eis: Rutschen bis zum nächsten Hindernis
function footTile(p) { return [Math.floor((p.x + 8) / 16), Math.floor((p.y + 12) / 16)]; }
function onIce(p) { const [tx, ty] = footTile(p); return tileAt(tx, ty) === 'e'; }
function entTile(e) { return [Math.floor((e.x + 8) / 16), Math.floor((e.y + 8) / 16)]; }
function tileBlocked(tx, ty) {
  if (SOLID.has(tileAt(tx, ty))) return true;
  return G.solids.some(e => { const [a, b] = entTile(e); return a === tx && b === ty; });
}
function startSlide(p, dir) {
  const [tx, ty] = footTile(p), [dx, dy] = DIRV[dir];
  if (dx) p.y = ty * 16; else p.x = tx * 16;           // quer zur Rutschrichtung sofort ausrichten
  p.dir = dir; p.slide = { dx, dy, tx, ty, laut: false };
}
function slideStep(p) {
  const sl = p.slide, gx = sl.tx * 16, gy = sl.ty * 16;
  p.x += clamp(gx - p.x, -2, 2); p.y += clamp(gy - p.y, -2, 2); p.moving = false;
  if (p.x !== gx || p.y !== gy) return;
  if (tileAt(sl.tx, sl.ty) !== 'e' || tileBlocked(sl.tx + sl.dx, sl.ty + sl.dy)) { p.slide = null; return; }
  if (!sl.laut) { sl.laut = true; Snd.sfx('slide'); }
  sl.tx += sl.dx; sl.ty += sl.dy;
  if (G.frame % 3 === 0) G.parts.push({ x: p.x + 8, y: p.y + 15, vx: -sl.dx * 0.4, vy: -sl.dy * 0.4, t: 14, col: '#eaf7ff', s: 1 });
}
// ------------------------------------------------------------ Schiebesteine & Druckplatten
function tryPush(b, dir) {
  const [dx, dy] = DIRV[dir], nx = b.tx + dx, ny = b.ty + dy;
  if (tileBlocked(nx, ny) || G.enemies.some(e => { const [a, c] = entTile(e); return a === nx && c === ny; })) { if (!G.hinted.block) { G.hinted.block = 1; float(DIALOGE.block_schwer, b.x + 8, b.y - 2); } Snd.sfx('nope'); return; }
  b.mv = { dx, dy, sp: 1, t: 16 }; b.tx = nx; b.ty = ny; Snd.sfx('push'); G.teilFortschritt = true;
}
function updateBlocks() {
  for (const b of G.solids) {
    if (b.kind !== 'block' || !b.mv) continue;
    b.x += b.mv.dx * b.mv.sp; b.y += b.mv.dy * b.mv.sp;
    if (--b.mv.t > 0) continue;
    const { dx, dy } = b.mv; b.mv = null; b.x = b.tx * 16; b.y = b.ty * 16;
    if (tileAt(b.tx, b.ty) === 'e' && !tileBlocked(b.tx + dx, b.ty + dy)) { b.tx += dx; b.ty += dy; b.mv = { dx, dy, sp: 2, t: 8 }; continue; }
    burst(b.x + 8, b.y + 14, '#e8eef6', 6, 1);
    if (tileAt(b.tx, b.ty) === 'O') Snd.sfx('click');
    checkPlates();
  }
}
function checkPlates() {
  for (const g of G.map.plates || []) {
    if (G.state.flags[g.id]) continue;
    if (g.tiles.every(([x, y]) => G.solids.some(e => e.kind === 'block' && !e.mv && e.tx === x && e.ty === y))) solvePuzzle(g.id, g.opens);
  }
}
async function resetBlocks() {
  const m = G.map, pl = (m.plates || [])[0];
  if (pl && G.state.flags[pl.id]) return say(DIALOGE.waechter_fertig);
  Snd.sfx('magic');
  for (const b of G.solids) if (b.kind === 'block') { const [x, y] = m.blocks[b.i]; b.mv = null; b.tx = x; b.ty = y; b.x = x * 16; b.y = y * 16; burst(b.x + 8, b.y + 8, '#c060ff', 10, 1.4); }
  await say(DIALOGE.steine_zurueck);
}
// ------------------------------------------------------------ Gelöstes Rätsel: Tor öffnet sich dauerhaft
function solvePuzzle(id, opens, keepTiles) {
  const st = G.state; if (st.flags[id]) return;
  st.flags[id] = true;
  for (const [x, y] of keepTiles || []) setTile(x, y, G.tiles[y][x], true);
  Snd.sfx('solve'); G.shake = 8; save();
  script(async () => {
    await wait(30); Snd.sfx('door'); G.shake = 10;
    for (const [x, y] of opens || []) { setTile(x, y, G.map.floor, true); burst(x * 16 + 8, y * 16 + 8, '#a2a2ae', 14, 1.6); }
    float(DIALOGE.raetsel_geloest, G.player.x + 8, G.player.y - 4, '#ffe080'); save();
  });
}
// ------------------------------------------------------------ Feuerschalen
function lightBrazier(tx, ty) {
  const st = G.state;
  setTile(tx, ty, 'V'); Snd.sfx('fire'); burst(tx * 16 + 8, ty * 16 + 4, '#ffb040', 12, 1.4);
  const g = (G.map.feuer || []).find(f => f.tiles.some(([x, y]) => x === tx && y === ty));
  if (!g || st.flags[g.id]) return;
  G.teilFortschritt = true;
  if (g.tiles.every(([x, y]) => G.tiles[y][x] === 'V')) { G.feuerT = {}; solvePuzzle(g.id, g.opens, g.tiles); }
  else if (g.zeit) G.feuerT[tx + ',' + ty] = g.zeit;
}
function updateFeuer() {
  for (const k in G.feuerT) {
    const [x, y] = k.split(',').map(Number);
    if (--G.feuerT[k] > 0) { if (G.feuerT[k] < 100 && G.frame % 8 === 0) G.parts.push({ x: x * 16 + 8 + rnd(-2, 2), y: y * 16 + 2, vx: 0, vy: -0.5, t: 16, col: '#6a6a76', s: 1 }); continue; }
    delete G.feuerT[k];
    if (G.tiles[y][x] === 'V') { setTile(x, y, 'U'); burst(x * 16 + 8, y * 16 + 4, '#5a5a66', 10, 1); Snd.sfx('nope'); }
  }
}
// ------------------------------------------------------------ Kristallschalter: rote und blaue Pfosten tauschen
const POSTEN = { '!': ':', ':': '!', '?': ';', ';': '?' };
function toggleKristall() {
  if (G.kristallT > G.frame) return;           // nicht zweimal mit einem Schlag
  G.kristallT = G.frame + 20; G.kristall = !G.kristall; G.teilFortschritt = true;
  Snd.sfx('crystal'); G.flash = 4;
  const p = G.player, hb = { x: p.x + PHB.ox, y: p.y + PHB.oy, w: PHB.w, h: PHB.h };
  const warten = new Set(G.postenWarten.map(([x, y]) => x + ',' + y)); G.postenWarten = [];
  for (let ty = 0; ty < G.H; ty++) for (let tx = 0; tx < G.W; tx++) {
    const c = G.tiles[ty][tx]; if (!POSTEN[c]) continue;
    const logisch = warten.has(tx + ',' + ty) ? POSTEN[c] : c, neu = POSTEN[logisch];
    const hoch = neu === '!' || neu === '?';
    if (hoch && overlap(hb, { x: tx * 16, y: ty * 16, w: 16, h: 16 })) { setTile(tx, ty, POSTEN[neu]); G.postenWarten.push([tx, ty, neu]); }
    else setTile(tx, ty, neu);
  }
}
function updatePosten() {
  if (!G.postenWarten.length) return;
  const p = G.player, hb = { x: p.x + PHB.ox, y: p.y + PHB.oy, w: PHB.w, h: PHB.h };
  G.postenWarten = G.postenWarten.filter(([x, y, neu]) => { if (overlap(hb, { x: x * 16, y: y * 16, w: 16, h: 16 })) return true; setTile(x, y, neu); return false; });
}
// ------------------------------------------------------------ Runensteine (jeder Schlag kippt sich und die Nachbarn)
function toggleRune(e) {
  const rg = (G.map.runen || []).find(r => r.id === e.grp), st = G.state;
  if (!rg || st.flags[rg.id]) { Snd.sfx('pling'); return; }
  const all = G.solids.filter(o => o.kind === 'rune' && o.grp === e.grp);
  for (const o of all) if (Math.abs(o.gx - e.gx) + Math.abs(o.gy - e.gy) <= 1) { o.on = !o.on; burst(o.x + 8, o.y + 8, o.on ? '#8af8ff' : '#5a5470', 6, 1); }
  Snd.sfx('crystal'); G.teilFortschritt = true;
  if (all.every(o => o.on)) solvePuzzle(rg.id, rg.opens);
}
function frontPoint(p) { const [fx, fy] = DIRV[p.dir]; return [p.x + 8 + fx * 15, p.y + 12 + fy * 14]; }
function entAt(cx, cy) { return G.solids.find(e => cx >= e.x && cx < e.x + 16 && cy >= e.y && cy < e.y + 16); }
function actionA() {
  const p = G.player; let [cx, cy] = frontPoint(p);
  let e = entAt(cx, cy);
  const tx = Math.floor(cx / 16), ty = Math.floor(cy / 16), ch = tileAt(tx, ty);
  if (!e && (ch === 'k' || ch === 'theke')) { const [fx, fy] = DIRV[p.dir]; e = entAt(cx + fx * 16, cy + fy * 16); }
  if (e) return script(() => interact(e));
  if (ch === 'S') { const s = (G.map.signs || []).find(o => o.x === tx && o.y === ty); return script(() => say(DIALOGE.schilder[s ? s.t : ''] || '...')); }
  if (ch === 'K') return script(() => unlockBlock(tx, ty));
  if (!st().weapon) return;
  p.atk = 16; p.hit = new Set(); Snd.sfx('sword');
}
const st = () => G.state;
function swordHits() {
  const p = G.player, box = swordBox(p), dmg = ITEMS[G.state.weapon].schaden || 1;
  for (const e of G.enemies.slice()) if (!p.hit.has(e) && overlap(box, ebox(e))) { p.hit.add(e); hurtEnemy(e, dmg, p.x + 8, p.y + 8); }
  for (const e of G.solids) if (e.kind === 'kristall' && !p.hit.has(e) && overlap(box, { x: e.x + 2, y: e.y + 2, w: 12, h: 13 })) { p.hit.add(e); toggleKristall(); }
  G.shots = G.shots.filter(s => { if (!s.friendly && overlap(box, { x: s.x - 4, y: s.y - 4, w: 8, h: 8 })) { burst(s.x, s.y, '#c08cff', 6); Snd.sfx('pling'); return false; } return true; });
  const x0 = Math.floor(box.x / 16), x1 = Math.floor((box.x + box.w) / 16), y0 = Math.floor(box.y / 16), y1 = Math.floor((box.y + box.h) / 16);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const ch = tileAt(tx, ty);
    if (ch === 'b') cutBush(tx, ty);
    if (ch === 'w' && !G.hinted.holz) { G.hinted.holz = 1; float(DIALOGE.hint_holz, tx * 16 + 8, ty * 16); }
    if (ch === 'U' && !G.hinted.schale) { G.hinted.schale = 1; float(DIALOGE.hint_schale, tx * 16 + 8, ty * 16); }
  }
}
function cutBush(tx, ty) {
  setTile(tx, ty, G.map.floor); burst(tx * 16 + 8, ty * 16 + 8, '#2a6044', 8, 1.4); burst(tx * 16 + 8, ty * 16 + 6, '#ffffff', 8, 1.2); Snd.sfx('sword');
  const r = Math.random();
  if (r < 0.3) G.pickups.push({ kind: 'coin', v: 1, x: tx * 16 + 4, y: ty * 16 + 4, t: 500, z: 0, vz: -2 });
  else if (r < 0.42 && G.state.hp < G.state.maxHp) G.pickups.push({ kind: 'heart', x: tx * 16 + 4, y: ty * 16 + 4, t: 500, z: 0, vz: -2 });
}
function castSpell() {
  const s = G.state, p = G.player;
  if (!s.spell) { if (s.spells.length === 0 && s.weapon) { float(DIALOGE.kein_zauber, p.x + 8, p.y - 4); Snd.sfx('nope'); } return; }
  const it = ITEMS[s.spell];
  if (s.mp < it.kosten) { float(DIALOGE.kein_mana, p.x + 8, p.y - 4, '#8ac8ff'); Snd.sfx('nope'); return; }
  s.mp -= it.kosten; p.cast = 14;
  const [fx, fy] = DIRV[p.dir], cx = p.x + 8, cy = p.y + 10;
  if (s.spell === 'feuerball') { G.shots.push({ kind: 'fire', friendly: true, x: cx + fx * 8, y: cy + fy * 8, vx: fx * 3.2, vy: fy * 3.2, t: 70, dmg: 2 }); Snd.sfx('fire'); }
  else if (s.spell === 'licht') lightBurst(cx, cy);
  else if (s.spell === 'heilung') { s.hp = Math.min(s.maxHp, s.hp + (ITEMS.heilung.heilt || 2 * HP_PRO_HERZ)); sparkle(cx, cy, '#80ff90', 14); Snd.sfx('heal'); }
}
function lightBurst(cx, cy) {
  Snd.sfx('light'); G.flash = 14; G.lightBoost = 360;
  for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; G.parts.push({ x: cx, y: cy, vx: Math.cos(a) * 2.4, vy: Math.sin(a) * 2.4, t: 22, col: '#fff6b0', s: 2 }); }
  for (let ty = 0; ty < G.H; ty++) for (let tx = 0; tx < G.W; tx++) {
    const ch = G.tiles[ty][tx];
    if ((ch === 'f' || ch === 'g') && Math.hypot(tx * 16 + 8 - cx, ty * 16 + 8 - cy) < 50) {
      setTile(tx, ty, ch === 'f' ? 'm' : 'B', true); burst(tx * 16 + 8, ty * 16 + 8, '#e8eef6', 14, 1.4);
    }
  }
  for (const e of G.enemies.slice()) {
    const d = Math.hypot(e.x + e.size / 2 - cx, e.y + e.size / 2 - cy);
    if (e.T.ai === 'bossMage' && d < 150) { e.shieldOff = 360; burst(e.x + 16, e.y + 16, '#ffffff', 20, 2); }
    else if (e.T.ai === 'wisp' && d < 64) hurtEnemy(e, 3, cx, cy);
  }
  save();
}
async function interact(e) {
  const p = G.player;
  if (e.kind === 'npc') {
    e.dir = OPP[p.dir];
    if (e.id === 'mentor') return talkMentor();
    if (e.shop) { await say(DIALOGE[e.shop + '_gruss']); G.shop = { id: e.shop, i: 0, top: 0, msg: '' }; return; }
    await say(DIALOGE[e.talk] || '...');
    if (e.heal) {
      const s = G.state; s.hp = s.maxHp; s.mp = s.maxMp; Snd.sfx('heal'); sparkle(p.x + 8, p.y + 6, '#ffb0d0', 14);
      return say(DIALOGE.dorf_baeckerin_heil);
    }
    return;
  }
  if (e.kind === 'chest') return openChest(e);
  if (e.kind === 'lever') return pullLever(e);
  if (e.kind === 'bigchest') return openBigChest(e);
  if (e.kind === 'rune') return toggleRune(e);
  if (e.kind === 'kristall') return toggleKristall();
  if (e.kind === 'waechter') return resetBlocks();
}
async function talkMentor() {
  const s = G.state, k = s.keys;
  if (k.k1 && k.k2 && k.k3) return say(DIALOGE.mentor_alle);
  if (k.k2 && !s.flags.ch3) { await say(DIALOGE.mentor_k2); await learnSpell('licht'); s.flags.ch3 = true; save(); return say(DIALOGE.mentor_k2_danach); }
  if (k.k1 && !s.flags.ch2) { await say(DIALOGE.mentor_k1); await learnSpell('feuerball'); s.flags.ch2 = true; save(); return say(DIALOGE.mentor_k1_danach); }
  if (s.flags.ch3) return say(DIALOGE.mentor_tipp3);
  if (s.flags.ch2) return say(DIALOGE.mentor_tipp2);
  return say(DIALOGE.mentor_tipp1);
}
async function learnSpell(id) {
  const s = G.state;
  if (!s.spells.includes(id)) s.spells.push(id);
  s.spell = id; s.mp = s.maxMp;
  await getItem(itemIcon(id), DIALOGE.item.zauber, { n: ITEMS[id].name });
}
async function openChest(c) {
  if (c.open) return say(DIALOGE.leer);
  const s = G.state, g = c.give;
  if (c.falle) {   // Falle: zählt nur bis zum nächsten Tod
    c.open = true; G.teilFortschritt = true; Snd.sfx('chest'); burst(c.x + 8, c.y + 6, '#c060ff', 12, 1.4); await wait(18);
    Snd.sfx('magic'); G.shake = 6;
    const spots = [[-18, 14], [18, 14], [0, 22], [-18, -4], [18, -4]].filter(([a, b]) => !blocked(c.x + a + 2, c.y + b + 6, 12, 9, true));
    c.falle.forEach((t, i) => { const [ox, oy] = spots[i] || [0, 20]; spawnEnemy(t, c.x + ox, c.y + oy); burst(c.x + ox + 8, c.y + oy + 8, '#3a2a5a', 12, 1.4); });
    return say(DIALOGE.falle);
  }
  c.open = true; s.opened[c.id] = true; Snd.sfx('chest');
  burst(c.x + 8, c.y + 6, '#ffe080', 10, 1.2); await wait(18);
  if (g.gold) { s.gold += g.gold; await getItem(ICON.coin, DIALOGE.item.gold, { n: g.gold }); }
  else if (g.kleinerSchluessel) { s.smallKeys[G.mapId] = (s.smallKeys[G.mapId] || 0) + 1; await getItem(ICON.smallKey, DIALOGE.item.kleiner_schluessel); }
  else if (g.item) { s.items[g.item] = (s.items[g.item] || 0) + 1; await getItem(itemIcon(g.item), DIALOGE.item[g.item] || ITEMS[g.item].name); }
  else await say(DIALOGE.leer);
  save();
}
async function pullLever(l) {
  const st = G.state;
  if (l.reihe) {   // Hebelgruppe: feste Reihenfolge (order) oder alle zusammen (order: null)
    const g = (G.map.reihen || []).find(r => r.id === l.reihe);
    if (st.flags[g.id] || l.on) return say(DIALOGE.hebel_schon);
    l.on = true; Snd.sfx('click'); G.teilFortschritt = true;
    const seq = (G.reiheSeq[g.id] = G.reiheSeq[g.id] || []); seq.push(l.farbe || l.id);
    const levers = G.solids.filter(e => e.kind === 'lever' && e.reihe === g.id);
    if (g.order && g.order[seq.length - 1] !== l.farbe) {
      await wait(24); for (const e of levers) e.on = false; G.reiheSeq[g.id] = [];
      Snd.sfx('wrong'); G.shake = 6; return say(DIALOGE.reihe_falsch);
    }
    if (levers.every(e => e.on)) { solvePuzzle(g.id, g.opens); await wait(45); return say(DIALOGE.hebel); }
    if (!g.order) float(levers.filter(e => e.on).length + ' / ' + levers.length, l.x + 8, l.y - 2, '#ffe080');
    return;
  }
  if (l.on) return say(DIALOGE.hebel_schon);
  l.on = true; G.state.flags[l.id] = true; Snd.sfx('door'); G.shake = 8;
  for (const [x, y] of l.opens) { setTile(x, y, G.map.floor, true); burst(x * 16 + 8, y * 16 + 8, '#9a9aa8', 8); }
  save(); await say(DIALOGE.hebel);
}
async function unlockBlock(tx, ty) {
  const sk = G.state.smallKeys;
  if ((sk[G.mapId] || 0) > 0) {
    sk[G.mapId]--; setTile(tx, ty, G.map.floor, true); Snd.sfx('door'); burst(tx * 16 + 8, ty * 16 + 8, '#a2a2ae', 14, 1.6);
    float('Aufgeschlossen!', tx * 16 + 8, ty * 16); save();
  } else await say(DIALOGE.verschlossen);
}
async function openBigChest(c) {
  const k = G.state.keys, n = (k.k1 ? 1 : 0) + (k.k2 ? 1 : 0) + (k.k3 ? 1 : 0);
  if (c.open) return startEnding();
  if (n < 3) return say(DIALOGE.truhe_fehlt, { n: 3 - n });
  await say(DIALOGE.truhe_vorher);
  Snd.play('');
  for (let i = 0; i < 3; i++) { Snd.sfx('door'); G.shake = 6; burst(c.x + 4 + i * 4, c.y + 8, '#f8d040', 10, 1.4); await wait(28); }
  c.open = true; G.state.flags.ende = true; save();
  Snd.sfx('fanfare'); G.flash = 20;
  for (let i = 0; i < 40; i++) { sparkle(c.x + 8, c.y + 4, i % 2 ? '#fff6a0' : '#ffb0d0', 2); await wait(2); }
  Snd.play('ende');
  await say(DIALOGE.finale);
  await fadeTo(1, 40);
  startEnding();
}
function startEnding() {
  G.mode = 'ending'; G.endT = 0; G.fade = 0; Snd.play('ende');
  if (CONFIG.belohnung.bild && !G.rewardImg) { G.rewardImg = new Image(); G.rewardImg.src = CONFIG.belohnung.bild; }
}

// ================================================================ UPDATE
function updatePlay() {
  if (G.dialog) return updateDialog();
  if (G.shop) return updateShop();
  if (G.menu) return updateMenu();
  const p = G.player, s = G.state;
  if (!G.busy && !p.dead) controlPlayer(); else p.moving = false;
  if (p.atk > 0) { p.atk--; if (p.atk <= 13 && p.atk >= 4) swordHits(); }
  if (p.cast > 0) p.cast--;
  if (p.inv > 0) p.inv--;
  if (p.kbt > 0) { moveEnt(p, p.kbx, p.kby, PHB); p.kbt--; }
  if (G.lightBoost > 0) G.lightBoost--;
  if (s.spells.length && s.mp < s.maxMp && G.frame % 100 === 0) s.mp++;
  if (G.frame % 1800 === 0 && !G.busy) save();

  for (const e of G.enemies.slice()) if (!e.dead) updateEnemy(e);
  updateNPCs(); updateShots(); updatePickups(); updateParts(); updateBlocks(); updateFeuer(); updatePosten();
  if (!G.busy && !p.dead) checkTriggers();
  if (G.map.bigchest && s.keys.k1 && s.keys.k2 && s.keys.k3 && !s.flags.ende && G.frame % 12 === 0) sparkle(G.map.bigchest.x * 16 + rnd(2, 14), G.map.bigchest.y * 16 + rnd(0, 8), '#fff6a0', 1);
}
function updateNPCs() {
  for (const n of G.npcs) {
    if (!n.wander || G.busy) { n.moving = false; continue; }
    if (--n.t <= 0) {
      n.t = rndi(50, 150);
      if (Math.random() < 0.5) { n.vx = n.vy = 0; }
      else { const d = ['up', 'down', 'left', 'right'][rndi(0, 3)]; n.dir = d; n.vx = DIRV[d][0] * 0.4; n.vy = DIRV[d][1] * 0.4; }
    }
    if (n.vx || n.vy) {
      if (Math.abs(n.x + n.vx - n.hx) > 32 || Math.abs(n.y + n.vy - n.hy) > 32) { n.vx = n.vy = 0; }
      else moveEnt(n, n.vx, n.vy, { ox: 2, oy: 6, w: 12, h: 10 });
      n.moving = !!(n.vx || n.vy); n.anim++;
    } else n.moving = false;
  }
}
function updateShots() {
  const p = G.player;
  G.shots = G.shots.filter(s => {
    s.x += s.vx; s.y += s.vy; s.t--;
    if (s.friendly && G.frame % 2 === 0) G.parts.push({ x: s.x, y: s.y, vx: rnd(-0.3, 0.3), vy: rnd(-0.6, 0), t: 12, col: Math.random() < 0.5 ? '#ff8a20' : '#ffd040', s: 1 });
    const tx = Math.floor(s.x / 16), ty = Math.floor(s.y / 16), ch = tileAt(tx, ty);
    if (s.friendly) {
      if (ch === 'w') { setTile(tx, ty, G.map.floor, true); burst(tx * 16 + 8, ty * 16 + 8, '#ff8a20', 20, 1.8); Snd.sfx('fire'); save(); return false; }
      if (ch === 'b') { cutBush(tx, ty); return false; }
      if (ch === 'U') { lightBrazier(tx, ty); return false; }
      if (G.solids.some(e => e.kind === 'kristall' && overlap({ x: s.x - 3, y: s.y - 3, w: 6, h: 6 }, { x: e.x + 2, y: e.y + 2, w: 12, h: 13 }))) { toggleKristall(); burst(s.x, s.y, '#ff8a20', 8); return false; }
      for (const e of G.enemies) if (overlap({ x: s.x - 4, y: s.y - 4, w: 8, h: 8 }, ebox(e))) { hurtEnemy(e, s.dmg, s.x - s.vx * 4, s.y - s.vy * 4); burst(s.x, s.y, '#ff8a20', 8); return false; }
    } else if (overlap({ x: s.x - 3, y: s.y - 3, w: 6, h: 6 }, pbox(p))) { hurtPlayer(s.dmg, s.x, s.y); return false; }
    if (SOLID.has(ch) && !FLY_PASS.has(ch)) { burst(s.x, s.y, s.friendly ? '#ff8a20' : '#c08cff', 6); return false; }
    return s.t > 0;
  });
}
function updatePickups() {
  const p = G.player, s = G.state, pb = pbox(p);
  G.pickups = G.pickups.filter(k => {
    k.vz += 0.25; k.z += k.vz; if (k.z > 0) { k.z = 0; k.vz = Math.abs(k.vz) > 0.8 ? -k.vz * 0.4 : 0; }
    if (--k.t <= 0) return false;
    const box = k.kind === 'bigkey' ? { x: k.x - 2, y: k.y - 2, w: 18, h: 12 } : { x: k.x, y: k.y, w: 8, h: 8 };
    if (G.busy || !overlap(box, pb)) return true;
    if (k.kind === 'coin') { s.gold += k.v; Snd.sfx('coin'); float('+' + k.v, k.x + 4, k.y, '#ffe060'); }
    else if (k.kind === 'heart') { s.hp = Math.min(s.maxHp, s.hp + HP_PRO_HERZ); Snd.sfx('heart'); }
    else if (k.kind === 'mana') { s.mp = Math.min(s.maxMp, s.mp + 3); Snd.sfx('heart'); }
    else if (k.kind === 'bigkey') {
      script(async () => {
        s.keys[k.key] = true; s.maxHp += HP_PRO_HERZ; s.hp = s.maxHp;
        await getItem(ICON.key, DIALOGE.item[k.key]); save();
        await say(DIALOGE[G.map.boss.after]);
      });
    }
    return false;
  });
}
function updateParts() {
  G.parts = G.parts.filter(q => { q.x += q.vx; q.y += q.vy; q.vy += q.g || 0; q.vx *= 0.94; q.vy *= 0.94; return --q.t > 0; });
  G.floats = G.floats.filter(f => --f.t > 0);
  if (G.shake > 0) G.shake--;
  if (G.flash > 0) G.flash--;
  if (G.banner && --G.banner.t <= 0) G.banner = null;
}
function checkTriggers() {
  const p = G.player, s = G.state, cx = p.x + 8, cy = p.y + 12;
  for (const w of G.map.warps || []) {
    if (cx >= w.x * 16 && cx < (w.x + w.w) * 16 && cy >= w.y * 16 && cy < (w.y + w.h) * 16) {
      if (w.req && !s.flags[w.req]) {
        const [fx, fy] = DIRV[p.dir];
        for (let i = 0; i < 10; i++) moveEnt(p, -fx, -fy, PHB);
        script(() => say(s.keys[w.key] ? DIALOGE.erst_mentor : DIALOGE[w.sperre]));
      } else { if (w.tuer) Snd.sfx('door'); script(() => warpTo(w.to, w.tx, w.ty, w.dir)); }
      return;
    }
  }
  const b = G.map.boss;
  if (b && !s.flags[b.flag] && !G.boss) {
    const hb = { x: p.x + PHB.ox, y: p.y + PHB.oy, w: PHB.w, h: PHB.h }, t = b.trigger;
    if (hb.x >= t.x * 16 && hb.y >= t.y * 16 && hb.x + hb.w <= (t.x + t.w) * 16 && hb.y + hb.h <= (t.y + t.h) * 16) script(startBoss);
  }
}
async function startBoss() {
  const b = G.map.boss, s = G.state;
  for (const [x, y] of b.gates) setTile(x, y, 'G');
  G.shake = 10; Snd.sfx('door'); Snd.play('boss');
  const e = spawnEnemy(b.type, b.x * 16 - 8, b.y * 16 - 8); G.boss = e; e.t = 60;
  burst(e.x + 16, e.y + 16, '#ffffff', 20, 2);
  await wait(30);
  const seen = s.flags['intro_' + b.flag];
  await say(seen && b.introKurz ? DIALOGE[b.introKurz] : DIALOGE[b.intro]);
  s.flags['intro_' + b.flag] = true;
}

// ------------------------------------------------------------ Dialog / Menü / Laden
function updateDialog() {
  const d = G.dialog, pg = d.pages[d.i], total = pg.lines.join('').length;
  if (d.n < total) {
    d.n += 1.4; if (G.frame % 4 === 0) Snd.sfx('blip');
    if (pressed.a || pressed.b) d.n = total;
  } else if (pressed.a || pressed.b) {
    d.i++; d.n = 0;
    if (d.i >= d.pages.length) { G.dialog = null; d.res(); }
  }
}
function menuEntries() {
  const s = G.state, nm = id => (id ? ITEMS[id].name : '-');
  const cyc = (list, key) => () => { if (list.length < 2) return Snd.sfx('nope'); s[key] = list[(list.indexOf(s[key]) + 1) % list.length]; Snd.sfx('select'); };
  const slot = typ => [null, ...s.kleidung.filter(id => ITEMS[id] && ITEMS[id].typ === typ)];
  const use = id => () => {
    const it = ITEMS[id];
    if (!s.items[id]) return Snd.sfx('nope');
    const hp = it.heilt && s.hp < s.maxHp, mp = it.mana && s.spells.length && s.mp < s.maxMp;
    if (!hp && !mp) return Snd.sfx('nope');
    s.items[id]--; if (it.heilt) s.hp = Math.min(s.maxHp, s.hp + it.heilt); if (it.mana) s.mp = Math.min(s.maxMp, s.mp + it.mana); Snd.sfx('heal');
  };
  const trank = id => ({ label: ITEMS[id].name, val: 'x' + (s.items[id] || 0), id, act: use(id) });
  return [
    { label: 'Waffe', val: nm(s.weapon), id: s.weapon, act: cyc(s.weapons, 'weapon') },
    { label: 'Körper', val: nm(s.koerper), id: s.koerper, act: cyc(slot('koerper'), 'koerper') },
    { label: 'Gesicht', val: nm(s.gesicht), id: s.gesicht, act: cyc(slot('gesicht'), 'gesicht') },
    { label: 'Kopf', val: nm(s.kopf), id: s.kopf, act: cyc(slot('kopf'), 'kopf') },
    { label: 'Zauber (B)', val: nm(s.spell), id: s.spell, act: cyc(s.spells, 'spell') },
    trank('heiltrank'), trank('grosser_heiltrank'), trank('manatrank'), trank('elixier'),
    { label: 'Musik & Ton', val: Snd.on ? 'an' : 'aus', act: () => { Snd.on = !Snd.on; } },
    { label: 'Weiterspielen', val: '', act: () => { G.menu = null; save(); } },
  ];
}
function updateMenu() {
  const m = G.menu, list = menuEntries();
  if (pressed.up) { m.i = (m.i + list.length - 1) % list.length; Snd.sfx('blip'); }
  if (pressed.down) { m.i = (m.i + 1) % list.length; Snd.sfx('blip'); }
  if (pressed.a) list[m.i].act();
  if (pressed.b || pressed.start) { G.menu = null; save(); }
}
function owned(id) { const s = G.state; return s.weapons.includes(id) || s.kleidung.includes(id) || s.spells.includes(id) || s.schmuck.includes(id); }
const SHOP_ZEILEN = 8;
function updateShop() {
  const sh = G.shop, s = G.state, list = LAEDEN[sh.id].waren;
  if (pressed.up) { sh.i = (sh.i + list.length - 1) % list.length; Snd.sfx('blip'); sh.msg = ''; }
  if (pressed.down) { sh.i = (sh.i + 1) % list.length; Snd.sfx('blip'); sh.msg = ''; }
  sh.top = clamp(sh.top, Math.max(0, sh.i - SHOP_ZEILEN + 1), sh.i);
  if (pressed.a) {
    const id = list[sh.i], it = ITEMS[id], unique = it.typ !== 'trank';
    if (unique && owned(id)) { sh.msg = DIALOGE.laden_hast; Snd.sfx('nope'); }
    else if (s.gold < it.preis) { sh.msg = DIALOGE.laden_arm; Snd.sfx('nope'); }
    else if (!unique && (s.items[id] || 0) >= 9) { sh.msg = DIALOGE.laden_voll; Snd.sfx('nope'); }
    else {
      s.gold -= it.preis; Snd.sfx('coin'); sh.msg = fmt(DIALOGE.laden_gekauft, { n: it.name });
      if (it.typ === 'waffe') { s.weapons.push(id); if (!s.weapon || it.schaden > ITEMS[s.weapon].schaden) s.weapon = id; }
      else if (KLEIDUNG[it.typ]) { s.kleidung.push(id); s[it.typ] = id; sh.msg = fmt(DIALOGE.laden_angezogen, { n: it.name }); }
      else if (it.typ === 'zauber') { s.spells.push(id); if (!s.spell) s.spell = id; }
      else if (it.typ === 'schmuck') { s.schmuck.push(id); s.maxMp += it.mana || 0; s.mp = s.maxMp; }
      else s.items[id] = (s.items[id] || 0) + 1;
      save();
    }
  }
  if (pressed.b || pressed.start) { const id = sh.id; G.shop = null; script(() => say(DIALOGE[id + '_tschuess'])); }
}

// ------------------------------------------------------------ Titel & Ende
function titleOptions() { return loadSave() ? ['weiter', 'neu'] : ['neu']; }
function updateTitle() {
  const t = G.title, opts = titleOptions();
  if (pressed.up || pressed.down) { t.i = (t.i + 1) % opts.length; t.confirm = false; Snd.sfx('blip'); }
  if (pressed.a || pressed.start) {
    const o = opts[Math.min(t.i, opts.length - 1)];
    Snd.sfx('select');
    if (o === 'weiter') continueGame();
    else if (opts.length > 1 && !t.confirm) t.confirm = true;
    else newGame();
  }
}
function newGame() {
  resetRuntime();
  G.state = freshState(); G.state.gold = 0; G.mode = 'play'; G.fade = 1;
  const m = MAPS.dorf; loadMap('dorf', m.start[0], m.start[1], m.start[2]);
  script(async () => {
    await fadeTo(0, 30);
    await say(DIALOGE.intro);
    const s = G.state; s.weapons = ['holzschwert']; s.weapon = 'holzschwert';
    await getItem(ICON.swordWood, DIALOGE.item.holzschwert);
    s.gold = CONFIG.startGold; Snd.sfx('coin');
    await say(DIALOGE.intro_ende);
    s.flags.intro = true; save();
    G.banner = { text: MAPS.dorf.name, t: 160 };
  });
}
function continueGame() {
  const sv = loadSave(); if (!sv) return newGame();
  const alt = sv.hpProHerz || 2; // ältere Spielstände rechneten mit halben Herzen
  if (alt !== HP_PRO_HERZ) { sv.hp = Math.round(sv.hp * HP_PRO_HERZ / alt); sv.maxHp = Math.round(sv.maxHp * HP_PRO_HERZ / alt); sv.hpProHerz = HP_PRO_HERZ; }
  resetRuntime();
  G.state = Object.assign(freshState(), sv); G.mode = 'play'; G.fade = 1;
  loadMap(sv.map, sv.px, sv.py, sv.dir, true);
  G.banner = { text: fmt(G.map.name), t: 160 };
  script(() => fadeTo(0, 20));
}
function updateEnding() {
  G.endT++;
  if (G.endT > 300 && (pressed.a || pressed.start)) { G.mode = 'title'; G.title = { i: 0 }; Snd.play('dorf'); }
}
function update() {
  G.frame++;
  for (let i = G.timers.length - 1; i >= 0; i--) if (--G.timers[i].t <= 0) G.timers.splice(i, 1)[0].r();
  if (G.mode === 'title') updateTitle();
  else if (G.mode === 'ending') updateEnding();
  else updatePlay();
  for (const k in pressed) delete pressed[k];
}

// ================================================================ ZEICHNEN
function text(str, x, y, size = 28, col = '#fff', align = 'left', outlineCol = '#000') {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.font = `bold ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'top';
  if (outlineCol) { ctx.lineWidth = Math.max(3, size / 6); ctx.strokeStyle = outlineCol; ctx.lineJoin = 'round'; ctx.strokeText(str, x, y); }
  ctx.fillStyle = col; ctx.fillText(str, x, y);
}
function icon(img, x, y, k) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(img, x, y, img.width * k, img.height * k); }
function panel(x, y, w, h) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#f0e6c8'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#2a1f3d'; ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
  ctx.fillStyle = '#1b1430'; ctx.fillRect(x + 10, y + 10, w - 20, h - 20);
}
function frameOf(e) { return e.moving ? [1, 0, 2, 0][(e.anim >> 3) & 3] : 0; }

function drawShadow(x, y, w) { ctx.fillStyle = 'rgba(20,24,60,0.25)'; ctx.beginPath(); ctx.ellipse(x, y, w, w * 0.4, 0, 0, 6.283); ctx.fill(); }
function drawEntity(e) {
  if (e === G.player) return drawPlayer(e);
  const x = Math.round(e.x), y = Math.round(e.y);
  switch (e.kind) {
    case 'npc': drawShadow(x + 8, y + 15, 5); ctx.drawImage(SPR[e.look][e.dir][frameOf(e)], x, y); break;
    case 'chest': ctx.drawImage(SPR.chest[e.open ? 1 : 0], x, y); break;
    case 'bigchest': ctx.drawImage(SPR.bigchest[e.open ? 1 : 0], x, y); break;
    case 'lever': ctx.drawImage((e.farbe ? SPR.leverFarbe[e.farbe] : SPR.lever)[e.on ? 1 : 0], x, y); break;
    case 'block': drawShadow(x + 8, y + 15, 7); ctx.drawImage(SPR.block, x, y); break;
    case 'waechter': drawShadow(x + 8, y + 15, 6); ctx.drawImage(SPR.waechter, x, y); if (G.frame % 40 === 0) sparkle(x + 8, y + 6, '#c060ff', 1); break;
    case 'rune': ctx.drawImage(SPR.rune[e.on ? 1 : 0], x, y); if (e.on && G.frame % 30 === (e.gx * 7 + e.gy * 11) % 30) sparkle(x + 8, y + 4, '#8af8ff', 1); break;
    case 'kristall': drawShadow(x + 8, y + 15, 5); ctx.drawImage(SPR.kristall[G.kristall ? 0 : 1], x, y + Math.round(Math.sin(G.frame / 16))); break;
    case 'enemy': drawEnemy(e); break;
    case 'coin': case 'heart': case 'mana': case 'bigkey': {
      if (e.t < 120 && e.t % 8 < 4) break;
      const img = e.kind === 'coin' ? ICON.coin : e.kind === 'heart' ? ICON.heart : e.kind === 'mana' ? ICON.mana : ICON.key;
      drawShadow(x + img.width / 2, y + img.height + 1, img.width / 2.5);
      const bob = e.kind === 'bigkey' ? Math.sin(G.frame / 10) * 2 - 4 : 0;
      ctx.drawImage(img, x, Math.round(y + e.z + bob));
      if (e.kind === 'bigkey' && G.frame % 10 === 0) sparkle(x + 7, y - 2, '#fff6a0', 1);
      break;
    }
  }
}
function enemyImg(e) {
  const T = e.T, set = SPR[T.spr];
  if (T.ai === 'wolf' || T.ai === 'bossWolf') {
    const st = e.state;
    const fr = st === 'lunge' || st === 'leap' ? 2 : st === 'crouch' ? 3 : st === 'howl' ? 4 : e.moving ? (e.anim >> 3) & 1 : 0;
    const side = set[e.face || 'left'];
    return side[Math.min(fr, side.length - 1)];
  }
  if (T.human) return set[e.dir || 'down'][e.state === 'windup' ? 3 : e.state === 'swing' ? 4 : e.moving ? [1, 0, 2, 0][(e.anim >> 3) & 3] : 0];
  if (T.ai === 'bat') return set[(e.anim >> 2) & 1];
  if (T.ai === 'bossGolem') return set[e.moving && e.state !== 'stun' ? (e.anim >> 4) & 1 : 0];
  return set[(e.anim >> 4) & 1];
}
function drawEnemy(e) {
  if (e.inv > 0 && e.inv % 4 < 2 && !e.T.boss) return;
  const x = Math.round(e.x + (e.wob || 0)), y = Math.round(e.y), s = e.size, T = e.T;
  const flying = T.ai === 'bat' || T.ai === 'wisp';
  drawShadow(x + s / 2, y + s - 1 + (flying ? 3 : 0), flying ? s / 4 : s / 3);
  const img = enemyImg(e);
  ctx.globalAlpha = clamp(e.alpha, 0, 1);
  if (T.boss && e.inv > 0 && e.inv % 4 < 2) ctx.globalAlpha = 0.45 * e.alpha;
  const by = flying ? Math.sin(e.anim / 8) * 2 - 3 : 0;
  const axt = ANGRIFF[e.type] === 'axt' && (e.state === 'windup' || e.state === 'swing');
  if (axt && e.dir === 'up') drawAxe(e);
  ctx.drawImage(img, x, Math.round(y + e.z + by), s, s);
  if (axt && e.dir !== 'up') drawAxe(e);
  if (ANGRIFF[e.type] && e.state === 'swing') drawSwoosh(e);
  if (ANGRIFF[e.type] && e.state === 'windup' && e.t > 12) { R(ctx, x + 7, y - 6, 2, 3, '#ff4a3a'); R(ctx, x + 7, y - 2, 2, 1, '#ff4a3a'); }
  ctx.globalAlpha = 1;
  if (T.ai === 'bossMage' && e.alpha > 0.3 && e.shieldOff <= 0) {
    ctx.globalAlpha = 0.35 + Math.sin(G.frame / 6) * 0.1; ctx.strokeStyle = '#c08cff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(x + 16, y + 16 + e.z, 20, 22, 0, 0, 6.283); ctx.stroke();
    ctx.fillStyle = 'rgba(150,90,230,0.15)'; ctx.fill(); ctx.globalAlpha = 1;
  }
  if (T.ai === 'bossGolem' && e.state === 'stun') {
    for (let i = 0; i < 3; i++) { const a = G.frame / 10 + i * 2.1; R(ctx, x + 16 + Math.cos(a) * 9 - 1, y - 2 + Math.sin(a) * 3, 2, 2, '#ffe060'); }
  }
  if (T.ai === 'bossGolem' && e.state === 'prep') { R(ctx, x + 12, y + 7, 2, 1, '#ff3010'); R(ctx, x + 18, y + 7, 2, 1, '#ff3010'); }
  if (T.ai === 'wolf' && e.state === 'crouch' && G.frame % 8 < 4) R(ctx, x + (e.face === 'right' ? 12 : 3), y + 7, 1, 1, '#ffffff');
}
// Ork-Axt beim Ausholen und Zuschlagen
function drawAxe(e) {
  const t = e.state === 'swing' ? 1 - e.t / 12 : 0, ease = Math.sin(t * Math.PI / 2);
  const base = { down: 0, right: -Math.PI / 2, up: Math.PI, left: Math.PI / 2 }[e.dir];
  const hand = { down: [11, 10], up: [4, 7], right: [9, 9], left: [7, 9] }[e.dir];
  const ang = base + (-2.0 + 3.0 * ease) * (e.dir === 'left' ? -1 : 1) + (e.state === 'windup' ? Math.sin(G.frame * 0.9) * 0.08 : 0);
  ctx.save(); ctx.translate(Math.round(e.x) + hand[0], Math.round(e.y) + hand[1]); ctx.rotate(ang);
  ctx.fillStyle = '#140c1c'; ctx.fillRect(-1.5, -1, 3, 13); ctx.fillRect(-1, 7, 7, 7);
  ctx.fillStyle = '#5a3a1c'; ctx.fillRect(-0.5, 0, 1, 11);
  ctx.fillStyle = '#9aa0aa'; ctx.fillRect(0, 8, 5, 5); ctx.fillStyle = '#e2e8ee'; ctx.fillRect(4, 8, 1, 5);
  ctx.restore();
}
// Bogen-Wischer für Schläge mit Waffe oder Armen
function drawSwoosh(e) {
  const k = e.t / 12, a = { down: Math.PI / 2, up: -Math.PI / 2, left: Math.PI, right: 0 }[e.dir];
  const cx = e.x + 8 + Math.cos(a) * 5, cy = e.y + 9 + Math.sin(a) * 5;
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha = 0.7 * k; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, 11, a - 1.1, a + 1.1); ctx.stroke();
  ctx.globalAlpha = 0.3 * k; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(cx, cy, 9, a - 0.9, a + 0.9); ctx.stroke();
  ctx.globalAlpha = 1;
}
function drawPlayer(p) {
  const s = G.state, x = Math.round(p.x), y = Math.round(p.y);
  if (p.inv > 0 && p.inv % 6 < 3 && !p.dead) return;
  drawShadow(x + 8, y + 15, 5);
  const showSword = p.atk > 0 && s.weapon;
  if (showSword && p.dir === 'up') drawSword(p);
  const H = heroSpr(), fr = p.hold ? H.down[0] : H[p.dir][p.atk || p.cast || p.slide ? 0 : frameOf(p)];
  ctx.drawImage(fr, x, y);
  if (p.hold) { ctx.drawImage(p.hold, Math.round(x + 8 - p.hold.width / 2), y - p.hold.height - 1); R(ctx, x + 3, y + 7, 2, 2, LOOKS.heldin.skin); R(ctx, x + 11, y + 7, 2, 2, LOOKS.heldin.skin); }
  if (showSword && p.dir !== 'up') drawSword(p);
  if (p.cast > 0) { const [fx, fy] = DIRV[p.dir]; R(ctx, x + 7 + fx * 9, y + 8 + fy * 7, 2, 2, p.cast % 4 < 2 ? '#fff6a0' : '#ffb040'); }
}
function drawSword(p) {
  const w = G.state.weapon, t = 1 - p.atk / 16, ease = Math.sin(t * Math.PI / 2);
  const base = { down: 0, right: -Math.PI / 2, up: Math.PI, left: Math.PI / 2 }[p.dir];
  const hand = { down: [11, 11], up: [4, 8], right: [9, 10], left: [7, 10] }[p.dir];
  const ang = base + (-1.2 + 2.4 * ease) * (p.dir === 'left' ? -1 : 1);
  const it = ITEMS[w] || {}, col = it.farbe || '#c49264', len = 9 + Math.min(5, it.schaden || 1);
  ctx.save(); ctx.translate(Math.round(p.x) + hand[0], Math.round(p.y) + hand[1]); ctx.rotate(ang);
  ctx.fillStyle = '#140c1c'; ctx.fillRect(-2, 2, 4, len + 2);
  ctx.fillStyle = col; ctx.fillRect(-1, 3, 2, len); ctx.fillStyle = '#ffffff'; ctx.fillRect(-1, 3, 1, len - 2);
  ctx.fillStyle = '#d0a030'; ctx.fillRect(-3, 2, 6, 1.5); ctx.fillStyle = '#6b4424'; ctx.fillRect(-1, -1, 2, 3);
  ctx.restore();
}
function drawShots() {
  for (const s of G.shots) {
    if (s.kind === 'fire') { const r = 3.5 + Math.sin(G.frame) * 0.6; ctx.fillStyle = '#ff6a20'; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 6.283); ctx.fill(); ctx.fillStyle = '#ffe080'; ctx.beginPath(); ctx.arc(s.x, s.y, r * 0.5, 0, 6.283); ctx.fill(); }
    else { ctx.fillStyle = 'rgba(170,110,255,0.5)'; ctx.beginPath(); ctx.arc(s.x, s.y, 4.5, 0, 6.283); ctx.fill(); ctx.fillStyle = '#efe0ff'; ctx.beginPath(); ctx.arc(s.x, s.y, 2, 0, 6.283); ctx.fill(); }
  }
}
// Dunkelheit (Mine) bzw. Abenddämmerung (Dorf) mit Lichtern
function drawDarkness(level, col, pr, soft) {
  const lc = G.lightCtx, p = G.player, k = soft ? 0.55 : 1;
  lc.globalCompositeOperation = 'source-over'; lc.clearRect(0, 0, VW, VH);
  lc.fillStyle = `rgba(${col},${level})`; lc.fillRect(0, 0, VW, VH);
  lc.globalCompositeOperation = 'destination-out';
  const L = (x, y, r) => {
    const gx = x - G.camX, gy = y - G.camY; if (gx < -r || gy < -r || gx > VW + r || gy > VH + r) return;
    const g = lc.createRadialGradient(gx, gy, 0, gx, gy, r);
    g.addColorStop(0, `rgba(0,0,0,${k})`); g.addColorStop(0.5, `rgba(0,0,0,${0.8 * k})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    lc.fillStyle = g; lc.fillRect(gx - r, gy - r, r * 2, r * 2);
  };
  L(p.x + 8, p.y + 8, pr + (G.lightBoost > 0 ? Math.min(60, G.lightBoost) : 0) + Math.sin(G.frame / 9) * 1.5);
  for (const t of G.lights) L(t.x, t.y, t.r + Math.sin(G.frame / 5 + t.x) * 2);
  for (const s of G.shots) L(s.x, s.y, 28);
  if (G.boss) L(G.boss.x + 16, G.boss.y + 16, 30);
  ctx.setTransform(S, 0, 0, S, 0, 0); ctx.drawImage(G.lightCanvas, 0, 0);
  // warmes Leuchten
  ctx.globalCompositeOperation = 'lighter';
  for (const t of G.lights) {
    const gx = t.x - G.camX, gy = t.y - G.camY, r = t.r * 0.75;
    if (gx < -r || gy < -r || gx > VW + r || gy > VH + r) continue;
    const c = t.cold ? '110,210,255' : '255,160,60', a = (soft ? 0.3 : 0.2) + Math.sin(G.frame / 7 + t.x * 0.3) * 0.03;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
    g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g; ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
}
function drawFog() {
  ctx.fillStyle = 'rgba(200,210,222,0.10)'; ctx.fillRect(0, 0, VW, VH);
  for (let i = 0; i < 8; i++) {
    const x = ((G.frame * (0.12 + i * 0.02) + i * 97) % (VW + 160)) - 80, y = (i * 37 + Math.sin(G.frame / 90 + i) * 10) % VH;
    ctx.fillStyle = 'rgba(232,238,244,0.10)'; ctx.beginPath(); ctx.ellipse(x, y, 70, 24, 0, 0, 6.283); ctx.fill();
  }
}
const BULB_COLS = ['#ff4a4a', '#ffe060', '#60c0ff', '#80ff80', '#ff80e0'];
function drawTwinkles() {
  if (!G.xmas) return;
  ctx.setTransform(S, 0, 0, S, -G.camX * S, -G.camY * S);
  XMAS_BULBS.forEach(([bx, by], i) => {
    if (((G.frame >> 4) + i) % 4 === 0) return;
    const c = BULB_COLS[(i + (G.frame >> 5)) % BULB_COLS.length];
    ctx.globalAlpha = 0.35; R(ctx, G.xmas.x + bx - 1, G.xmas.y + by - 1, 3, 3, c);
    ctx.globalAlpha = 1; R(ctx, G.xmas.x + bx, G.xmas.y + by, 1, 1, c);
  });
  if (G.frame % 50 < 25) { ctx.globalAlpha = 0.5; R(ctx, G.xmas.x + 13, G.xmas.y + 3, 6, 1, '#fff6c0'); R(ctx, G.xmas.x + 15, G.xmas.y + 1, 2, 5, '#fff6c0'); ctx.globalAlpha = 1; }
}

function renderWorld() {
  const p = G.player, mw = G.W * 16, mh = G.H * 16;
  let cx = Math.round(p.x + 8 - VW / 2), cy = Math.round(p.y + 8 - VH / 2);
  cx = mw <= VW ? Math.round((mw - VW) / 2) : clamp(cx, 0, mw - VW);
  cy = mh <= VH ? Math.round((mh - VH) / 2) : clamp(cy, 0, mh - VH);
  G.camX = cx; G.camY = cy;
  if (mw < VW || mh < VH) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0c0814'; ctx.fillRect(0, 0, CW, CH); }
  const sh = G.shake > 0 ? (G.shake > 8 ? 2 : 1) : 0, sx = sh ? rndi(-sh, sh) : 0, sy = sh ? rndi(-sh, sh) : 0;
  ctx.setTransform(S, 0, 0, S, (-cx + sx) * S, (-cy + sy) * S);
  ctx.drawImage(G.mapCanvas, 0, 0);
  const list = [...G.solids, ...G.enemies, ...G.pickups, p];
  list.sort((a, b) => (a.y + (a.size || 16)) - (b.y + (b.size || 16)));
  for (const e of list) drawEntity(e);
  drawShots();
  for (const q of G.parts) R(ctx, Math.round(q.x), Math.round(q.y), q.s, q.s, q.col);
  ctx.setTransform(S, 0, 0, S, 0, 0);
  if (G.map.dark) drawDarkness(G.map.dark, '6,4,12', 54);
  if (G.map.dusk) drawDarkness(G.map.dusk, '14,18,58', 46, true);
  if (G.map.fog) drawFog();
  if (G.map.tint) { ctx.setTransform(S, 0, 0, S, 0, 0); ctx.fillStyle = G.map.tint; ctx.fillRect(0, 0, VW, VH); }
  drawTwinkles();
  if (G.flash > 0) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = `rgba(255,255,240,${G.flash / 24})`; ctx.fillRect(0, 0, CW, CH); }
  for (const f of G.floats) text(f.text, (f.x - cx) * S, (f.y - cy) * S - (70 - f.t) * 0.8 - 30, 24, f.col, 'center');
}
// Lebenspunkte als Herzen mit Bruchteil, z. B. 11 → "2¾"
function herzText(hp) {
  const q = Math.ceil(hp * 4 / HP_PRO_HERZ), h = Math.floor(q / 4), r = q % 4;
  return r ? (h ? String(h) : '') + ['', '¼', '½', '¾'][r] : String(h);
}
function renderHUD() {
  const s = G.state;
  ctx.setTransform(S, 0, 0, S, 0, 0);
  for (let i = 0; i < Math.ceil(s.maxHp / HP_PRO_HERZ); i++) {
    const v = Math.max(0, Math.min(HP_PRO_HERZ, Math.ceil(s.hp - i * HP_PRO_HERZ)));
    ctx.drawImage(ICON.hud[Math.ceil(v * 4 / HP_PRO_HERZ)], 3 + i * 10, 2);
  }
  let bx = 4;
  if (s.spells.length) { R(ctx, 4, 13, s.maxMp * 3 + 2, 4, '#140c1c'); R(ctx, 5, 14, s.maxMp * 3, 2, '#2a2a4a'); R(ctx, 5, 14, s.mp * 3, 2, '#4aa0ff'); bx = s.maxMp * 3 + 9; }
  if (s.spell) {
    const ic = itemIcon(s.spell);
    ctx.setTransform(S, 0, 0, S, 0, 0); R(ctx, bx - 1, 11, 11, 11, '#140c1c'); R(ctx, bx, 12, 9, 9, '#2a1f3d');
    ctx.drawImage(ic, bx + Math.floor((9 - ic.width) / 2), 12 + Math.floor((9 - ic.height) / 2));
    text('B', (bx + 11) * S, 12 * S, 18, '#ffcf7a');
  }
  ctx.setTransform(S, 0, 0, S, 0, 0);
  ctx.drawImage(ICON.coin, VW - 34, 4);
  ['k1', 'k2', 'k3'].forEach((k, i) => ctx.drawImage(s.keys[k] ? ICON.key : ICON.keyGray, VW - 48 + i * 15 - 2, 14));
  const sk = s.smallKeys[G.mapId] || 0;
  if (sk) ctx.drawImage(ICON.smallKey, VW - 62, 4);
  text(String(s.gold), (VW - 25) * S, 2 * S, 30, '#ffe680');
  if (sk) text('x' + sk, (VW - 56) * S, 3 * S, 22, '#fff');
  if (G.boss) {
    const b = G.boss, w = 400, x = (CW - w) / 2;
    text(b.T.name, CW / 2, 14, 24, '#ffd0d0', 'center');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#140c1c'; ctx.fillRect(x - 4, 46, w + 8, 18); ctx.fillStyle = '#4a1a24'; ctx.fillRect(x, 50, w, 10);
    ctx.fillStyle = '#e83a4a'; ctx.fillRect(x, 50, w * Math.max(0, b.hp) / b.T.hp, 10);
  }
  if (G.banner) {
    const a = Math.min(1, G.banner.t / 30, (160 - G.banner.t) / 20);
    ctx.globalAlpha = Math.max(0, a); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `bold 34px ${FONT}`; const w = ctx.measureText(G.banner.text).width + 60;
    ctx.fillStyle = 'rgba(20,12,28,0.8)'; ctx.fillRect((CW - w) / 2, 96, w, 60);
    ctx.fillStyle = '#f0e6c8'; ctx.fillRect((CW - w) / 2, 96, w, 3); ctx.fillRect((CW - w) / 2, 153, w, 3);
    text(G.banner.text, CW / 2, 107, 34, '#f8eed0', 'center');
    ctx.globalAlpha = 1;
  }
}
function renderDialog() {
  const d = G.dialog, pg = d.pages[d.i];
  const bw = dialogW(), bx = Math.round((CW - bw) / 2), by = CH - 196, bh = 178;
  panel(bx, by, bw, bh);
  let tx = bx + 30;
  if (pg.sp) {
    ctx.font = `bold 26px ${FONT}`; const nw = ctx.measureText(pg.sp.name).width + 40;
    panel(bx + 16, by - 46, nw, 52); text(pg.sp.name, bx + 36, by - 34, 26, pg.sp.col);
    const set = pg.sp.look === 'heldin' ? heroSpr() : SPR[pg.sp.look];
    if (set) {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#2a1f3d'; ctx.fillRect(bx + 22, by + 28, 76, 76);
      ctx.drawImage(set.down[0], 0, 0, 16, 11, bx + 28, by + 44, 64, 44);
      tx = bx + 120;
    }
  }
  let n = Math.floor(d.n);
  pg.lines.forEach((l, i) => { const part = l.slice(0, Math.max(0, n)); n -= l.length; text(part, tx, by + 26 + i * 46, 30, '#f8f2e4', 'left', null); });
  if (d.n >= pg.lines.join('').length && G.frame % 40 < 26) text('▼', bx + bw - 44, by + bh - 50, 26, '#ffcf7a', 'left', null);
}
function renderMenu() {
  const s = G.state, list = menuEntries(), m = G.menu, ox = Math.round((CW - 960) / 2);
  panel(ox + 40, 22, 880, CH - 44);
  text('Inventar', ox + 80, 38, 32, '#ffcf7a');
  list.forEach((e, i) => {
    const y = 88 + i * 42;
    if (i === m.i) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#3a2d56'; ctx.fillRect(ox + 64, y - 6, 520, 38); text('▶', ox + 70, y, 24, '#ffcf7a', 'left', null); }
    if (e.id) { const ic = itemIcon(e.id); icon(ic, ox + 104 + (36 - ic.width * 3) / 2, y + (28 - ic.height * 3) / 2, 3); }
    text(e.label, ox + 150, y, 24, '#f8f2e4', 'left', null);
    text(e.val, ox + 574, y + 2, 22, e.val === '-' ? '#7a7090' : '#a6ec96', 'right', null);
  });
  const wx = ox + 612;
  text('Angriff: ' + (s.weapon ? ITEMS[s.weapon].schaden : 0) + '   Schutz: ' + schutzWert(s), wx, 88, 22, '#f8f2e4', 'left', null);
  text('Herzen: ' + herzText(s.hp) + ' / ' + herzText(s.maxHp), wx, 120, 22, '#f8f2e4', 'left', null);
  text('Mana: ' + s.mp + ' / ' + s.maxMp + '    Gold: ' + s.gold, wx, 152, 22, '#f8f2e4', 'left', null);
  // Vorschau der Heldin mit aktueller Kleidung
  const H = heroSpr(), bob = (G.frame >> 5) & 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#2a1f3d'; ctx.fillRect(wx, 190, 280, 128);
  ctx.drawImage(H.down[bob ? 1 : 2], wx + 20, 200, 108, 108);
  ctx.drawImage(H.right[0], wx + 150, 218, 72, 72);
  ctx.drawImage(H.up[0], wx + 214, 218, 72, 72);
  ['k1', 'k2', 'k3'].forEach((k, i) => icon(s.keys[k] ? ICON.key : ICON.keyGray, wx + i * 76, 334, 4));
  const cur = list[m.i];
  const desc = cur.id && ITEMS[cur.id] ? ITEMS[cur.id].text : cur.label === 'Musik & Ton' ? 'Musik und Soundeffekte an- oder ausschalten.'
    : KLEIDUNG[{ 'Körper': 'koerper', 'Gesicht': 'gesicht', 'Kopf': 'kopf' }[cur.label]] ? 'Nichts angezogen. Kleidung gibt es bei Lotte.' : '';
  ctx.font = `bold 21px ${FONT}`;
  wrapText(desc, 280).slice(0, 5).forEach((l, i) => text(l, wx, 380 + i * 28, 21, '#cfc6dc', 'left', null));
  text('A: wählen / wechseln    B: zurück', CW / 2, CH - 52, 20, '#8a7f9a', 'center', null);
}
function renderShop() {
  const s = G.state, sh = G.shop, ox = Math.round((CW - 960) / 2), L = LAEDEN[sh.id], list = L.waren;
  panel(ox + 40, 30, 880, CH - 60);
  text(fmt(L.titel), ox + 80, 54, 34, '#ffcf7a');
  icon(ICON.coin, ox + 730, 60, 4); text(String(s.gold), ox + 770, 54, 32, '#ffe680');
  list.slice(sh.top, sh.top + SHOP_ZEILEN).forEach((id, k) => {
    const i = sh.top + k, it = ITEMS[id], y = 108 + k * 50, have = it.typ !== 'trank' && owned(id);
    if (i === sh.i) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#3a2d56'; ctx.fillRect(ox + 64, y - 6, 832, 46); text('▶', ox + 72, y, 26, '#ffcf7a', 'left', null); }
    const ic = itemIcon(id); icon(ic, ox + 112 + (40 - ic.width * 4) / 2, y + (32 - ic.height * 4) / 2, 4);
    text(it.name + (it.typ === 'trank' ? '  (' + (s.items[id] || 0) + ')' : ''), ox + 168, y, 26, have ? '#7a7090' : '#f8f2e4', 'left', null);
    text(have ? 'gekauft' : it.preis + ' G', ox + 870, y, 26, have ? '#7a7090' : s.gold >= it.preis ? '#ffe680' : '#c06070', 'right', null);
  });
  if (sh.top > 0) text('▲', ox + 480, 80, 22, '#ffcf7a', 'center', null);
  if (sh.top + SHOP_ZEILEN < list.length) text('▼', ox + 480, 108 + SHOP_ZEILEN * 50 - 12, 22, '#ffcf7a', 'center', null);
  const it = ITEMS[list[sh.i]];
  const stat = [KLEIDUNG[it.typ], it.schaden ? 'Angriff ' + it.schaden : '', it.schutz ? 'Schutz ' + it.schutz : '', it.kosten ? 'Kostet ' + it.kosten + ' Mana' : ''].filter(Boolean).join(', ');
  text(sh.msg || (it.text + (stat ? '  (' + stat + ')' : '')), ox + 80, CH - 118, 23, sh.msg ? '#ffcf7a' : '#cfc6dc', 'left', null);
  text('A: kaufen    B: verlassen', CW / 2, CH - 72, 22, '#8a7f9a', 'center', null);
}

function drawStars(n, maxY, seed) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 0; i < n; i++) {
    const sx = hash(i, seed) * CW, sy = hash(seed, i) * maxY, tw = Math.sin(G.frame / 18 + i * 1.7);
    if (tw < -0.2) continue;
    ctx.globalAlpha = 0.4 + tw * 0.5; ctx.fillStyle = i % 5 ? '#ffffff' : '#ffe8a0';
    ctx.fillRect(Math.round(sx), Math.round(sy), 3, 3);
    if (tw > 0.85) { ctx.fillRect(Math.round(sx) - 3, Math.round(sy) + 1, 9, 1); ctx.fillRect(Math.round(sx) + 1, Math.round(sy) - 3, 1, 9); }
  }
  ctx.globalAlpha = 1;
}
const TITLE_Y = 430;
let titleBg = null;
function renderTitle() {
  if (!titleBg) {
    const m = MAPS.dorf, rows = m.tiles.map(r => r.split(''));
    titleBg = mk(rows[0].length * 16, rows.length * 16, x => rows.forEach((r, ty) => r.forEach((ch, tx) => x.drawImage(tileFor(rows, tx, ty, '.'), tx * 16, ty * 16))));
  }
  const range = titleBg.width - VW, off = range > 0 ? (G.frame * 0.12) % (range * 2) : 0;
  ctx.setTransform(S, 0, 0, S, 0, 0); ctx.drawImage(titleBg, -Math.round(off > range ? range * 2 - off : off), -56);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, CH); g.addColorStop(0, 'rgba(12,10,36,0.95)'); g.addColorStop(0.55, 'rgba(16,14,48,0.55)'); g.addColorStop(1, 'rgba(12,10,36,0.88)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
  drawStars(40, 200, 7);
  ctx.font = `bold 76px ${FONT}`; const tw = ctx.measureText(CONFIG.titel).width, ts = tw > CW - 80 ? Math.floor(76 * (CW - 80) / tw) : 76;
  text(CONFIG.titel, CW / 2, 64, ts, '#ffd860', 'center', '#3a1a08');
  text(CONFIG.untertitel, CW / 2, 64 + ts + 22, 34, '#f0e6c8', 'center', '#1b1430');
  ctx.setTransform(S, 0, 0, S, 0, 0);
  const bob = Math.sin(G.frame / 20) > 0 ? 1 : 0, mx = Math.round(VW / 2);
  ctx.drawImage(SPR.heldin.down[0], 0, 0, 16, 16, mx - 44, 62 + bob, 32, 32);
  ctx.drawImage(SPR.bigchest[0], 0, 0, 16, 16, mx - 16, 66, 32, 32);
  ctx.drawImage(SPR.mentor.down[0], 0, 0, 16, 16, mx + 12, 62 + (1 - bob), 32, 32);
  const opts = titleOptions(), t = G.title, lab = { weiter: 'Weiterspielen', neu: 'Neues Spiel' };
  opts.forEach((o, i) => {
    const y = TITLE_Y + i * 56, sel = i === Math.min(t.i, opts.length - 1);
    text((sel ? '▶ ' : '   ') + lab[o], CW / 2, y, 34, sel ? '#ffffff' : '#a89cc0', 'center', '#1b1430');
  });
  if (t.confirm) text('Achtung: Der Spielstand wird überschrieben. Nochmal A drücken.', CW / 2, 560, 22, '#ffb0b0', 'center', '#1b1430');
  else text(IS_TOUCH ? 'Antippen zum Starten' : 'Pfeiltasten/WASD  ·  Leertaste = A  ·  X = B  ·  Enter = Menü', CW / 2, 590, 20, '#8a7f9a', 'center', null);
}
function renderEnding() {
  const t = G.endT;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, CH); g.addColorStop(0, '#0d0a24'); g.addColorStop(1, '#2a1640');
  ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
  drawStars(70, CH, 3);
  ctx.save(); ctx.translate(CW / 2, 150); ctx.rotate(t / 300);
  for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.fillStyle = 'rgba(255,230,150,0.07)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-40, -520); ctx.lineTo(40, -520); ctx.fill(); }
  ctx.restore();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(SPR.bigchest[1], CW / 2 - 48, 100, 96, 96);
  ctx.drawImage(heroSpr().down[0], CW / 2 - 170, 120, 72, 72);
  ctx.drawImage(SPR.mentor.down[0], CW / 2 + 98, 120, 72, 72);
  for (let i = 0; i < 8; i++) { const hx = (i * 173 + t * 0.6) % CW, hy = CH - ((t * (0.5 + i * 0.1) + i * 90) % (CH + 40)); ctx.globalAlpha = 0.45; ctx.drawImage(ICON.heart, hx, hy, 28, 24); }
  const a = Math.min(1, t / 60); ctx.globalAlpha = a;
  const B = CONFIG.belohnung; let y = 214;
  text(B.titel, CW / 2, y, 56, '#ffd860', 'center', '#3a1a08'); y += 76;
  const img = G.rewardImg && G.rewardImg.complete && G.rewardImg.naturalWidth ? G.rewardImg : null;
  if (img) { const k = Math.min(380 / img.naturalWidth, 170 / img.naturalHeight); const w = img.naturalWidth * k, h = img.naturalHeight * k; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(img, (CW - w) / 2, y, w, h); y += h + 14; }
  for (const l of B.zeilen) { text(fmt(l), CW / 2, y, 30, '#f8f2e4', 'center', '#1b1430'); y += 40; }
  text(fmt(B.gruss), CW / 2, Math.min(y + 8, CH - 50), 26, '#ffb0d0', 'center', '#1b1430');
  ctx.globalAlpha = 1;
}

function syncBodyClasses() {
  const dlg = !!G.dialog, nomenu = G.mode !== 'play';
  if (dlg !== G._dlg) { G._dlg = dlg; document.body.classList.toggle('dlg', dlg); }
  if (nomenu !== G._nomenu) { G._nomenu = nomenu; document.body.classList.toggle('nomenu', nomenu); }
}
function render() {
  ctx.imageSmoothingEnabled = false;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, CW, CH);
  if (G.mode === 'title') renderTitle();
  else if (G.mode === 'ending') renderEnding();
  else {
    renderWorld(); renderHUD();
    if (G.menu) renderMenu();
    if (G.shop) renderShop();
    if (G.dialog) renderDialog();
  }
  if (G.fade > 0) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = `rgba(0,0,0,${G.fade})`; ctx.fillRect(0, 0, CW, CH); }
  syncBodyClasses();
}

// ================================================================ HAUPTSCHLEIFE
let last = performance.now(), acc = 0;
function loop(t) {
  acc += Math.min(100, t - last); last = t;
  while (acc >= 1000 / 60) { update(); acc -= 1000 / 60; }
  render();
  requestAnimationFrame(loop);
}
buildSprites(); layout(); Snd.play('dorf');
requestAnimationFrame(loop);
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); if (Snd.ac) Snd.ac.suspend(); } else if (Snd.ac) Snd.ac.resume(); });
try { if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* z. B. in einer Vorschau ohne Service Worker */ }

// ================================================================ TEST-HILFEN (Konsole)
window.DBG = {
  G,
  warp: (id, x, y) => { const m = MAPS[id]; loadMap(id, x ?? m.start[0], y ?? m.start[1], 'down'); },
  alles: () => { const s = G.state; Object.assign(s.keys, { k1: true, k2: true, k3: true }); Object.assign(s.flags, { ch2: true, ch3: true }); s.spells = ['feuerball', 'licht', 'heilung']; s.spell = 'feuerball'; s.gold += 500; },
  zauber: () => { const s = G.state; s.spells = ['feuerball', 'licht']; s.spell = 'feuerball'; Object.assign(s.flags, { ch2: true, ch3: true }); s.mp = s.maxMp = 20; },
  god: () => { G.god = !G.god; return G.god; },
  check() {
    const report = {}, OPEN = new Set(['K', 'G', 'w', 'f', 'g', 'b', '!', '?']);
    for (const id in MAPS) {
      const m = MAPS[id], rows = mapRows(m); (m.signs || []).forEach(s => { rows[s.y][s.x] = 'S'; });
      const H = rows.length, W = rows[0].length, seen = new Set(), q = [m.start.slice(0, 2)];
      const solidEnt = new Set([...(m.chests || []), ...(m.levers || []), ...(m.npcs || []), ...(m.kristalle || []), ...(m.waechter ? [m.waechter] : []), ...(m.bigchest ? [m.bigchest] : [])].map(o => o.x + ',' + o.y));
      while (q.length) {
        const [x, y] = q.pop(), k = x + ',' + y;
        if (x < 0 || y < 0 || x >= W || y >= H || seen.has(k)) continue;
        const ch = rows[y][x]; if ((SOLID.has(ch) && !OPEN.has(ch)) || solidEnt.has(k)) continue;
        seen.add(k); q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      const near = o => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => seen.has((o.x + a) + ',' + (o.y + b)));
      const bad = [];
      [...(m.chests || []), ...(m.levers || []), ...(m.npcs || [])].forEach(o => { if (!near(o)) bad.push('unerreichbar: ' + (o.id || o.x + ',' + o.y)); if (SOLID.has(rows[o.y][o.x])) bad.push('auf Wand: ' + (o.id || '')); });
      (m.enemies || []).forEach(([t, x, y]) => { if (SOLID.has(rows[y][x])) bad.push('Gegner in Wand: ' + t + ' ' + x + ',' + y); });
      (m.warps || []).forEach(w => { if (!seen.has(w.x + ',' + w.y)) bad.push('Warp unerreichbar: ' + w.to); });
      if (m.boss && !seen.has(m.boss.x + ',' + m.boss.y)) bad.push('Boss unerreichbar');
      report[id] = bad.length ? bad : 'ok';
    }
    return report;
  },
};
