// Runs in Chrome. Paints each garment's fabric, stitching and artwork in pattern space, in metres.
// The print is our own drawing in the style of the listing, not the seller's image.

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const lattice = (() => {
  const next = random(7);
  return Float32Array.from({ length: 65536 }, next);
})();
/** Smooth noise, 0 to 1. */
const noise = (x, y) => {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [ease(0, 1, x - i), ease(0, 1, y - j)];
  const at = (a, b) => lattice[((a & 255) + (b & 255) * 256) & 65535];
  return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v);
};
const cloudy = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 5) * 0.15;

const canvasOf = (width, height) => {
  const canvas = new OffscreenCanvas(width, height);
  return [canvas, canvas.getContext("2d", { willReadFrequently: true })];
};

/** A canvas in metres with y up, moved to one pattern piece. */
function onPiece(ctx, job, scale, name, draw) {
  const [ox, oy] = job.sheet.at[name];
  ctx.save();
  ctx.setTransform(scale, 0, 0, -scale, ox * scale, (job.sheet.height - oy) * scale);
  draw(ctx);
  ctx.restore();
}

const trace = (ctx, points) => {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
};

/** Moves a line sideways, towards the inside of an anticlockwise piece. */
const inset = (line, by) =>
  line.map(([x, y], i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const size = Math.hypot(dx, dy) || 1;
    return [x - (dy / size) * by, y + (dx / size) * by];
  });

function stitch(ctx, points, colour, width = 0.0014, dash = [0.0034, 0.0014]) {
  ctx.save();
  ctx.setLineDash(dash);
  ctx.lineWidth = width;
  ctx.strokeStyle = colour;
  trace(ctx, points);
  ctx.stroke();
  ctx.restore();
}

const line = (ctx, points, colour, width) => {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  trace(ctx, points);
  ctx.stroke();
};

const bend = ([x0, y0], [x1, y1], [x2, y2], steps = 24) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return [(1 - t) ** 2 * x0 + 2 * t * (1 - t) * x1 + t * t * x2, (1 - t) ** 2 * y0 + 2 * t * (1 - t) * y1 + t * t * y2];
  });

// ---------------------------------------------------------------- jeans

const FLY = [[0.031, 1.002], [0.031, 0.907], [0.02, 0.882], [0.002, 0.871]];
const FRONT_POCKET = bend([0.105, 1.002], [0.108, 0.935], [0.222, 0.925]);
const BACK_POCKET = [[0.056, 0.95], [0.06, 0.835], [0.118, 0.805], [0.176, 0.835], [0.18, 0.95]];
const YOKE = [[0, 0.9645], [0.24, 0.994]];

/** Where the details sit on one pair. The design's own marks win over the faded baggy jeans' ones. */
const jeansCut = (job) => ({ fly: FLY, pocket: FRONT_POCKET, back: BACK_POCKET, yoke: YOKE, ...job.marks });
/** Shrinks a line towards a point, for a second row of stitching inside a pocket. */
const shrink = (points, [cx, cy], sx, sy) => points.map(([x, y]) => [cx + (x - cx) * sx, cy + (y - cy) * sy]);

function eachJeanPiece(job, visit) {
  for (const { name, edges } of job.edges) visit(name, edges, name.endsWith("L") ? 1 : -1, name.startsWith("front"));
}

/** Raised and sunk detail: 128 is flat. */
function jeansRelief(ctx, job, scale) {
  const cut = jeansCut(job);
  eachJeanPiece(job, (name, edges, side, front) =>
    onPiece(ctx, job, scale, name, () => {
      // Mirrored pieces run clockwise, so their inside is on the other hand.
      const seam = (edge, felled) => {
        line(ctx, inset(edges[edge], side * (felled ? 0.007 : 0.004)), "#a4a4a4", felled ? 0.013 : 0.007);
        line(ctx, edges[edge], "#3c3c3c", 0.0022);
      };
      seam("outer", front);
      seam("inner", true);
      seam("centre", true);
      line(ctx, inset(edges.hem, side * 0.011), "#a8a8a8", 0.022);
      ctx.scale(side, 1);
      const patch = (points) => {
        trace(ctx, points);
        ctx.fillStyle = "#969696";
        ctx.fill();
        line(ctx, points, "#4a4a4a", 0.0018);
      };
      ctx.fillStyle = "#a0a0a0";
      ctx.fillRect(-0.02, 1.006, 0.3, 0.06);
      if (front) {
        if (cut.coin && side === -1) patch(cut.coin);
        line(ctx, inset(cut.pocket, -0.004), "#9c9c9c", 0.009);
        line(ctx, cut.pocket, "#383838", 0.002);
        if (side === 1) line(ctx, cut.fly, "#9a9a9a", 0.006);
      } else {
        patch(cut.back);
        line(ctx, cut.yoke, "#a0a0a0", 0.012);
        line(ctx, cut.yoke, "#444", 0.002);
      }
    }),
  );
}

/** Pale areas are drawn as brightness only; the denim itself is added per pixel. */
function fadeBrushes(ctx, next) {
  const glow = (x, y, rx, ry, turn, strength) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(255,255,255,${strength})`);
    g.addColorStop(0.45, `rgba(255,255,255,${strength * 0.62})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  // Rubbed edges on thick seams and the hem.
  const worn = (points, strength, width) => {
    for (let i = 1; i < points.length; i++) {
      const steps = Math.max(1, Math.round(Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) / 0.004));
      for (let s = 0; s < steps; s++) {
        const at = (t) => [mix(points[i - 1][0], points[i][0], t), mix(points[i - 1][1], points[i][1], t)];
        line(ctx, [at(s / steps), at((s + 0.8) / steps)], `rgba(255,255,255,${strength * next()})`, width * (0.6 + next() * 0.7));
      }
    }
  };
  return { glow, worn };
}

function jeansFade(ctx, job, scale) {
  const next = random(41);
  const { glow, worn } = fadeBrushes(ctx, next);
  eachJeanPiece(job, (name, edges, side, front) =>
    onPiece(ctx, job, scale, name, () => {
      ctx.save();
      ctx.scale(side, 1);
      if (front) {
        glow(0.135, 0.68, 0.115, 0.215, 0.05, 0.5);
        glow(0.15, 0.6, 0.075, 0.24, -0.03, 0.26);
        glow(0.185, 0.7, 0.024, 0.13, 0.1, 0.4);
        glow(0.16, 0.54, 0.018, 0.13, -0.16, 0.44);
        glow(0.09, 0.66, 0.02, 0.1, -0.06, 0.18);
        // Whiskers across the hip.
        for (let i = 0; i < 9; i++) {
          const y = 0.985 - i * 0.0185 + (next() - 0.5) * 0.006;
          const from = [0.03 + next() * 0.02, y - 0.012 - i * 0.0015];
          const to = [0.175 + next() * 0.045, y + 0.004 - i * 0.001];
          const path = bend(from, [(from[0] + to[0]) / 2, y - 0.002 + (next() - 0.5) * 0.012], to, 30);
          ctx.filter = `blur(${0.0016 * scale}px)`;
          path.slice(1).forEach((p, k) => {
            const strength = Math.sin(((k + 1) / 31) * Math.PI) * (0.2 + next() * 0.05);
            line(ctx, [path[k], p], `rgba(255,255,255,${strength})`, 0.0055);
          });
          ctx.filter = "none";
        }
      } else {
        glow(0.115, 0.71, 0.085, 0.17, 0, 0.5);
        glow(0.12, 0.78, 0.05, 0.06, 0, 0.22);
        glow(0.125, 0.62, 0.04, 0.16, 0.05, 0.2);
        // Creases behind the knee.
        for (let i = 0; i < 5; i++) {
          const y = 0.53 - i * 0.028;
          ctx.filter = `blur(${0.003 * scale}px)`;
          line(ctx, bend([0.02 + next() * 0.03, y], [0.12, y - 0.018], [0.22 + next() * 0.03, y + 0.008]), "rgba(255,255,255,.09)", 0.006);
          ctx.filter = "none";
        }
      }
      ctx.restore();
      worn(inset(edges.outer, side * 0.012), 0.2, 0.0022);
      worn(inset(edges.inner, side * 0.012), 0.2, 0.0022);
      worn(inset(edges.centre, side * 0.012), 0.2, 0.0022);
      worn(inset(edges.hem, side * 0.0015), 0.75, 0.0045);
      worn(inset(edges.hem, side * 0.022), 0.34, 0.003);
      // Loose, broken threads along the raw edge.
      const raw = edges.hem;
      for (let i = 0; i < 420; i++) {
        const t = next();
        const x = mix(raw[0][0], raw[1][0], t);
        const long = 0.003 + next() ** 3 * 0.016;
        line(ctx, [[x, raw[0][1]], [x + (next() - 0.5) * 0.004, raw[0][1] + long]], `rgba(255,255,255,${0.25 + next() * 0.6})`, 0.0009);
      }
      ctx.scale(side, 1);
      if (front) {
        worn(FRONT_POCKET, 0.42, 0.0024);
        if (side === 1) worn(inset(FLY, 0.003), 0.25, 0.002);
      } else {
        worn(BACK_POCKET, 0.34, 0.0022);
        worn(YOKE, 0.25, 0.0024);
      }
    }),
  );
}

