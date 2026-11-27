// The game's LCD speedometer, drawn 1:1 from its SwiftUI source (VoltRush/App/UI/HUD/LCDSpeedometer.swift,
// SevenSegmentView.swift, LCDReadout.swift): the same 236 × 100 design units, the same housing polygon with tangent
// rounded corners, the same screen layout, seven-segment geometry, colours and rules (RACE above 55 % of the top
// speed, the scale, the MIN marker, the odometer format). Every element with class "lcd-unit" gets one, riding a
// short loop like a run in the city: pulling away, cruising, an air, a grind, a combo. Reduced motion: one still frame.
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var W = 236, H = 100;
  var SCREEN = { x: 14, y: 15, w: 208, h: 74 };
  var LIT = "#F4F7FF", INK = "#050B1F", ORANGE = "#FFC01F", RED = "#FF4040", GREEN = "#5BE38E";
  var GHOST = "rgba(255,255,255,0.075)";
  var FACE = '"Avenir Next Condensed", "AvenirNextCondensed-HeavyItalic", "Barlow Condensed", sans-serif';
  var DIGITS = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F];
  var SCALE_SEGMENTS = 22, SPEED_CELLS = 3, ODO_CELLS = 4;
  var uid = 0;

  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function n(v) { return Math.round(v * 1000) / 1000; }

  // ---------- shapes ----------

  // Core Graphics' addArc(tangent1End:tangent2End:radius:) from the current point `c`, corner `p`, next point `q`.
  function arcTo(c, p, q, r) {
    var ax = c[0] - p[0], ay = c[1] - p[1], bx = q[0] - p[0], by = q[1] - p[1];
    var la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
    ax /= la; ay /= la; bx /= lb; by /= lb;
    var cos = Math.max(-1, Math.min(1, ax * bx + ay * by));
    var theta = Math.acos(cos);
    if (theta < 1e-4 || Math.PI - theta < 1e-4) return { d: " L" + n(p[0]) + " " + n(p[1]), end: p };
    var d = r / Math.tan(theta / 2);
    var t1 = [p[0] + ax * d, p[1] + ay * d], t2 = [p[0] + bx * d, p[1] + by * d];
    var dx1 = p[0] - c[0], dy1 = p[1] - c[1], dx2 = q[0] - p[0], dy2 = q[1] - p[1];
    var sweep = dx1 * dy2 - dy1 * dx2 > 0 ? 1 : 0;
    return { d: " L" + n(t1[0]) + " " + n(t1[1]) + " A" + n(r) + " " + n(r) + " 0 0 " + sweep + " " + n(t2[0]) + " " + n(t2[1]), end: t2 };
  }

  // Path.roundedPolygon: start half way along the closing edge, a tangent arc at every corner.
  function roundedPolygon(pts, r) {
    var last = pts[pts.length - 1];
    var cur = [(last[0] + pts[0][0]) / 2, (last[1] + pts[0][1]) / 2];
    var d = "M" + n(cur[0]) + " " + n(cur[1]);
    for (var i = 0; i < pts.length; i++) {
      var next = pts[(i + 1) % pts.length];
      if (r > 0.1) { var a = arcTo(cur, pts[i], next, r); d += a.d; cur = a.end; }
      else { d += " L" + n(pts[i][0]) + " " + n(pts[i][1]); cur = pts[i]; }
    }
    return d + " Z";
  }

  // LCDHousingShape: the elongated hexagon of the unit.
  function housing(x, y, w, h, r) {
    var pts = [[0.37, 0], [0.63, 0], [0.925, 0.09], [1, 0.42], [0.975, 0.93], [0.93, 1],
               [0.07, 1], [0.025, 0.93], [0, 0.42], [0.075, 0.09]].map(function (p) { return [x + p[0] * w, y + p[1] * h]; });
    return roundedPolygon(pts, r);
  }

  // BladeShape: the game's slanted plate with chamfered corners.
  function blade(x, y, w, h, o) {
    var cut = o.cut, radius = o.radius, slant = o.slant || 0;
    var tlCut = o.tl !== false, brCut = o.br !== false, trCut = !!o.tr, blCut = !!o.bl;
    var s = Math.min(slant, w * 0.25);
    var c = Math.max(Math.min(cut, h * 0.45, w * 0.3), 0);
    var rad = Math.max(Math.min(radius, c * 0.5 + 1.5, h * 0.2), 0);
    var tl = [x + s, y], tr = [x + w, y], br = [x + w - s, y + h], bl = [x, y + h];
    function corner(p, cutIt, a, b) {
      if (!cutIt || c <= 0) return [p];
      function toward(q) {
        var vx = q[0] - p[0], vy = q[1] - p[1], l = Math.max(Math.hypot(vx, vy), 0.001);
        return [p[0] + vx / l * c, p[1] + vy / l * c];
      }
      return [toward(a), toward(b)];
    }
    var pts = [].concat(corner(tl, tlCut, bl, tr), corner(tr, trCut, tl, br), corner(br, brCut, tr, bl), corner(bl, blCut, br, tl));
    return roundedPolygon(pts, rad);
  }

  // SevenSegmentShape: hexagonal bars with hairline gaps, `mask` bits a b c d e f g.
  function segments(x, y, w, h, mask, weight) {
    if (!mask) return "";
    var ht = w * weight / 2, gap = Math.max(0.5, ht * 0.32);
    var xl = x + ht, xr = x + w - ht, yt = y + ht, ym = y + h / 2, yb = y + h - ht;
    var d = "";
    function bar(a, b) {
      var horizontal = a[1] === b[1];
      var dir = horizontal ? (b[0] > a[0] ? 1 : -1) : (b[1] > a[1] ? 1 : -1);
      var s = horizontal ? [a[0] + gap * dir, a[1]] : [a[0], a[1] + gap * dir];
      var e = horizontal ? [b[0] - gap * dir, b[1]] : [b[0], b[1] - gap * dir];
      var p = horizontal
        ? [s, [s[0] + ht * dir, s[1] - ht], [e[0] - ht * dir, e[1] - ht], e, [e[0] - ht * dir, e[1] + ht], [s[0] + ht * dir, s[1] + ht]]
        : [s, [s[0] + ht, s[1] + ht * dir], [e[0] + ht, e[1] - ht * dir], e, [e[0] - ht, e[1] - ht * dir], [s[0] - ht, s[1] + ht * dir]];
      d += "M" + p.map(function (q) { return n(q[0]) + " " + n(q[1]); }).join(" L") + " Z";
    }
    if (mask & 0x01) bar([xl, yt], [xr, yt]);
    if (mask & 0x02) bar([xr, yt], [xr, ym]);
    if (mask & 0x04) bar([xr, ym], [xr, yb]);
    if (mask & 0x08) bar([xl, yb], [xr, yb]);
    if (mask & 0x10) bar([xl, ym], [xl, yb]);
    if (mask & 0x20) bar([xl, yt], [xl, ym]);
    if (mask & 0x40) bar([xl, ym], [xr, ym]);
    return d;
  }

  // SevenSegment.cells: right-aligned glyphs, "." lights the dot of the digit before it.
  function cells(text, count) {
    var g = [];
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === "." || ch === ",") { if (!g.length) g.push({ mask: 0, dot: false }); g[g.length - 1].dot = true; }
      else if (ch >= "0" && ch <= "9") g.push({ mask: DIGITS[+ch], dot: false });
      else g.push({ mask: ch === "-" ? 0x40 : 0, dot: false });
    }
    if (g.length > count) g = g.slice(g.length - count);
    while (g.length < count) g.unshift({ mask: 0, dot: false });
    return g;
  }

  function odometer(meters) {
    var km = meters / 1000;
    if (km < 9.995) return km.toFixed(2);
    if (km < 99.95) return km.toFixed(1);
    return String(Math.min(Math.floor(km), 9999));
  }

  function gradient(defs, id, x1, y1, x2, y2, stops) {
    var g = el("linearGradient", { id: id, x1: x1, y1: y1, x2: x2, y2: y2 }, defs);
    stops.forEach(function (s) { el("stop", { offset: s[0], "stop-color": s[1], "stop-opacity": s[2] === undefined ? 1 : s[2] }, g); });
    return "url(#" + id + ")";
  }

  function text(parent, x, y, size, str, fill, anchor) {
    var t = el("text", { x: n(x), y: n(y), "font-size": size, fill: fill, "text-anchor": anchor || "start",
                         "dominant-baseline": "central", "font-family": FACE, "font-weight": 800, "font-style": "italic" }, parent);
    t.textContent = str;
    return t;
  }

  // ---------- one unit ----------

  function build(host) {
    var id = "lcd" + (++uid);
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Speedometer" });
    var defs = el("defs", {}, svg);
    var body = gradient(defs, id + "b", 0, 0, 0, 1, [[0, "#34477D"], [0.5, "#1A2753"], [1, "#0D1632"]]);
    var rim = gradient(defs, id + "r", 0, 0, 1, 1, [[0, "#3FD8FF", 0.3825], [0.45, "#3FD8FF", 0.1339], [1, "#3FD8FF", 0.08]]);
    var recessEdge = gradient(defs, id + "e", 0, 0, 0, 1, [[0, "#000", 0.6], [1, "#fff", 0.2]]);
    var screenFill = gradient(defs, id + "s", 0, 0, 0, 1, [[0, "#121419"], [1, "#050607"]]);
    var sheen = gradient(defs, id + "g", 0, 0, 1, 1, [[0, "#fff", 0.13], [0.42, "#fff", 0.04], [0.43, "#fff", 0]]);
    var clip = el("clipPath", { id: id + "c" }, defs);
    el("rect", { x: 0, y: 0, width: SCREEN.w, height: SCREEN.h, rx: 10 }, clip);
    var glow = el("filter", { id: id + "f", x: "-20%", y: "-20%", width: "140%", height: "140%" }, defs);
    el("feDropShadow", { dx: 0, dy: 0, stdDeviation: 1.25, "flood-color": LIT, "flood-opacity": 0.35 }, glow);

    // housing: ink lip, ink shell, night-graphite body, cyan rim light, the volt tick, grip caps, the screen recess
    el("path", { d: housing(0, 3, W, H, 7), fill: INK, "fill-opacity": 0.85 }, svg);
    el("path", { d: housing(0, 0, W, H, 7), fill: INK }, svg);
    el("path", { d: housing(1.6, 1.6, W - 3.2, H - 3.2, 6), fill: body }, svg);
    el("path", { d: housing(3.2, 3.2, W - 6.4, H - 6.4, 5), fill: "none", stroke: rim, "stroke-width": 1.3 }, svg);
    el("path", { d: blade(W / 2 - 15, 4.5, 30, 3.5, { cut: 2, radius: 0.8, slant: 3 }), fill: "#FFD21F" }, svg);
    var capY = 3 + (H - H * 0.44) / 2;
    [5.5, W - 5.5 - 5].forEach(function (x) {
      el("path", { d: blade(x, capY, 5, H * 0.44, { cut: 0, radius: 1, slant: 2, tl: false, br: false }), fill: "#000", "fill-opacity": 0.22 }, svg);
    });
    el("rect", { x: SCREEN.x - 3, y: SCREEN.y - 3, width: SCREEN.w + 6, height: SCREEN.h + 6, rx: 12, fill: "#0B0C0F" }, svg);
    el("rect", { x: SCREEN.x - 2.4, y: SCREEN.y - 2.4, width: SCREEN.w + 4.8, height: SCREEN.h + 4.8, rx: 11.4,
                 fill: "none", stroke: recessEdge, "stroke-width": 1.2 }, svg);

    // the screen (its own 208 × 74 coordinates)
    var scr = el("g", { transform: "translate(" + SCREEN.x + " " + SCREEN.y + ")", "clip-path": "url(#" + id + "c)" }, svg);
    el("rect", { x: 0, y: 0, width: SCREEN.w, height: SCREEN.h, fill: screenFill }, scr);
    el("path", { d: "M5 5 L15 5 L5 15 Z M" + (SCREEN.w - 5) + " 5 L" + (SCREEN.w - 15) + " 5 L" + (SCREEN.w - 5) + " 15 Z", fill: ORANGE }, scr);

    // status lights: the headlight (green when on) and the warning triangle
    var lamp = el("g", { transform: "translate(18 5)" }, scr);
    var lampShape = el("path", { d: "M7.4 0.6 C10.8 0.6 12.4 2.6 12.4 5 C12.4 7.4 10.8 9.4 7.4 9.4 C6.5 9.4 6.1 8.9 6.1 8 L6.1 2 C6.1 1.1 6.5 0.6 7.4 0.6 Z" +
                                   "M0.4 1.6 H4.8 V3 H0.4 Z M0.4 4.3 H4.8 V5.7 H0.4 Z M0.4 7 H4.8 V8.4 H0.4 Z" }, lamp);
    var warn = el("path", { d: "M42.9 5 C43.4 4.1 44.6 4.1 45.1 5 L49.4 12.8 C49.9 13.7 49.3 14.7 48.3 14.7 L39.7 14.7 C38.7 14.7 38.1 13.7 38.6 12.8 Z" +
                               "M43.3 7.5 L44.7 7.5 L44.5 11 L43.5 11 Z M43.3 11.9 H44.7 V13.3 H43.3 Z", "fill-rule": "evenodd" }, scr);

    // speed scale: 22 bars rising to the right, the part under the minimum in red, a marker at the minimum
    var scale = el("g", { transform: "translate(50 6)" }, scr);
    var gapS = 1.4, seg = (138 - gapS * (SCALE_SEGMENTS - 1)) / SCALE_SEGMENTS, bars = [];
    for (var i = 0; i < SCALE_SEGMENTS; i++) {
      var hh = 2.5 + 4.5 * (i + 1) / SCALE_SEGMENTS;
      bars.push(el("rect", { x: n(i * (seg + gapS)), y: n(8 - hh), width: n(seg), height: n(hh) }, scale));
    }
    var marker = el("rect", { y: -2, width: 2, height: 12, fill: RED }, scale);

    // mode pill, odometer, speed digits, units, status pills
    var pillShape = el("path", { d: blade(6, 21, 54, 13, { cut: 3, radius: 1, slant: 4 }) }, scr);
    var modeText = text(scr, 6 + 27, 21 + 6.6, 10.5, "ECO", "#15100A", "middle");

    function digitRow(parent, x, y, count, w, h, spacing, weight, dots) {
      var row = { ghosts: [], lit: [], dots: [] };
      for (var k = 0; k < count; k++) {
        var cx = x + k * (w + spacing);
        el("path", { d: segments(cx, y, w, h, 0x7F, weight), fill: GHOST }, parent);
        row.lit.push({ node: el("path", { d: "", fill: LIT }, parent), x: cx, y: y, w: w, h: h, weight: weight });
        if (dots) {
          var s = Math.max(1.5, Math.min(spacing * 0.8, w * weight));
          row.dots.push(el("rect", { x: n(cx + w + spacing / 2 - s / 2), y: n(y + h - s), width: n(s), height: n(s), fill: GHOST }, parent));
        }
      }
      return row;
    }
    var odo = digitRow(scr, 6, 43, ODO_CELLS, 7, 12, 3.2, 0.24, true);
    text(scr, 6 + 4 * 7 + 3 * 3.2 + 4, 43 + 6 + 1, 8.5, "km", LIT).setAttribute("fill-opacity", 0.85);
    var speedLayer = el("g", { filter: "url(#" + id + "f)" }, scr);
    var speed = digitRow(speedLayer, 67, 19, SPEED_CELLS, 25, 40, 5.5, 0.215, false);
    text(scr, 160, 19 + 6.5, 12, "km/h", LIT);
    var minLabel = text(scr, 160, 36, 9, "MIN", ORANGE);
    var minRow = digitRow(scr, 160, 44, 2, 9, 15, 2.5, 0.24, false);

    var pills = [["AIR", 27], ["GRIND", 35], ["COMBO", 36]].map(function (p, k) {
      var x = 98 + (k === 0 ? 0 : k === 1 ? 30 : 68);
      var g = el("g", {}, scr);
      var shape = el("path", { d: blade(x, 61.5, p[1], 11, { cut: 0, radius: 1, slant: 3, tl: false, br: false }), "stroke-width": 1 }, g);
      var t = text(g, x + p[1] / 2, 61.5 + 5.7, 8.5, p[0], LIT, "middle");
      return { shape: shape, text: t };
    });

    el("rect", { x: 0, y: 0, width: SCREEN.w, height: SCREEN.h, rx: 10, fill: sheen, "pointer-events": "none" }, scr);
    host.appendChild(svg);

    function setRow(row, str, litColor) {
      var g = cells(str, row.lit.length);
      row.lit.forEach(function (c, k) {
        c.node.setAttribute("d", segments(c.x, c.y, c.w, c.h, g[k].mask, c.weight));
        c.node.setAttribute("fill", litColor || LIT);
      });
      row.dots.forEach(function (d, k) { d.setAttribute("fill", g[k].dot ? LIT : GHOST); });
    }

    // LCDReadout + LCDScreen for one state
    return function render(st) {
      var top = st.top, min = st.min, v = Math.max(0, Math.round(st.speed));
      var fast = v >= top * 0.55;
      var race = min !== null ? (fast && v > min + 1) : (fast && v >= 8);
      var under = min !== null && v <= min;
      var scaleMax = Math.max(top * 1.15, (min || 0) * 1.1, 20);
      var lit = Math.min(SCALE_SEGMENTS, Math.round(v / scaleMax * SCALE_SEGMENTS));
      var minSegs = min === null ? 0 : Math.min(SCALE_SEGMENTS, Math.round(min / scaleMax * SCALE_SEGMENTS));
      bars.forEach(function (b, k) {
        var on = k < lit, below = k < minSegs;
        b.setAttribute("fill", on ? (below ? RED : LIT) : (below ? RED : "#fff"));
        b.setAttribute("fill-opacity", on ? (below ? 0.9 : 1) : (below ? 0.22 : 0.075));
      });
      marker.setAttribute("x", n(minSegs * (seg + gapS) - gapS / 2 - 1));
      marker.setAttribute("fill-opacity", under && !st.blink ? 0.4 : 1);
      marker.style.display = min === null ? "none" : "";
      pillShape.setAttribute("fill", ORANGE);
      pillShape.setAttribute("fill-opacity", race ? 1 : 0.75);
      modeText.textContent = race ? "RACE" : "ECO";
      lampShape.setAttribute("fill", st.lights ? GREEN : "#fff");
      lampShape.setAttribute("fill-opacity", st.lights ? 1 : 0.15);
      warn.setAttribute("fill", under ? RED : "#fff");
      warn.setAttribute("fill-opacity", under ? (st.blink ? 1 : 0.45) : 0.15);
      setRow(speed, String(Math.min(v, 999)));
      setRow(odo, odometer(st.meters));
      var minTint = under ? RED : ORANGE;
      minLabel.setAttribute("fill", minTint);
      minLabel.setAttribute("fill-opacity", under && !st.blink ? 0.55 : 1);
      minLabel.style.display = minRow.lit[0].node.style.display = min === null ? "none" : "";
      setRow(minRow, min === null ? "" : String(min), under ? minTint : LIT);
      [st.air, st.grind, st.combo].forEach(function (on, k) {
        var p = pills[k];
        p.shape.setAttribute("fill", on ? LIT : "none");
        p.shape.setAttribute("stroke", LIT);
        p.shape.setAttribute("stroke-opacity", on ? 1 : 0.32);
        p.text.setAttribute("fill", on ? "#0B0C0F" : LIT);
        p.text.setAttribute("fill-opacity", on ? 1 : 0.32);
      });
    };
  }

  // ---------- a short city run on loop ----------

  // [time s, speed km/h, air, grind, combo]
  var RUN = [[0, 0], [0.6, 4], [1.6, 22], [2.6, 38], [3.6, 47], [5.2, 52], [6.4, 49], [7.2, 55, 1], [8.3, 51, 1, 0, 1],
             [9.0, 50, 0, 0, 1], [10.2, 46, 0, 1, 1], [11.6, 44, 0, 1, 1], [12.4, 48, 0, 0, 1], [14.2, 58, 0, 0, 1],
             [15.4, 61], [17.0, 54], [18.2, 41], [19.0, 33], [19.8, 31], [21.0, 38], [22.2, 47], [24.0, 50]];
  var LOOP = RUN[RUN.length - 1][0];

  function sample(t) {
    var a = RUN[0], b = RUN[RUN.length - 1];
    for (var i = 0; i < RUN.length - 1; i++) if (t >= RUN[i][0] && t < RUN[i + 1][0]) { a = RUN[i]; b = RUN[i + 1]; break; }
    var u = (t - a[0]) / Math.max(b[0] - a[0], 0.001);
    var e = u * u * (3 - 2 * u);
    var wobble = a[1] > 20 ? Math.sin(t * 7.3) * 0.7 + Math.sin(t * 2.1) * 0.9 : 0;
    return { speed: a[1] + (b[1] - a[1]) * e + wobble, air: !!a[2], grind: !!a[3], combo: !!a[4] };
  }

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var units = [];
  Array.prototype.forEach.call(document.querySelectorAll(".lcd-unit"), function (host) {
    var render = build(host);
    // data-state='{"speed":33,…}' freezes a unit on one reading (comparison sheets, stills)
    var fixed = host.getAttribute("data-state");
    if (fixed) {
      var st = JSON.parse(fixed);
      render({ top: st.top || 82, min: st.min === undefined ? 32 : st.min, lights: st.lights !== false, speed: st.speed || 0,
               meters: st.meters || 0, air: !!st.air, grind: !!st.grind, combo: !!st.combo, blink: st.blink !== false });
    } else {
      units.push({ render: render, meters: 2370 });
    }
  });
  if (!units.length) return;
  var base = { top: 82, min: 32, lights: true };

  function frame(t, dt) {
    var s = sample(t % LOOP);
    units.forEach(function (u) {
      u.meters += s.speed / 3.6 * dt;
      u.render({ top: base.top, min: base.min, lights: base.lights, speed: s.speed, meters: u.meters,
                 air: s.air, grind: s.grind, combo: s.combo, blink: Math.floor(t * 4) % 2 === 0 });
    });
  }

  if (reduce) { frame(5.2, 0); return; }
  frame(0, 0);
  var start = null, last = null, visible = true;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; }).observe(document.querySelector(".lcd-unit"));
  }
  function tick(ts) {
    if (start === null) { start = ts; last = ts; }
    // ~20 updates a second, like the game's HUD
    if (ts - last >= 48) {
      if (visible) frame((ts - start) / 1000, Math.min((ts - last) / 1000, 0.1));
      last = ts;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
