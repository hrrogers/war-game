import { Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Point } from "../../server/src/data.ts";
import type { SideView } from "../../server/src/war.ts";
import { fitMen } from "../../server/src/war.ts";
import { describe, shortName } from "./format.ts";
import { territories } from "./geometry.ts";
import { planRoute, type Goal } from "./planning.ts";

setWorkerUrl(workerUrl);

type Props = {
  view: SideView; selected: string[]; area: string | null; goal: Goal;
  toggle: (id: string) => void; chooseArea: (id: string) => void;
};
type Line = { from: string; to: string; kind: "order" | "plan" };

const colors = { paper: "#e8e2d0", american: "#5d83a8", german: "#b5654f", water: "#8fb3b5", road: "#4b463c", order: "#1f4f7d", plan: "#b8860b", ink: "#29261f" };
/** Labels for these areas go on the left, where the map has room. */
const leftSide = new Set(["periers-road", "southwest-road", "hill-30", "saint-come-du-mont"]);

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const line = (coordinates: Point[], properties = {}): GeoJSON.Feature => ({ type: "Feature", properties, geometry: { type: "LineString", coordinates } });
const polygon = (ring: Point[], properties = {}): GeoJSON.Feature => ({ type: "Feature", properties, geometry: { type: "Polygon", coordinates: [ring] } });
const between = (a: Point, b: Point, share: number): Point => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];