function jeansThread(ctx, job, scale) {
  const cut = jeansCut(job);
  const { yarn: thread, chevrons } = DENIM[job.slug];
  eachJeanPiece(job, (name, edges, side, front) =>
    onPiece(ctx, job, scale, name, () => {
      const rows = (points, ...offsets) => offsets.forEach((by) => stitch(ctx, inset(points, side * by), thread));
      if (front) rows(edges.outer, 0.0035, 0.0095);
      rows(edges.inner, 0.0035, 0.0095);
      rows(edges.centre, 0.0035, 0.0095);
      rows(edges.hem, 0.02, 0.026);
      ctx.scale(side, 1);
      stitch(ctx, [[0, 1.009], [0.25, 1.009]], thread);
      stitch(ctx, [[0, 1.039], [0.25, 1.039]], thread);
      if (front) {
        if (cut.coin && side === -1) {
          stitch(ctx, cut.coin.slice(0, 2).map(([x, y]) => [x + 0.003, y]), thread);
          stitch(ctx, cut.coin.slice(2).map(([x, y]) => [x - 0.003, y]), thread);
          for (const down of [0.004, 0.0095]) stitch(ctx, cut.coin.slice(1, 3).map(([x, y]) => [x, y - down]), thread);
        }
        stitch(ctx, inset(cut.pocket, -0.0035), thread);
        stitch(ctx, inset(cut.pocket, -0.0095), thread);
        if (side === 1) {
          stitch(ctx, cut.fly, thread);
          stitch(ctx, cut.fly.map(([x, y]) => [x + 0.006, y - 0.002]), thread);
        }
      } else {
        if (chevrons) {
          stitch(ctx, shrink(cut.back, [0.117, 0.885], 0.94, 0.955), thread);
          stitch(ctx, shrink(cut.back, [0.117, 0.885], 0.85, 0.885), thread);
          stitch(ctx, [[0.06, 0.947], [0.174, 0.947]], thread);
          // Double chevron from the listing.
          stitch(ctx, [[0.072, 0.862], [0.117, 0.834], [0.162, 0.862]], thread);
          stitch(ctx, [[0.072, 0.87], [0.117, 0.842], [0.162, 0.87]], thread);
        } else {
          const [left, right] = [cut.back[0], cut.back.at(-1)];
          for (const by of [0.0035, 0.0095]) {
            stitch(ctx, inset(cut.back, by), thread);
            stitch(ctx, [[left[0], left[1] - by * 1.6], [right[0], right[1] - by * 1.6]], thread);
          }
        }
        stitch(ctx, cut.yoke.map(([x, y]) => [x, y + 0.004]), thread);
        stitch(ctx, cut.yoke.map(([x, y]) => [x, y + 0.01]), thread);
      }
    }),
  );
}

/** Sandy tint over the thighs and seat that stops at the knee, on teal-grey denim with a turned hem. */
function vintageFade(ctx, job, scale) {
  const next = random(57);
  const { glow, worn } = fadeBrushes(ctx, next);
  const cut = jeansCut(job);
  // Soft edges come from stacked strokes: blurring each one overloads the browser.
  const streak = (from, via, to, strength, width, soft) => {
    const path = bend(from, via, to, 30);
    path.slice(1).forEach((p, k) => {
      // Broken up along its length, like real wear.
      const alpha = (strength * Math.sin(((k + 1) / 31) * Math.PI) * (0.35 + 1.3 * noise(p[0] * 45 + from[1] * 900, p[1] * 60))) / 4;
      for (const more of [-0.5, 0.5, 1.5, 2.5]) line(ctx, [path[k], p], `rgba(255,255,255,${alpha})`, width + soft * more);
    });
  };
  eachJeanPiece(job, (name, edges, side, front) =>
    onPiece(ctx, job, scale, name, () => {
      ctx.save();
      ctx.scale(side, 1);
      if (front) {
        // Strongest just above the knee, with a fairly sudden lower edge.
        glow(0.118, 0.555, 0.14, 0.17, 0.03, 0.44);
        glow(0.13, 0.51, 0.115, 0.1, 0, 0.36);
        glow(0.12, 0.72, 0.17, 0.2, 0, 0.27);
        glow(0.235, 0.55, 0.06, 0.19, 0, 0.3);
        glow(0.12, 0.83, 0.13, 0.085, 0, 0.18);
        // Soft whiskers across the hip.
        for (let i = 0; i < 17; i++) {
          const y = 0.915 - i * 0.0115 + (next() - 0.5) * 0.012;
          const from = 0.015 + next() * 0.07;
          streak([from, y - 0.014 - next() * 0.008], [0.11, y + (next() - 0.4) * 0.016], [from + 0.09 + next() * 0.12, y + (next() - 0.2) * 0.016], 0.07 + next() * 0.13, 0.005 + next() * 0.005, 0.0042);
        }
      } else {
        glow(0.105, 0.79, 0.13, 0.13, 0, 0.42);
        glow(0.075, 0.74, 0.085, 0.115, 0.1, 0.34);
        glow(0.115, 0.845, 0.075, 0.06, 0, 0.2);
        glow(0.235, 0.56, 0.035, 0.17, 0, 0.24);
        // Honeycomb creases behind the knee.
        for (let i = 0; i < 12; i++) {
          const y = 0.51 - i * 0.0118 + (next() - 0.5) * 0.008;
          const from = -0.02 + next() * 0.09;
          streak([from, y + (next() - 0.5) * 0.012], [0.1, y + (next() - 0.6) * 0.016], [from + 0.09 + next() * 0.11, y + (next() - 0.4) * 0.014], 0.08 + next() * 0.12, 0.0035 + next() * 0.003, 0.003);
        }
      }
      ctx.restore();
      worn(inset(edges.outer, side * 0.012), 0.24, 0.0024);
      worn(inset(edges.inner, side * 0.012), 0.24, 0.0024);
      worn(inset(edges.centre, side * 0.012), 0.24, 0.0024);
      worn(inset(edges.hem, side * 0.0015), 0.62, 0.0032);
      worn(inset(edges.hem, side * 0.021), 0.42, 0.0028);
      // Roping: short slanted rubs where the turned hem twists.
      const [a, b] = edges.hem;
      for (let i = 0; i < 46; i++) {
        const x = mix(a[0], b[0], (i + next() * 0.5) / 46);
        line(ctx, [[x, a[1] + 0.003], [x + side * 0.005, a[1] + 0.018]], `rgba(255,255,255,${0.12 + next() * 0.26})`, 0.0026);
      }
      ctx.scale(side, 1);
      worn([[0, 1.0425], [0.24, 1.0425]], 0.42, 0.0024);
      worn([[0, 1.0055], [0.24, 1.0055]], 0.36, 0.0024);
      if (front) {
        line(ctx, cut.pocket, "rgba(255,255,255,.5)", 0.0026);
        worn(cut.pocket, 0.3, 0.0022);
        if (side === 1) worn(inset(cut.fly, 0.003), 0.34, 0.0024);
        else worn(cut.coin.slice(1, 3), 0.45, 0.0022);
        for (const x of [0.078, 0.15]) for (const by of [-0.0048, 0.0048]) line(ctx, [[x + by, 0.994], [x + by, 1.043]], "rgba(255,255,255,.2)", 0.0016);
      } else {
        worn(cut.back, 0.46, 0.0026);
        line(ctx, [cut.back[0], cut.back.at(-1)], "rgba(255,255,255,.34)", 0.0026);
        worn(cut.yoke, 0.36, 0.0028);
      }
    }),
  );
}

