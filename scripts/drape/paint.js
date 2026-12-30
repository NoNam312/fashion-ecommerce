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
        if (cut.panel) {
          line(ctx, inset(cut.panel, 0.006), "#a2a2a2", 0.012);
          line(ctx, cut.panel, "#3c3c3c", 0.0022);
        }
        if (cut.hole) kneeRips(ctx, cut, side, true);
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
  // Soft edges come from stacked strokes: blurring each one overloads the browser.
  const streak = (from, via, to, strength, width, soft) => {
    const path = bend(from, via, to, 30);
    path.slice(1).forEach((p, k) => {
      // Broken up along its length, like real wear.
      const alpha = (strength * Math.sin(((k + 1) / 31) * Math.PI) * (0.35 + 1.3 * noise(p[0] * 45 + from[1] * 900, p[1] * 60))) / 4;
      for (const more of [-0.5, 0.5, 1.5, 2.5]) line(ctx, [path[k], p], `rgba(255,255,255,${alpha})`, width + soft * more);
    });
  };
  return { glow, worn, streak };
}

function jeansFade(ctx, job, scale) {
  const next = random(41);
  const { glow, worn, streak } = fadeBrushes(ctx, next);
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
          streak(from, [(from[0] + to[0]) / 2, y - 0.002 + (next() - 0.5) * 0.012], to, 0.24, 0.0055, 0.0022);
        }
      } else {
        glow(0.115, 0.71, 0.085, 0.17, 0, 0.5);
        glow(0.12, 0.78, 0.05, 0.06, 0, 0.22);
        glow(0.125, 0.62, 0.04, 0.16, 0.05, 0.2);
        // Creases behind the knee.
        for (let i = 0; i < 5; i++) {
          const y = 0.53 - i * 0.028;
          streak([0.02 + next() * 0.03, y], [0.12, y - 0.018], [0.22 + next() * 0.03, y + 0.008], 0.12, 0.006, 0.003);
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
  const { yarn: thread, chevrons, pinch: dye, loops, canvas, ribs } = DENIM[job.slug];
  const next = random(131);
  /** Dye stays dark where thick seams pinch the cloth, in short uneven bars across the seam. */
  const pinch = (points, width) => {
    line(ctx, points, `rgba(${dye},.2)`, width);
    // Canvas is dyed as a finished garment, so its seams stay one even colour.
    if (canvas) return;
    for (let i = 1; i < points.length; i++) {
      const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
      const size = Math.hypot(bx - ax, by - ay);
      const [nx, ny] = [(-(by - ay) / size) * width * 0.5, ((bx - ax) / size) * width * 0.5];
      for (let s = next() * 0.004; s < size; s += 0.0045 + next() * 0.005) {
        const [x, y] = [mix(ax, bx, s / size), mix(ay, by, s / size)];
        line(ctx, [[x - nx, y - ny], [x + nx, y + ny]], `rgba(${dye},${0.12 + next() * 0.34})`, 0.0016 + next() * 0.0018);
      }
    }
  };
  /** Short dark ribs across a level seam, where the needle draws the cloth in: from `from` above it to `to`. */
  const pucker = ([ax, ay], [bx, by], from, to) => {
    const count = Math.round(Math.abs(bx - ax) / 0.0052);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.2 + next() * 0.6) / count;
      const [x, y] = [mix(ax, bx, t), mix(ay, by, t)];
      line(ctx, [[x, y + from], [x + (next() - 0.5) * 0.002, y + mix(from, to, 0.35 + next() * 0.65)]], `rgba(${dye},${0.16 + next() * 0.34})`, 0.0013 + next() * 0.0014);
    }
  };
  eachJeanPiece(job, (name, edges, side, front) =>
    onPiece(ctx, job, scale, name, () => {
      const rows = (points, ...offsets) => offsets.forEach((by) => stitch(ctx, inset(points, side * by), thread));
      for (const edge of ["outer", "inner", "centre"]) pinch(inset(edges[edge], side * 0.0065), 0.008);
      pinch(inset(edges.hem, side * 0.011), 0.017);
      if (front) rows(edges.outer, 0.0035, 0.0095);
      rows(edges.inner, 0.0035, 0.0095);
      rows(edges.centre, 0.0035, 0.0095);
      rows(edges.hem, 0.02, 0.026);
      if (ribs) pucker(...edges.hem, 0.003, 0.019);
      ctx.scale(side, 1);
      if (ribs && front) {
        // The band under the panel keeps more of its dye.
        const [corner, edge] = [cut.panel.at(-2), cut.panel.at(-1)];
        const hem = edges.hem[0][1] + 0.024;
        ctx.fillStyle = `rgba(${dye},.26)`;
        ctx.beginPath();
        for (const [x, y] of [[-0.05, corner[1]], corner, edge, [edge[0], hem], [-0.05, hem]]) ctx.lineTo(x, y);
        ctx.fill();
        pucker(cut.panel[0], cut.panel[1], -0.004, -0.019);
        pucker(cut.panel.at(-1), cut.panel.at(-2), 0.004, 0.02);
      }
      for (const y of [1.0105, 1.0375]) pinch([[0, y], [0.24, y]], 0.008);
      // The loops cast a line of shadow down each side.
      const half = (loops[2] ?? 0.011) / 2 + 0.0023;
      for (const x of (front ? [loops[0]] : [0.004, loops[1]]).filter(Boolean)) for (const by of [-half, half]) line(ctx, [[x + by, loops[3] ?? 0.992], [x + by, 1.044]], canvas ? `rgba(${dye},.8)` : "rgba(20,26,36,.55)", 0.0032);
      if (canvas) for (const x of front ? [loops[0]] : [0.004]) for (const by of [-half + 0.0055, half - 0.0055]) stitch(ctx, [[x + by, loops[3]], [x + by, 1.044]], thread);
      if (front) {
        pinch(inset(cut.pocket, -0.0065), 0.008);
        if (cut.panel) pinch(inset(cut.panel, 0.0065), 0.009);
        if (side === 1) pinch(cut.fly, 0.009);
      } else {
        pinch(inset(cut.back, 0.0065), 0.008);
        pinch(cut.yoke.map(([x, y]) => [x, y + 0.007]), 0.009);
      }
      stitch(ctx, [[0, 1.009], [0.25, 1.009]], thread);
      stitch(ctx, [[0, 1.039], [0.25, 1.039]], thread);
      if (front) {
        if (cut.coin && side === -1) {
          stitch(ctx, cut.coin.slice(0, 2).map(([x, y]) => [x + 0.003, y]), thread);
          stitch(ctx, cut.coin.slice(2).map(([x, y]) => [x - 0.003, y]), thread);
          for (const down of [0.004, 0.0095]) stitch(ctx, cut.coin.slice(1, 3).map(([x, y]) => [x, y - down]), thread);
        }
        if (cut.panel) for (const by of [0.0035, 0.0095]) stitch(ctx, inset(cut.panel, by), thread);
        stitch(ctx, inset(cut.pocket, -0.0035), thread);
        stitch(ctx, inset(cut.pocket, -0.0095), thread);
        if (side === 1) {
          stitch(ctx, cut.fly, thread);
          stitch(ctx, cut.fly.map(([x, y]) => [x + 0.006, y - 0.002]), thread);
        }
        if (cut.hole) kneeRips(ctx, cut, side);
        if (side === 1 && cut.tack) line(ctx, cut.tack, "rgba(214,216,220,.95)", 0.0026);
        if (side === 1 && cut.buttonhole) line(ctx, cut.buttonhole, "rgba(188,192,200,.85)", 0.0022);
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

/** Paler seams, turned hem, waistband, belt loops and pocket edges, where denim rubs first. */
function rubEdges(ctx, cut, worn, next, edges, side, front, loops) {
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
    else if (cut.coin) worn(cut.coin.slice(1, 3), 0.45, 0.0022);
    for (const x of loops) for (const by of [-0.0048, 0.0048]) line(ctx, [[x + by, 0.994], [x + by, 1.043]], "rgba(255,255,255,.2)", 0.0016);
  } else {
    worn(cut.back, 0.46, 0.0026);
    line(ctx, [cut.back[0], cut.back.at(-1)], "rgba(255,255,255,.34)", 0.0026);
    worn(cut.yoke, 0.36, 0.0028);
  }
}

/** Sandy tint over the thighs and seat that stops at the knee, on teal-grey denim with a turned hem. */
function vintageFade(ctx, job, scale) {
  const next = random(57);
  const { glow, worn, streak } = fadeBrushes(ctx, next);
  const cut = jeansCut(job);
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
      rubEdges(ctx, cut, worn, next, edges, side, front, [0.078, 0.15]);
    }),
  );
}

/** Light blue wash: nearly white knee panels, a pale seat, and faint whiskers. */
function kneeFade(ctx, job, scale) {
  const next = random(73);
  const { glow, worn, streak } = fadeBrushes(ctx, next);
  const cut = jeansCut(job);
  eachJeanPiece(job, (name, edges, side, front) =>
    onPiece(ctx, job, scale, name, () => {
      ctx.save();
      ctx.scale(side, 1);
      if (front) {
        glow(0.12, 0.88, 0.13, 0.1, 0, 0.16);
        for (let i = 0; i < 18; i++) {
          const y = 0.94 - i * 0.0125 + (next() - 0.5) * 0.012;
          const from = 0.015 + next() * 0.07;
          streak([from, y - 0.012 - next() * 0.008], [0.11, y + (next() - 0.4) * 0.014], [from + 0.09 + next() * 0.12, y + (next() - 0.2) * 0.014], 0.09 + next() * 0.15, 0.004 + next() * 0.005, 0.0034);
        }
        // The panels were bleached on their own, so the fade stops at their seams.
        ctx.save();
        trace(ctx, cut.panel);
        ctx.clip();
        glow(0.13, 0.62, 0.17, 0.25, 0, 0.7);
        glow(0.14, 0.7, 0.14, 0.17, 0, 0.42);
        glow(0.13, 0.48, 0.14, 0.17, 0, 0.36);
        ctx.restore();
      } else {
        glow(0.115, 0.735, 0.105, 0.14, 0, 0.72);
        glow(0.115, 0.79, 0.085, 0.07, 0, 0.36);
        glow(0.12, 0.62, 0.08, 0.12, 0, 0.2);
      }
      ctx.restore();
      rubEdges(ctx, cut, worn, next, edges, side, front, [0.082]);
      if (front) {
        worn(inset(cut.panel, 0.0015), 0.4, 0.0024);
        worn(inset(cut.panel, 0.0125), 0.22, 0.002);
      }
    }),
  );
}

