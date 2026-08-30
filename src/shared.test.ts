import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BEVEL_PROGRESS_ANGLE,
  MAX_BEVEL_PROGRESS_ANGLE,
  MIN_BEVEL_PROGRESS_ANGLE,
  bevelAtOffset,
  chamferBandSvg,
  chamferPath,
  computeBorderPlacements,
  normalizeBevelProgressAngle,
  normalizeHex,
  validateProfile,
  type BorderDefinition,
} from './shared';

const border = (id: string, align: BorderDefinition['align'], weight: number): BorderDefinition => ({
  id,
  align,
  weight,
  color: { hex: '#112233', opacity: 100 },
});

describe('normalización y validación', () => {
  it('normaliza colores cortos y largos', () => {
    expect(normalizeHex('abc')).toBe('#AABBCC');
    expect(normalizeHex('#a1b2c3')).toBe('#A1B2C3');
    expect(normalizeHex('#bad')).toBe('#BBAADD');
    expect(normalizeHex('red')).toBeNull();
  });

  it('rechaza pesos y opacidades inválidos', () => {
    expect(validateProfile(true, true, 8, 45, [border('a', 'INSIDE', 0)])).toMatch(/weight/);
    const invalidOpacity = border('a', 'INSIDE', 1);
    invalidOpacity.color.opacity = 101;
    expect(validateProfile(true, true, 8, 45, [invalidOpacity])).toMatch(/opacity/);
  });

  it('normaliza, limita y valida el ángulo de progresión', () => {
    expect(normalizeBevelProgressAngle(undefined)).toBe(DEFAULT_BEVEL_PROGRESS_ANGLE);
    expect(normalizeBevelProgressAngle(1)).toBe(MIN_BEVEL_PROGRESS_ANGLE);
    expect(normalizeBevelProgressAngle(99)).toBe(MAX_BEVEL_PROGRESS_ANGLE);
    expect(validateProfile(true, true, 8, 4, [border('a', 'INSIDE', 1)])).toMatch(/angle/);
  });
});

describe('geometría de bordes', () => {
  it('mantiene carriles independientes por alineación', () => {
    const placements = computeBorderPlacements([
      border('in-1', 'INSIDE', 2),
      border('out-1', 'OUTSIDE', 3),
      border('in-2', 'INSIDE', 4),
      border('out-2', 'OUTSIDE', 5),
    ]);
    expect(placements.map(({ inset }) => inset)).toEqual([0, 0, 2, -3]);
  });

  it('construye un contorno chanfleado limitado por el tamaño', () => {
    expect(chamferPath(40, 20, 30)).toContain('M 10 0');
    expect(chamferPath(40, 20, 0)).toContain('M 0 0');
  });

  it('builds a filled ring with parallel inner and outer contours', () => {
    const svg = chamferBandSvg(100, 60, 12, 0, 4);
    expect(svg).toContain('fill-rule="evenodd"');
    expect(svg).toContain('width="108"');
    expect(svg).toContain('M 16 0');
  });

  it('uses the angle to progress bevels across signed offsets', () => {
    expect(bevelAtOffset(12, 4, 45)).toBeCloseTo(16, 10);
    expect(bevelAtOffset(12, 4, 20)).toBeGreaterThan(bevelAtOffset(12, 4, 45));
    expect(bevelAtOffset(12, -4, 20)).toBeLessThan(12);
  });

  it('limits an aggressive progression to the available contour size', () => {
    const svg = chamferBandSvg(20, 20, 8, -7, -4, 5);
    expect(svg).toContain('fill-rule="evenodd"');
  });
});
