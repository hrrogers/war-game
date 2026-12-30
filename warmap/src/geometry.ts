import type { Point } from "../../server/src/data.ts";

/** Splits the map between the areas: every spot belongs to the nearest one. For drawing only. */
export function territories(areas: Array<{ id: string; position: Point }>, margin: number): Map<string, Point[]> {
  const xs = areas.map((a) => a.position[0]);
  const ys = areas.map((a) => a.position[1]);
  const [west, east, south, north] = [Math.min(...xs) - margin, Math.max(...xs) + margin, Math.min(...ys) - margin, Math.max(...ys) + margin];
  // A degree of longitude is shorter than a degree of latitude this far north.
  const squash = Math.cos((ys[0]! * Math.PI) / 180) ** 2;
  return new Map(areas.map(({ id, position: [ax, ay] }) => {
    let cell: Point[] = [[west, south], [east, south], [east, north], [west, north]];
    for (const { id: other, position: [bx, by] } of areas) {
      if (other === id) continue;
      /** Below zero when the point is nearer to this area than to the other one. */
      const side = ([x, y]: Point) => (x - (ax + bx) / 2) * (bx - ax) * squash + (y - (ay + by) / 2) * (by - ay);
      cell = cell.flatMap((point, i): Point[] => {
        const next = cell[(i + 1) % cell.length]!;
        const [here, there] = [side(point), side(next)];
        const kept: Point[] = here <= 0 ? [point] : [];
        if (here * there < 0) {
          const t = here / (here - there);
          kept.push([point[0] + (next[0] - point[0]) * t, point[1] + (next[1] - point[1]) * t]);
        }
        return kept;
      });
    }
    return [id, [...cell, cell[0]!]];
  }));
}