function styleFor({ briefing }: SideView): StyleSpecification {
  const at = new Map(briefing.areas.map((a) => [a.id, a.position]));
  const source = (features: GeoJSON.Feature[]) => ({ type: "geojson" as const, data: collection(features) });
  return {
    version: 8,
    sources: {
      ground: source([]), moves: source([]),
      marshes: source(briefing.sketch.marshes.map((m) => polygon([...m, m[0]!]))),
      rivers: source(briefing.sketch.rivers.map((r) => line(r))),
      roads: source(briefing.links.map((l) => line(l.between.map((id) => at.get(id)!), { limit: l.attackLimit }))),
    },
    layers: [
      { id: "paper", type: "background", paint: { "background-color": colors.paper } },
      { id: "ground", type: "fill", source: "ground", paint: { "fill-color": ["match", ["get", "side"], "american", colors.american, colors.german], "fill-opacity": ["case", ["get", "chosen"], 0.5, 0.26] } },
      { id: "marshes", type: "fill", source: "marshes", paint: { "fill-color": colors.water, "fill-opacity": 0.45 } },
      { id: "rivers", type: "line", source: "rivers", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": colors.water, "line-width": 6 } },
      { id: "borders", type: "line", source: "ground", paint: { "line-color": colors.paper, "line-width": 2 } },
      { id: "roads", type: "line", source: "roads", paint: { "line-color": colors.road, "line-width": ["match", ["get", "limit"], 1, 1.5, 5] } },
      { id: "moves", type: "line", source: "moves", layout: { "line-cap": "round" }, paint: { "line-color": ["match", ["get", "kind"], "plan", colors.plan, colors.order], "line-width": 5 } },
    ],
  };
}

/** The roads that current orders and the plan being made will use. */
function moveLines(view: SideView, selected: string[], area: string | null, goal: Goal): Line[] {
  const lines = new Map<string, Line>();
  const add = (start: string, steps: string[], kind: Line["kind"]) => {
    let from = start;
    for (const to of steps) {
      lines.set(`${from} ${to}`, { from, to, kind });
      from = to;
    }
  };
  for (const unit of view.units) {
    const order = (unit.pending ?? unit.order)?.order;
    if (unit.status !== "active" || !order || selected.includes(unit.id)) continue;
    add(unit.area, planRoute(view, unit, order.area, order.goal === "seize" ? "seize" : "hold")?.steps ?? [], "order");
  }
  for (const unit of view.units) {
    if (!area || unit.status !== "active" || !selected.includes(unit.id)) continue;
    add(unit.area, planRoute(view, unit, area, goal)?.steps ?? [], "plan");
  }
  return [...lines.values()];
}

/** Two short strokes that make an arrowhead on the map, pointing from one place to another. */
function arrow(from: Point, to: Point): Point[][] {
  const squash = Math.cos((from[1] * Math.PI) / 180);
  const tip = between(from, to, 0.72);
  const angle = Math.atan2(to[1] - from[1], (to[0] - from[0]) * squash);
  const wing = (turn: number): Point => [tip[0] - (0.0016 * Math.cos(angle + turn)) / squash, tip[1] - 0.0016 * Math.sin(angle + turn)];
  return [[between(from, to, 0.2), tip], [wing(0.6), tip, wing(-0.6)]];
}

export function MapView({ view, selected, area, goal, toggle, chooseArea }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [slots, setSlots] = useState<Map<string, HTMLElement>>(new Map());
  const [problem, setProblem] = useState(false);
  const { briefing } = view;

  // The ground never changes during a war, so the map is built once.
  useEffect(() => {
    const xs = briefing.areas.map((a) => a.position[0]);
    const ys = briefing.areas.map((a) => a.position[1]);
    let created: MapLibre;
    try {
      created = new MapLibre({
        container: box.current!, style: styleFor(view), attributionControl: false, dragRotate: false, pitchWithRotate: false,
        bounds: [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]],
        fitBoundsOptions: { padding: { top: 70, bottom: 60, left: 115, right: 160 } },
      });
    } catch (error) {
      console.error("The map couldn't start:", error);
      setProblem(true);
      return;
    }
    created.touchZoomRotate.disableRotation();
    created.on("error", ({ error }) => console.error("Map problem:", error));
    created.once("load", () => setMap(created));
    const elements = new Map<string, HTMLElement>();
    for (const { between: ends, hours } of briefing.links) {
      const [a, b] = ends.map((id) => briefing.areas.find((x) => x.id === id)!.position);
      const element = Object.assign(document.createElement("span"), { className: "hours", textContent: `${hours} h` });
      new Marker({ element }).setLngLat(between(a!, b!, 0.5)).addTo(created);
    }
    for (const { id, position } of briefing.areas) {
      const element = document.createElement("div");
      const left = leftSide.has(id);
      new Marker({ element, anchor: left ? "right" : "left", offset: [left ? 9 : -9, 0] }).setLngLat(position).addTo(created);
      elements.set(id, element);
    }
    setSlots(elements);
    return () => created.remove();
  }, []);

  useEffect(() => {
    if (!map) return;
    const at = new Map(briefing.areas.map((a) => [a.id, a.position]));
    const cells = territories(briefing.areas, 0.2);
    map.getSource<GeoJSONSource>("ground")!.setData(collection([...cells].map(([id, ring]) =>
      polygon(ring, { side: view.controllers[id], chosen: id === area }))));
    map.getSource<GeoJSONSource>("moves")!.setData(collection(moveLines(view, selected, area, goal).flatMap(({ from, to, kind }) =>
      arrow(at.get(from)!, at.get(to)!).map((points) => line(points, { kind })))));
  }, [map, view, selected, area, goal]);

  return (
    <>
      <div ref={box} className="canvas" />
      {problem && <p className="notice bad">This browser can't draw the map. It needs WebGL 2.</p>}
      {briefing.areas.map(({ id, name }) => {
        const slot = slots.get(id);
        if (!slot) return null;
        const report = view.reports.find((r) => r.area === id);
        const battle = view.battles.some((b) => b.area === id);
        return createPortal(
          <div className={`place ${view.controllers[id]} ${leftSide.has(id) ? "left" : ""}`}>
            <i />
            <div className="card" data-area={id}>
              <button className="name" aria-pressed={area === id} onClick={() => chooseArea(id)}>
                {name}{battle && <em> Battle</em>}
              </button>
              {report && <span className="seen">~{report.approximateMen} Germans</span>}
              <div className="chips">
                {view.units.filter((u) => u.status === "active" && u.area === id).map((u) => (
                  <button key={u.id} aria-pressed={selected.includes(u.id)} title={`${u.name}. ${fitMen(u)} fit. ${describe(view, u)}`} onClick={() => toggle(u.id)}>{shortName(u)}</button>
                ))}
              </div>
            </div>
          </div>, slot, id);
      })}
    </>
  );
}
