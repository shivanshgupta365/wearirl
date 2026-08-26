import type { TorsoTransform } from '@/lib/vision/derive';

type Point = [number, number];

function bilinear(corners: TorsoTransform['corners'], u: number, v: number): Point {
  const [topLeft, topRight, bottomLeft, bottomRight] = corners;
  const top: Point = [topLeft[0] + (topRight[0] - topLeft[0]) * u, topLeft[1] + (topRight[1] - topLeft[1]) * u];
  const bottom: Point = [bottomLeft[0] + (bottomRight[0] - bottomLeft[0]) * u, bottomLeft[1] + (bottomRight[1] - bottomLeft[1]) * u];
  return [top[0] + (bottom[0] - top[0]) * v, top[1] + (bottom[1] - top[1]) * v];
}

/**
 * Small weighted control grid for garment motion. The four body anchors are
 * exact constraints; interior points receive a smooth local displacement and
 * a restrained torso bulge so the garment does not look like a rigid sticker.
 */
export function garmentGrid(transform: TorsoTransform, columns = 8, rows = 10): Float32Array {
  const output: number[] = [];
  const point = (u: number, v: number): [number, number, number, number] => {
    const [x, y] = bilinear(transform.corners, u, v);
    const topWidth = Math.abs(transform.corners[1][0] - transform.corners[0][0]);
    const curve = Math.sin(Math.PI * v) * Math.sin(Math.PI * u) * topWidth * 0.035;
    return [x + (u - 0.5) * curve, y, u, v];
  };
  for (let row = 0; row < rows; row += 1) {
    const v0 = row / rows;
    const v1 = (row + 1) / rows;
    for (let column = 0; column < columns; column += 1) {
      const u0 = column / columns;
      const u1 = (column + 1) / columns;
      output.push(...point(u0, v0), ...point(u1, v0), ...point(u0, v1));
      output.push(...point(u0, v1), ...point(u1, v0), ...point(u1, v1));
    }
  }
  return new Float32Array(output);
}