/** Nickel rivets and the button: a pale dome, a dark ring round the foot, and a dimple in the middle. */
function paintStuds(ctx, job, scale) {
  for (const { piece, at, radius } of job.studs) {
    onPiece(ctx, job, scale, piece, () => {
      ctx.translate(at[0], at[1]);
      const disc = (r, colour) => {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = colour;
        ctx.fill();
      };
      disc(radius * 1.25, "rgba(16,18,26,.75)");
      disc(radius * 1.02, "#b9bcc0");
      disc(radius * 0.76, "#d4d6d8");
      if (radius > 0.007) {
        disc(radius * 0.5, "#8d9095");
        disc(radius * 0.3, "#1c1e24");
      } else {
        disc(radius * 0.24, "#a5a8ad");
      }
    });
  }
}

/** Each pair of denim trousers: its painters, its dark, middle and pale dye, how streaky the yarn is, and how speckled. */
const DENIM = {
  "faded-baggy-jeans": { relief: jeansRelief, fade: jeansFade, thread: jeansThread, tones: [[48, 49, 54], [112, 107, 102], [208, 203, 196]], streak: 1, speck: 1, yarn: "rgba(186,172,150,.92)", chevrons: true },
  "vintage-wash-baggy-jeans": { relief: jeansRelief, fade: vintageFade, thread: jeansThread, tones: [[60, 64, 68], [112, 111, 104], [184, 173, 148]], streak: 0.6, speck: 2.4, yarn: "rgba(150,140,115,.72)" },
};

// ---------------------------------------------------------------- long sleeve

/** A curved spike that tapers to a point, with smaller barbs along it. */
function thorn(ctx, from, via, to, width, next, barbs = 0, both = false) {
  const path = bend(from, via, to, 28);
  const [left, right] = [[], []];
  path.forEach(([x, y], i) => {
    const t = i / 28;
    const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(28, i + 1)]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const size = Math.hypot(dx, dy) || 1;
    const w = (width / 2) * (both ? Math.sin(Math.PI * Math.min(0.999, t * 0.9 + 0.1)) ** 0.8 : 0.86 * (1 - t) ** 0.95 * (0.55 + 0.45 * Math.min(1, t * 5)));
    left.push([x - (dy / size) * w, y + (dx / size) * w]);
    right.push([x + (dy / size) * w, y - (dx / size) * w]);
  });
  trace(ctx, [...left, ...right.reverse()]);
  ctx.closePath();
  ctx.fill();
  const count = Math.round(barbs * 1.9);
  for (let i = 0; i < count; i++) {
    const k = Math.round(mix(2, 23, (i + next() * 0.8) / count));
    const [p, q] = [path[k], path[k + 2]];
    const along = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const turn = along + (i % 2 ? 1 : -1) * (0.45 + next() * 0.5);
    const long = width * (1.2 + next() ** 1.6 * 3);
    const tip = [p[0] + Math.cos(turn) * long, p[1] + Math.sin(turn) * long];
    const pull = turn + (i % 2 ? -1 : 1) * 0.45;
    thorn(ctx, p, [p[0] + Math.cos(pull) * long * 0.55, p[1] + Math.sin(pull) * long * 0.55], tip, width * 0.6, next);
  }
}

// Right half, metres from the collar's lowest point, y down.
const SILVER = [
  [[0.004, 0.185], [0.045, 0.1], [0.142, 0.058], 0.017, 5],
  [[0.05, 0.105], [0.098, 0.052], [0.072, 0.004], 0.015, 3],
  [[0.088, 0.078], [0.128, 0.052], [0.118, 0.014], 0.011, 2],
  [[0.028, 0.13], [0.014, 0.1], [0.03, 0.066], 0.01, 2],
  [[0.1, 0.082], [0.142, 0.094], [0.156, 0.066], 0.01, 1],
  [[0.012, 0.165], [0.072, 0.162], [0.132, 0.1], 0.013, 4],
  [[0.05, 0.15], [0.09, 0.152], [0.1, 0.196], 0.01, 2],
  [[0.044, 0.105], [0.054, 0.128], [0.046, 0.158], 0.01, 0],
  [[0.07, 0.09], [0.082, 0.112], [0.074, 0.15], 0.0095, 1],
  [[0.096, 0.074], [0.11, 0.092], [0.104, 0.128], 0.008, 1],
  [[0.024, 0.13], [0.034, 0.142], [0.03, 0.17], 0.008, 0],
  [[0.008, 0.165], [0.004, 0.225], [0.011, 0.282], 0.013, 2],
  [[0.026, 0.155], [0.036, 0.205], [0.024, 0.245], 0.0105, 2],
  [[0.046, 0.15], [0.06, 0.182], [0.052, 0.218], 0.009, 1],
];
const FLAME = [
  [[0.02, 0.16], [0.09, 0.13], [0.182, 0.066], 0.03, 5],
  [[0.09, 0.12], [0.15, 0.09], [0.146, 0.018], 0.024, 4],
  [[0.13, 0.11], [0.185, 0.12], [0.176, 0.045], 0.018, 3],
  [[0.12, 0.1], [0.17, 0.14], [0.142, 0.205], 0.02, 4],
  [[0.09, 0.14], [0.13, 0.17], [0.118, 0.225], 0.018, 3],
  [[0.0, 0.17], [0.022, 0.12], [0.004, 0.05], 0.02, 3],
  [[0.03, 0.15], [0.05, 0.11], [0.024, 0.075], 0.014, 2],
  // The long drips.
  [[0.082, 0.14], [0.076, 0.18], [0.09, 0.222], 0.017, 2],
  [[0.09, 0.2], [0.094, 0.31], [0.046, 0.405], 0.013, 0],
];
const star = (ctx, x, y, r) => {
  trace(ctx, Array.from({ length: 16 }, (_, i) => {
    const long = i % 2 ? 0.2 : i % 4 ? 0.55 : 1;
    return [x + Math.cos((i * Math.PI) / 8) * r * long, y + Math.sin((i * Math.PI) / 8) * r * long];
  }));
  ctx.fill();
};
const half = (ctx, list, seed) => {
  const next = random(seed);
  for (const [from, via, to, width, barbs] of list) thorn(ctx, from, via, to, width, next, barbs);
};