/** Slate blue wash: a warm grey fade down the middle of each panel that spills a little over its top seam, and a pale patch under the back pockets. */
function jortsFade(ctx, job, scale) {
  const next = random(89);
  const { glow, worn, streak } = fadeBrushes(ctx, next);
  const cut = jeansCut(job);
  eachJeanPiece(job, (name, edges, side, front) =>
    onPiece(ctx, job, scale, name, () => {
      ctx.save();
      ctx.scale(side, 1);
      if (front) {
        glow(0.15, 0.7, 0.16, 0.2, 0.03, 0.4);
        glow(0.14, 0.66, 0.13, 0.2, 0.02, 0.26);
        glow(0.15, 0.78, 0.12, 0.08, 0, 0.18);
        glow(0.16, 0.945, 0.07, 0.05, 0, 0.2);
        glow(0.12, 0.88, 0.14, 0.05, 0, 0.14);
        // Faint whiskers between the pocket and the panel.
        for (let i = 0; i < 9; i++) {
          const y = 0.9 - i * 0.0095 + (next() - 0.5) * 0.008;
          const from = 0.02 + next() * 0.06;
          streak([from, y - 0.006], [0.12, y + (next() - 0.5) * 0.01], [from + 0.1 + next() * 0.1, y + (next() - 0.3) * 0.012], 0.06 + next() * 0.1, 0.005 + next() * 0.004, 0.004);
        }
      } else {
        glow(0.11, 0.75, 0.12, 0.13, 0, 0.4);
        glow(0.1, 0.67, 0.12, 0.16, 0.04, 0.34);
        glow(0.115, 0.845, 0.06, 0.06, 0, 0.2);
      }
      ctx.restore();
      rubEdges(ctx, cut, worn, next, edges, side, front, [0.082]);
      if (front) {
        worn(inset(cut.panel, 0.0015), 0.4, 0.0024);
        worn(inset(cut.panel, 0.0125), 0.2, 0.002);
        // The needle pulls short dark and pale ribs into the cloth along the panel's level seams.
        for (const [a, b, up] of [[cut.panel[0], cut.panel[1], -1], [cut.panel.at(-1), cut.panel.at(-2), 1]])
          for (let i = 0; i < 40; i++) {
            const t = (i + next() * 0.6) / 40;
            const [x, y] = [mix(a[0], b[0], t), mix(a[1], b[1], t) + up * 0.011];
            line(ctx, [[x, y], [x + (next() - 0.5) * 0.003, y + up * (0.006 + next() * 0.012)]], `rgba(255,255,255,${0.06 + next() * 0.14})`, 0.0016);
          }
      }
    }),
  );
}

/** Rips in the knee panels: frayed cream edges, loose cross threads, and dark denim behind. `bumps` paints their height instead. */
function kneeRips(ctx, cut, side, bumps = false) {
  const next = random(side === 1 ? 211 : 223);
  const pick = (light, dark) => (bumps ? (next() < 0.7 ? "#d0d0d0" : "#8c8c8c") : next() < 0.72 ? light : dark);
  const cream = () => pick(`rgba(${222 + next() * 18},${219 + next() * 16},${204 + next() * 16},.92)`, "rgba(150,152,150,.8)");
  const behind = bumps ? "#262626" : "#26364f";
  /** The torn edge stands proud of the backing, so it drops a soft shadow just inside. */
  const sunk = (outline) => {
    if (bumps) return;
    ctx.save();
    trace(ctx, outline);
    ctx.clip();
    for (const [width, dark] of [[0.034, 0.16], [0.024, 0.2], [0.014, 0.26], [0.007, 0.3]]) line(ctx, [...outline, outline[0]], `rgba(6,10,20,${dark})`, width);
    ctx.restore();
  };
  const along = (points, step, visit) => {
    for (let i = 1; i < points.length; i++) {
      const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
      const size = Math.hypot(bx - ax, by - ay);
      for (let s = 0; s < size; s += step) visit([mix(ax, bx, s / size), mix(ay, by, s / size)], [-(by - ay) / size, (bx - ax) / size]);
    }
  };
  /** Tufts sticking out of a cut edge, to its left when `reach` is positive. */
  const fray = (points, reach, width = 0.0011) =>
    along(points, 0.0011, ([x, y], [nx, ny]) => {
      const long = reach * (0.35 + 0.9 * next());
      const slip = (next() - 0.5) * 0.006;
      line(ctx, bend([x, y], [x + nx * long * 0.5 + slip, y + ny * long * 0.5], [x + nx * long + slip * 0.4, y + ny * long + slip], 5), cream(), width);
    });
  /** Torn cloth never has straight edges. */
  const ragged = (points, by) => {
    const out = [];
    along(points, 0.003, ([x, y], [nx, ny]) => {
      const off = (next() - 0.5) * by;
      out.push([x + nx * off, y + ny * off]);
    });
    return out;
  };
  const strand = (points) => {
    if (!bumps) line(ctx, points.map(([x, y]) => [x + 0.0016, y - 0.001]), "rgba(50,62,76,.4)", 0.0052);
    for (const by of [-0.0012, 0, 0.0012]) line(ctx, points.map(([x, y], i) => [x + by * 1.5 * Math.cos(i * 2.2), y]), cream(), 0.0021);
  };
  if (side === 1) {
    const hole = ragged([...cut.hole, cut.hole[0]], 0.0045);
    const ring = [...hole, hole[0]];
    // The points run clockwise, so the denim around the hole is on their left.
    if (!bumps) {
      line(ctx, ring, "rgba(84,98,112,.16)", 0.024);
      line(ctx, ring, "rgba(214,212,200,.85)", 0.0085);
    }
    fray(ring, 0.012);
    fray(ring, 0.007);
    trace(ctx, hole);
    ctx.fillStyle = behind;
    ctx.fill();
    if (!bumps) {
      ctx.save();
      ctx.clip();
      for (let i = 0; i < 900; i++) {
        const [x, y] = [0.05 + next() * 0.15, 0.55 + next() * 0.105];
        line(ctx, [[x, y], [x + 0.0012, y + 0.003]], next() < 0.5 ? "rgba(66,88,126,.4)" : "rgba(16,24,40,.45)", 0.0008);
      }
      line(ctx, cut.hole.slice(0, 6), "rgba(8,12,24,.5)", 0.012);
      ctx.restore();
    }
    sunk(hole);
    fray(ring, -0.0045);
    // The short upright nick above the hole.
    for (let i = 0; i < 14; i++) line(ctx, [[0.138 + next() * 0.007, 0.662 + next() * 0.008], [0.138 + next() * 0.007, 0.682 + next() * 0.012]], cream(), 0.001);
    rip(cut.ripL, 0.013, 0.013);
    // Its top edge has peeled back towards the outer seam.
    fray([[0.126, 0.483], [0.172, 0.501]], 0.009);
    fray([[0.128, 0.481], [0.174, 0.497]], -0.004);
    strand(cut.threadL);
  } else {
    // A small worn triangle, still closed by its cross threads.
    const patch = [[0.178, 0.722], [0.212, 0.717], [0.207, 0.696], [0.192, 0.675], [0.181, 0.692]];
    trace(ctx, patch);
    ctx.fillStyle = bumps ? "#747474" : "rgba(196,198,196,.9)";
    ctx.fill();
    for (let i = 0; i < 26; i++) {
      const y = 0.679 + next() * 0.038;
      const half = 0.004 + (y - 0.675) * 0.28;
      line(ctx, bend([0.1935 - half, y], [0.194, y + (next() - 0.5) * 0.004], [0.1945 + half, y + (next() - 0.5) * 0.003], 6), cream(), 0.001);
    }
    if (!bumps) line(ctx, [...patch, patch[0]], "rgba(96,110,122,.55)", 0.0012);
    fray([...patch, patch[0]], 0.003);
    rip(cut.ripR, 0.03, 0.012);
    fray([[0.17, 0.515], [0.213, 0.528], [0.221, 0.55]], 0.007);
    fray([[0.17, 0.511], [0.215, 0.523]], -0.004);
    strand(cut.threadR);
  }
  /** A sideways rip that narrows at both ends: a dark gap under its top edge, then `below` metres of bare cross threads. */
  function rip(edge, below, gap) {
    const top = ragged([...edge, edge.at(-1)].slice(0, -1), 0.003);
    const wide = (i) => Math.sin(Math.PI * clamp((i + 1) / (top.length + 1))) ** 0.45;
    const under = (down) => top.map(([x, y], i) => [x, y - down * wide(i)]);
    const [lower, floor] = [under(gap), ragged(under(gap + below), 0.004)];
    if (!bumps) line(ctx, floor, "rgba(84,98,112,.3)", 0.007);
    trace(ctx, [...top, ...floor.slice().reverse()]);
    ctx.fillStyle = bumps ? "#707070" : "rgba(196,195,185,.97)";
    ctx.fill();
    // Cross threads sag between the ends of the rip.
    const count = Math.round(below * 2100);
    for (let i = 0; i < count; i++) {
      const row = under(gap * 0.8 + next() * (below + gap * 0.1));
      const [from, to] = [Math.floor(next() * 4), row.length - 1 - Math.floor(next() * 4)];
      const sag = next() * 0.004;
      const path = row.slice(from, to).map(([x, y], k, all) => [x, y - sag * Math.sin((k / all.length) * Math.PI)]);
      line(ctx, path, next() < 0.22 && !bumps ? "rgba(120,124,122,.75)" : cream(), 0.0009 + next() * 0.0008);
    }
    trace(ctx, [...top, ...lower.slice().reverse()]);
    ctx.fillStyle = behind;
    ctx.fill();
    sunk([...top, ...lower.slice().reverse()]);
    fray(top, 0.01);
    fray(top, -0.0035);
    fray(floor, -0.0075);
  }
}

// ---------------------------------------------------------------- cargos

/** A canvas in metres on one raised pocket patch, always with the front of the pocket on the left. */
function eachPatch(ctx, job, scale, visit) {
  for (const { name, side, size } of job.patches ?? []) {
    if (name === "tab" && side === "R") continue;
    onPiece(ctx, job, scale, name, () => {
      if (side === "R") {
        ctx.translate(size[0], 0);
        ctx.scale(-1, 1);
      }
      visit(name.replace(/[LR]$/, ""), size, side === "L" ? 1 : -1);
    });
  }
}

