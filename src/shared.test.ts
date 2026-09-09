import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BEVEL_SPREAD_ANGLE,
  retainCornerSelection,
  cornerIdsByType,
  mapPresetCorners,
  type Preset,
  type ShapePreview,
  MAX_BEVEL_SPREAD_ANGLE,
  MIN_BEVEL_SPREAD_ANGLE,
  chamferBandSvg,
  chamferPath,
  computeBorderPlacements,
  normalizeBevelSpreadAngle,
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
    expect(validateProfile(true, true, 8, 8, 90, 90, [border('a', 'INSIDE', 0)])).toMatch(/weight/);
    const invalidOpacity = border('a', 'INSIDE', 1);
    invalidOpacity.color.opacity = 101;
    expect(validateProfile(true, true, 8, 8, 90, 90, [invalidOpacity])).toMatch(/opacity/);
  });

  it('normaliza, limita y valida el ángulo de apertura', () => {
    expect(normalizeBevelSpreadAngle(undefined)).toBe(DEFAULT_BEVEL_SPREAD_ANGLE);
    expect(normalizeBevelSpreadAngle(1)).toBe(MIN_BEVEL_SPREAD_ANGLE);
    expect(normalizeBevelSpreadAngle(199)).toBe(MAX_BEVEL_SPREAD_ANGLE);
    expect(validateProfile(true, true, 8, 8, 4, 90, [border('a', 'INSIDE', 1)])).toMatch(/angle/);
    expect(validateProfile(true, true, 8, 8, 90, 176, [border('a', 'INSIDE', 1)])).toMatch(/Inner/);
    expect(validateProfile(true, true, 8, -1, 90, 90, [border('a', 'INSIDE', 1)])).toMatch(/Inner corner bevel/);
    expect(validateProfile(true, true, 8, 8, 90, 90, [], [{ id: '0:0', bevelSize: 8, spreadAngle: 180, enabled: true, guidesOutward: true }])).toMatch(/corner angle/);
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

});

describe('corner selection and preset transfer', () => {
  const preview: ShapePreview = {
    width: 100, height: 100,
    contours: [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]],
    corners: [
      { id: '0:0', x: 0, y: 0, isConcave: false },
      { id: '0:1', x: 100, y: 0, isConcave: false },
      { id: '0:2', x: 100, y: 100, isConcave: false },
      { id: '0:3', x: 0, y: 100, isConcave: false },
    ],
  };
  const preset: Preset = {
    id: 'preset', name: 'Independent corners', geometryVersion: 6,
    bevelEnabled: true, bordersEnabled: true, bevelSize: 8, innerCornerBevelSize: 8,
    onlyRightAngleBevel: false, bevelSpreadAngle: 90, innerCornerSpreadAngle: 90,
    innerCornerGuidesOutward: true, borders: [border('a', 'OUTSIDE', 2)],
    cornerPreview: preview,
    cornerSettings: preview.corners.map((corner, index) => ({
      id: corner.id, bevelSize: 3 + index * 2, spreadAngle: 60 + index * 15,
      enabled: index !== 2, guidesOutward: index !== 1,
    })),
  };

  it('retains multiple or empty corner selections on refresh, and resets for another source', () => {
    const selection = { sourceId: 'source', compatible: true, label: 'Shape', managed: true, preview };
    expect(retainCornerSelection('source', selection, ['0:1', '0:3'])).toEqual(['0:1', '0:3']);
    expect(retainCornerSelection('source', selection, [])).toEqual([]);
    expect(retainCornerSelection('source', selection, ['0:1', 'missing'])).toEqual(['0:1']);
    expect(retainCornerSelection('other', selection, ['0:3'])).toEqual(['0:0']);
  });

  it('selects inner, outer, and all corners independently of whether bevel is enabled', () => {
    const mixed = { ...preview, corners: [...preview.corners, { id: '1:0', x: 50, y: 50, isConcave: true }] };
    expect(cornerIdsByType(mixed, 'inner')).toEqual(['1:0']);
    expect(cornerIdsByType(mixed, 'outer')).toEqual(preview.corners.map((corner) => corner.id));
    expect(cornerIdsByType(mixed, 'all')).toHaveLength(5);
    expect(cornerIdsByType(preview, 'inner')).toEqual([]);
  });

  it('preserves every saved parameter after JSON storage and a reversed, scaled target', () => {
    const stored = JSON.parse(JSON.stringify(preset)) as Preset;
    const target = {
      ...preview, width: 200, height: 300,
      corners: [...preview.corners].reverse().map((corner, index) => ({ ...corner, id: `0:${index}`, x: corner.x * 2, y: corner.y * 3 })),
    };
    expect(mapPresetCorners(stored, target)).toEqual([...preset.cornerSettings].reverse().map((setting, index) => ({ ...setting, id: `0:${index}` })));
    expect(stored).toEqual(preset);
  });

  it('matches inner corners only to inner corners and repeats uniform styles on additional vertices', () => {
    const inner = { id: '1:0', x: 1, y: 1, isConcave: true };
    const withInner = {
      ...preset,
      cornerPreview: { ...preview, corners: [...preview.corners, inner] },
      cornerSettings: [...preset.cornerSettings, { id: inner.id, bevelSize: 17, spreadAngle: 110, enabled: true, guidesOutward: false }],
    };
    const mapped = mapPresetCorners(withInner, { ...preview, corners: [
      { id: '2:0', x: 0, y: 0, isConcave: true },
      { id: '2:1', x: 1, y: 1, isConcave: false },
    ] });
    expect(mapped[0]).toEqual({ ...withInner.cornerSettings[4], id: '2:0' });
    expect(mapped[1]).toEqual({ ...preset.cornerSettings[0], id: '2:1' });
  });

  it('keeps legacy presets usable by vertex index without invented spatial metadata', () => {
    expect(mapPresetCorners({ ...preset, cornerPreview: undefined }, preview)).toEqual(preset.cornerSettings);
  });
});
