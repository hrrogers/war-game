import { Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Point } from "../../server/src/data.ts";
import { hexCorners } from "../../server/src/hexmap.ts";
import type { SideView, WarUnit } from "../../server/src/war.ts";
import { fitMen } from "../../server/src/war.ts";
import { describe, placeIn, shortName } from "./format.ts";
import { extendPath, orderWay, planRoute, type DrawnPath, type Goal } from "./planning.ts";

setWorkerUrl(workerUrl);

type Props = {
  view: SideView; selected: string[]; area: string | null; drawn: DrawnPath | null; goal: Goal;
  select: (ids: string[]) => void; chooseArea: (id: string) => void; draw: (path: DrawnPath) => void;
};
type Line = { from: string; to: string; kind: "order" | "plan" | "blocked"; last: boolean };

const colors = { paper: "#e8e2d0", american: "#2f6ba3", german: "#b5432a", road: "#6b5f4a", order: "#1f4f7d", plan: "#d08a00", ink: "#29261f" };
/** One color for each letter in the map file. */
const ground: Record<string, string> = {
  ".": "#e6e3c3", h: "#c3cf9f", "^": "#cdb68c", v: "#d3bfae", t: "#bfa597", "=": "#d9cda4", x: "#a9a48f", "~": "#93bcc4",
};

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const line = (coordinates: Point[], properties = {}): GeoJSON.Feature => ({ type: "Feature", properties, geometry: { type: "LineString", coordinates } });
const polygon = (ring: Point[], properties = {}): GeoJSON.Feature => ({ type: "Feature", properties, geometry: { type: "Polygon", coordinates: [ring] } });

function styleFor({ briefing }: SideView): StyleSpecification {
  const at = new Map(briefing.areas.map((a) => [a.id, a.position]));
  const source = (features: GeoJSON.Feature[]) => ({ type: "geojson" as const, data: collection(features) });
  const cells = briefing.areas.map((a) => polygon(hexCorners(briefing.hexagons!, a.hex!), { color: ground[a.terrain!] ?? colors.paper }));
  return {
    version: 8,
    sources: {
      ground: source(cells), sides: source([]), chosen: source([]), moves: source([]),
      roads: source(briefing.links.filter((l) => l.road).map((l) => line(l.between.map((id) => at.get(id)!)))),
    },
    layers: [
      { id: "paper", type: "background", paint: { "background-color": colors.paper } },
      { id: "ground", type: "fill", source: "ground", paint: { "fill-color": ["get", "color"] } },
      { id: "sides", type: "fill", source: "sides", paint: { "fill-color": ["match", ["get", "side"], "american", colors.american, colors.german], "fill-opacity": 0.17 } },
      { id: "borders", type: "line", source: "ground", paint: { "line-color": colors.ink, "line-width": 0.5, "line-opacity": 0.25 } },
      { id: "roads", type: "line", source: "roads", layout: { "line-cap": "round" }, paint: { "line-color": colors.road, "line-width": 3 } },
      { id: "chosen", type: "line", source: "chosen", paint: { "line-color": colors.ink, "line-width": 3 } },
      { id: "blocked", type: "line", source: "moves", filter: ["==", ["get", "kind"], "blocked"], paint: { "line-color": colors.german, "line-width": 4, "line-dasharray": [1.5, 1] } },
      { id: "moves", type: "line", source: "moves", filter: ["!=", ["get", "kind"], "blocked"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["match", ["get", "kind"], "plan", colors.plan, colors.order], "line-width": ["match", ["get", "kind"], "plan", 6, 4] } },
    ],
  };
}