const WALL = 0.014;
const box = ([w, h], by) => [[by, by], [w - by, by], [w - by, h - by], [by, h - by], [by, by]];
/** The free edge of the zip pocket's flap, as seen on the pocket underneath: lowest at the front. */
const UNDER_FLAP = [[0, 0.73], [0.35, 0.78], [0.55, 0.83], [1, 0.84]];

/** A crease with soft sides, built from stacked strokes. */
const soft = (ctx, points, rgb, alpha, width) => {
  for (const by of [1.9, 1.4, 1, 0.6]) line(ctx, points, `rgba(${rgb},${alpha * 0.3})`, width * by);
};

/** Puckers where the flap is gathered into its front corner. `draw` gets a path and its strength. */
function gathers([w, h], side, draw) {
  const next = random(side === 1 ? 17 : 29);
  for (let i = 0; i < 6; i++) {
    const [x, y] = [WALL + 0.004 + next() * 0.012, WALL + 0.008 + (i / 6) * (h - WALL * 2)];
    const long = 0.03 + next() * 0.06;
    draw(bend([x, y], [x + long * 0.5, y + 0.006 + next() * 0.01], [x + long, y + (next() - 0.3) * 0.034], 10), 0.5 + next() * 0.5);
  }
  for (let i = 0; i < 4; i++) {
    const x = w * (0.45 + next() * 0.45);
    draw(bend([x, h - WALL * 1.6], [x + 0.008 - next() * 0.016, h * 0.6], [x + (next() - 0.5) * 0.04, h * 0.35], 10), 0.3 + next() * 0.3);
  }
}

/** Elastic squeezes the band into upright pleats, which open out below it. */
function elastic(front, visit) {
  const next = random(front ? 41 : 43);
  for (let x = front ? 0.118 : 0.012; x < 0.24; x += 0.0062 + next() * 0.0045) {
    if (!front && x < 0.018) continue;
    visit(x, (next() - 0.5) * 0.003, 0.012 + next() * 0.036, 0.6 + next() * 0.4);
  }
}

function cargoRelief(ctx, job, scale) {
  jeansRelief(ctx, job, scale);
  const cut = jeansCut(job);
  const { puffed } = DENIM[job.slug];
  eachJeanPiece(job, (name, edges, side, front) =>
    onPiece(ctx, job, scale, name, () => {
      ctx.scale(side, 1);
      for (const seam of front ? [cut.kneeFront, cut.seam, cut.sideSeam] : [cut.kneeBack]) {
        if (!seam) continue;
        line(ctx, inset(seam, 0.005), "#a4a4a4", 0.01);
        line(ctx, seam, "#3a3a3a", 0.0022);
      }
      if (front && cut.dart) soft(ctx, cut.dart, "40,40,40", 0.8, 0.004);
      if (puffed) {
        elastic(front, (x, lean, tail, deep) => {
          line(ctx, [[x, 1.006], [x + lean, 1.044]], `rgba(20,20,20,${0.75 * deep})`, 0.0026);
          line(ctx, [[x + 0.0034, 1.006], [x + 0.0034 + lean, 1.044]], `rgba(245,245,245,${0.7 * deep})`, 0.0032);
          soft(ctx, bend([x, 1.004], [x - lean * 2, 1.004 - tail / 2], [x + lean * 3, 1.004 - tail], 6), "40,40,40", 0.14 * deep, 0.006);
        });
      }
      if (job.rips) {
        for (const rip of job.rips[name] ?? []) darn(ctx, rip, true);
        rawEdge(ctx, front ? cut.pocket : [cut.back[0], cut.back.at(-1)], 311, true);
      }
    }),
  );
  eachPatch(ctx, job, scale, (kind, size, side) => {
    const [w, h] = size;
    if (kind === "tab") {
      line(ctx, [[w / 2, 0], [w / 2, h]], "#b8b8b8", w * 0.5);
      line(ctx, [[0, h * 0.16], [w, h * 0.16]], "#4a4a4a", 0.0016);
      return;
    }
    line(ctx, box(size, WALL + 0.004), "#a6a6a6", 0.008);
    line(ctx, box(size, WALL - 0.001), "#3e3e3e", 0.002);
    if (kind === "flap" && puffed) {
      gathers(size, side, (path, deep) => {
        soft(ctx, path, "20,20,20", 0.6 * deep, 0.0062);
        soft(ctx, path.map(([x, y]) => [x, y + 0.0066]), "240,240,240", 0.5 * deep, 0.0066);
      });
    }
    if (kind === "pouch" && !puffed) {
      for (const x of PLEATS) {
        line(ctx, [[x + 0.005, WALL], [x + 0.005, h]], "#a8a8a8", 0.008);
        line(ctx, [[x, WALL], [x, h]], "#202020", 0.0026);
      }
    }
    for (const rip of job.rips ? (job.rips[`${kind}${side === 1 ? "L" : "R"}`] ?? []) : []) darn(ctx, rip, true);
  });
}

function cargoFade(ctx, job, scale) {
  if (DENIM[job.slug].canvas) return;
  const next = random(83);
  const { glow, worn, streak } = fadeBrushes(ctx, next);
  const cut = jeansCut(job);
  const { loops, puffed, calm = 1 } = DENIM[job.slug];
  eachJeanPiece(job, (name, edges, side, front) =>
    onPiece(ctx, job, scale, name, () => {
      ctx.save();
      ctx.scale(side, 1);
      glow(0.12, front ? 0.7 : 0.72, 0.12, 0.2, 0, 0.09);
      // Washed creases rub pale along their tops.
      for (let i = 0; i < 9; i++) {
        const y = 0.12 + next() * 0.7;
        streak([next() * 0.06, y], [0.12, y - 0.012 + next() * 0.024], [0.2 + next() * 0.06, y + (next() - 0.5) * 0.04], 0.1, 0.004, 0.003);
      }
      if (puffed) elastic(front, (x, lean, tail, deep) => line(ctx, [[x + 0.0036, 1.006], [x + 0.0036 + lean, 1.044]], `rgba(255,255,255,${0.2 * deep})`, 0.0022));
      ctx.restore();
      ctx.globalAlpha = calm;
      rubEdges(ctx, cut, worn, next, edges, side, front, [loops[0]]);
      for (const seam of front ? [cut.kneeFront, cut.seam, cut.sideSeam] : [cut.kneeBack]) {
        if (!seam) continue;
        worn(seam, 0.36, 0.0022);
        worn(inset(seam, 0.0105), 0.26, 0.002);
      }
    }),
  );
  eachPatch(ctx, job, scale, (kind, size, side) => {
    const [w, h] = size;
    if (kind === "tab") return line(ctx, [[w / 2, 0], [w / 2, h]], "rgba(255,255,255,.16)", w);
    line(ctx, [[w / 2, 0], [w / 2, h]], "rgba(255,255,255,.1)", w);
    worn(box(size, WALL), 0.42 * calm, 0.0026);
    worn(box(size, WALL + 0.0085), 0.2 * calm, 0.002);
    if (kind === "flap" && puffed) gathers(size, side, (path, deep) => soft(ctx, path.map(([x, y]) => [x, y + 0.0062]), "255,255,255", 0.16 * deep, 0.0056));
    if (kind === "pouch" && puffed) {
      // A long slack crease across the pocket, lit along its top.
      soft(ctx, bend([w * 0.3, h * 0.14], [w * 0.55, h * 0.3], [w * 0.7, h * 0.52]), "255,255,255", 0.12, 0.016);
      glow(w * 0.5, h * 0.36, w * 0.36, h * 0.26, 0, 0.14);
    }
  });
}

function cargoThread(ctx, job, scale) {
  jeansThread(ctx, job, scale);
  const cut = jeansCut(job);
  const { yarn, pinch: dye, puffed } = DENIM[job.slug];
  const dark = (points, alpha, width) => line(ctx, points, `rgba(${dye},${alpha})`, width);
  eachJeanPiece(job, (name, edges, side, front) =>
    onPiece(ctx, job, scale, name, () => {
      ctx.scale(side, 1);
      // The raised pocket throws a soft shadow on the leg around it.
      const outline = front ? cut.pouchFront : cut.pouchBack;
      for (const [width, alpha] of puffed ? [[0.032, 0.08], [0.02, 0.12], [0.01, 0.2]] : [[0.022, 0.14], [0.013, 0.2], [0.007, 0.4]]) dark(outline, alpha, width);
      for (const seam of front ? [cut.kneeFront, cut.seam, cut.sideSeam] : [cut.kneeBack]) {
        if (!seam) continue;
        dark(seam, 0.4, 0.0026);
        for (const by of [0.0035, 0.0095]) stitch(ctx, inset(seam, by), yarn);
      }
      if (front && cut.dart) {
        soft(ctx, cut.dart, dye, 0.22, 0.0055);
        stitch(ctx, inset(cut.dart, 0.003), yarn);
      }
      if (puffed) {
        elastic(front, (x, lean, tail, deep) => {
          dark([[x, 1.005], [x + lean, 1.045]], 0.6 * deep, 0.0022);
          soft(ctx, bend([x, 1.004], [x - lean * 2, 1.004 - tail / 2], [x + lean * 3, 1.004 - tail], 6), dye, 0.06 * deep, 0.006);
        });
      }
      if (job.rips) {
        for (const rip of job.rips[name] ?? []) darn(ctx, rip);
        rawEdge(ctx, front ? cut.pocket : [cut.back[0], cut.back.at(-1)], 311);
      }
    }),
  );
  eachPatch(ctx, job, scale, (kind, size, side) => {
    const [w, h] = size;
    if (kind === "tab") {
      for (const x of [w * 0.28, w * 0.72]) stitch(ctx, [[x, 0], [x, h]], "rgba(128,128,128,.8)", 0.0011);
      stitch(ctx, [[0, h * 0.13], [w, h * 0.13]], "rgba(150,150,148,.85)", 0.0014);
      dark([[0, h], [w, h]], 0.6, 0.02);
      return;
    }
    // Side walls turn away from the light.
    for (const [width, alpha] of puffed ? [[WALL * 2, 0.1], [WALL, 0.12]] : [[WALL * 2, 0.24], [WALL, 0.26]]) dark(box(size, 0), alpha, width);
    for (const by of [WALL + 0.0032, WALL + 0.0088]) stitch(ctx, box(size, by), yarn);
    if (kind === "flap" && puffed) gathers(size, side, (path, deep) => soft(ctx, path, dye, 0.15 * deep, 0.0062));
    if (kind === "pouch") {
      const edge = (puffed ? UNDER_FLAP : [[0, 0.7], [1, 0.7]]).map(([t, q]) => [WALL + t * (w - WALL * 2), WALL + q * (h - WALL * 2)]);
      for (const [width, alpha] of puffed ? [[0.06, 0.2], [0.036, 0.28], [0.018, 0.42]] : [[0.05, 0.14], [0.03, 0.2], [0.016, 0.34]]) dark(edge, alpha, width);
      if (!puffed) {
        for (const x of PLEATS) {
          dark([[x, WALL], [x, h]], 0.7, 0.0028);
          stitch(ctx, [[x + 0.004, WALL], [x + 0.004, h]], yarn);
        }
      }
    }
    for (const rip of job.rips ? (job.rips[`${kind}${side === 1 ? "L" : "R"}`] ?? []) : []) darn(ctx, rip);
  });
}

