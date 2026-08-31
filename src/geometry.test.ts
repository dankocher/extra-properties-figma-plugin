import { describe, expect, it } from 'vitest';
import { buildBevelGeometry, type Point } from './geometry';
import type { CornerSetting } from './shared';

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

  it('abre las guías en sentido inverso en una esquina cóncava', () => {
    const shape: Point[][] = [[
      { x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 45 },
      { x: 45, y: 45 }, { x: 45, y: 120 }, { x: 0, y: 120 },
    ]];
    const contour = buildBevelGeometry(shape, 8, 60).contoursAt(5)[0];
    const opening = 5 * Math.tan(Math.PI / 12);
    expect(hasPoint(contour, 53 - opening, 50)).toBe(true);
    expect(hasPoint(contour, 50, 53 - opening)).toBe(true);
  });

  it('usa un ángulo independiente y permite cerrar las guías internas', () => {
    const shape: Point[][] = [[
      { x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 45 },
      { x: 45, y: 45 }, { x: 45, y: 120 }, { x: 0, y: 120 },
    ]];
    const outward = buildBevelGeometry(shape, 8, 90, true, 75).contoursAt(5)[0];
    const inward = buildBevelGeometry(shape, 8, 90, false, 75).contoursAt(5)[0];
    const shift = 5 * Math.tan(7.5 * Math.PI / 180);
    expect(hasPoint(outward, 53 - shift, 50)).toBe(true);
    expect(hasPoint(inward, 53 + shift, 50)).toBe(true);
  });

  it('aplica un tamaño de bevel independiente a la esquina cóncava', () => {
    const shape: Point[][] = [[
      { x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 45 },
      { x: 45, y: 45 }, { x: 45, y: 120 }, { x: 0, y: 120 },
    ]];
    const contour = buildBevelGeometry(shape, 8, 90, true, 90, 4).contoursAt(0)[0];
    expect(hasPoint(contour, 49, 45)).toBe(true);
    expect(hasPoint(contour, 45, 49)).toBe(true);
  });

  it('puede limitar el bevel a esquinas de 90 grados', () => {
    const shape: Point[][] = [[
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 130, y: 60 }, { x: 0, y: 60 },
    ]];
    const contour = buildBevelGeometry(shape, 8, 90, true, 90, 8, true).contoursAt(0)[0];
    expect(contour).toHaveLength(6);
    expect(hasPoint(contour, 100, 0)).toBe(true);
    expect(hasPoint(contour, 8, 0)).toBe(true);
  });

  it('permite excluir y configurar cada esquina de forma independiente', () => {
    const settings: CornerSetting[] = [
      { id: '0:0', enabled: false, bevelSize: 10, spreadAngle: 90, guidesOutward: true },
      { id: '0:1', enabled: true, bevelSize: 18, spreadAngle: 90, guidesOutward: true },
    ];
    const contour = buildBevelGeometry(rectangle, 10, 90, true, 90, 10, false, settings).contoursAt(0)[0];
    expect(hasPoint(contour, 0, 0)).toBe(true);
    expect(hasPoint(contour, 82, 0)).toBe(true);
    expect(hasPoint(contour, 100, 18)).toBe(true);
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