/** The way current orders and the plan being made will go. */
function moveLines(view: SideView, selected: string[], area: string | null, drawn: DrawnPath | null, goal: Goal): Line[] {
  const lines = new Map<string, Line>();
  const add = (start: string, steps: string[], kind: Line["kind"]) => {
    let from = start;
    steps.forEach((to, i) => {
      lines.set(`${from} ${to}`, { from, to, kind, last: i === steps.length - 1 });
      from = to;
    });
  };
  for (const unit of view.units) {
    const way = unit.status === "active" && !selected.includes(unit.id) ? orderWay(view, unit) : null;
    if (!way) continue;
    const { places, blockedAt } = way;
    // From the step into the blocked place onward, the battalion can't follow its path.
    const stop = blockedAt === null ? places.length : Math.max(1, places.indexOf(blockedAt));
    add(places[0]!, places.slice(1, stop), "order");
    add(places[stop - 1]!, places.slice(stop), "blocked");
  }
  // While drawing, the path shows even if the order it's for can't use it yet.
  if (drawn) add(drawn[0]!, drawn.slice(1), "plan");
  for (const unit of view.units) {
    if (!area || unit.status !== "active" || !selected.includes(unit.id)) continue;
    add(unit.area, planRoute(view, unit, area, goal, drawn)?.steps ?? [], "plan");
  }
  return [...lines.values()];
}

/** A line for one step, with an arrowhead where the path ends. */
function stroke(from: Point, to: Point, last: boolean): Point[][] {
  if (!last) return [[from, to]];
  const squash = Math.cos((from[1] * Math.PI) / 180);
  const angle = Math.atan2(to[1] - from[1], (to[0] - from[0]) * squash);
  const wing = (turn: number): Point => [to[0] - (0.0019 * Math.cos(angle + turn)) / squash, to[1] - 0.0019 * Math.sin(angle + turn)];
  return [[from, to], [wing(0.6), to, wing(-0.6)]];
}

