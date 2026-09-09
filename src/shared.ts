export const PLUGIN_DATA_KEY = 'extra-properties-managed-style';
export const AUXILIARY_DATA_KEY = 'extra-properties-role';
export const STYLE_VERSION = 8;
export const PRESET_GEOMETRY_VERSION = 6;
export const DEFAULT_BEVEL_SPREAD_ANGLE = 90;
export const MIN_BEVEL_SPREAD_ANGLE = 5;
export const MAX_BEVEL_SPREAD_ANGLE = 175;
export const DEFAULT_INNER_CORNER_GUIDES_OUTWARD = true;
export const DEFAULT_ONLY_RIGHT_ANGLE_BEVEL = false;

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

export interface CornerSetting {
  id: string;
  bevelSize: number;
  spreadAngle: number;
  enabled: boolean;
  guidesOutward: boolean;
}
export interface CornerPreview { id: string; x: number; y: number; isConcave: boolean; }
export interface ShapePreview { width: number; height: number; contours: Array<Array<{ x: number; y: number }>>; corners: CornerPreview[]; }

export interface ManagedStyle {
  version: number;
  kind: 'replacement' | 'frame' | 'borders';
  sourceId: string;
  bevelEnabled: boolean;
  bordersEnabled: boolean;
  bevelSize: number;
  innerCornerBevelSize: number;
  onlyRightAngleBevel: boolean;
  bevelSpreadAngle: number;
  innerCornerSpreadAngle: number;
  innerCornerGuidesOutward: boolean;
  cornerSettings: CornerSetting[];
  borders: BorderDefinition[];
  baseId?: string;
  backgroundId?: string;
  maskId?: string;
  containerId?: string;
  borderIds: string[];
}

export interface Preset {
  cornerPreview?: ShapePreview;
  id: string;
  name: string;
  bevelEnabled: boolean;
  bordersEnabled: boolean;
  bevelSize: number;
  innerCornerBevelSize: number;
  onlyRightAngleBevel: boolean;
  bevelSpreadAngle: number;
  innerCornerSpreadAngle: number;
  innerCornerGuidesOutward: boolean;
  cornerSettings: CornerSetting[];
  geometryVersion: number;
  borders: BorderDefinition[];
}

export type EditableProfile = Pick<Preset, 'bevelEnabled' | 'bordersEnabled' | 'bevelSize' | 'innerCornerBevelSize' | 'onlyRightAngleBevel' | 'bevelSpreadAngle' | 'innerCornerSpreadAngle' | 'innerCornerGuidesOutward' | 'cornerSettings' | 'borders'>;

export interface BorderPlacement {
  border: BorderDefinition;
  /** Positive values inset the contour; negative values expand it. */
  inset: number;
}

export interface UiSelection {
  sourceId?: string;
  label: string;
  compatible: boolean;
  reason?: string;
  profile?: EditableProfile;
  preview?: ShapePreview;
  managed: boolean;
}

export type PluginToUiMessage =
  | { type: 'selection'; payload: UiSelection }
  | { type: 'presets'; presets: Preset[] }
  | { type: 'notice'; message: string; tone: 'success' | 'error' | 'info' };

export type UiToPluginMessage =
  | { type: 'ready' }
  | { type: 'apply'; bevelEnabled: boolean; bordersEnabled: boolean; bevelSize: number; innerCornerBevelSize: number; onlyRightAngleBevel: boolean; bevelSpreadAngle: number; innerCornerSpreadAngle: number; innerCornerGuidesOutward: boolean; cornerSettings: CornerSetting[]; borders: BorderDefinition[] }
  | { type: 'savePreset'; name: string; profile: EditableProfile }
  | { type: 'applyPreset'; id: string }
  | { type: 'deletePreset'; id: string }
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

export function normalizeBevelSpreadAngle(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? clamp(value, MIN_BEVEL_SPREAD_ANGLE, MAX_BEVEL_SPREAD_ANGLE)
    : DEFAULT_BEVEL_SPREAD_ANGLE;
}

