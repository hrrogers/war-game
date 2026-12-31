// Turns a hexagon map file into the areas and links the war rules use.
import type { AreaSetup, Campaign, Point, Side } from "./data.ts";

export type Hex = [column: number, row: number];
export type Terrain = {
  name: string;
  /** Hours to cross on foot. Null means nobody can. */
  hours: number | null;
  defenderCover: number;
  frontage: number;
  attackLimit: number;
};
export type HexMap = {
  version: number;
  note: string;
  /** Longitude and latitude of the first hexagon's center. */
  origin: Point;
  hexMeters: number;
  /** How many hexagons away troops can see. */
  sightSteps: number;
  /** How many hexagons a beaten unit falls back. */
  retreatSteps: number;
  /** Moving from one hexagon next to the enemy to another takes this many times longer. */
  closeSlowdown: number;
  roadHours: number;
  terrain: Record<string, Terrain>;
  /** One letter for each hexagon. Odd rows sit half a hexagon to the right. */
  rows: string[];
  /** Who holds each hexagon at the start: "a" for American, "g" for German. */
  control: string[];
  /** Named hexagons, by the area's id in the campaign. They can override the ground's values. */
  places: Record<string, { hex: Hex; defenderCover?: number; frontage?: number }>;
  roads: Hex[][];
};

const metersPerDegree = 111_320;

export function hexNeighbors([column, row]: Hex): Hex[] {
  const shift = row % 2 === 0 ? -1 : 0;
  return [[column - 1, row], [column + 1, row], ...[row - 1, row + 1].flatMap((r): Hex[] => [[column + shift, r], [column + shift + 1, r]])];
}

/** Steps between two hexagons, ignoring the ground. */
export function hexDistance(a: Hex, b: Hex): number {
  const cube = ([column, row]: Hex) => ({ q: column - (row - (row & 1)) / 2, r: row });
  const [p, q] = [cube(a), cube(b)];
  return (Math.abs(p.q - q.q) + Math.abs(p.r - q.r) + Math.abs(p.q + p.r - q.q - q.r)) / 2;
}

const scale = (map: Pick<HexMap, "origin">) => metersPerDegree * Math.cos((map.origin[1] * Math.PI) / 180);

export function hexCenter(map: Pick<HexMap, "origin" | "hexMeters">, [column, row]: Hex): Point {
  return [
    map.origin[0] + ((column + (row % 2 === 0 ? 0 : 0.5)) * map.hexMeters) / scale(map),
    map.origin[1] - (row * map.hexMeters * Math.sqrt(3)) / 2 / metersPerDegree,
  ];
}

/** The hexagon's six corners, with the first repeated at the end. */
export function hexCorners(map: Pick<HexMap, "origin" | "hexMeters">, hex: Hex): Point[] {
  const [x, y] = hexCenter(map, hex);
  const radius = map.hexMeters / Math.sqrt(3);
  return Array.from({ length: 7 }, (_, i): Point => {
    const angle = ((i % 6) * 60 + 30) * (Math.PI / 180);
    return [x + (radius * Math.cos(angle)) / scale(map), y + (radius * Math.sin(angle)) / metersPerDegree];
  });
}

const compass = ["east", "northeast", "north", "northwest", "west", "southwest", "south", "southeast"];

/** Replaces a campaign's areas and links with hexagons. Named areas keep their ids, so units and plans still fit. */
export function withHexagons(campaign: Campaign, map: HexMap): Campaign {
  const old = new Map(campaign.areas.map((a) => [a.id, a]));
  const places = Object.entries(map.places).map(([id, place]) => {
    const name = old.get(id)?.name;
    if (!name) throw new Error(`The map names an area the campaign doesn't have: ${id}`);
    return { id, name, ...place };
  });
  const missing = campaign.areas.find((a) => !map.places[a.id]);
  if (missing) throw new Error(`The map has no hexagon for ${missing.id}.`);
  const placeAt = new Map(places.map((p) => [p.hex.join(), p]));
  const idOf = (hex: Hex) => placeAt.get(hex.join())?.id ?? `hex-${hex[0]}-${hex[1]}`;
  const groundAt = ([column, row]: Hex): Terrain | undefined => {
    const letter = map.rows[row]?.[column];
    if (letter === undefined) return undefined;
    const ground = map.terrain[letter];
    if (!ground) throw new Error(`Unknown ground "${letter}" at ${column}, ${row}.`);
    return ground;
  };
  const describe = (hex: Hex, ground: Terrain) => {
    const nearest = places.reduce((a, b) => (hexDistance(hex, b.hex) < hexDistance(hex, a.hex) ? b : a));
    const [from, to] = [hexCenter(map, nearest.hex), hexCenter(map, hex)];
    const angle = Math.atan2((to[1] - from[1]) * metersPerDegree, (to[0] - from[0]) * scale(map));
    const kilometers = (hexDistance(hex, nearest.hex) * map.hexMeters) / 1000;
    return `${ground.name} ${kilometers} km ${compass[(Math.round(angle / (Math.PI / 4)) + 8) % 8]} of ${nearest.name.replace(/^The /, "the ")}`;
  };

  const roads = new Set<string>();
  for (const road of map.roads) {
    road.slice(1).forEach((hex, i) => {
      const from = road[i]!;
      if (hexDistance(from, hex) !== 1) throw new Error(`A road jumps from ${from} to ${hex}.`);
      roads.add(`${from} ${hex}`).add(`${hex} ${from}`);
    });
  }

  const areas: AreaSetup[] = [];
  const links: Campaign["links"] = [];
  map.rows.forEach((letters, row) => [...letters].forEach((letter, column) => {
    const hex: Hex = [column, row];
    const ground = groundAt(hex)!;
    const place = placeAt.get(hex.join());
    const controller: Side = map.control[row]?.[column] === "a" ? "american" : "german";
    areas.push({
      id: idOf(hex), name: place?.name ?? describe(hex, ground), controller, position: hexCenter(map, hex),
      defenderCover: place?.defenderCover ?? ground.defenderCover, frontage: place?.frontage ?? ground.frontage,
      hex, terrain: letter, landmark: place !== undefined,
    });
    if (ground.hours === null) return;
    for (const next of hexNeighbors(hex)) {
      const other = groundAt(next);
      // Each pair is added once, from its first hexagon.
      if (!other || other.hours === null || next[1] < row || (next[1] === row && next[0] < column)) continue;
      const road = roads.has(`${hex} ${next}`);
      links.push({
        between: [idOf(hex), idOf(next)],
        // A road speeds up any ground except a wrecked bridge or other obstacle slower than an hour.
        hours: road && Math.max(ground.hours, other.hours) <= 1 ? map.roadHours : (ground.hours + other.hours) / 2,
        attackLimit: Math.min(ground.attackLimit, other.attackLimit),
        ...(road ? { road } : {}),
      });
    }
  }));
  const { origin, hexMeters, sightSteps, retreatSteps, closeSlowdown, terrain } = map;
  return { ...campaign, areas, links, hexagons: { origin, hexMeters, sightSteps, retreatSteps, closeSlowdown, terrain } };
}