const CHEST = {
  silver: (ctx) => half(ctx, SILVER, 11),
  flame: (ctx) => {
    half(ctx, FLAME, 23);
    star(ctx, 0.09, 0.222, 0.022);
    thorn(ctx, [0, 0.262], [0, 0.33], [0, 0.452], 0.012, random(3), 0);
    thorn(ctx, [0, 0.32], [0, 0.29], [0, 0.258], 0.009, random(3), 0);
    star(ctx, 0, 0.308, 0.022);
  },
};
const next2 = () => random(57);
const FOREARM = {
  silver: (ctx) => {
    const next = next2();
    const list = [
      [[-0.004, 0.17], [-0.03, 0.09], [0.012, 0.0], 0.015, 5],
      [[0.004, 0.17], [0.034, 0.1], [0.036, 0.03], 0.013, 5],
      [[-0.01, 0.15], [-0.05, 0.1], [-0.042, 0.035], 0.012, 4],
      [[0.03, 0.08], [0.0, 0.1], [-0.03, 0.075], 0.009, 2],
      [[0.03, 0.12], [0.0, 0.14], [-0.036, 0.115], 0.009, 2],
      [[0.0, 0.15], [0.04, 0.17], [0.036, 0.22], 0.012, 3],
      [[-0.006, 0.15], [-0.03, 0.19], [-0.018, 0.24], 0.012, 3],
      [[0.004, 0.15], [0.014, 0.22], [0.0, 0.285], 0.013, 3],
      [[0.022, 0.19], [0.0, 0.2], [-0.02, 0.18], 0.008, 1],
    ];
    for (const [from, via, to, width, barbs] of list) thorn(ctx, from, via, to, width, next, barbs);
  },
  flame: (ctx) => {
    const next = random(77);
    const list = [
      [[0.02, 0.16], [0.07, 0.11], [0.05, 0.02], 0.024, 5],
      [[-0.02, 0.17], [-0.075, 0.12], [-0.055, 0.045], 0.024, 5],
      [[0.0, 0.12], [0.02, 0.07], [-0.014, 0.025], 0.02, 3],
      [[0.03, 0.14], [0.06, 0.2], [0.03, 0.31], 0.017, 3],
      [[-0.03, 0.16], [-0.055, 0.22], [-0.03, 0.295], 0.016, 3],
    ];
    for (const [from, via, to, width, barbs] of list) thorn(ctx, from, via, to, width, next, barbs);
  },
};

/** Draws a print layer, then rounds the inside corners so crossing thorns grow into a web. */
function printLayer(job, scale, width, height, layer) {
  const [canvas, ctx] = canvasOf(width, height);
  ctx.fillStyle = "#fff";
  const place = (piece, x, y, flip, draw) =>
    onPiece(ctx, job, scale, piece, () => {
      ctx.translate(x, y);
      ctx.scale(flip * 1.12, -1.12);
      draw(ctx);
    });
  const neck = 1.505 - 0.086 - 0.012;
  for (const flip of [1, -1]) place("front", 0, neck, flip, CHEST[layer]);
  place("sleeveL", 0.03, -0.2, 1, FOREARM[layer]);
  place("sleeveR", 0.03, -0.2, 1, FOREARM[layer]);
  const [, softCtx] = canvasOf(width, height);
  softCtx.filter = `blur(${0.0012 * scale}px)`;
  softCtx.drawImage(canvas, 0, 0);
  return softCtx.getImageData(0, 0, width, height).data;
}

function shirtRelief(ctx, job, scale) {
  for (const { name, edges } of job.edges) {
    onPiece(ctx, job, scale, name, () => {
      if (name === "collar") {
        // Fine knit between the modelled ribs.
        for (let x = -0.13; x < 0.32; x += 0.00277) line(ctx, [[x, 0], [x, 0.024]], "#9c9c9c", 0.0013);
        return;
      }
      for (const [edge, points] of Object.entries(edges)) {
        if (edge === "hem" || edge === "cuff") {
          line(ctx, inset(points, 0.011), "#949494", 0.022);
          line(ctx, inset(points, 0.022), "#4c4c4c", 0.0018);
        } else {
          line(ctx, inset(points, 0.004), "#989898", 0.008);
          line(ctx, points, "#3c3c3c", 0.0024);
        }
      }
    });
  }
}

function shirtThread(ctx, job, scale) {
  const thread = "rgba(118,118,124,.8)";
  for (const { name, edges } of job.edges) {
    if (name === "collar") continue;
    onPiece(ctx, job, scale, name, () => {
      for (const edge of ["hem", "cuff"]) {
        if (!edges[edge]) continue;
        stitch(ctx, inset(edges[edge], 0.019), thread);
        stitch(ctx, inset(edges[edge], 0.024), thread);
      }
      for (const edge of ["armL", "armR"]) if (edges[edge]) stitch(ctx, inset(edges[edge], 0.005), thread);
    });
  }
}

// ---------------------------------------------------------------- zip hoodie

const FLEECE = {
  "faded-zip-hoodie": { dark: [84, 68, 114], mid: [113, 91, 139], pale: [186, 141, 167], zip: [40, 33, 46], thread: "rgba(176,146,180,.62)", shadow: "38,26,56", nick: "52,36,78", metal: ["#958a76", "#3c362d", "#665d4e"], edge: 0.0225, drift: 0.5, mottle: 0.56, rub: 1 },
  "ripped-faded-zip-hoodie": { dark: [82, 67, 63], mid: [111, 95, 91], pale: [212, 203, 202], zip: [44, 36, 34], thread: "rgba(164,146,140,.75)", shadow: "46,34,31", nick: "62,46,40", metal: ["#c4c1bb", "#4a4744", "#8d8a85"], edge: 0.029, drift: 0.16, mottle: 0.16, rub: 0.45 },
};

/** Sun-bleached patches of the ripped hoodie, read off the front and back photos. */
const RIPPED_FADES = (low) => ({
  frontL: [[0.075, 1.285, 0.15, 0.105, 0, 0.9], [0.11, 1.27, 0.1, 0.09, 0, 0.35], [0.245, low + 0.17, 0.055, 0.15, 0, 0.7], [0.19, low + 0.05, 0.05, 0.07, 0, 0.35], [0.06, 1.12, 0.1, 0.1, 0, 0.14]],
  frontR: [[-0.075, 1.285, 0.16, 0.11, 0, 0.95], [-0.12, 1.275, 0.1, 0.09, 0, 0.3], [-0.265, low + 0.165, 0.065, 0.17, 0, 0.85], [-0.19, low + 0.05, 0.05, 0.07, 0, 0.25], [-0.08, 1.12, 0.1, 0.1, 0, 0.14]],
  back: [[0, 1.05, 0.13, 0.25, 0, 0.14], [0.2, 1.3, 0.12, 0.14, 0, 0.1], [-0.2, 1.3, 0.12, 0.14, 0, 0.1]],
  sleeveL: [[0.05, -0.36, 0.13, 0.16, 0, 0.16]],
  sleeveR: [[-0.05, -0.36, 0.13, 0.16, 0, 0.2]],
  hoodL: [[0.05, 0.2, 0.09, 0.2, 0, 0.24], [0.2, 0.2, 0.12, 0.16, 0, 0.3]],
  hoodR: [[-0.05, 0.2, 0.09, 0.2, 0, 0.2], [-0.2, 0.2, 0.12, 0.16, 0, 0.3]],
});