export function MapView({ view, selected, area, drawn, goal, select, chooseArea, draw }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [slots, setSlots] = useState<Map<string, HTMLElement>>(new Map());
  const [problem, setProblem] = useState(false);
  const [blocked, setBlocked] = useState(false);
  /** The path while the pointer is down. `moved` is true once it has left the first hexagon. */
  const drawing = useRef<{ path: DrawnPath; pointer: number; moved: boolean } | null>(null);
  /** Where the pointer went down, to tell a click from a drag of the map. */
  const press = useRef<{ x: number; y: number } | null>(null);
  const { briefing } = view;
  const active = view.units.filter((u) => u.status === "active");

  // The ground never changes during a war, so the map is built once.
  useEffect(() => {
    const corners = briefing.areas.flatMap((a) => hexCorners(briefing.hexagons!, a.hex!));
    const [xs, ys] = [corners.map((c) => c[0]), corners.map((c) => c[1])];
    let created: MapLibre;
    try {
      created = new MapLibre({
        container: box.current!, style: styleFor(view), attributionControl: false, dragRotate: false, pitchWithRotate: false,
        doubleClickZoom: false,
        bounds: [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]],
        fitBoundsOptions: { padding: 12 },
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
    for (const { id, position } of briefing.areas) {
      const element = document.createElement("div");
      new Marker({ element }).setLngLat(position).addTo(created);
      elements.set(id, element);
    }
    setSlots(elements);
    return () => created.remove();
  }, []);

  useEffect(() => {
    if (!map) return;
    const at = new Map(briefing.areas.map((a) => [a.id, a]));
    const cell = (id: string) => hexCorners(briefing.hexagons!, at.get(id)!.hex!);
    map.getSource<GeoJSONSource>("sides")!.setData(collection(briefing.areas
      .filter((a) => briefing.hexagons!.terrain[a.terrain!]!.hours !== null).map((a) => polygon(cell(a.id), { side: view.controllers[a.id] }))));
    map.getSource<GeoJSONSource>("chosen")!.setData(collection(area ? [line(cell(area))] : []));
    map.getSource<GeoJSONSource>("moves")!.setData(collection(moveLines(view, selected, area, drawn, goal).flatMap(({ from, to, kind, last }) =>
      stroke(at.get(from)!.position, at.get(to)!.position, last).map((points) => line(points, { kind })))));
  }, [map, view, selected, area, drawn, goal]);

  /** The hexagon under the pointer, which is the one with the nearest center. */
  const hexAt = ({ clientX, clientY }: PointerEvent): string | null => {
    if (!map) return null;
    const { left, top } = box.current!.getBoundingClientRect();
    const { lng, lat } = map.unproject([clientX - left, clientY - top]);
    const squash = Math.cos((lat * Math.PI) / 180);
    const distance = (p: Point) => Math.hypot((p[0] - lng) * squash, p[1] - lat);
    const nearest = briefing.areas.reduce((a, b) => (distance(b.position) < distance(a.position) ? b : a));
    // Outside the map's edge there is no hexagon.
    return distance(nearest.position) * 111_320 > briefing.hexagons!.hexMeters * 0.7 ? null : nearest.id;
  };

  const down = (event: PointerEvent) => {
    press.current = { x: event.clientX, y: event.clientY };
    if (event.button !== 0 || !event.isPrimary || view.winner) return;
    const hex = hexAt(event);
    if (!hex) return;
    // Drag from our troops to start a path, or from its end to carry on.
    const path = selected.length > 0 && drawn?.at(-1) === hex ? drawn : active.some((u) => u.area === hex) ? [hex] : null;
    if (!path) return;
    drawing.current = { path, pointer: event.pointerId, moved: false };
    map!.dragPan.disable();
  };
  const move = (event: PointerEvent) => {
    const now = drawing.current;
    if (!now || event.pointerId !== now.pointer) return;
    const hex = hexAt(event);
    if (!hex || hex === now.path.at(-1)) return setBlocked(false);
    if (!now.moved) {
      now.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      const here = active.filter((u) => u.area === now.path[0]).map((u) => u.id);
      // Dragging from troops that aren't chosen yet chooses them.
      if (now.path.length === 1 && !here.some((id) => selected.includes(id))) select(here);
    }
    const path = extendPath(view, now.path, hex);
    setBlocked(path === now.path);
    if (path === now.path) return;
    now.path = path;
    draw(path);
  };
  const up = (event: PointerEvent) => {
    const now = drawing.current;
    const start = press.current;
    drawing.current = press.current = null;
    setBlocked(false);
    if (now) map!.dragPan.enable();
    if (now?.moved || !start || event.type === "pointercancel") return;
    const onButton = (event.target as Element).closest("button");
    const hex = hexAt(event);
    if (onButton || !hex || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    chooseArea(hex);
  };

  return (
    <div className="drawing" onPointerDownCapture={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div ref={box} className="canvas" />
      {problem && <p className="notice bad">This browser can't draw the map. It needs WebGL 2.</p>}
      <ul className="legend" aria-label="Kinds of ground">
        {Object.entries(briefing.hexagons!.terrain).map(([letter, { name, hours }]) => (
          <li key={letter}><i style={{ background: ground[letter] }} />{name}{hours === null && ", no crossing"}</li>
        ))}
      </ul>
      {blocked && <p className="blocked" role="status">Nobody can cross there</p>}
      {briefing.areas.map(({ id, name, landmark }) => {
        const slot = slots.get(id);
        const units = active.filter((u) => u.area === id);
        const report = view.reports.find((r) => r.area === id);
        const battle = view.battles.some((b) => b.area === id);
        if (!slot || !(landmark || units.length > 0 || report || battle)) return null;
        return createPortal(
          <div className="place" data-area={id}>
            {units.length > 0 && <Counter view={view} area={id} units={units} selected={selected} select={select} />}
            {report && <button className="counter enemy" title={`About ${report.approximateMen} Germans`} onClick={() => chooseArea(id)}>~{report.approximateMen}</button>}
            {battle && <em>Battle</em>}
            {landmark && <span>{name}</span>}
          </div>, slot, id);
      })}
    </div>
  );
}

/** All of our battalions in one hexagon. Clicking chooses them all, or none if all are chosen. */
function Counter({ view, area, units, selected, select }: { view: SideView; area: string; units: WarUnit[]; selected: string[]; select: (ids: string[]) => void }) {
  const ids = units.map((u) => u.id);
  const chosen = ids.filter((id) => selected.includes(id)).length;
  const [first] = units;
  const label = units.length === 1 ? shortName(first!) : chosen > 0 && chosen < units.length ? `${chosen} of ${units.length}` : `${units.length} bns`;
  return (
    <button className="counter" aria-pressed={chosen > 0} aria-label={`${units.length === 1 ? first!.name : `${units.length} battalions`} at ${placeIn(view, area)}`}
      title={units.map((u) => `${u.name}. ${fitMen(u)} fit. ${describe(view, u)}`).join("\n")}
      onClick={() => select(chosen === units.length ? selected.filter((id) => !ids.includes(id)) : [...new Set([...selected, ...ids])])}>
      {label}
    </button>
  );
}