/** Folds in the camo pair's flat pockets, in metres from the front edge of the patch. */
const PLEATS = [0.074, 0.2];

/** A worn-through spot: grey weft threads left lying across it, with frayed ends. `bumps` paints their height. */
function darn(ctx, { line: path, width, bare }, bumps = false) {
  const next = random(Math.round((path[0][0] * 7 + path[0][1] * 13) * 1000));
  const points = path.length > 2 ? path.slice(1, -1).reduce((out, via, i) => [...out, ...bend(i ? out.at(-1) : path[0], via, i === path.length - 3 ? path.at(-1) : [(via[0] + path[i + 2][0]) / 2, (via[1] + path[i + 2][1]) / 2], 14)], []) : bend(path[0], [(path[0][0] + path[1][0]) / 2 + 0.001, (path[0][1] + path[1][1]) / 2], path[1], 14);
  // Cloth tears unevenly: wide in places, nearly closed in others, and it narrows to a point at each end.
  const torn = (colour, grow, seed) => {
    ctx.fillStyle = colour;
    points.forEach(([x, y], i) => {
      const s = i / (points.length - 1);
      for (let k = 0; k < 5; k++) {
        const size = width * 0.5 * grow * Math.min(1, 0.3 + 5 * Math.min(s, 1 - s)) * (0.3 + 0.95 * noise(x * 420 + seed + k * 3.1, y * 420 + k));
        ctx.beginPath();
        ctx.ellipse(x + (next() - 0.5) * width * 0.45, y + (next() - 0.5) * width * 0.45, size, size * 0.7, next() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  };
  if (bumps) {
    // A raised lip of torn cloth around a hole that drops well below it.
    torn("#b0b0b0", 1.45, 9);
    torn("#060606", 1, 2);
  } else {
    torn("rgb(88,85,78)", 1.35, 9);
    torn("rgb(13,13,13)", 1, 2);
  }
  // Work in from the ragged outline: a felt of short grey weft threads, all lying across the leg.
  const total = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
  const thread = (x, y, long, thick, lift) => {
    const pale = (bare ? 112 : 84) + lift * (bare ? 92 : 78);
    const colour = bumps ? (lift > 0.4 ? "#c6c6c6" : "#6c6c6c") : `rgba(${pale},${pale - 2},${pale - 8},${0.35 + lift * 0.45})`;
    const rise = (next() - 0.5) * (bare || width > 0.018 ? 0.0018 : long * 1.3);
    line(ctx, bend([x - long / 2, y - rise / 2], [x, y - 0.0006 - next() * 0.0018], [x + long / 2, y + rise / 2], 5), colour, thick);
  };
  const count = Math.round((total + width) * width * (bare ? 2.3e5 : width < 0.009 ? 6e5 : 3e5));
  for (let i = 0; i < count; i++) {
    const s = next();
    const at = Math.min(points.length - 1, Math.floor(s * points.length));
    const taper = bare ? 0.75 + 0.6 * noise(s * 9, 4) : Math.min(1, 0.45 + 4 * Math.min(s, 1 - s));
    const spread = width * 0.5 * taper * (0.75 + 0.5 * noise(points[at][0] * 300, points[at][1] * 300));
    const turn = next() * Math.PI * 2;
    const far = Math.sqrt(next()) * spread;
    thread(points[at][0] + Math.cos(turn) * far, points[at][1] + Math.sin(turn) * far, 0.0035 + next() * width * 0.45, 0.0006 + next() * 0.0006, next());
  }
  // The top edge overhangs, so the hole is darkest just under it.
  if (!bumps) line(ctx, points.map(([x, y]) => [x + width * 0.12, y + width * 0.4]), "rgba(4,4,4,.6)", width * 0.2);
  // Loose ends hang past the edge.
  for (let i = 0; i < 4 + total * 220; i++) {
    const [x, y] = points[Math.floor(next() * points.length)];
    const from = [x + (next() - 0.5) * width, y - next() * width * 0.4];
    line(ctx, bend(from, [from[0] + (next() - 0.5) * 0.008, from[1] - 0.003], [from[0] + (next() - 0.5) * 0.012, from[1] - 0.004 - next() * 0.007], 5), bumps ? "#d0d0d0" : `rgba(140,137,129,${0.3 + next() * 0.4})`, 0.0007);
  }
}

/** A raw edge: a line of short pale fibres standing out of the cut. */
function rawEdge(ctx, points, seed, bumps = false) {
  const next = random(seed);
  for (let i = 1; i < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    const size = Math.hypot(bx - ax, by - ay);
    for (let s = 0; s < size; s += 0.0009) {
      const [x, y] = [mix(ax, bx, s / size), mix(ay, by, s / size)];
      const long = 0.0016 + next() * 0.0036 * (0.4 + noise(x * 120, y * 120) * 1.4);
      const turn = Math.atan2(bx - ax, -(by - ay)) + (next() - 0.5) * 1.5;
      line(ctx, [[x, y], [x + Math.cos(turn) * long, y + Math.sin(turn) * long]], bumps ? "#c8c8c8" : `rgba(${118 + next() * 50},${114 + next() * 48},${103 + next() * 44},${0.4 + next() * 0.4})`, 0.0008);
    }
  }
}

/** Dark woodland camouflage in our own drawing: wavy flat shapes, wider than tall, in four washed colours. */
function camoPrint(x, y) {
  const jag = 0.0045 * (noise(x * 150, y * 210) - 0.5);
  const [wx, wy] = [x + 0.028 * (noise(x * 24, y * 34) - 0.5) + jag, y + 0.022 * (noise(x * 22 + 40, y * 30) - 0.5) - jag];
  const field = (sx, sy, ox) => noise(wx * sx + ox, wy * sy + ox * 1.7) * 0.72 + noise(wx * sx * 2.3 + ox, wy * sy * 2.3) * 0.28;
  let rgb = [50, 43, 40];
  if (field(21, 43, 3) > 0.51) rgb = [59, 57, 52];
  if (field(20, 41, 21) > 0.61) rgb = [77, 74, 67];
  if (field(21, 46, 47) > 0.54) rgb = [29, 28, 28];
  return rgb;
}

/** Nickel rivets and the button: a pale dome, a dark ring round the foot, and a dimple in the middle. */
function paintStuds(ctx, job, scale) {
  for (const { piece, at, radius, plain } of job.studs) {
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
      if (plain) disc(radius * 0.4, "#e4e5e6");
      else if (radius > 0.007) {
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
  "faded-baggy-jeans": { relief: jeansRelief, fade: jeansFade, thread: jeansThread, tones: [[32, 32, 34], [80, 74, 71], [141, 133, 126]], base: 0.0, grit: 0.2, warp: 0.34, pinch: "14,14,17", loops: [0.085, 0.17], yarn: "rgba(112,101,88,.8)", chevrons: true },
  "vintage-wash-baggy-jeans": { relief: jeansRelief, fade: vintageFade, thread: jeansThread, tones: [[60, 64, 68], [112, 111, 104], [184, 173, 148]], base: 0.09, grit: 0.22, warp: 0.28, pinch: "30,34,40", loops: [0.078, 0.15], yarn: "rgba(158,148,122,.85)" },
  "ripped-double-knee-jeans": { relief: jeansRelief, fade: kneeFade, thread: jeansThread, tones: [[88, 108, 124], [150, 164, 172], [209, 210, 207]], base: 0.17, grit: 0.36, warp: 0.3, pinch: "46,62,82", loops: [0.082, 0.16], yarn: "rgba(214,207,188,.9)" },
  "double-knee-jorts": { relief: jeansRelief, fade: jortsFade, thread: jeansThread, tones: [[47, 52, 62], [88, 95, 103], [150, 154, 150]], base: 0.14, grit: 0.2, warp: 0.26, pinch: "22,24,34", loops: [0.082, 0.16], yarn: "rgba(128,132,140,.72)", ribs: true },
  // Painted lighter than it looks: under the fit room's lights this shows as #363638.
  "zip-pocket-baggy-cargos": { relief: cargoRelief, fade: cargoFade, thread: cargoThread, tones: [[44, 44, 43], [75, 75, 73], [136, 136, 132]], base: 0.4, grit: 0.13, warp: 0.1, pinch: "14,14,14", loops: [0.098, undefined, 0.021, 0.982], yarn: "rgba(104,104,104,.8)", puffed: true, canvas: [77, 78, 77], seams: 1 },
  "ripped-camo-cargos": { relief: cargoRelief, fade: cargoFade, thread: cargoThread, print: camoPrint, tones: [[44, 44, 43], [75, 75, 73], [136, 136, 132]], base: 0.36, grit: 0.16, warp: 0.12, pinch: "10,10,10", loops: [0.062, 0.17], yarn: "rgba(84,74,64,.85)", calm: 0.8, seams: 1.6, twill: 0.0027 },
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
  "ripped-faded-zip-hoodie": { dark: [82, 67, 63], mid: [108, 91, 85], pale: [212, 203, 202], brushed: true, zip: [44, 36, 34], thread: "rgba(84,68,62,.8)", shadow: "46,34,31", nick: "62,46,40", metal: ["#c4c1bb", "#4a4744", "#8d8a85"], edge: 0.029, drift: 0.16, mottle: 0.16, rub: 0.45 },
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
      // Each small hole sinks in, with its cut edge curling up around it.
      for (const [x, y, length, width, tilt] of marks.slit ? ripsOn(name) : []) {
        for (const [grow, tone] of [[1.45, "#a8a8a8"], [1, "#202020"]]) {
          ctx.fillStyle = tone;
          ctx.beginPath();
          ctx.ellipse(x, y, length * 0.56 * grow, width * 0.4 * grow, tilt, 0, Math.PI * 2);
          ctx.fill();
        }
      }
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

/** Worn, the shoulders drop and the arm folds over the outer spots, so they move in a little to stay in view. */
const ripsOn = (name) =>
  (RIPS[name] ?? []).map(([x, y, ...size]) => {
    const upper = y > 1;
    return [x + (upper ? (x < 0 ? 0.024 : -0.03) : 0), y + (upper && x > 0 ? 0.034 : 0), ...size];
  });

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
      for (const spot of ripsOn(name)) hole(...spot);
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

// ---------------------------------------------------------------- tees

/** Cloth colour, thread and how each tee's fabric is built. Painted lighter than it looks under the fit room's lights. */
const TEES = {
  // 80% polyester, 20% spandex: microfibre suede, a short dense pile that turns lighter or darker as it is brushed.
  "suede-star-tee": { suede: true, dye: [98, 99, 97], thread: "rgba(34,34,34,.62)", piping: "#9b9d9e" },
  // 100% cotton jersey, with panels of the same cloth in white.
  "flame-panel-tee": { dye: [37, 37, 40], thread: "rgba(86,86,94,.75)", white: [247, 247, 248], satin: "#cfd0d3" },
};

const pathOf = (ctx, points) => {
  trace(ctx, points);
  ctx.closePath();
};

/** Visits every sewn-on shape. They run past the edges of their piece, so white cloth still meets white cloth at a seam. */
function eachPanel(ctx, job, scale, draw) {
  for (const [piece, shapes] of Object.entries(job.panels ?? {})) {
    onPiece(ctx, job, scale, piece, () => {
      for (const shape of shapes) draw(shape);
    });
  }
}

/** One stroke of thread, thick in the middle and thin at its tips. */
function strand(ctx, stroke, grow = 0) {
  const points = stroke.map(([x, y]) => [x, y]);
  const [a, b] = [1, -1].map((side) =>
    stroke.map(([x, y, wide], i) => {
      const [p, q] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
      const size = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const by = (wide / 2 + grow) * side;
      return [x - ((q[1] - p[1]) / size) * by, y + ((q[0] - p[0]) / size) * by];
    }),
  );
  ctx.beginPath();
  const smooth = (list) => {
    for (let i = 1; i < list.length - 1; i++) ctx.quadraticCurveTo(...list[i], (list[i][0] + list[i + 1][0]) / 2, (list[i][1] + list[i + 1][1]) / 2);
    ctx.lineTo(...list.at(-1));
  };
  ctx.moveTo(...a[0]);
  smooth(a);
  const back = [...b].reverse();
  ctx.lineTo(...back[0]);
  smooth(back);
  ctx.closePath();
}

/** Edges of the tees run clockwise, so inwards is to the right. */
const within = (points, by) => inset(points, -by);

/** Raised details. Panel outlines run on past the armholes and shoulders, so no edge is drawn where the white cloth continues. */
function teeRelief(ctx, job, scale) {
  const own = TEES[job.slug];
  eachPanel(ctx, job, scale, (shape) => {
    pathOf(ctx, shape);
    ctx.fillStyle = "#9a9a9a";
    ctx.fill();
    line(ctx, [...shape, shape[0]], "#5c5c5c", 0.0072);
    line(ctx, [...shape, shape[0]], "#e6e6e6", 0.0042);
  });
  for (const { name, edges } of job.edges) {
    onPiece(ctx, job, scale, name, () => {
      if (name === "collar") {
        if (own.suede) line(ctx, [[-0.13, 0.0225], [0.32, 0.0225]], "#5a5a5a", 0.002);
        else for (let x = -0.13; x < 0.32; x += 0.00277) line(ctx, [[x, 0], [x, 0.024]], "#9c9c9c", 0.0013);
        return;
      }
      for (const [edge, points] of Object.entries(edges)) {
        if (edge === "hem" || edge === "cuff") {
          line(ctx, within(points, 0.0115), "#929292", 0.023);
          line(ctx, within(points, 0.0235), "#4c4c4c", 0.0018);
        } else {
          // Suede is top-stitched on both sides of a seam, so it lies in a flat raised strip.
          line(ctx, within(points, 0.004), "#989898", own.suede ? 0.0095 : 0.008);
          line(ctx, points, "#3c3c3c", 0.0024);
        }
      }
      if (name === "front") {
        for (const flip of [1, -1]) {
          for (const [mark, points] of Object.entries(job.marks ?? {})) {
            if (!mark.startsWith("piping")) continue;
            const cord = points.map(([x, y]) => [x * flip, y]);
            line(ctx, cord, "#4a4a4a", 0.0075);
            line(ctx, cord, "#dcdcdc", 0.003);
          }
        }
      }
    });
  }
  if (job.embroidery) {
    onPiece(ctx, job, scale, job.embroidery.piece, () => {
      for (const stroke of job.embroidery.strokes) {
        strand(ctx, stroke, 0.0011);
        ctx.fillStyle = "#585858";
        ctx.fill();
      }
      for (const stroke of job.embroidery.strokes) {
        strand(ctx, stroke);
        ctx.fillStyle = "#e4e4e4";
        ctx.fill();
      }
    });
  }
}

/** Where the white cloth is. */
function teePanels(ctx, job, scale) {
  eachPanel(ctx, job, scale, (shape) => {
    pathOf(ctx, shape);
    ctx.fillStyle = "#fff";
    ctx.fill();
  });
}

function teeThread(ctx, job, scale) {
  const own = TEES[job.slug];
  // Satin stitch: thread laid side by side straight across the edge.
  eachPanel(ctx, job, scale, (shape) => {
    const edge = [...shape, shape[0]];
    line(ctx, edge, "rgba(8,8,10,.55)", 0.0062);
    line(ctx, edge, own.satin, 0.0042);
    ctx.save();
    ctx.setLineDash([0.0007, 0.0011]);
    line(ctx, edge, "rgba(118,120,128,.5)", 0.0042);
    ctx.restore();
    // The panel's own seam shadow, just inside the stitching.
    ctx.save();
    pathOf(ctx, shape);
    ctx.clip();
    ctx.filter = `blur(${0.0009 * scale}px)`;
    line(ctx, edge, "rgba(60,62,72,.35)", 0.0068);
    ctx.filter = "none";
    line(ctx, edge, own.satin, 0.0042);
    ctx.setLineDash([0.0007, 0.0011]);
    line(ctx, edge, "rgba(118,120,128,.45)", 0.0042);
    ctx.restore();
  });
  for (const { name, edges } of job.edges) {
    onPiece(ctx, job, scale, name, () => {
      if (name === "collar") return;
      for (const edge of ["hem", "cuff"]) {
        if (!edges[edge]) continue;
        stitch(ctx, within(edges[edge], 0.0195), own.thread, 0.0011, [0.0026, 0.0012]);
        stitch(ctx, within(edges[edge], 0.0255), own.thread, 0.0011, [0.0026, 0.0012]);
      }
      // The photos show top stitching at the armholes of the suede tee only.
      const seams = Object.entries(edges).filter(([edge]) => edge === "neck" || (own.suede && /^(arm|cap|shoulder)/.test(edge)));
      for (const [, points] of seams) stitch(ctx, within(points, 0.0052), own.thread, 0.0011, [0.0026, 0.0012]);
      if (own.suede && edges.neck) stitch(ctx, within(edges.neck, 0.0092), own.thread, 0.0011, [0.0026, 0.0012]);
      if (name === "front") {
        for (const flip of [1, -1]) {
          for (const [mark, points] of Object.entries(job.marks ?? {})) {
            if (!mark.startsWith("piping")) continue;
            const cord = points.map(([x, y]) => [x * flip, y]);
            ctx.save();
            ctx.filter = `blur(${0.0012 * scale}px)`;
            line(ctx, cord, "rgba(16,16,16,.6)", 0.0066);
            ctx.restore();
            line(ctx, cord, own.piping, 0.0027);
            line(ctx, cord.map(([x, y]) => [x + 0.0004, y]), "rgba(255,255,255,.2)", 0.0008);
          }
        }
      }
    });
  }
  if (job.embroidery) {
    onPiece(ctx, job, scale, job.embroidery.piece, () => {
      for (const stroke of job.embroidery.strokes) {
        strand(ctx, stroke, 0.0007);
        ctx.fillStyle = "rgba(4,4,6,.6)";
        ctx.fill();
      }
      for (const stroke of job.embroidery.strokes) {
        ctx.save();
        strand(ctx, stroke);
        ctx.fillStyle = "#e2e2e6";
        ctx.fill();
        ctx.clip();
        // Threads run across each stroke.
        for (let i = 1; i < stroke.length; i++) {
          const [[ax, ay, aw], [bx, by, bw]] = [stroke[i - 1], stroke[i]];
          const size = Math.hypot(bx - ax, by - ay);
          for (let d = 0; d < size; d += 0.0011) {
            const t = d / size;
            const [x, y, wide] = [mix(ax, bx, t), mix(ay, by, t), mix(aw, bw, t)];
            const [nx, ny] = [-(by - ay) / size, (bx - ax) / size];
            line(ctx, [[x - nx * wide, y - ny * wide], [x + nx * wide + ((bx - ax) / size) * 0.0008, y + ny * wide + ((by - ay) / size) * 0.0008]], "rgba(96,98,110,.5)", 0.0004);
          }
        }
        ctx.restore();
      }
    });
  }
}

/** The painted metal of the star: brushed steel, all from one spot on the sheet. */
function starPatch(ctx, job, scale) {
  const [x, y] = job.star.swatch;
  ctx.fillStyle = "#c9c6c0";
  ctx.fillRect((x - 0.012) * scale, (job.sheet.height - y - 0.012) * scale, 0.024 * scale, 0.024 * scale);
}

/** The soft shadow the star drops on the cloth. */
function starShadow(ctx, job, scale) {
  const { piece, at, radius } = job.star;
  onPiece(ctx, job, scale, piece, () => {
    ctx.filter = `blur(${0.0016 * scale}px)`;
    ctx.fillStyle = "rgba(8,8,8,.7)";
    trace(ctx, [[0, 1], [0.17, 0.17], [1, 0], [0.17, -0.17], [0, -1], [-0.17, -0.17], [-1, 0], [-0.17, 0.17]].map(([x, y]) => [at[0] + x * radius * 1.05, at[1] - 0.0018 + y * radius * 1.05]));
    ctx.fill();
  });
}

// ---------------------------------------------------------------- windbreaker

/** 100% polyester, light plain weave with a low shine. Colours measured off the listing's photos. */
const SHELLS = {
  "colour-block-windbreaker": {
    green: [62, 74, 70], brown: [70, 50, 44], cream: [160, 150, 133], cord: "#a59c88", zip: [84, 59, 53],
    dark: "rgba(8,14,13,.5)", stitchGreen: "rgba(98,126,117,.5)", stitchBrown: "rgba(126,92,80,.5)", stitchCream: "rgba(112,102,86,.6)",
    metal: ["#8d837b", "#2b2624", "#5c544f"],
  },
};

/** Fronts are mirrored, so their inside is on the other side of a line. */
const turned = (name) => (name === "frontR" || name === "bandR" || name === "collarR" ? -1 : 1);

/** Which colour of cloth is where. */
function shellPanels(ctx, job, scale) {
  const { marks } = job;
  const own = SHELLS[job.slug];
  const fill = (rgb, points) => {
    ctx.fillStyle = `rgb(${rgb})`;
    trace(ctx, points);
    ctx.fill();
  };
  const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  for (const { name, edges } of job.edges) {
    onPiece(ctx, job, scale, name, () => {
      ctx.save();
      const all = Object.values(edges).flat();
      const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])];
      const pad = 0.006;
      const whole = box(Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad);
      trace(ctx, whole);
      ctx.clip();
      fill(/^(band|collar)/.test(name) ? own.brown : own.green, whole);
      for (const flip of name === "back" ? [1, -1] : [turned(name)]) {
        ctx.save();
        ctx.scale(flip, 1);
        if (name.startsWith("front") || name === "back") {
          const [yoke, cream, strap] = name === "back" ? [marks.yokeBack.filter(([x]) => x >= 0), marks.creamBack, marks.strapBack] : [marks.yoke, marks.cream, marks.strap];
          fill(own.brown, [[-0.001, 0.7], [-0.001, yoke[0][1]], ...yoke, [0.4, yoke.at(-1)[1]], [0.4, 0.7]]);
          ctx.save();
          trace(ctx, [[-0.001, 0.7], [-0.001, yoke[0][1]], ...yoke, [0.4, yoke.at(-1)[1]], [0.4, 0.7]]);
          ctx.clip();
          fill(own.cream, [[cream[0][0] - 0.004, cream[0][1] + 0.03], ...cream, [0.4, cream.at(-1)[1]], [0.4, cream[0][1] + 0.03]]);
          ctx.restore();
          fill(own.brown, [[0.06, strap[0][1] + 0.008], ...strap, [0.33, strap.at(-1)[1] - 0.03], [0.33, 1.6], [0.06, 1.6]]);
        }
        if (name.startsWith("front") || name === "bandL" || name === "bandR") fill(own.zip, box(-0.002, -0.1, 0.0082, 1.411));
        if (name.startsWith("collar")) fill(own.zip, box(-0.002, -0.01, 0.0082, marks.slider[1][1] + 0.002));
        ctx.restore();
      }
      if (name.startsWith("sleeve")) {
        fill(own.cream, [...marks.bandTop, ...[...marks.bandBottom].reverse()]);
        fill(own.brown, box(marks.sleeveStrapBack[0][0], -0.7, marks.sleeveStrap[0][0], 0.02));
      }
      ctx.restore();
    });
  }
}

/** Every place where elastic gathers the cloth: a line, how far the pleats run on either side, and the part inside the elastic. */
function eachGather(job, scale, ctx, draw) {
  for (const { name, edges } of job.edges) {
    const next = random(name.length * 7 + name.charCodeAt(name.length - 1));
    onPiece(ctx, job, scale, name, () => {
      let from, to, at, up, down;
      if (name.startsWith("band")) [from, to, at, up, down] = [Math.min(...edges.top.map((p) => p[0])), Math.max(...edges.top.map((p) => p[0])), -0.001, 0, 0.03];
      else if (name.startsWith("sleeve")) [from, to, at, up, down] = [-0.18, 0.18, edges.cuff[0][1] + 0.044, 0.06, 0.044];
      else if (edges.hem) [from, to, at, up, down] = [Math.min(...edges.hem.map((p) => p[0])), Math.max(...edges.hem.map((p) => p[0])), edges.hem[0][1], 0.19, 0];
      else return;
      for (let x = from + 0.003; x < to; x += 0.006 + next() * 0.006) {
        const rise = up * (0.16 + 0.84 * next() ** 2.2);
        const lean = (next() - 0.5) * 0.35;
        draw(ctx, [[x + (next() - 0.5) * 0.003, at - down], [x, at], ...(rise ? [[x + lean * rise * 0.5, at + rise * 0.5], [x + lean * rise * 1.4, at + rise]] : [])], 0.5 + 0.5 * next());
      }
    });
  }
}

/** Draws on a layer of its own and blurs it once: blurring hundreds of strokes one by one takes minutes. */
function softly(ctx, blur, draw) {
  const [layer, layerCtx] = canvasOf(ctx.canvas.width, ctx.canvas.height);
  draw(layerCtx);
  ctx.save();
  ctx.filter = `blur(${blur}px)`;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

/** A stroke that thins out towards its last point. */
const tapering = (ctx, points, colour, width) => {
  for (let i = 1; i < points.length; i++) {
    const last = points.length > 2 && i === points.length - 1;
    line(ctx, [points[i - 1], points[i]], colour, width * (last ? 0.45 : points.length > 2 && i === points.length - 2 ? 0.75 : 1));
  }
};

/** Seam lines, each with the rows of stitching beside it: which piece, the line, how far in, and on what colour. */
function eachShellRow(ctx, job, scale, row) {
  const { marks } = job;
  for (const { name, edges } of job.edges) {
    onPiece(ctx, job, scale, name, () => {
      const inward = turned(name);
      const near = (points, by, tone) => row(inset(points, by * inward), tone);
      if (name.startsWith("front") || name === "back") {
        for (const edge of ["arm", "armL", "armR"]) if (edges[edge]) [0.002, 0.0085].forEach((by) => near(edges[edge], by, "Green"));
        for (const edge of ["neck", "neckL", "neckR"]) if (edges[edge]) near(edges[edge], 0.0035, "Green");
      }
      if (name.startsWith("collar")) near(edges.top, 0.005, "Brown");
      if (name.startsWith("sleeve")) {
        const wrist = edges.cuff[0][1] + 0.044;
        row([[-0.18, wrist], [marks.sleeveStrapBack[0][0], wrist]], "Green");
        row([[marks.sleeveStrap[0][0], wrist], [0.18, wrist]], "Green");
        row([[marks.sleeveStrapBack[0][0], wrist], [marks.sleeveStrap[0][0], wrist]], "Brown");
        row(marks.bandTop.map(([x, y]) => [x, y + 0.004]), "Green");
        row(marks.bandBottom.map(([x, y]) => [x, y - 0.004]), "Green");
      }
      ctx.scale(name === "back" ? 1 : inward, 1);
      if (name.startsWith("band")) row([[-0.306, -0.003], [0.306, -0.003]], "Brown");
      if (name.startsWith("front")) {
        row(marks.yoke.map(([x, y]) => [x, y + 0.008]), "Green");
        row(marks.pocket.map(([x, y]) => [x + 0.008, y + 0.001]), "Brown");
        row([[0.0105, 0.8], [0.0105, 1.215]], "Brown");
        row([[0.0105, 1.225], [0.0105, 1.41]], "Green");
      }
      if (name === "back") row(marks.yokeBack.map(([x, y]) => [x, y + 0.008]), "Green");
    });
  }
}

const cordsOf = ({ marks }, name) =>
  name.startsWith("front") ? [marks.strap] : name === "back" ? [marks.strapBack, marks.strapBack.map(([x, y]) => [-x, y])] : name.startsWith("sleeve") ? [marks.sleeveStrap, marks.sleeveStrapBack] : [];

function shellRelief(ctx, job, scale) {
  const { marks } = job;
  softly(ctx, 0.0017 * scale, (layer) =>
    eachGather(job, scale, layer, (_, points, deep) => {
      tapering(layer, points.map(([x, y]) => [x + 0.0024, y]), `rgba(236,236,236,${0.75 * deep})`, 0.0046);
      tapering(layer, points, `rgba(16,16,16,${0.95 * deep})`, 0.0038);
    }),
  );
  // Stitches pull the thin cloth in, so each row sits in a shallow groove.
  eachShellRow(ctx, job, scale, (points) => line(ctx, points, "rgba(70,70,70,.7)", 0.0017));
  for (const { name, edges } of job.edges) {
    onPiece(ctx, job, scale, name, () => {
      for (const [edge, points] of Object.entries(edges)) if (/^(arm|cap|neck|top$)/.test(edge)) line(ctx, points, "#3a3a3a", 0.0026);
      ctx.save();
      ctx.scale(turned(name), 1);
      if (name.startsWith("front")) {
        line(ctx, marks.yoke.map(([x, y]) => [x, y - 0.0012]), "#101010", 0.0028);
        line(ctx, marks.pocket.map(([x, y]) => [x - 0.0008, y]), "#484848", 0.002);
        line(ctx, marks.cream, "#606060", 0.0018);
      }
      if (name === "back") {
        line(ctx, marks.yokeBack.map(([x, y]) => [x, y - 0.0012]), "#101010", 0.0028);
        for (const flip of [1, -1]) line(ctx, marks.creamBack.map(([x, y]) => [x * flip, y]), "#444", 0.0022);
      }
      if (edges.zip) {
        const at = edges.zip.map((p) => p[1]);
        const [low, high] = [Math.min(...at), Math.max(...at)];
        line(ctx, [[0.0082, low], [0.0082, high]], "#383838", 0.0018);
        for (let y = low; y < high; y += 0.0026) line(ctx, [[0, y], [0.0026, y]], "#d0d0d0", 0.0013);
      }
      ctx.restore();
      if (name.startsWith("sleeve")) for (const seam of [marks.bandTop, marks.bandBottom]) line(ctx, seam, "#444", 0.0022);
      for (const cord of cordsOf(job, name)) {
        ctx.save();
        if (name.startsWith("front")) ctx.scale(turned(name), 1);
        line(ctx, cord, "#404040", 0.0072);
        line(ctx, cord, "#dedede", 0.0032);
        ctx.restore();
      }
    });
  }
}

function shellThread(ctx, job, scale) {
  const { marks } = job;
  const own = SHELLS[job.slug];
  // Shadows between the gathers.
  softly(ctx, 0.0022 * scale, (layer) =>
    eachGather(job, scale, layer, (_, points, deep) => {
      tapering(layer, points, `rgba(10,8,8,${0.5 * deep})`, 0.0046);
      tapering(layer, points.map(([x, y]) => [x + 0.0028, y]), `rgba(190,180,172,${0.09 * deep})`, 0.0024);
    }),
  );
  eachShellRow(ctx, job, scale, (points, tone) => {
    line(ctx, points, "rgba(6,8,8,.22)", 0.0016);
    stitch(ctx, points, own.dark, 0.0012, [0.0028, 0.0014]);
    stitch(ctx, points.map(([x, y]) => [x, y + 0.0004]), own[`stitch${tone}`], 0.0008, [0.0026, 0.0016]);
  });
  for (const { name, edges } of job.edges) {
    onPiece(ctx, job, scale, name, () => {
      const shadow = (points, width, alpha, blur) => {
        ctx.filter = `blur(${blur * scale}px)`;
        line(ctx, points, `rgba(6,6,6,${alpha})`, width);
        ctx.filter = "none";
      };
      for (const [edge, points] of Object.entries(edges)) if (/^(arm|cap|neck)/.test(edge)) shadow(points, 0.003, 0.55, 0.0006);
      ctx.save();
      ctx.scale(turned(name), 1);
      if (name.startsWith("front")) {
        // The loose flap and the pocket edge throw a soft shadow on the panel under them.
        shadow(marks.yoke.map(([x, y]) => [x, y - 0.005]), 0.009, 0.5, 0.0035);
        shadow(marks.yoke.map(([x, y]) => [x, y - 0.001]), 0.002, 0.8, 0.0005);
        shadow(marks.pocket.map(([x, y]) => [x - 0.005, y]), 0.009, 0.42, 0.0035);
        shadow(marks.pocket.map(([x, y]) => [x - 0.0006, y]), 0.0013, 0.6, 0.0004);
        shadow(marks.cream, 0.0009, 0.35, 0.0004);
        // The small dark tacks that hold the flap at the armhole.
        line(ctx, [[0.289, marks.yoke[2][1] - 0.008], [0.3, marks.yoke[2][1] - 0.009]], "#141615", 0.0046);
      }
      if (name === "back") {
        shadow(marks.yokeBack.map(([x, y]) => [x, y - 0.005]), 0.009, 0.5, 0.0035);
        shadow(marks.yokeBack.map(([x, y]) => [x, y - 0.001]), 0.002, 0.8, 0.0005);
        for (const flip of [1, -1]) shadow(marks.creamBack.map(([x, y]) => [x * flip, y]), 0.0014, 0.4, 0.0004);
      }
      if (edges.zip) {
        const at = edges.zip.map((p) => p[1]);
        const [low, high] = [Math.min(...at), Math.max(...at)];
        shadow([[0.0086, low], [0.0086, high]], 0.0018, 0.55, 0.0004);
        line(ctx, [[0.0012, low], [0.0012, high]], "rgba(28,18,16,.85)", 0.0034);
        for (let y = low; y < high; y += 0.0026) line(ctx, [[0, y], [0.0024, y]], "rgba(150,122,112,.9)", 0.0012);
      }
      ctx.restore();
      if (name.startsWith("sleeve")) for (const seam of [marks.bandTop, marks.bandBottom]) shadow(seam, 0.0014, 0.4, 0.0004);
      for (const cord of cordsOf(job, name)) {
        ctx.save();
        if (name.startsWith("front")) ctx.scale(turned(name), 1);
        shadow(cord, 0.0078, 0.55, 0.0011);
        line(ctx, cord, own.cord, 0.0038);
        line(ctx, cord.map(([x, y]) => [x + 0.0005, y + 0.0005]), "rgba(255,250,236,.28)", 0.0011);
        ctx.restore();
      }
    });
  }
}

/** Two gunmetal sliders: one halfway up the collar, one at the hem. */
function shellPulls(ctx, job, scale, mask) {
  const { slider, bandSlider } = job.marks;
  const [plate, slot, rim] = SHELLS[job.slug].metal;
  for (const [piece, [[, low], [, high]]] of [["collarL", slider], ["collarR", slider], ["bandL", bandSlider], ["bandR", bandSlider]]) {
    onPiece(ctx, job, scale, piece, () => {
      ctx.scale(turned(piece), 1);
      ctx.fillStyle = mask ? "#000" : plate;
      ctx.fillRect(0, low - 0.001, 0.0059, high - low + 0.002);
      if (mask) return;
      line(ctx, [[0.0005, low + 0.003], [0.0005, high - 0.004]], slot, 0.0018);
      line(ctx, [[0.0055, low], [0.0055, high]], rim, 0.0009);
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
  const tee = TEES[job.slug];
  const shell = SHELLS[job.slug];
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
  (jeans ? jeans.relief : fleece ? hoodieRelief : shell ? shellRelief : tee ? teeRelief : shirtRelief)(relief, job, scale);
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
  let white;
  if (job.panels) {
    const [, panelCtx] = canvasOf(W, H);
    teePanels(panelCtx, job, scale);
    white = panelCtx.getImageData(0, 0, W, H).data;
  }
  let cloth;
  if (shell) {
    const [, panelCtx] = canvasOf(W, H);
    shellPanels(panelCtx, job, scale);
    cloth = panelCtx.getImageData(0, 0, W, H).data;
  }
  const plain = jeans || fleece || tee || shell;
  const silver = plain ? undefined : printLayer(job, scale, W, H, "silver");
  const flame = plain ? undefined : printLayer(job, scale, W, H, "flame");

  /** Heavy matte canvas, dyed as a finished garment: one even colour, a tight plain weave, and dark folds instead of pale edges. */
  const duck = (i, o, mx, my, { seam, crease, open, dip }) => {
    const weave = Math.sin((mx / 0.0027) * Math.PI * 2) * Math.sin((my / 0.0027) * Math.PI * 2);
    const yarn = noise(mx * 90, my * 720) + noise(mx * 720 + 9, my * 90) - 1;
    const grain = weave * 0.35 + yarn * 0.5 + (next() - 0.5) * 0.7;
    const dyed = 1 + (cloudy(mx * 9, my * 7) - 0.47) * 0.12 + grain * 0.14;
    const shade = mix(0.42, 1, open) * (1 - 0.5 * ease(0.04, 0.75, dip)) * mix(0.9, 1, clamp(crease / 0.0016));
    for (let k = 0; k < 3; k++) image.data[o + k] = jeans.canvas[k] * dyed * shade;
    height[i] = seam * jeans.seams + crease * 0.6 + weave * 0.0001 + yarn * 0.00022;
    rough[i] = 0.92;
  };

  /** Microfibre suede: a short, dense pile with tiny pits, brushed into soft lighter and darker areas. No weave shows. */
  const suede = (i, o, mx, my, { seam, crease, ridge, open, dip }) => {
    const pile = noise(mx * 760, my * 700) - 0.5;
    const pits = Math.max(0, noise(mx * 700 + 13, my * 700) - 0.6) * 2;
    const lean = cloudy(mx * 7 + noise(my * 14, mx * 5) * 1.4, my * 4.5 + 3) - 0.47;
    const stroke = cloudy(mx * 34 + 21, my * 22) - 0.47;
    const fuzz = pile * 0.34 - pits * 0.24 + (next() - 0.5) * 0.5;
    const brushed = 1 + lean * 0.34 + stroke * 0.12 + fuzz * 0.2 + Math.max(0, ridge) * 0.12;
    const shade = mix(0.46, 1, open) * (1 - 0.46 * ease(0.04, 0.75, dip)) * mix(0.92, 1, clamp(crease / 0.0016));
    for (let k = 0; k < 3; k++) image.data[o + k] = tee.dye[k] * brushed * shade;
    height[i] = seam * 1.25 + crease * 0.85 + pile * 0.0001 - pits * 0.00008;
    rough[i] = 0.9 - lean * 0.12;
  };

  /** Smooth cotton jersey: fine upright rows of stitches, almost no fuzz. White panels are the same cloth, one layer higher. */
  const jersey = (i, o, mx, my, { seam, crease, ridge, open, dip }) => {
    const rows = Math.sin((mx / 0.0021) * Math.PI * 2 + noise(mx * 150, my * 150) * 1.1);
    const yarn = noise(mx * 520, my * 240) - 0.5;
    const grain = rows * 0.22 + yarn * 0.6 + (next() - 0.5) * 0.45;
    const cloud = cloudy(mx * 8, my * 8) - 0.47;
    const pale = white ? white[o + 3] / 255 : 0;
    const deep = clamp(crease / 0.0016);
    const lit = mix(0.5, 1, open) * (1 - 0.45 * ease(0.04, 0.75, dip)) * mix(0.93, 1, deep);
    const soft = mix(0.72, 1, open) * (1 - 0.24 * ease(0.04, 0.75, dip)) * mix(0.965, 1, deep);
    for (let k = 0; k < 3; k++) {
      const black = tee.dye[k] * (1 + cloud * 0.2 + grain * 0.2 + Math.max(0, ridge) * 0.35) * lit;
      image.data[o + k] = pale ? mix(black, tee.white[k] * (1 + cloud * 0.02 + grain * 0.035) * soft, pale) : black;
    }
    height[i] = seam * 1.4 + crease * 0.95 + rows * 0.00005 + yarn * 0.00013;
    rough[i] = 0.93;
  };

  /** One layer of crinkles about `size` metres apart: flat little facets with bent edges, stretched one way. Zero to one. */
  const facets = (x, y, size, turn) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const [u, v] = [(x * c + y * s) / size, ((y * c - x * s) / size) * 0.45];
    const bent = noise(u * 0.6 + 11, v * 0.6) * 1.5;
    const way = (noise(u + bent, v + bent * 0.6) * 1.5 + noise(u * 0.5 + 40, v * 0.5) * 0.9) % 1;
    return 1 - Math.abs(way * 2 - 1);
  };
  /** Papery crinkles in metres: big soft ones, then smaller sharp ones on top. */
  const crumple = (x, y) => {
    const busy = 0.45 + 1.1 * cloudy(x * 7 + 3, y * 7);
    // Soft patches for the big shapes: long sharp lines at this size read as the veins of leather.
    const soft = noise(x * 62 + y * 20, y * 44 - x * 14) * 0.0013 + noise(x * 120 + 9, y * 95 + x * 30) * 0.0007;
    return (soft + facets(x + 2, y + 1, 0.0095, -0.7) * 0.00042 + facets(x + 5, y, 0.0052, 1.3) * 0.0002) * busy;
  };
  /** Thin woven polyester: a fine plain weave of smooth yarn, scrunched into small papery crinkles. Only a faint shine, so it never reads as leather. */
  const poplin = (i, o, mx, my, { seam, crease, open, dip }) => {
    const here = crumple(mx, my);
    // The side of each crinkle that faces up is lighter, as in the close-up photos.
    const facing = Math.max(-1, Math.min(1, (here - crumple(mx + 0.0006, my - 0.0016)) / 0.00032));
    const yarn = (noise(mx * 1150, my * 150) + noise(mx * 150 + 4, my * 1150) - 1) * 0.7 + (next() - 0.5) * 0.5;
    const lit = 1 + facing * 0.03 + yarn * 0.12;
    const shade = mix(0.46, 1, open) * (1 - 0.46 * ease(0.04, 0.75, dip)) ;
    for (let k = 0; k < 3; k++) image.data[o + k] = (cloth[o + 3] ? cloth[o + k] : shell.green[k]) * lit * shade;
    height[i] = seam * 1.5 + crease * 0.35 + here + yarn * 0.0001;
    rough[i] = 0.72;
  };

  /** Hard-washed rigid denim: diagonal twill, thick and thin yarns both ways, and fades that break up into speckle. */
  const stonewash = (i, o, mx, my, { seam, crease, ridge, shade, dip }) => {
    const rib = Math.sin(((mx + my * 0.62) / (jeans.twill ?? 0.0037)) * Math.PI * 2 + noise(mx * 260, my * 260) * (jeans.twill ? 1.1 : 2.2));
    const warp = noise(mx * 620, my * 34) - 0.5;
    const weft = noise(mx * 40 + 17, my * 560) - 0.5;
    const pebble = noise(mx * 330 + 5, my * 300) - 0.5;
    const speck = noise(mx * 640, my * 640 + 40) - 0.5;
    const blotch = cloudy(mx * 46 + 11, my * 30) - 0.47;
    const wash = cloudy(mx * 13, my * 8) - 0.42;
    const grain = warp * jeans.warp + weft * 0.13 + pebble * 0.34 + speck * 0.36 + rib * 0.12 + (next() - 0.5) * 0.2;

    // The stones take the dye off the high yarns first, so a fade starts as pale flecks, never as a smooth gradient.
    const fade = fades[o + 3] / 255;
    const gone = clamp(fade * (0.9 + blotch * 0.5) + grain * 2 * jeans.grit * Math.sqrt(fade * (1.15 - fade)));
    let pale = gone + wash * 0.2 + blotch * 0.14 + jeans.base + (crease / 0.0033 - 0.4) * 0.06;
    pale += Math.max(0, ridge) * (0.36 + grain * 0.5) - dip * 0.14;
    pale = clamp(pale + grain * (jeans.grit + 0.12 * fade));
    const [dark, mid, light] = jeans.tones;
    const ink = jeans.print?.(mx, my);
    for (let k = 0; k < 3; k++) {
      // A print keeps its colours and only fades towards pale cotton where it is rubbed.
      if (ink) image.data[o + k] = mix(ink[k] * (0.86 + pale * 0.7), 150, Math.max(0, pale - 0.6) * 0.8) * shade;
      else image.data[o + k] = (pale < 0.5 ? mix(dark[k], mid[k], pale * 2) : mix(mid[k], light[k], pale * 2 - 1)) * shade;
    }
    height[i] = seam * (jeans.seams ?? 1.9) + crease * 0.75 + rib * (jeans.twill ? 0.00026 : 0.00019) + (warp * 0.5 + weft * 0.35 + pebble * 0.6) * 0.0005 + (next() - 0.5) * 0.0001;
    rough[i] = Math.min(0.96, Math.max(0.9, 0.945 - 0.025 * pale - grain * 0.05));
  };

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = x + y * W;
      const o = i * 4;
      const [mx, my] = [x / scale, y / scale];
      const open = ease(0.15, 0.85, worn[o] / 255);
      const ridge = (worn[o + 1] / 255 - 0.5) * 2;
      // Folds too narrow for the openness rays still need their shadow.
      const dip = clamp((0.5 - worn[o + 2] / 255) * 2);
      const shade = mix(0.55, 1, open) * (1 - 0.42 * ease(0.04, 0.75, dip));
      // Seams pucker: the relief swells and dips along its length.
      const seam = ((seams[o] - 128) / 127) * 0.0016 * (0.6 + 0.8 * noise(mx * 150, my * 150));
      if (jeans) {
        const crease = creases(mx, my, 13, 9);
        if (jeans.canvas) duck(i, o, mx, my, { seam, crease, open, dip });
        else stonewash(i, o, mx, my, { seam, crease, ridge, shade, dip });
      } else if (shell) {
        poplin(i, o, mx, my, { seam, crease: creases(mx, my, 19, 13), ridge, open, dip });
      } else if (tee) {
        (tee.suede ? suede : jersey)(i, o, mx, my, { seam, crease: creases(mx, my, tee.suede ? 8 : 11, tee.suede ? 8 : 11), ridge, open, dip });
      } else if (fleece) {
        const crease = creases(mx, my, 10, 10);
        // The face of a heavy sweatshirt knit: tiny upright loops, washed until they pill and go patchy.
        const knit = Math.sin((mx / 0.0024) * Math.PI * 2 + noise(mx * 180, my * 180) * 1.6) * Math.sin((my / 0.003) * Math.PI * 2 + Math.sin((mx / 0.0024) * Math.PI) * 1.2);
        const loop = noise(mx * 620, my * 420) - 0.5;
        const pill = noise(mx * 300 + 9, my * 300) - 0.5;
        const grain = loop * 0.5 + pill * 0.45 + knit * 0.1 + (next() - 0.5) * 0.34;
        const cloud = cloudy(mx * 6 + 4, my * 6);
        const mottle = cloudy(mx * 38, my * 38);
        // Below zero is unfaded dye, above it the pink underneath shows. The fade breaks up on the high loops.
        const bleached = fades[o + 3] / 255;
        let sun = bleached * (1 - fleece.mottle / 2 + fleece.mottle * mottle) + grain * 0.3 * Math.sqrt(bleached * (1.15 - bleached));
        sun += (cloud - 0.6) * fleece.drift + (mottle - 0.45) * 0.17 + grain * 0.06;
        sun += Math.max(0, ridge) * (0.32 + grain * 0.3) + (crease / 0.0033 - 0.4) * 0.09 - (1 - open) * 0.25 - dip * 0.22;
        const lit = clamp(Math.abs(sun)) ** 0.9;
        if (fleece.brushed) {
          // Brushed cotton fleece: one rich colour, a very fine nap lying in soft directions, and dark folds.
          const nap = noise(mx * 520 + noise(mx * 60, my * 60) * 9, my * 300) - 0.5;
          const fluff = nap * 0.55 + loop * 0.3 + (next() - 0.5) * 0.4;
          const dyed = 1 + (cloud - 0.47) * 0.1 + (mottle - 0.47) * 0.09 + fluff * 0.24;
          const deep = mix(0.45, 1, open) * (1 - 0.5 * ease(0.04, 0.75, dip)) * mix(0.9, 1, clamp(crease / 0.0016));
          for (let k = 0; k < 3; k++) image.data[o + k] = fleece.mid[k] * dyed * deep;
          height[i] = seam * 1.3 + crease * 0.9 + nap * 0.0003 + loop * 0.00016;
          rough[i] = 0.95;
          image.data[o + 3] = 255;
          continue;
        }
        for (let k = 0; k < 3; k++) image.data[o + k] = (mix(fleece.mid[k], sun > 0 ? fleece.pale[k] : fleece.dark[k], lit) + grain * 11) * shade;
        height[i] = seam * 1.6 + crease * 1.1 + knit * 0.0001 + (loop * 0.5 + pill) * 0.00019;
        rough[i] = Math.min(0.96, Math.max(0.9, 0.94 - grain * 0.03));
      } else {
        const crease = creases(mx, my, 11, 11);
        // Fine jersey: upright rows of stitches, uneven yarn and a little fluff from washing.
        const rows = Math.sin((mx / 0.0026) * Math.PI * 2 + noise(mx * 200, my * 200) * 1.8);
        const fluff = noise(mx * 340 + 3, my * 300) - 0.5;
        const grain = (noise(mx * 700, my * 420) - 0.5) * 0.9 + fluff * 0.7 + rows * 0.12;
        const heather = next() - 0.5;
        const wash = cloudy(mx * 9, my * 9);
        const mottle = cloudy(mx * 55, my * 55);
        let cloth = 60 + (wash - 0.42) * 38 + (mottle - 0.45) * 16 + grain * 9 + heather * 10;
        cloth += Math.max(0, ridge) * (28 + grain * 20) + (crease / 0.0033 - 0.4) * 8 - dip * 9;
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
        height[i] = seam * 1.6 + crease * 1.05 + (grain * 0.00016 + rows * 0.00008) * (1 - cover * 0.5) + cover * 0.00026;
        rough[i] = mix(0.95, 0.9, cover);
      }
      image.data[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  (jeans ? jeans.thread : fleece ? hoodieThread : shell ? shellThread : tee ? teeThread : shirtThread)(ctx, job, scale);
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
  if (job.star) {
    starShadow(ctx, job, scale);
    starPatch(ctx, job, scale);
    const [, starCtx] = canvasOf(W, H);
    // Brushed, not mirror-bright, so no arm of it goes black.
    starCtx.globalAlpha = 0.72;
    starPatch(starCtx, job, scale);
    metal = starCtx.getImageData(0, 0, W, H).data;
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
    // The mark on the real label is too blurred to read, so it stays a smudge. The tees' labels stay blank.
    if (!tee) {
      ctx.filter = "blur(3px)";
      ctx.fillStyle = "rgba(70,66,80,.5)";
      ctx.fillRect(left + label.width * scale * 0.2, top + label.height * scale * 0.22, label.width * scale * 0.6, label.height * scale * 0.1);
      ctx.filter = "none";
    }
  }
  if (fleece || shell) {
    const pulls = shell ? shellPulls : zipPulls;
    pulls(ctx, job, scale);
    const [, pullCtx] = canvasOf(W, H);
    pulls(pullCtx, job, scale, true);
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
      const hollow = 1 - 0.55 * ease(0.04, 0.75, clamp((0.5 - worn[o + 2] / 255) * 2));
      surfaces.data[o] = ease(0.05, 0.85, worn[o] / 255) * hollow * 255;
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
  return { colour: await base64(canvas, jeans?.print || jeans?.canvas || fleece?.brushed || tee || shell ? 0.9 : 0.8), normal: await base64(normalCanvas, jeans?.twill || jeans?.canvas || fleece?.brushed || tee || shell ? 0.82 : 0.72), surface: await base64(smallCanvas, 0.8) };
}