/** The small holes in the photos: [x, y, length, width, tilt]. Front only; the back photo shows none. The lowest two sit just above the fold of the hem. */
const RIPS = {
  frontR: [[-0.142, 1.435, 0.012, 0.0045, 0.5], [-0.136, 1.4265, 0.011, 0.0045, 0.5], [-0.1555, 1.4225, 0.009, 0.004, 0.55], [-0.1295, 1.4205, 0.01, 0.004, 0.4], [-0.1455, 1.4145, 0.011, 0.0045, 0.5]],
  frontL: [
    [0.225, 1.292, 0.0135, 0.0058, 0.1], [0.2262, 1.2795, 0.0135, 0.0056, 0.08], [0.2235, 1.2675, 0.0085, 0.0048, 0.25], [0.2215, 1.2595, 0.0055, 0.0038, 0.4], [0.2245, 1.2505, 0.012, 0.0052, 0.2], [0.226, 1.2395, 0.0125, 0.005, 0.12], [0.2205, 1.2255, 0.01, 0.0048, 0.55],
    [0.2045, 1.2575, 0.0075, 0.0045, 0.3], [0.207, 1.2475, 0.006, 0.004, 0.2], [0.2065, 1.2385, 0.0075, 0.0045, 0.1],
    [0.249, 0.921, 0.0115, 0.0036, 0.05], [0.2485, 0.911, 0.0095, 0.0032, 0],
  ],
};

function hoodieRelief(ctx, job, scale) {
  const { marks } = job;
  for (const { name, edges } of job.edges) {
    const side = name.endsWith("R") ? -1 : 1;
    onPiece(ctx, job, scale, name, () => {
      if (name.startsWith("band")) {
        // Fine ribbing, hardly there in the photo.
        for (let x = -0.32; x < 0.32; x += 0.0034) line(ctx, [[x, -0.06], [x, -0.003]], "#a2a2a2", 0.0016);
        line(ctx, edges.top, "#343434", 0.0026);
        line(ctx, edges.bottom, "#9a9a9a", 0.006);
      }
      if (name.startsWith("sleeve")) {
        const wrist = edges.cuff[0][1];
        for (let x = -0.18; x < 0.18; x += 0.0034) line(ctx, [[x, wrist], [x, wrist + 0.059]], "#a2a2a2", 0.0016);
        line(ctx, [[-0.2, wrist + 0.061], [0.2, wrist + 0.061]], "#343434", 0.0026);
        line(ctx, [[-0.2, wrist + 0.067], [0.2, wrist + 0.067]], "#9c9c9c", 0.008);
      }
      for (const [edge, points] of Object.entries(edges)) {
        if (/^(top|bottom|cuff|zip|face)$/.test(edge) || edge === "hem") continue;
        line(ctx, points, "#3e3e3e", 0.0026);
        line(ctx, name === "back" || name.startsWith("sleeve") ? inset(points, 0.005) : inset(points, side * 0.005), "#969696", 0.007);
      }
      if (edges.hem) line(ctx, inset(edges.hem, (name === "frontR" ? -1 : 1) * 0.005), "#9c9c9c", 0.009);
      ctx.scale(side, 1);
      if (name.startsWith("hood")) {
        const edge = FLEECE[job.slug].edge;
        line(ctx, [[edge, 0], [edge, 0.38]], "#484848", 0.002);
        ctx.fillStyle = "#969696";
        ctx.fillRect(0, 0, edge - 0.001, 0.38);
      }
      if (edges.zip) {
        const [low, high] = [Math.min(...edges.zip.map((p) => p[1])), Math.max(...edges.zip.map((p) => p[1]))];
        if (name.startsWith("front")) {
          trace(ctx, [...marks.pocket, [0.012, marks.pocket.at(-1)[1]]]);
          ctx.fillStyle = "#949494";
          ctx.fill();
          line(ctx, marks.pocket, "#363636", 0.0026);
          line(ctx, inset(marks.opening, -0.006), "#a2a2a2", 0.009);
          if (marks.slit) line(ctx, inset(marks.slit, -0.006), "#a2a2a2", 0.009);
        }
        line(ctx, [[0.0145, low], [0.0145, high]], "#424242", 0.002);
        ctx.fillStyle = "#505050";
        ctx.fillRect(0, low, 0.003, high - low);
        // Zip teeth, mostly hidden between the welts.
        for (let at = low; at < high; at += 0.0024) line(ctx, [[0, at], [0.0032, at]], "#a8a8a8", 0.0012);
      }
    });
  }
}

/** Where the sun has taken the dye. Placed by eye from the photo; the back is ours, as the listing never shows it. */
function hoodieFade(ctx, job, scale) {
  const { glow, worn: rubbed } = fadeBrushes(ctx, random(29));
  const worn = (points, strength, width) => rubbed(points, strength * FLEECE[job.slug].rub, width);
  const { marks } = job;
  const [, low] = marks.pocket.at(-1);
  const spots = marks.slit ? RIPPED_FADES(low) : {
    frontL: [[0.08, low + 0.13, 0.1, 0.16, 0.2, 0.85], [0.07, low + 0.26, 0.1, 0.05, 0, 0.4], [0.2, 1.36, 0.1, 0.09, 0.5, 0.62], [0.27, 1.27, 0.07, 0.12, 0, 0.3]],
    frontR: [[-0.08, low + 0.14, 0.1, 0.17, 0.1, 0.95], [-0.09, low + 0.27, 0.12, 0.05, 0, 0.36], [-0.2, 1.42, 0.12, 0.05, 0.3, 0.34], [-0.12, 1.3, 0.14, 0.12, 0, 0.3]],
    back: [[0.14, 1.36, 0.17, 0.1, 0.3, 0.42], [-0.17, 1.16, 0.12, 0.19, 0.2, 0.3], [0.12, 0.93, 0.19, 0.1, -0.1, 0.46], [-0.2, 0.9, 0.1, 0.08, 0, 0.3]],
    sleeveL: [[0.1, -0.43, 0.13, 0.13, 0.1, 0.6], [-0.14, -0.3, 0.1, 0.16, 0, 0.3], [0.02, -0.06, 0.14, 0.05, 0, 0.26]],
    sleeveR: [[0.09, -0.41, 0.14, 0.13, -0.1, 0.72], [-0.12, -0.46, 0.11, 0.1, 0, 0.36], [0.0, -0.05, 0.16, 0.05, 0, 0.32]],
    hoodL: [[0.07, 0.2, 0.09, 0.2, 0, 0.5], [0.2, 0.3, 0.1, 0.08, 0, 0.3]],
    hoodR: [[-0.07, 0.17, 0.1, 0.2, 0, 0.6], [-0.19, 0.31, 0.1, 0.08, 0, 0.24]],
    bandL: [[0.08, -0.03, 0.12, 0.05, 0, 0.26]],
    bandR: [[-0.07, -0.03, 0.11, 0.05, 0, 0.4]],
    bandB: [[0.1, -0.03, 0.14, 0.05, 0, 0.24]],
  };
  for (const { name, edges } of job.edges) {
    const side = name.endsWith("R") ? -1 : 1;
    onPiece(ctx, job, scale, name, () => {
      for (const spot of spots[name] ?? []) glow(...spot);
      // Thick seams and folded edges rub pale.
      for (const [edge, points] of Object.entries(edges)) {
        if (edge === "zip" || edge === "top") continue;
        worn(name === "back" || name === "bandB" || name.startsWith("sleeve") ? inset(points, 0.004) : inset(points, side * 0.004), 0.34, 0.0026);
      }
      if (name.startsWith("sleeve")) {
        const wrist = edges.cuff[0][1];
        worn([[-0.17, wrist + 0.066], [0.17, wrist + 0.066]], 0.5, 0.0032);
      }
      ctx.scale(side, 1);
      if (edges.zip) {
        const at = edges.zip.map((p) => p[1]);
        worn([[0.0066, Math.min(...at)], [0.0066, Math.max(...at)]], 0.42, 0.0034);
      }
      if (name.startsWith("front")) {
        worn(marks.pocket, 0.7, 0.0032);
        worn(inset(marks.opening, -0.011), 0.4, 0.002);
      }
      if (name.startsWith("hood")) {
        worn([[0.001, 0], [0.001, 0.37]], 0.7, 0.004);
        const { edge } = FLEECE[job.slug];
        worn([[edge, 0], [edge, 0.37]], 0.45, 0.0026);
      }
    });
  }
}