export function validateProfile(bevelEnabled: boolean, bordersEnabled: boolean, bevelSize: number, innerCornerBevelSize: number, bevelSpreadAngle: number, innerCornerSpreadAngle: number, borders: BorderDefinition[], cornerSettings: CornerSetting[] = []): string | null {
  if (!bevelEnabled && !bordersEnabled) return 'Enable Bevel, Borders, or both.';
  if (bevelEnabled && (!Number.isFinite(bevelSize) || bevelSize < 0)) return 'Bevel must be a number greater than or equal to 0.';
  if (bevelEnabled && (!Number.isFinite(innerCornerBevelSize) || innerCornerBevelSize < 0)) return 'Inner corner bevel must be a number greater than or equal to 0.';
  const hasCornerBevel = bevelSize > 0 || innerCornerBevelSize > 0;
  if (bevelEnabled && bordersEnabled && hasCornerBevel && borders.length > 0 && (!Number.isFinite(bevelSpreadAngle) || bevelSpreadAngle < MIN_BEVEL_SPREAD_ANGLE || bevelSpreadAngle > MAX_BEVEL_SPREAD_ANGLE)) {
    return `Bevel spread angle must be between ${MIN_BEVEL_SPREAD_ANGLE}° and ${MAX_BEVEL_SPREAD_ANGLE}°.`;
  }
  if (bevelEnabled && bordersEnabled && hasCornerBevel && borders.length > 0 && (!Number.isFinite(innerCornerSpreadAngle) || innerCornerSpreadAngle < MIN_BEVEL_SPREAD_ANGLE || innerCornerSpreadAngle > MAX_BEVEL_SPREAD_ANGLE)) {
    return `Inner corner spread angle must be between ${MIN_BEVEL_SPREAD_ANGLE}° and ${MAX_BEVEL_SPREAD_ANGLE}°.`;
  }
  for (const setting of cornerSettings) {
    if (!setting.id || !Number.isFinite(setting.bevelSize) || setting.bevelSize < 0) return 'Every corner bevel must be a number greater than or equal to 0.';
    if (!Number.isFinite(setting.spreadAngle) || setting.spreadAngle < MIN_BEVEL_SPREAD_ANGLE || setting.spreadAngle > MAX_BEVEL_SPREAD_ANGLE) {
      return `Every corner angle must be between ${MIN_BEVEL_SPREAD_ANGLE}° and ${MAX_BEVEL_SPREAD_ANGLE}°.`;
    }
  }
  for (const border of bordersEnabled ? borders : []) {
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
  return chamferPathAt(width, height, bevel, 0, 0);
}

function chamferPathAt(width: number, height: number, bevel: number, x: number, y: number): string {
  return [
    `M ${x + bevel} ${y}`,
    `H ${x + width - bevel}`,
    `L ${x + width} ${y + bevel}`,
    `V ${y + height - bevel}`,
    `L ${x + width - bevel} ${y + height}`,
    `H ${x + bevel}`,
    `L ${x} ${y + height - bevel}`,
    `V ${y + bevel}`,
    'Z',
  ].join(' ');
}

export function chamferSvg(width: number, height: number, bevelSize: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path d="${chamferPath(width, height, bevelSize)}"/></svg>`;
}

/** A filled, even-odd ring between two parallel chamfer contours. */
export function chamferBandSvg(width: number, height: number, bevelSize: number, innerOffset: number, outerOffset: number): string {
  if (outerOffset < innerOffset) throw new Error('Outer border offset must be greater than its inner offset.');
  const contour = (offset: number, x = 0, y = 0) => {
    const contourWidth = width + offset * 2;
    const contourHeight = height + offset * 2;
    if (contourWidth <= 0 || contourHeight <= 0) throw new Error('A border is too wide for this layer.');
    const contourBevel = clamp(bevelSize + offset, 0, Math.min(contourWidth, contourHeight) / 2);
    return chamferPathAt(contourWidth, contourHeight, contourBevel, x, y);
  };
  const innerShift = outerOffset - innerOffset;
  const outerWidth = width + outerOffset * 2;
  const outerHeight = height + outerOffset * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${outerWidth}" height="${outerHeight}" viewBox="0 0 ${outerWidth} ${outerHeight}"><path fill-rule="evenodd" d="${contour(outerOffset)} ${contour(innerOffset, innerShift, innerShift)}"/></svg>`;
}

/** Selection survives regenerated visual nodes, but never leaks to another source. */
export function retainCornerSelection(previousSource: string | undefined, selection: UiSelection, ids: string[]): string[] {
  const available = selection.preview?.corners.map((corner) => corner.id) ?? [];
  return previousSource && previousSource === selection.sourceId
    ? ids.filter((id) => available.includes(id))
    : available.slice(0, 1);
}

export function cornerIdsByType(preview: ShapePreview, type: 'all' | 'inner' | 'outer'): string[] {
  return preview.corners.filter((corner) => type === 'all' || corner.isConcave === (type === 'inner')).map((corner) => corner.id);
}

/** Match spatial corners independently of path start, winding, scale, and contour order. */
export function mapPresetCorners(preset: Preset, target: ShapePreview): CornerSetting[] {
  if (!preset.cornerPreview) {
    const ids = new Set(target.corners.map((corner) => corner.id));
    return preset.cornerSettings.filter((setting) => ids.has(setting.id)).map((setting) => ({ ...setting }));
  }
  const source = preset.cornerPreview;
  const settings = new Map(preset.cornerSettings.map((setting) => [setting.id, setting]));
  return target.corners.flatMap((corner) => {
    const candidates = source.corners.filter((candidate) => candidate.isConcave === corner.isConcave && settings.has(candidate.id));
    const distance = (candidate: CornerPreview) => Math.hypot(
      candidate.x / Math.max(source.width, 1) - corner.x / Math.max(target.width, 1),
      candidate.y / Math.max(source.height, 1) - corner.y / Math.max(target.height, 1),
    );
    candidates.sort((a, b) => distance(a) - distance(b));
    return candidates[0] ? [{ ...settings.get(candidates[0].id)!, id: corner.id }] : [];
  });
}
