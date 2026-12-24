// node checkTiming.mjs before.jpg after.jpg (requires djpeg from libjpeg)
// Measure the orange fill on its black track in the 1920 x 1080 design space.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

function box(path) {
  const ppm = execFileSync("djpeg", ["-rgb", path], { maxBuffer: 32 * 1024 * 1024 });
  const [header, w, h] = /^P6\s+(\d+)\s+(\d+)\s+255\n/.exec(ppm.toString("ascii", 0, 32));
  const scale = Number(w) / 1920;
  assert.equal(Number(h), 1080 * scale);
  const pixels = ppm.subarray(header.length);
  assert.equal(pixels.length, w * h * 3);
  const offset = (x, y) => (y * w + x) * 3;
  const rows = [], columns = [];
  for (let y = Math.round(120 * scale); y < 320 * scale; y++) {
    for (let x = 0; x < 620 * scale; x++) {
      const i = offset(x, y);
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      if (r > 70 && r > 1.5 * g && g > b + 25) {
        rows[y] = (rows[y] || 0) + 1;
        columns[x] = (columns[x] || 0) + 1;
      }
    }
  }
  function bounds(counts) {
    const filled = counts.flatMap((count, i) => count > 60 * scale ? [i] : []);
    assert.ok(filled.length, "Missing box in " + path);
    assert.ok(Math.abs(filled.length / scale - 120) < 6, "Unexpected box size in " + path);
    return filled[0];
  }
  const left = bounds(columns), top = bounds(rows);
  const reds = [];
  for (let y = top + 10; y < top + 120 * scale - 10; y++)
    for (let x = left + 10; x < left + 120 * scale - 10; x++)
      reds.push(pixels[offset(x, y)]);
  reds.sort((a, b) => a - b);
  return { left: left / scale, top: top / scale, red: reds[Math.floor(reds.length / 2)] };
}

const before = box(process.argv[2]), after = box(process.argv[3]);
const movement = after.left - before.left;
const opacity = after.red / before.red;
console.log(JSON.stringify({ before, after, movement, opacity }));
// Allow for JPEG edges, color conversion and rounding at 720p.
assert.ok(Math.abs(before.left - 60) <= 4 && Math.abs(after.left - 420) <= 4);
assert.ok(Math.abs(movement - 360) <= 4 && Math.abs(after.top - before.top) <= 3);
assert.ok(before.red >= 230 && Math.abs(opacity - 0.5) <= 0.06);