/** Where the photo is darker than the dye alone: down one sleeve, over the shoulders and across the belly. */
function hoodieDusk(ctx, job, scale) {
  const dusk = {
    sleeveL: [[0.05, -0.12, 0.1, 0.13, 0.6], [0.02, -0.32, 0.06, 0.16, 0.6]],
    sleeveR: [[-0.04, -0.12, 0.13, 0.1, 0.35]],
    frontL: [[0.2, 1.08, 0.13, 0.12, 0.3], [0.25, 1.44, 0.1, 0.04, 0.3]],
    frontR: [[-0.2, 1.08, 0.13, 0.14, 0.3], [-0.25, 1.44, 0.1, 0.04, 0.35]],
  };
  ctx.globalCompositeOperation = "multiply";
  for (const [name, spots] of Object.entries(dusk)) {
    onPiece(ctx, job, scale, name, () => {
      for (const [x, y, wide, tall, depth] of spots) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(wide, tall);
        const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        fade.addColorStop(0, `rgba(150,132,178,${depth})`);
        fade.addColorStop(0.5, `rgba(150,132,178,${depth * 0.55})`);
        fade.addColorStop(1, "rgba(150,132,178,0)");
        ctx.fillStyle = fade;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
    });
  }
  ctx.globalCompositeOperation = "source-over";
}

function hoodieThread(ctx, job, scale) {
  const { marks } = job;
  const { thread, shadow, nick, edge: fold } = FLEECE[job.slug];
  if (!marks.slit) hoodieDusk(ctx, job, scale);
  for (const { name, edges } of job.edges) {
    const side = name.endsWith("R") ? -1 : 1;
    onPiece(ctx, job, scale, name, () => {
      const rows = (points, ...offsets) => offsets.forEach((by) => stitch(ctx, inset(points, by), thread, 0.0011, [0.0028, 0.0012]));
      const inward = name === "back" ? 1 : side;
      for (const edge of ["arm", "armL", "armR", "hem", "shoulder"]) if (edges[edge]) rows(edges[edge], inward * 0.003, inward * 0.0085);
      if (name.startsWith("sleeve")) {
        const wrist = edges.cuff[0][1];
        rows([[-0.17, wrist + 0.065], [0.17, wrist + 0.065]], 0, 0.0055);
      }
      ctx.scale(side, 1);
      if (edges.zip) {
        const at = edges.zip.map((p) => p[1]);
        const [low, high] = [Math.min(...at), Math.max(...at)];
        rows([[0.0135, low], [0.0135, high]], 0);
        ctx.fillStyle = `rgb(${FLEECE[job.slug].zip})`;
        ctx.fillRect(0, low, 0.0028, high - low);
        for (let y = low; y < high; y += 0.0024) line(ctx, [[0, y], [0.0018, y]], "rgba(120,112,118,.55)", 0.0011);
      }
      if (name.startsWith("front")) {
        // The shadow of the thick edge falls just outside it.
        ctx.filter = `blur(${0.0014 * scale}px)`;
        line(ctx, inset(marks.pocket, 0.003), `rgba(${shadow},.5)`, 0.0045);
        ctx.filter = "none";
        rows(marks.pocket, -0.0035, -0.009);
        rows(marks.opening, -0.011);
        if (marks.slit) rows(marks.slit, -0.011);
      }
      // The thick hems pucker into small dark nicks.
      const nicks = (points, reach) => {
        const next = random(name.length + 5);
        for (let i = 0; i + 1 < points.length; i++) {
          const [[ax, ay], [bx, by]] = [points[i], points[i + 1]];
          const far = Math.hypot(bx - ax, by - ay);
          for (let at = 0.006; at < far; at += 0.012 + next() * 0.03) {
            const [x, y] = [mix(ax, bx, at / far), mix(ay, by, at / far)];
            const [nx, ny] = [(-(by - ay) / far) * reach, ((bx - ax) / far) * reach];
            line(ctx, [[x + nx * 0.15, y + ny * 0.15], [x + nx * (0.3 + 0.45 * next()), y + ny * (0.3 + 0.45 * next())]], `rgba(${nick},.3)`, 0.0012);
          }
        }
      };
      if (name.startsWith("front") && !marks.slit) nicks(marks.opening, -0.011);
      if (name.startsWith("hood")) {
        rows([[fold - 0.002, 0], [fold - 0.002, 0.37]], 0);
        if (!marks.slit) nicks([[0.001, 0.01], [0.001, 0.35]], -0.018);
      }
    });
  }
}

