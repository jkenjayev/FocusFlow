// Shared drawing code for the app icon (desktop and Android). No dependencies.
import { deflateSync } from 'node:zlib';

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const cover = (sdf) => clamp(0.5 - sdf); // 1px anti-aliased edge

function roundedRectSdf(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r), qy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Ring with a progress arc (clockwise from 12 o'clock). Returns coverage 0..1 of the lit arc and the dim track. */
function ring(px, py, cx, cy, radius, thickness, fraction) {
  const d = Math.abs(Math.hypot(px - cx, py - cy) - radius) - thickness / 2;
  const edge = cover(d);
  let ang = Math.atan2(py - cy, px - cx) + Math.PI / 2;
  if (ang < 0) ang += Math.PI * 2;
  const lit = ang / (Math.PI * 2) <= fraction;
  // Round cap at the arc end
  const endAng = fraction * Math.PI * 2 - Math.PI / 2;
  const ex = cx + Math.cos(endAng) * radius, ey = cy + Math.sin(endAng) * radius;
  const cap = cover(Math.hypot(px - ex, py - ey) - thickness / 2);
  const sx = cx + Math.cos(-Math.PI / 2) * radius, sy = cy + Math.sin(-Math.PI / 2) * radius;
  const startCap = cover(Math.hypot(px - sx, py - sy) - thickness / 2);
  return { track: edge, lit: Math.max(lit ? edge : 0, cap, startCap) };
}

function appIcon(size, bodyRatio = 0.8047, round = false) {
  const buf = Buffer.alloc(size * size * 4);
  const body = size * bodyRatio; // macOS icon grid: 824/1024
  const c = size / 2, r = round ? body / 2 : body * 0.2237;
  const SS = 2; // supersample
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let R = 0, G = 0, B = 0, A = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
      const shape = clamp(0.5 - roundedRectSdf(px, py, c, c, body / 2, body / 2, r));
      if (shape <= 0) continue;
      // diagonal gradient: indigo -> violet -> coral
      const t = clamp(((px - c) + (py - c)) / (body * 1.2) + 0.5);
      let cr, cg, cb;
      if (t < 0.6) { const k = t / 0.6; cr = mix(79, 139, k); cg = mix(70, 92, k); cb = mix(229, 246, k); }
      else { const k = (t - 0.6) / 0.4; cr = mix(139, 255, k); cg = mix(92, 122, k); cb = mix(246, 110, k); }
      // soft highlight at the top
      const hl = clamp(1 - (py - (c - body / 2)) / (body * 0.55)) * 0.18;
      cr = mix(cr, 255, hl); cg = mix(cg, 255, hl); cb = mix(cb, 255, hl);
      const rg = ring(px, py, c, c, body * 0.27, body * 0.085, 0.72);
      const trackA = rg.track * 0.28, litA = rg.lit;
      cr = mix(mix(cr, 255, trackA), 255, litA); cg = mix(mix(cg, 255, trackA), 255, litA); cb = mix(mix(cb, 255, trackA), 255, litA);
      const dot = cover(Math.hypot(px - c, py - c) - body * 0.05);
      cr = mix(cr, 255, dot); cg = mix(cg, 255, dot); cb = mix(cb, 255, dot);
      R += cr * shape; G += cg * shape; B += cb * shape; A += shape;
    }
    const n = SS * SS, i = (y * size + x) * 4;
    if (A > 0) { buf[i] = Math.round(R / A); buf[i + 1] = Math.round(G / A); buf[i + 2] = Math.round(B / A); buf[i + 3] = Math.round((A / n) * 255); }
  }
  return png(size, size, buf);
}

/** Black + alpha only: macOS recolours template images for light/dark menu bars. */
function trayIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const c = size / 2;
  const SS = 4;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
      const rg = ring(px, py, c, c, size * 0.36, size * 0.12, 0.72);
      const dot = cover(Math.hypot(px - c, py - c) - size * 0.075);
      a += Math.max(rg.lit, rg.track * 0.35, dot);
    }
    const i = (y * size + x) * 4;
    buf[i + 3] = Math.round(clamp(a / (SS * SS)) * 255);
  }
  return png(size, size, buf);
}


/** The ring and dot only, on a transparent canvas: the foreground layer of an Android adaptive icon. */
function glyph(size, bodyRatio = 0.9) {
  const buf = Buffer.alloc(size * size * 4);
  const body = size * bodyRatio;
  const c = size / 2;
  const SS = 3;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
      const rg = ring(px, py, c, c, body * 0.27, body * 0.085, 0.72);
      const dot = cover(Math.hypot(px - c, py - c) - body * 0.05);
      a += Math.max(rg.lit, rg.track * 0.28, dot);
    }
    const i = (y * size + x) * 4;
    buf[i] = buf[i + 1] = buf[i + 2] = 255;
    buf[i + 3] = Math.round(clamp(a / (SS * SS)) * 255);
  }
  return png(size, size, buf);
}

export { png, appIcon, trayIcon, glyph };
