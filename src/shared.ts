export const PLUGIN_DATA_KEY = 'extra-properties-managed-style';
export const AUXILIARY_DATA_KEY = 'extra-properties-role';
export const STYLE_VERSION = 1;

export type StrokeAlign = 'INSIDE' | 'CENTER' | 'OUTSIDE';

export interface BorderDefinition {
  id: string;
  align: StrokeAlign;
  weight: number;
  color: {
    hex: string;
    opacity: number;
  };
}

export interface ManagedStyle {
  version: number;
  kind: 'rectangle' | 'frame';
  sourceId: string;
  bevelSize: number;
  borders: BorderDefinition[];
  baseId?: string;
  backgroundId?: string;
  maskId?: string;
  borderIds: string[];
}

export interface BorderPlacement {
  border: BorderDefinition;
  /** Positive values inset the contour; negative values expand it. */
  inset: number;
}

export interface UiSelection {
  label: string;
  compatible: boolean;
  reason?: string;
  profile?: Pick<ManagedStyle, 'bevelSize' | 'borders'>;
  managed: boolean;
}

export type PluginToUiMessage =
  | { type: 'selection'; payload: UiSelection }
  | { type: 'notice'; message: string; tone: 'success' | 'error' | 'info' };

export type UiToPluginMessage =
  | { type: 'ready' }
  | { type: 'apply'; bevelSize: number; borders: BorderDefinition[] }
  | { type: 'restore' }
  | { type: 'close' };

export function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeHex(value: string): string | null {
  const compact = value.trim().replace(/^#/, '');
  const expanded = compact.length === 3
    ? compact.split('').map((part) => `${part}${part}`).join('')
    : compact;
  return /^[0-9a-fA-F]{6}$/.test(expanded) ? `#${expanded.toUpperCase()}` : null;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHex(hex);
  if (!normalized) throw new Error('Color must be hexadecimal (#RRGGBB).');
  const value = Number.parseInt(normalized.slice(1), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

export function validateProfile(bevelSize: number, borders: BorderDefinition[]): string | null {
  if (!Number.isFinite(bevelSize) || bevelSize < 0) return 'Bevel must be a number greater than or equal to 0.';
  for (const border of borders) {
    if (!Number.isFinite(border.weight) || border.weight <= 0) return 'Every border weight must be greater than 0.';
    if (!normalizeHex(border.color.hex)) return 'Every border must use a valid hexadecimal color.';
    if (!Number.isFinite(border.color.opacity) || border.color.opacity < 0 || border.color.opacity > 100) {
      return 'Every border opacity must be between 0 and 100.';
    }
  }
  return null;
}

/**
 * Keeps the three alignment modes in independent lanes. Center strokes start on
 * the base perimeter and subsequent ones grow outwards without covering the
 * previous center stroke.
 */
export function computeBorderPlacements(borders: BorderDefinition[]): BorderPlacement[] {
  let inside = 0;
  let outside = 0;
  let centerUsed = 0;

  return borders.map((border) => {
    if (border.align === 'INSIDE') {
      const placement = { border, inset: inside };
      inside += border.weight;
      return placement;
    }
    if (border.align === 'OUTSIDE') {
      const placement = { border, inset: outside === 0 ? 0 : -outside };
      outside += border.weight;
      return placement;
    }

    const inset = centerUsed === 0 ? 0 : -(centerUsed / 2 + border.weight / 2);
    centerUsed += border.weight;
    return { border, inset };
  });
}

export function chamferPath(width: number, height: number, bevelSize: number): string {
  if (width <= 0 || height <= 0) throw new Error('Layer dimensions must be greater than zero.');
  const bevel = clamp(bevelSize, 0, Math.min(width, height) / 2);
  return [
    `M ${bevel} 0`,
    `H ${width - bevel}`,
    `L ${width} ${bevel}`,
    `V ${height - bevel}`,
    `L ${width - bevel} ${height}`,
    `H ${bevel}`,
    `L 0 ${height - bevel}`,
    `V ${bevel}`,
    'Z',
  ].join(' ');
}

export function chamferSvg(width: number, height: number, bevelSize: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path d="${chamferPath(width, height, bevelSize)}"/></svg>`;
}