/** Holes, frayed raw seams and the small worn-through tacks along the thick edges. */
function rips(ctx, job, scale) {
  const next = random(311);
  const { marks } = job;
  const wobble = (by) => (next() - 0.5) * by;
  const hole = (x, y, length, width, tilt) => {
    const [long, wide] = [length * 1.12, width * 0.72];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    // The knit sinks and darkens around each hole.
    ctx.filter = `blur(${0.0011 * scale}px)`;
    ctx.fillStyle = "rgba(80,63,57,.38)";
    ctx.beginPath();
    ctx.ellipse(0, 0, long * 0.62, wide * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.filter = "none";
    trace(ctx, Array.from({ length: 15 }, (_, i) => {
      const turn = (i / 15) * Math.PI * 2;
      const r = 0.8 + next() * 0.35;
      return [Math.cos(turn) * long * 0.5 * r, Math.sin(turn) * wide * 0.5 * r];
    }));
    ctx.closePath();
    ctx.fillStyle = "rgb(47,35,31)";
    ctx.fill();
    // Loose yarn: brown tufts from the fleece inside and a few pale threads across.
    for (let i = 0; i < long * 2400; i++) {
      const at = wobble(long);
      const from = wobble(wide * 0.9);
      line(ctx, [[at, from], [at + wobble(0.002), from + wobble(wide * 1.1)]], next() < 0.72 ? `rgba(${92 + next() * 30},${70 + next() * 24},${50 + next() * 18},.8)` : "rgba(168,150,144,.6)", 0.0003 + next() * 0.0003);
    }
    ctx.restore();
  };
  /** A cut edge: a dark lip and short fibres, mostly hanging one way. */
  const fray = (points, by, way, pale) => {
    const edge = inset(points, by);
    ctx.filter = `blur(${0.0012 * scale}px)`;
    line(ctx, inset(edge, way * 0.002), pale ? "rgba(46,34,31,.55)" : "rgba(46,34,31,.4)", pale ? 0.005 : 0.0035);
    ctx.filter = "none";
    line(ctx, edge, pale ? "rgba(156,138,132,.8)" : "rgba(104,86,72,.75)", pale ? 0.0014 : 0.0016);
    for (let i = 0; i + 1 < edge.length; i++) {
      const [[ax, ay], [bx, by2]] = [edge[i], edge[i + 1]];
      const far = Math.hypot(bx - ax, by2 - ay);
      const [nx, ny] = [-(by2 - ay) / far, (bx - ax) / far];
      for (let k = 0; k < far / 0.0007; k++) {
        const t = next();
        const reach = way * (0.0004 + next() ** 3 * (pale ? 0.003 : 0.0065));
        const [x, y] = [mix(ax, bx, t), mix(ay, by2, t)];
        const shade = pale ? 0.75 + next() * 0.7 : next();
        line(ctx, [[x, y], [x + nx * reach + wobble(0.0016), y + ny * reach + wobble(0.0008)]], `rgba(${82 + shade * 62},${64 + shade * 54},${46 + shade * 52},.85)`, 0.00035);
      }
    }
  };
  const tack = (x, y) => {
    for (let i = 0; i < 9; i++) line(ctx, [[x + wobble(0.0026), y + wobble(0.0034)], [x + wobble(0.0044), y + wobble(0.0044)]], `rgba(${66 + next() * 22},${48 + next() * 18},${40 + next() * 14},.7)`, 0.0007);
  };
  for (const { name } of job.edges) {
    onPiece(ctx, job, scale, name, () => {
      for (const [x, y, ...size] of RIPS[name] ?? []) {
        // Worn, the shoulders drop and the arm folds over the outer spots, so they move in a little to stay in view.
        const upper = y > 1;
        hole(x + (upper ? (x < 0 ? 0.024 : -0.03) : 0), y + (upper && x > 0 ? 0.034 : 0), ...size);
      }
      ctx.scale(name.endsWith("R") ? -1 : 1, 1);
      if (name.startsWith("front")) {
        const left = name === "frontL";
        fray(marks.rawPocket, 0.0045, 1);
        fray(marks.slit, 0, 1, true);
        for (const [x, y] of left ? [[0.0068, 1.385], [0.0074, 1.33], [0.0066, 1.262], [0.0072, 1.16], [0.0066, 1.0]] : [[0.0072, 1.37], [0.0066, 1.29], [0.0072, 1.21], [0.0068, 1.08], [0.0072, 0.94]]) tack(x, y);
        const inner = inset(marks.opening, -0.011);
        for (const t of left ? [0.14, 0.3, 0.5, 0.57, 0.64, 0.8, 0.88] : [0.42, 0.7]) tack(...inner[Math.round(t * (inner.length - 1))]);
      }
      if (name === "bandL" || name === "bandR") fray(marks.rawBand, -0.0065, -1, true);
      if (name === "bandB") fray(marks.rawBack, -0.0065, -1, true);
      if (name.startsWith("sleeve")) fray(marks.rawCuff, -0.0065, -1, true);
      if (name.startsWith("hood")) for (const y of name === "hoodL" ? [0.045, 0.1, 0.165, 0.23] : [0.12, 0.2]) tack(0.017 + wobble(0.004), y);
    });
  }
}

/** The two zip pulls. Drawn once for colour and once as a mask of what is bare metal. */
function zipPulls(ctx, job, scale, mask) {
  const { slider, bandSlider } = job.marks;
  for (const [piece, [[, low], [, high]]] of [["frontL", slider], ["frontR", slider], ["bandL", bandSlider], ["bandR", bandSlider]]) {
    onPiece(ctx, job, scale, piece, () => {
      ctx.scale(piece.endsWith("R") ? -1 : 1, 1);
      const [plate, slot, rim] = FLEECE[job.slug].metal;
      ctx.fillStyle = mask ? "#000" : plate;
      ctx.fillRect(0, low - 0.001, 0.0056, high - low + 0.002);
      if (mask) return;
      line(ctx, [[0.0005, low + 0.003], [0.0005, high - 0.004]], slot, 0.0018);
      line(ctx, [[0.0052, low], [0.0052, high]], rim, 0.0009);
    });
  }
}

// ---------------------------------------------------------------- putting it together

const base64 = async (canvas, quality) => {
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/webp", quality })).arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
};

/** Slack folds too fine for the model: long, soft creases that wander. Returns metres. */
const creases = (x, y, sx, sy) => {
  const [wx, wy] = [x + 0.05 * noise(x * 9, y * 9), y + 0.05 * noise(x * 9 + 31, y * 9)];
  const fold = 0.5 - 0.5 * Math.cos(noise(wx * sx, wy * sy) * Math.PI * 2);
  const small = 0.5 - 0.5 * Math.cos(noise(wx * sx * 2.3 + 7, wy * sy * 2.3) * Math.PI * 2);
  return 0.0024 * fold * fold + 0.0009 * small * small;
};

export default async function paint() {
  const job = await (await fetch("/job")).json();
  const bytes = async (path) => new Uint8ClampedArray(await (await fetch(path)).arrayBuffer());
  const [folds, wear] = [await bytes("/folds"), await bytes("/wear")];
  const { width: w, height: h } = job;
  const jeans = DENIM[job.slug];
  const fleece = FLEECE[job.slug];
  const [W, H] = [w * 2, h * 2];
  const scale = W / job.sheet.width;
  const enlarge = (data) => {
    const [from, fromCtx] = canvasOf(w, h);
    fromCtx.putImageData(new ImageData(data, w, h), 0, 0);
    const [, ctx] = canvasOf(W, H);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(from, 0, 0, W, H);
    return ctx.getImageData(0, 0, W, H).data;
  };
  const [fold, worn] = [enlarge(folds), enlarge(wear)];

  const [reliefCanvas, relief] = canvasOf(W, H);
  relief.fillStyle = "#808080";
  relief.fillRect(0, 0, W, H);
  (jeans ? jeans.relief : fleece ? hoodieRelief : shirtRelief)(relief, job, scale);
  const [, soft] = canvasOf(W, H);
  soft.filter = "blur(1px)";
  soft.drawImage(reliefCanvas, 0, 0);
  const seams = soft.getImageData(0, 0, W, H).data;

  const [canvas, ctx] = canvasOf(W, H);
  const image = ctx.createImageData(W, H);
  const height = new Float32Array(W * H);
  const rough = new Float32Array(W * H);
  const next = random(99);
  let fades;
  if (jeans || fleece) {
    const [, fadeCtx] = canvasOf(W, H);
    (jeans ? jeans.fade : hoodieFade)(fadeCtx, job, scale);
    fades = fadeCtx.getImageData(0, 0, W, H).data;
  }
  const plain = jeans || fleece;
  const silver = plain ? undefined : printLayer(job, scale, W, H, "silver");
  const flame = plain ? undefined : printLayer(job, scale, W, H, "flame");

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = x + y * W;
      const o = i * 4;
      const [mx, my] = [x / scale, y / scale];
      const open = ease(0.15, 0.85, worn[o] / 255);
      const ridge = (worn[o + 1] / 255 - 0.5) * 2;
      const shade = mix(0.55, 1, open);
      // Seams pucker: the relief swells and dips along its length.
      const seam = ((seams[o] - 128) / 127) * 0.0016 * (0.6 + 0.8 * noise(mx * 150, my * 150));
      if (jeans) {
        const crease = creases(mx, my, 13, 9);
        // Heavy 3x1 twill: raised diagonal ribs, broken up by uneven yarns.
        const slub = noise(mx * 900, my * 22);
        const rib = Math.sin(((mx + my * 0.62) / 0.0031) * Math.PI * 2 + noise(mx * 300, my * 300) * 1.3);
        height[i] = seam + crease * 0.4 + rib * 0.00013 * (0.6 + 0.8 * slub) + (next() - 0.5) * 0.0001;

        const wash = cloudy(mx * 13, my * 8);
        const blotch = cloudy(mx * 46 + 11, my * 30);
        let pale = (fades[o + 3] / 255) * (1 + (0.8 * blotch - 0.4) * jeans.streak);
        // Fold ridges rub pale while the valleys keep their dye.
        pale += Math.max(0, ridge) * 0.34 + (crease / 0.0033 - 0.4) * 0.05 + (wash - 0.42) * 0.22 + 0.06;
        pale += (rib * 0.045 + (slub - 0.5) * 0.17 * jeans.streak + (next() - 0.5) * 0.12 * jeans.speck) * (0.45 + pale);
        pale = clamp(pale);
        const [dark, mid, light] = jeans.tones;
        for (let k = 0; k < 3; k++) {
          image.data[o + k] = (pale < 0.5 ? mix(dark[k], mid[k], pale * 2) : mix(mid[k], light[k], pale * 2 - 1)) * shade;
        }
        rough[i] = 0.93 - 0.06 * pale;
      } else if (fleece) {
        const crease = creases(mx, my, 10, 10);
        // The smooth face of a heavy sweatshirt knit: tiny upright loops.
        const knit = Math.sin((mx / 0.0021) * Math.PI * 2) * Math.sin((my / 0.0026) * Math.PI * 2 + Math.sin((mx / 0.0021) * Math.PI) * 1.2);
        const grain = noise(mx * 900, my * 700) - 0.5;
        const cloud = cloudy(mx * 6 + 4, my * 6);
        const mottle = cloudy(mx * 38, my * 38);
        // Below zero is unfaded dye, above it the pink underneath shows.
        let sun = (fades[o + 3] / 255) * (1 - fleece.mottle / 2 + fleece.mottle * mottle) + (cloud - 0.6) * fleece.drift + (mottle - 0.45) * 0.14;
        sun += Math.max(0, ridge) * 0.3 + (crease / 0.0033 - 0.4) * 0.08 - (1 - open) * 0.25;
        const lit = clamp(Math.abs(sun)) ** 0.9;
        const bit = grain * 7 + knit * 2.5 + (next() - 0.5) * 7;
        for (let k = 0; k < 3; k++) image.data[o + k] = (mix(fleece.mid[k], sun > 0 ? fleece.pale[k] : fleece.dark[k], lit) + bit) * shade;
        height[i] = seam + crease * 1.05 + knit * 0.00005 + grain * 0.0001;
        rough[i] = 0.94;
      } else {
        const crease = creases(mx, my, 11, 11);
        const grain = noise(mx * 1100, my * 700) - 0.5;
        const heather = next() - 0.5;
        const wash = cloudy(mx * 9, my * 9);
        const mottle = cloudy(mx * 55, my * 55);
        let cloth = 60 + (wash - 0.42) * 38 + (mottle - 0.45) * 16 + grain * 9 + heather * 9;
        cloth += Math.max(0, ridge) * 26 + (crease / 0.0033 - 0.4) * 7;
        // Edges and seams lose dye first.
        cloth += clamp((seams[o] - 136) / 40) * 11 * (0.4 + mottle);
        const rgb = [cloth, cloth, cloth * 1.05 + 1];

        // Old screen print: worn patches, hairline cracks, and cotton grain showing through.
        const patch = cloudy(mx * 34 + 3, my * 34);
        const flake = noise(mx * 420, my * 420) * 0.6 + noise(mx * 900, my * 900) * 0.4;
        const line1 = Math.abs(noise(mx * 210, my * 150) - 0.5);
        const line2 = Math.abs(noise(mx * 120 + 60, my * 260) - 0.5);
        const crack = ease(0.03, 0.008, Math.min(line1, line2)) * ease(0.44, 0.62, patch);
        const speck = ease(0.4, 0.28, flake) * ease(0.42, 0.66, 1 - patch);
        const kept = (1 - crack * 0.9) * (1 - speck);
        const tone = cloudy(mx * 48 + 30, my * 48);
        const ink = {
          flame: ease(0.4, 0.56, flame[o + 3] / 255) * kept * ease(0.2, 0.42, patch + 0.1) * 0.94,
          silver: ease(0.44, 0.56, silver[o + 3] / 255) * kept,
        };
        const ice = [mix(70, 205, ease(0.25, 0.75, tone)), mix(128, 236, ease(0.25, 0.75, tone)), mix(188, 252, ease(0.25, 0.75, tone))];
        const white = ease(0.22, 0.5, tone * 0.7 + flake * 0.3);
        const bone = [mix(128, 240, white), mix(138, 243, white), mix(150, 247, white)];
        for (let k = 0; k < 3; k++) rgb[k] = mix(mix(rgb[k], ice[k], ink.flame), bone[k], ink.silver);
        const cover = Math.max(ink.flame, ink.silver);
        image.data[o] = rgb[0] * shade;
        image.data[o + 1] = rgb[1] * shade;
        image.data[o + 2] = rgb[2] * shade;
        height[i] = seam + crease * 0.95 + grain * 0.00009 * (1 - cover * 0.6) + cover * 0.00022;
        rough[i] = mix(0.95, 0.85, cover);
      }
      image.data[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  (jeans ? jeans.thread : fleece ? hoodieThread : shirtThread)(ctx, job, scale);
  if (job.marks?.slit) rips(ctx, job, scale);
  let metal;
  if (job.studs) {
    paintStuds(ctx, job, scale);
    const [, studCtx] = canvasOf(W, H);
    for (const { piece, at, radius } of job.studs) {
      onPiece(studCtx, job, scale, piece, () => {
        studCtx.beginPath();
        studCtx.arc(at[0], at[1], radius * 1.05, 0, Math.PI * 2);
        studCtx.fill();
      });
    }
    metal = studCtx.getImageData(0, 0, W, H).data;
  }
  const { lining, label } = job;
  if (lining) {
    ctx.fillStyle = lining.colour;
    ctx.fillRect((lining.swatch[0] - 0.01) * scale, H - (lining.swatch[1] + 0.085) * scale, 0.075 * scale, 0.095 * scale);
  }
  if (label) {
    const [left, top] = [label.swatch[0] * scale, H - (label.swatch[1] + label.height) * scale];
    ctx.fillStyle = "#e9e7ea";
    ctx.fillRect(left - 4, top - 4, label.width * scale + 8, label.height * scale + 8);
    // The mark on the real label is too blurred to read, so it stays a smudge.
    ctx.filter = "blur(3px)";
    ctx.fillStyle = "rgba(70,66,80,.5)";
    ctx.fillRect(left + label.width * scale * 0.2, top + label.height * scale * 0.22, label.width * scale * 0.6, label.height * scale * 0.1);
    ctx.filter = "none";
  }
  if (fleece) {
    zipPulls(ctx, job, scale);
    const [, pullCtx] = canvasOf(W, H);
    zipPulls(pullCtx, job, scale, true);
    metal = pullCtx.getImageData(0, 0, W, H).data;
  }

  const [normalCanvas, normal] = canvasOf(W, H);
  const [surfaceCanvas, surface] = canvasOf(W, H);
  const normals = normal.createImageData(W, H);
  const surfaces = surface.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = x + y * W;
      const o = i * 4;
      const dx = (height[x < W - 1 ? i + 1 : i] - height[x > 0 ? i - 1 : i]) * scale * 0.5;
      const dy = (height[y < H - 1 ? i + W : i] - height[y > 0 ? i - W : i]) * scale * 0.5;
      const nz = Math.max(0.15, fold[o + 2] / 127.5 - 1);
      const nx = fold[o] / 127.5 - 1 - dx * nz;
      const ny = fold[o + 1] / 127.5 - 1 - dy * nz;
      const size = Math.hypot(nx, ny, nz);
      // glTF stores green pointing up the texture.
      normals.data[o] = (nx / size) * 127.5 + 127.5;
      normals.data[o + 1] = (-ny / size) * 127.5 + 127.5;
      normals.data[o + 2] = (nz / size) * 127.5 + 127.5;
      normals.data[o + 3] = 255;
      surfaces.data[o] = ease(0.05, 0.85, worn[o] / 255) * 255;
      const shine = metal ? metal[o + 3] / 255 : 0;
      surfaces.data[o + 1] = mix(rough[i], 0.34, shine) * 255;
      surfaces.data[o + 2] = shine * 255;
      surfaces.data[o + 3] = 255;
    }
  }
  normal.putImageData(normals, 0, 0);
  surface.putImageData(surfaces, 0, 0);
  const [smallCanvas, small] = canvasOf(w, h);
  small.imageSmoothingQuality = "high";
  small.drawImage(surfaceCanvas, 0, 0, w, h);
  return { colour: await base64(canvas, 0.8), normal: await base64(normalCanvas, 0.72), surface: await base64(smallCanvas, 0.8) };
}
