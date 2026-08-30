import { describe, expect, it } from 'vitest';
import { buildBevelGeometry, type Point } from './geometry';

const rectangle: Point[][] = [[
  { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 },
]];

function hasPoint(points: Point[], x: number, y: number): boolean {
  return points.some((point) => Math.abs(point.x - x) < 0.0001 && Math.abs(point.y - y) < 0.0001);
}

describe('contornos de bevel por guías', () => {
  it('usa un único chaflán por esquina y conserva guías perpendiculares a 90°', () => {
    const geometry = buildBevelGeometry(rectangle, 10, 90);
    const base = geometry.contoursAt(0)[0];
    const outer = geometry.contoursAt(5)[0];
    expect(base).toHaveLength(8);
    expect(outer).toHaveLength(8);
    expect(hasPoint(base, 90, 0)).toBe(true);
    expect(hasPoint(base, 100, 10)).toBe(true);
    expect(hasPoint(outer, 90, -5)).toBe(true);
    expect(hasPoint(outer, 105, 10)).toBe(true);
  });

  it('cierra simétricamente las guías a 60°', () => {
    const outer = buildBevelGeometry(rectangle, 10, 60).contoursAt(5)[0];
    expect(hasPoint(outer, 90 + 5 * Math.tan(Math.PI / 12), -5)).toBe(true);
    expect(hasPoint(outer, 105, 10 - 5 * Math.tan(Math.PI / 12))).toBe(true);
  });

  it('calcula las esquinas internas sin añadir chaflanes extra', () => {
    const shape: Point[][] = [[
      { x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 45 },
      { x: 45, y: 45 }, { x: 45, y: 120 }, { x: 0, y: 120 },
    ]];
    const contour = buildBevelGeometry(shape, 8, 90).contoursAt(6)[0];
    expect(contour).toHaveLength(12);
    expect(contour.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
  });

  it('permite offsets válidos alrededor de esquinas cóncavas', () => {
    const shape: Point[][] = [[
      { x: 0, y: 40 }, { x: 55, y: 40 }, { x: 55, y: 0 }, { x: 125, y: 0 },
      { x: 125, y: 40 }, { x: 180, y: 40 }, { x: 180, y: 120 }, { x: 0, y: 120 },
    ]];
    expect(() => buildBevelGeometry(shape, 10, 90).contoursAt(12)).not.toThrow();
  });

  it('preserva contornos interiores para usar la regla even-odd', () => {
    const outer: Point[] = [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 120 }, { x: 0, y: 120 }];
    const hole: Point[] = [{ x: 35, y: 35 }, { x: 85, y: 35 }, { x: 85, y: 85 }, { x: 35, y: 85 }];
    const contours = buildBevelGeometry([outer, hole], 6, 90).contoursAt(4);
    expect(contours).toHaveLength(2);
    expect(contours.every((contour) => contour.length === 8)).toBe(true);
  });
});
