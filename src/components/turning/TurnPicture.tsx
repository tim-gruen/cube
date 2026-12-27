/** One turn on a small cube: the layer that moves, and which way. Seen from the front right, as the cube is held. */

const COS = Math.cos(Math.PI / 6);
type P = readonly [x: number, up: number, back: number];
/** Right along the front, up, and to the back along the right side: 0 to 3 each. */
const at = ([x, y, b]: P) => [(x + b) * COS, 3 + (x - b) / 2 - y] as const;
const text = (ps: readonly P[]) => ps.map((p) => at(p).map((n) => n.toFixed(2)).join(",")).join(" ");

const CELLS = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => [i, j] as const));
/** The three sides one sees: a cell's corners, and the layers it belongs to. */
const SIDES: { shade: string; cell: (i: number, j: number) => P[]; layers: (i: number, j: number) => string }[] = [
  { shade: "opacity-100", cell: (i, j) => [[i, 3, j], [i + 1, 3, j], [i + 1, 3, j + 1], [i, 3, j + 1]], layers: (i, j) => `U${i === 2 ? "R" : i === 0 ? "L" : ""}${j === 0 ? "F" : j === 2 ? "B" : ""}` },
  { shade: "opacity-90", cell: (i, j) => [[i, j, 0], [i + 1, j, 0], [i + 1, j + 1, 0], [i, j + 1, 0]], layers: (i, j) => `F${i === 2 ? "R" : i === 0 ? "L" : ""}${j === 2 ? "U" : j === 0 ? "D" : ""}` },
  { shade: "opacity-70", cell: (i, j) => [[3, j, i], [3, j, i + 1], [3, j + 1, i + 1], [3, j + 1, i]], layers: (i, j) => `R${i === 0 ? "F" : i === 2 ? "B" : ""}${j === 2 ? "U" : j === 0 ? "D" : ""}` },
];
/** The way of a clockwise turn over the sides one sees. */
const WAY: Record<string, P[]> = {
  R: [[2.5, 0.4, 0], [2.5, 2.6, 0]],
  L: [[0.5, 2.6, 0], [0.5, 0.4, 0]],
  U: [[3, 2.5, 2.6], [3, 2.5, 0], [0.4, 2.5, 0]],
  D: [[0.4, 0.5, 0], [3, 0.5, 0], [3, 0.5, 2.6]],
  F: [[0.4, 3, 0.5], [3, 3, 0.5], [3, 0.4, 0.5]],
  B: [[3, 0.4, 2.5], [3, 3, 2.5], [0.4, 3, 2.5]],
};

/** The head of the arrow, at the end of the way. */
function head(from: P, to: P): string {
  const [ax, ay] = at(from);
  const [bx, by] = at(to);
  const len = Math.hypot(bx - ax, by - ay);
  const [dx, dy] = [(bx - ax) / len, (by - ay) / len];
  const side = (s: number) => `${(bx - dx * 0.75 - dy * 0.42 * s).toFixed(2)},${(by - dy * 0.75 + dx * 0.42 * s).toFixed(2)}`;
  return `${(bx + dx * 0.1).toFixed(2)},${(by + dy * 0.1).toFixed(2)} ${side(1)} ${side(-1)}`;
}

export function TurnPicture({ token, size = 88 }: { token: string; size?: number }) {
  const face = token[0];
  const way = token.includes("'") ? [...WAY[face]].reverse() : WAY[face];
  return (
    <svg width={size} height={size * 1.15} viewBox="-0.1 -1.6 5.4 6.2" aria-hidden className="shrink-0">
      {SIDES.map((s, k) => (
        <g key={k} className={s.shade}>
          {CELLS.map(([i, j]) => (
            <polygon key={`${i}${j}`} points={text(s.cell(i, j))} className={`stroke-gray-950 ${s.layers(i, j).includes(face) ? "fill-gray-300" : "fill-gray-700"}`} strokeWidth="0.09" strokeLinejoin="round" />
          ))}
        </g>
      ))}
      <polyline points={text(way)} fill="none" className="stroke-gray-950" strokeWidth="0.26" strokeLinejoin="round" />
      <polygon points={head(way.at(-2)!, way.at(-1)!)} className="fill-gray-950" />
      {token.includes("2") && <polygon points={head(way[1], way[0])} className="fill-gray-950" />}
    </svg>
  );
}
