// The course map: a real pan-and-zoom map (MapLibre) drawn from open map data hosted
// in this folder, so it needs no map account or key. course.json holds the map layers
// and the course line. Loaded only when the visitor scrolls near it.
import * as maplibregl from "./maplibre-gl.mjs";

const YARD = 4.167, LAP_MS = 22000, HOLD_MS = 3500;
const GOLD = "#F2C14E", INK = "#F4EFE6", BG = "#0B0D14";
const box = document.getElementById("course-map");
const milesEl = document.getElementById("course-miles");
const playBtn = document.getElementById("course-play");
const steps = [...document.querySelectorAll("#course-steps li")];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

export async function start() {
  const data = await fetch(new URL("./course.json", import.meta.url)).then(r => {
    if (!r.ok) throw new Error("course data " + r.status);
    return r.json();
  });
  await Promise.all(["600 16px Inter", "700 16px Inter"].map(f => document.fonts.load(f).catch(() => 0)));

  // distances along the course, so the dot moves at an even pace
  const route = data.route, kx = Math.cos(41.545 * Math.PI / 180), cum = [0];
  for (let i = 1; i < route.length; i++) {
    cum.push(cum[i - 1] + Math.hypot((route[i][0] - route[i - 1][0]) * kx, route[i][1] - route[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  const at = p => {
    const d = Math.min(1, Math.max(0, p)) * total;
    let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
    const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), a = route[i - 1], b = route[i];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  const loopFrom = cum[data.j] / total, loopTo = cum[route.length - 1 - data.j] / total;
  const line = c => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: c } });
  const bounds = route.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(route[0], route[0]));
  const pad = () => box.clientWidth < 600 ? { top: 92, bottom: 48, left: 26, right: 26 } : { top: 44, bottom: 44, left: 60, right: 60 };

  const by = (key, pairs, other) => ["match", ["get", key], ...pairs, other];
  const wide = (a, b, c) => ["interpolate", ["exponential", 1.5], ["zoom"], 12, a, 15, b, 18, c];
  const road = (id, cls, color, w, extra = {}) => ({ id, type: "line", source: "road", filter: ["in", ["get", "c"], ["literal", cls]],
    layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": w, ...extra.paint }, ...(extra.minzoom ? { minzoom: extra.minzoom } : {}) });
  const label = (id, source, filter, layout, color, minzoom = 0) => ({ id, type: "symbol", source, filter, minzoom,
    layout: { "text-font": ["Inter"], "text-size": 12, ...layout }, paint: { "text-color": color, "text-halo-color": BG, "text-halo-width": 1.4 } });

  const map = new maplibregl.Map({
    container: box, bounds, fitBoundsOptions: { padding: pad() },
    minZoom: 11.5, maxZoom: 18, maxBounds: [[-93.79, 41.512], [-93.685, 41.582]],
    cooperativeGestures: true, dragRotate: false, pitchWithRotate: false, touchPitch: false,
    attributionControl: { compact: true, customAttribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>, <a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps Foundation</a>' },
    style: {
      version: 8,
      sources: {
        ...Object.fromEntries(["water", "green", "building", "parking", "road", "names"].map(k => [k, { type: "geojson", data: data[k] }])),
        course: { type: "geojson", data: line(route), lineMetrics: true },
        loop: { type: "geojson", data: line(route.slice(data.j, route.length - data.j)) }
      },
      layers: [
        { id: "bg", type: "background", paint: { "background-color": "#171B24" } },
        { id: "green", type: "fill", source: "green", paint: { "fill-color": by("k", ["wood", "#1B2B27", "park", "#1A2626", "pitch", "#213430", "beach", "#3A3629"], "#1A2626") } },
        { id: "parking", type: "fill", source: "parking", minzoom: 13.5, paint: { "fill-color": "#262C38" } },
        { id: "water", type: "fill", source: "water", filter: ["==", ["get", "k"], "w"], paint: { "fill-color": "#2F4A66" } },
        { id: "stream", type: "line", source: "water", filter: ["==", ["get", "k"], "s"], paint: { "line-color": "#2F4A66", "line-width": wide(0.6, 1.6, 5) } },
        { id: "building", type: "fill", source: "building", minzoom: 13.5, paint: { "fill-color": "#2B3240", "fill-outline-color": "#394254" } },
        road("walk", ["walk"], "#4A5262", wide(0.4, 1, 3), { minzoom: 14.5 }),
        road("lane", ["lane"], "#333B4A", wide(0.4, 2, 9), { minzoom: 13.5 }),
        road("st", ["st"], "#3A4252", wide(0.6, 4, 18)),
        road("rail", ["rail"], "#465062", wide(0.8, 1.4, 3), { paint: { "line-dasharray": [4, 3] } }),
        road("trail", ["trail"], "#7E8796", wide(0.7, 1.5, 4), { paint: { "line-dasharray": [2, 1.6] } }),
        road("mid", ["mid"], "#465064", wide(1.2, 6, 22)),
        road("main", ["main"], "#525D73", wide(2, 8, 28)),
        road("hwy", ["hwy"], "#65718A", wide(2.4, 8, 28)),
        { id: "course-case", type: "line", source: "course", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": BG, "line-width": wide(7, 11, 18) } },
        { id: "course-base", type: "line", source: "course", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#8C7A4B", "line-width": wide(2.5, 5, 9) } },
        { id: "course-run", type: "line", source: "course", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": GOLD, "line-width": wide(3.5, 6.5, 11), "line-gradient": GOLD_ALL } },
        { id: "arrows", type: "symbol", source: "loop", layout: { "symbol-placement": "line", "symbol-spacing": 130, "icon-image": "arrow", "icon-size": 0.5, "icon-allow-overlap": true, "icon-ignore-placement": true } },
        label("road-name", "road", ["in", ["get", "c"], ["literal", ["main", "mid", "hwy"]]], { "symbol-placement": "line", "text-field": ["get", "n"], "text-size": 11 }, "#A9AFBA"),
        label("street-name", "road", ["in", ["get", "c"], ["literal", ["st", "lane"]]], { "symbol-placement": "line", "text-field": ["get", "n"], "text-size": 11 }, "#A9AFBA", 14),
        label("water-name", "names", ["==", ["get", "k"], "water"], { "text-field": ["get", "n"], "text-size": 13 }, "#B9D0E6"),
        label("river-name", "water", ["all", ["==", ["get", "k"], "s"], ["==", ["get", "n"], "Raccoon River"]], { "symbol-placement": "line", "text-field": ["get", "n"], "text-size": 12, "symbol-spacing": 400 }, "#B9D0E6"),
        label("park-name", "names", ["==", ["get", "k"], "green"], { "text-field": ["get", "n"], "text-max-width": 8 }, "#9FBFAE", 13)
      ]
    }
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new maplibregl.FullscreenControl(), "top-right");
  map.addImage("arrow", arrow(), { pixelRatio: 1 });

  const place = (html, lngLat, opt = {}) => {
    const el = document.createElement("div");
    el.className = "cm-label"; el.innerHTML = html;
    return new maplibregl.Marker({ element: el, anchor: "left", offset: [14, 0], ...opt }).setLngLat(lngLat).addTo(map);
  };
  place("<b>Start + Finish</b><span>Park in the lot<br>outside of the gates</span>", route[0]).getElement().classList.add("start");
  place("Bridge", BRIDGE);
  const pin = document.createElement("div"); pin.className = "cm-pin";
  new maplibregl.Marker({ element: pin }).setLngLat(route[0]).addTo(map);

  // the leader draws the line; a small pack follows
  const pack = [0.034, 0.021, 0.011, 0].map((back, i) => {
    const el = document.createElement("div"); el.className = i === 3 ? "cm-run lead" : "cm-run";
    return { back, m: new maplibregl.Marker({ element: el, subpixelPositioning: true }).setLngLat(route[0]).addTo(map) };
  });

  await new Promise((ok, no) => {
    map.once("load", ok);
    setTimeout(() => no(new Error("map timed out")), 20000);
  });

  let ms = 0, last = 0, raf = 0, playing = false, seen = false;
  function draw() {
    const p = Math.min(1, ms / LAP_MS);
    map.setPaintProperty("course-run", "line-gradient",
      p >= 1 ? GOLD_ALL : ["step", ["line-progress"], GOLD, Math.max(p, 1e-6), "rgba(242,193,78,0)"], { validate: false });
    for (const r of pack) r.m.setLngLat(at(ms / LAP_MS - r.back));
    milesEl.textContent = (p * YARD).toFixed(3);
    const s = p < loopFrom ? 0 : p < loopTo ? 1 : 2;
    steps.forEach((el, i) => el.classList.toggle("on", i === s));
  }
  function frame(now) {
    ms += Math.min(100, now - last); last = now;
    if (ms > LAP_MS + HOLD_MS) ms = 0;
    draw();
    raf = requestAnimationFrame(frame);
  }
  function sync() {
    cancelAnimationFrame(raf);
    if (playing && seen) { last = performance.now(); raf = requestAnimationFrame(frame); }
    playBtn.textContent = playing ? "Pause" : "Run the Yard";
  }
  playBtn.addEventListener("click", () => {
    playing = !playing;
    if (playing && ms >= LAP_MS) ms = 0;
    sync();
  });
  // Reduced motion: show the finished yard and let the visitor choose to play it.
  playing = !reduce;
  if (reduce) ms = LAP_MS;
  draw();
  document.getElementById("course-hud").hidden = false;
  new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; sync(); }, { threshold: 0.15 }).observe(box);

  setTimeout(() => box.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"), 8000);

  let moved = false, w = box.clientWidth;
  map.on("movestart", e => { if (e.originalEvent) moved = true; });
  map.on("resize", () => {
    if (box.clientWidth === w) return;
    w = box.clientWidth;
    if (!moved) map.fitBounds(bounds, { padding: pad(), duration: 0 });
  });
  return map;
}

const GOLD_ALL = ["step", ["line-progress"], GOLD, 1, GOLD];
const BRIDGE = [-93.7362, 41.5423];

function arrow() {
  const c = document.createElement("canvas"); c.width = c.height = 48;
  const g = c.getContext("2d");
  g.beginPath(); g.moveTo(10, 8); g.lineTo(42, 24); g.lineTo(10, 40); g.lineTo(18, 24); g.closePath();
  g.lineWidth = 7; g.lineJoin = "round"; g.strokeStyle = BG; g.stroke(); g.fillStyle = INK; g.fill();
  return g.getImageData(0, 0, 48, 48);
}
