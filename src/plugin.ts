import {
  AUXILIARY_DATA_KEY,
  PLUGIN_DATA_KEY,
  PRESET_GEOMETRY_VERSION,
  STYLE_VERSION,
  chamferBandSvg,
  DEFAULT_INNER_CORNER_GUIDES_OUTWARD,
  DEFAULT_ONLY_RIGHT_ANGLE_BEVEL,
  DEFAULT_BEVEL_SPREAD_ANGLE,
  hexToRgb,
  mapPresetCorners,
  type BorderDefinition,
  type CornerSetting,
  type EditableProfile,
  type ManagedStyle,
  type Preset,
  type PluginToUiMessage,
  type UiSelection,
  type ShapePreview,
  type UiToPluginMessage,
  normalizeBevelSpreadAngle,
  validateProfile,
} from './shared';
import { buildBevelGeometry, pathData, translatePaths, type BevelGeometry, type Point } from './geometry';

type MutableNode = Record<string, any>;
type BorderBand = { border: BorderDefinition; inner: number; outer: number };
const PRESETS_DATA_KEY = 'extra-properties-presets';

figma.showUI(__html__, { width: 400, height: 760, themeColors: true, title: 'Extra Properties' });

function post(message: PluginToUiMessage): void { figma.ui.postMessage(message); }
function cloneValue<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
function mutable(node: unknown): MutableNode { return node as MutableNode; }

function isBorderCapable(node: SceneNode): boolean {
  return ['RECTANGLE', 'FRAME', 'ELLIPSE', 'POLYGON', 'STAR', 'VECTOR', 'BOOLEAN_OPERATION', 'LINE'].includes(node.type);
}
function canContainChildren(node: BaseNode | null): node is BaseNode & ChildrenMixin {
  return Boolean(node && 'appendChild' in node && 'insertChild' in node && 'children' in node);
}
async function asSceneNode(id: string): Promise<SceneNode | null> {
  const node = await figma.getNodeByIdAsync(id);
  return node && 'remove' in node ? node as SceneNode : null;
}
function parseStyle(node: BaseNode | null): ManagedStyle | null {
  if (!node) return null;
  try {
    const style = JSON.parse(node.getPluginData(PLUGIN_DATA_KEY)) as Partial<ManagedStyle> & { bevelProgressAngle?: unknown };
    if (!style.sourceId || ![2, 3, 4, 5, 6, 7, STYLE_VERSION].includes(style.version ?? 0)) return null;
    const supportsIndependentCorners = (style.version ?? 0) >= 7;
    return {
      ...style,
      version: STYLE_VERSION,
      innerCornerBevelSize: supportsIndependentCorners && typeof style.innerCornerBevelSize === 'number' ? style.innerCornerBevelSize : style.bevelSize,
      onlyRightAngleBevel: supportsIndependentCorners ? style.onlyRightAngleBevel === true : DEFAULT_ONLY_RIGHT_ANGLE_BEVEL,
      bevelSpreadAngle: supportsIndependentCorners ? normalizeBevelSpreadAngle(style.bevelSpreadAngle) : DEFAULT_BEVEL_SPREAD_ANGLE,
      innerCornerSpreadAngle: supportsIndependentCorners ? normalizeBevelSpreadAngle(style.innerCornerSpreadAngle) : DEFAULT_BEVEL_SPREAD_ANGLE,
      innerCornerGuidesOutward: supportsIndependentCorners ? style.innerCornerGuidesOutward !== false : DEFAULT_INNER_CORNER_GUIDES_OUTWARD,
      cornerSettings: style.version === STYLE_VERSION && Array.isArray(style.cornerSettings) ? style.cornerSettings : [],
    } as ManagedStyle;
  } catch { return null; }
}
async function styleFromAuxiliary(node: BaseNode): Promise<ManagedStyle | null> {
  try {
    const raw = node.getPluginData(AUXILIARY_DATA_KEY);
    const sourceId = raw ? (JSON.parse(raw) as { sourceId?: string }).sourceId : undefined;
    return sourceId ? parseStyle(await figma.getNodeByIdAsync(sourceId)) : null;
  } catch { return null; }
}
function validateSource(node: SceneNode): string | null {
  if (!isBorderCapable(node)) return 'Select a shape, vector, boolean operation, or frame.';
  if (node.locked) return 'The selected layer is locked.';
  if (node.width <= 0 || node.height <= 0) return 'Layer dimensions must be greater than zero.';
  if (!canContainChildren(node.parent)) return 'The layer must belong to an editable container.';
  return null;
}

function polygonArea(points: Point[]): number { return points.reduce((area, point, index) => { const next = points[(index + 1) % points.length]; return area + point.x * next.y - next.x * point.y; }, 0) / 2; }
function pointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const a = polygon[index]; const b = polygon[previous];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
function isConcaveCorner(contours: Point[][], contourIndex: number, vertexIndex: number): boolean {
  const contour = contours[contourIndex]; const point = contour[vertexIndex];
  const previous = contour[(vertexIndex - 1 + contour.length) % contour.length]; const next = contour[(vertexIndex + 1) % contour.length];
  const incoming = { x: point.x - previous.x, y: point.y - previous.y }; const outgoing = { x: next.x - point.x, y: next.y - point.y };
  const isHole = contours.filter((candidate, index) => index !== contourIndex && pointInPolygon(contour[0], candidate)).length % 2 === 1;
  const outwardMultiplier = (polygonArea(contour) < 0 ? -1 : 1) * (isHole ? -1 : 1);
  return (incoming.x * outgoing.y - incoming.y * outgoing.x) * outwardMultiplier < 0;
}
function defaultCornerSettings(contours: Point[][], style?: ManagedStyle | null): CornerSetting[] {
  const existing = new Map(style?.cornerSettings?.map((setting) => [setting.id, setting]) ?? []);
  return contours.flatMap((contour, contourIndex) => {
    return contour.map((point, index) => {
      const previous = contour[(index - 1 + contour.length) % contour.length]; const next = contour[(index + 1) % contour.length];
      const incoming = { x: point.x - previous.x, y: point.y - previous.y }; const outgoing = { x: next.x - point.x, y: next.y - point.y };
      const isConcave = isConcaveCorner(contours, contourIndex, index);
      const id = `${contourIndex}:${index}`; const saved = existing.get(id);
      const incomingLength = Math.hypot(incoming.x, incoming.y); const outgoingLength = Math.hypot(outgoing.x, outgoing.y);
      const cosine = incomingLength && outgoingLength ? (incoming.x * outgoing.x + incoming.y * outgoing.y) / (incomingLength * outgoingLength) : 0;
      const cornerDegrees = Math.acos(Math.min(1, Math.max(-1, cosine))) * 180 / Math.PI;
      return saved ?? { id, bevelSize: isConcave ? (style?.innerCornerBevelSize ?? 8) : (style?.bevelSize ?? 8), spreadAngle: isConcave ? (style?.innerCornerSpreadAngle ?? 90) : (style?.bevelSpreadAngle ?? 90), enabled: !style?.onlyRightAngleBevel || Math.abs(cornerDegrees - 90) <= 1, guidesOutward: style?.innerCornerGuidesOutward ?? DEFAULT_INNER_CORNER_GUIDES_OUTWARD };
    });
  });
}
function shapePreview(source: SceneNode, contours: Point[][], settings: CornerSetting[]): ShapePreview {
  return { width: source.width, height: source.height, contours, corners: settings.map((setting) => { const [contourIndex, vertexIndex] = setting.id.split(':').map(Number); const point = contours[contourIndex][vertexIndex]; return { id: setting.id, x: point.x, y: point.y, isConcave: isConcaveCorner(contours, contourIndex, vertexIndex) }; }) };
}

interface Target { source: SceneNode; style: ManagedStyle | null; }
async function resolveTarget(): Promise<{ target?: Target; reason?: string }> {
  const selection = figma.currentPage.selection;
  if (selection.length !== 1) return { reason: 'Select exactly one layer.' };
  const selected = selection[0];
  const style = parseStyle(selected) ?? await styleFromAuxiliary(selected);
  const source = style ? await asSceneNode(style.sourceId) : selected;
  if (!source) return { reason: 'The original layer for this treatment could not be found.' };
  const error = validateSource(source);
  return error ? { reason: error } : { target: { source, style } };
}
async function selectionPayload(): Promise<UiSelection> {
  const resolved = await resolveTarget();
  if (!resolved.target) return { label: 'No compatible layer', compatible: false, reason: resolved.reason, managed: false };
  const { source, style } = resolved.target;
  let contours: Point[][] | null = null;
  try { contours = sourceContours(source); } catch { /* Borders-only shapes do not expose a bevel editor. */ }
  const cornerSettings = contours ? defaultCornerSettings(contours, style) : [];
  const profile: EditableProfile = style ? { ...style, cornerSettings } : { bevelEnabled: Boolean(contours), bordersEnabled: true, bevelSize: 8, innerCornerBevelSize: 8, onlyRightAngleBevel: false, bevelSpreadAngle: 90, innerCornerSpreadAngle: 90, innerCornerGuidesOutward: true, cornerSettings, borders: [] };
  return {
    sourceId: source.id,
    label: `${source.name} · ${source.type.replace(/_/g, ' ')}`,
    compatible: true,
    managed: Boolean(style),
    profile,
    preview: contours ? shapePreview(source, contours, cornerSettings) : undefined,
  };
}
let mutationInProgress = false;
let selectionRevision = 0;
async function notifySelection(): Promise<void> {
  const revision = ++selectionRevision;
  if (mutationInProgress) return;
  const payload = await selectionPayload();
  if (!mutationInProgress && revision === selectionRevision) post({ type: 'selection', payload });
}

function readPresets(): Preset[] {
  try {
    const presets = JSON.parse(figma.root.getPluginData(PRESETS_DATA_KEY)) as Array<Partial<Preset>>;
    return Array.isArray(presets) ? presets.filter((preset) => preset?.id && preset?.name).map((preset) => {
      const supportsIndependentCorners = (preset.geometryVersion ?? 0) >= 5;
      return {
      ...preset,
      geometryVersion: PRESET_GEOMETRY_VERSION,
      innerCornerBevelSize: supportsIndependentCorners && typeof preset.innerCornerBevelSize === 'number' ? preset.innerCornerBevelSize : preset.bevelSize,
      onlyRightAngleBevel: supportsIndependentCorners ? preset.onlyRightAngleBevel === true : DEFAULT_ONLY_RIGHT_ANGLE_BEVEL,
      bevelSpreadAngle: supportsIndependentCorners ? normalizeBevelSpreadAngle(preset.bevelSpreadAngle) : DEFAULT_BEVEL_SPREAD_ANGLE,
      innerCornerSpreadAngle: supportsIndependentCorners ? normalizeBevelSpreadAngle(preset.innerCornerSpreadAngle) : DEFAULT_BEVEL_SPREAD_ANGLE,
      innerCornerGuidesOutward: supportsIndependentCorners ? preset.innerCornerGuidesOutward !== false : DEFAULT_INNER_CORNER_GUIDES_OUTWARD,
      cornerSettings: preset.geometryVersion === PRESET_GEOMETRY_VERSION && Array.isArray(preset.cornerSettings) ? preset.cornerSettings : [],
    } as Preset;
    }) : [];
  } catch { return []; }
}
function postPresets(): void { post({ type: 'presets', presets: readPresets() }); }
function writePresets(presets: Preset[]): void { figma.root.setPluginData(PRESETS_DATA_KEY, JSON.stringify(presets)); }

function setStyle(style: ManagedStyle, nodes: BaseNode[]): void {
  const encoded = JSON.stringify(style);
  nodes.forEach((node) => node.setPluginData(PLUGIN_DATA_KEY, encoded));
}
function setAuxiliary(node: BaseNode, sourceId: string, role: string): void {
  node.setPluginData(AUXILIARY_DATA_KEY, JSON.stringify({ sourceId, role }));
}
function clearData(node: BaseNode | null): void {
  node?.setPluginData(PLUGIN_DATA_KEY, '');
  node?.setPluginData(AUXILIARY_DATA_KEY, '');
}
function insertAfter(parent: BaseNode & ChildrenMixin, reference: SceneNode, node: SceneNode): void {
  const index = parent.children.findIndex((child) => child.id === reference.id);
  parent.insertChild(index < 0 ? parent.children.length : index + 1, node);
}
function groupGeneratedNodes(parent: BaseNode & ChildrenMixin, nodes: SceneNode[], name: string): GroupNode | null {
  if (nodes.length === 0) return null;
  const index = parent.children.findIndex((child) => child.id === nodes[0].id);
  const group = figma.group(nodes, parent, index < 0 ? parent.children.length : index);
  group.name = name;
  setAbsoluteIfNeeded(group, parent);
  return group;
}
function setAbsoluteIfNeeded(node: SceneNode, parent: BaseNode | null): void {
  if (mutable(parent)?.layoutMode && mutable(parent).layoutMode !== 'NONE' && 'layoutPositioning' in mutable(node)) {
    mutable(node).layoutPositioning = 'ABSOLUTE';
  }
}
function copyPosition(target: SceneNode, source: SceneNode, x = mutable(source).x, y = mutable(source).y): void {
  mutable(target).x = x;
  mutable(target).y = y;
  mutable(target).rotation = mutable(source).rotation;
}
async function copySurface(source: SceneNode, target: SceneNode): Promise<void> {
  const from = mutable(source); const to = mutable(target);
  await to.setFillsAsync(cloneValue(from.fills ?? []));
  await to.setStrokesAsync(cloneValue(from.strokes ?? []));
  if (typeof from.strokeWeight === 'number') to.strokeWeight = from.strokeWeight;
  if (typeof from.strokeAlign === 'string') to.strokeAlign = from.strokeAlign;
  if (typeof from.strokeJoin === 'string') to.strokeJoin = from.strokeJoin;
  to.effects = cloneValue(from.effects ?? []);
}
async function copyVisual(source: SceneNode, target: SceneNode): Promise<void> {
  await copySurface(source, target);
  mutable(target).opacity = mutable(source).opacity;
  mutable(target).blendMode = mutable(source).blendMode;
}

function createVectorFromSvg(svg: string, name: string): VectorNode {
  const imported = figma.createNodeFromSvg(svg);
  const vector = imported.findOne((node) => node.type === 'VECTOR');
  if (!vector || vector.type !== 'VECTOR') { imported.remove(); throw new Error('The vector contour could not be created.'); }
  figma.currentPage.appendChild(vector);
  imported.remove();
  vector.name = name;
  return vector;
}
function vectorPaths(node: SceneNode): ReadonlyArray<VectorPath> | null {
  const paths = mutable(node).vectorPaths;
  return Array.isArray(paths) ? paths : null;
}
function parseLinearPath(data: string): Point[] | null {
  const tokens = [...data.matchAll(/[A-Za-z]|-?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/g)].map((match) => match[0]);
  const points: Point[] = [];
  let command = ''; let index = 0; let x = 0; let y = 0; let closed = false;
  const number = () => Number(tokens[index++]);
  while (index < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[index])) command = tokens[index++];
    const upper = command.toUpperCase();
    const relative = command === command.toLowerCase();
    if (upper === 'Z') { closed = true; command = ''; continue; }
    if (upper === 'M' || upper === 'L') {
      if (index + 1 >= tokens.length) return null;
      const nextX = number(); const nextY = number();
      x = relative ? x + nextX : nextX; y = relative ? y + nextY : nextY;
      points.push({ x, y });
      if (upper === 'M') command = relative ? 'l' : 'L';
    } else if (upper === 'H') {
      if (index >= tokens.length) return null;
      const nextX = number(); x = relative ? x + nextX : nextX; points.push({ x, y });
    } else if (upper === 'V') {
      if (index >= tokens.length) return null;
      const nextY = number(); y = relative ? y + nextY : nextY; points.push({ x, y });
    } else return null;
  }
  const unique = points.filter((point, pointIndex) => pointIndex === 0 || Math.hypot(point.x - points[pointIndex - 1].x, point.y - points[pointIndex - 1].y) > 0.0001);
  if (unique.length > 1 && Math.hypot(unique[0].x - unique[unique.length - 1].x, unique[0].y - unique[unique.length - 1].y) <= 0.0001) unique.pop();
  return closed && unique.length >= 3 ? unique : null;
}
function isRectangleLike(node: SceneNode): boolean { return node.type === 'RECTANGLE' || node.type === 'FRAME'; }
function createVectorFromPaths(paths: VectorPath[], name: string): VectorNode {
  const vector = figma.createVector();
  vector.vectorPaths = paths;
  vector.name = name;
  return vector;
}
function sourceContours(source: SceneNode): Point[][] {
  if (isRectangleLike(source)) return [[{ x: 0, y: 0 }, { x: source.width, y: 0 }, { x: source.width, y: source.height }, { x: 0, y: source.height }]];
  const paths = vectorPaths(source);
  const contours = paths?.map((path) => parseLinearPath(path.data));
  if (!contours?.length || contours.some((contour) => !contour)) {
    throw new Error('Bevel requires a closed vector made only of straight segments. You can still apply Borders alone to curves and circles.');
  }
  return contours as Point[][];
}
function bevelGeometryFor(source: SceneNode, bevelSize: number, innerCornerBevelSize: number, onlyRightAngleBevel: boolean, bevelSpreadAngle: number, innerCornerGuidesOutward: boolean, innerCornerSpreadAngle: number, cornerSettings: CornerSetting[]): BevelGeometry {
  return buildBevelGeometry(sourceContours(source), bevelSize, bevelSpreadAngle, innerCornerGuidesOutward, innerCornerSpreadAngle, innerCornerBevelSize, onlyRightAngleBevel, cornerSettings);
}
function createGeometryVector(paths: Point[][], name: string, origin: Point, geometry: BevelGeometry): VectorNode {
  const bounds = geometry.bounds(paths);
  const vector = createVectorFromPaths([{ windingRule: 'EVENODD', data: pathData(translatePaths(paths, -bounds.minX, -bounds.minY)) }], name);
  mutable(vector).x = origin.x + bounds.minX;
  mutable(vector).y = origin.y + bounds.minY;
  return vector;
}
function createReplacement(source: SceneNode, geometry: BevelGeometry): VectorNode {
  const vector = createGeometryVector(geometry.contoursAt(0), `Bevel · ${source.name}`, { x: mutable(source).x, y: mutable(source).y }, geometry);
  mutable(vector).rotation = mutable(source).rotation;
  return vector;
}

function buildBands(borders: BorderDefinition[]): BorderBand[] {
  const lanes = { INSIDE: 0, OUTSIDE: 0, CENTER: 0 } as Record<BorderDefinition['align'], number>;
  return borders.map((border) => {
    if (border.align === 'INSIDE') {
      const near = lanes.INSIDE; lanes.INSIDE += border.weight;
      return { border, inner: -lanes.INSIDE, outer: -near };
    }
    if (border.align === 'OUTSIDE') {
      const near = lanes.OUTSIDE; lanes.OUTSIDE += border.weight;
      return { border, inner: near, outer: lanes.OUTSIDE };
    }
    if (lanes.CENTER === 0) { lanes.CENTER = border.weight / 2; return { border, inner: -lanes.CENTER, outer: lanes.CENTER }; }
    const inner = lanes.CENTER; lanes.CENTER += border.weight;
    return { border, inner, outer: lanes.CENTER };
  });
}
async function createRectBands(source: SceneNode, bevel: number, borders: BorderDefinition[], reference: SceneNode): Promise<VectorNode[]> {
  const parent = source.parent;
  if (!canContainChildren(parent)) throw new Error('Borders cannot be added to this layer.');
  const created: VectorNode[] = []; let previous = reference;
  for (const band of buildBands(borders)) {
    const vector = createVectorFromSvg(chamferBandSvg(source.width, source.height, bevel, band.inner, band.outer), `${band.border.align.toLowerCase()} border · ${band.border.weight}px`);
    copyPosition(vector, source, mutable(source).x - band.outer, mutable(source).y - band.outer);
    const rgb = hexToRgb(band.border.color.hex);
    await vector.setFillsAsync([{ type: 'SOLID', color: { r: rgb.r / 255, g: rgb.g / 255, b: rgb.b / 255 }, opacity: band.border.color.opacity / 100 }]);
    await vector.setStrokesAsync([]);
    insertAfter(parent, previous, vector); setAbsoluteIfNeeded(vector, parent);
    created.push(vector); previous = vector;
  }
  return created;
}
async function createFilledBands(source: SceneNode, geometry: BevelGeometry, borders: BorderDefinition[], reference: SceneNode): Promise<VectorNode[]> {
  const parent = source.parent;
  if (!canContainChildren(parent)) throw new Error('Borders cannot be added to this layer.');
  const created: VectorNode[] = []; let previous = reference;
  for (const band of buildBands(borders)) {
    const paths = [...geometry.contoursAt(band.outer), ...geometry.contoursAt(band.inner)];
    const vector = createGeometryVector(paths, `${band.border.align.toLowerCase()} border · ${band.border.weight}px`, { x: mutable(source).x, y: mutable(source).y }, geometry);
    mutable(vector).rotation = mutable(source).rotation;
    const rgb = hexToRgb(band.border.color.hex);
    await vector.setFillsAsync([{ type: 'SOLID', color: { r: rgb.r / 255, g: rgb.g / 255, b: rgb.b / 255 }, opacity: band.border.color.opacity / 100 }]);
    await vector.setStrokesAsync([]); vector.effects = [];
    insertAfter(parent, previous, vector); setAbsoluteIfNeeded(vector, parent);
    created.push(vector); previous = vector;
  }
  return created;
}
async function createNativeBorders(source: SceneNode, borders: BorderDefinition[], reference: SceneNode): Promise<SceneNode[]> {
  const parent = source.parent;
  if (!canContainChildren(parent) || typeof mutable(source).clone !== 'function') throw new Error('Borders cannot be added to this layer.');
  const created: SceneNode[] = []; let previous = reference;
  for (const align of ['OUTSIDE', 'CENTER', 'INSIDE'] as BorderDefinition['align'][]) {
    const lane = borders.filter((border) => border.align === align);
    let total = 0;
    const levels = lane.map((border) => ({ border, total: total += border.weight })).reverse();
    for (const { border, total: weight } of levels) {
      const clone = mutable(source).clone() as SceneNode;
      clone.name = `${align.toLowerCase()} border · ${border.weight}px`;
      copyPosition(clone, source);
      await mutable(clone).setFillsAsync([]);
      const rgb = hexToRgb(border.color.hex);
      await mutable(clone).setStrokesAsync([{ type: 'SOLID', color: { r: rgb.r / 255, g: rgb.g / 255, b: rgb.b / 255 }, opacity: border.color.opacity / 100 }]);
      mutable(clone).strokeWeight = weight;
      mutable(clone).strokeAlign = align;
      // Borders without Bevel must not introduce new chamfers on the source path.
      mutable(clone).strokeJoin = 'MITER';
      mutable(clone).effects = [];
      mutable(clone).opacity = 1;
      insertAfter(parent, previous, clone); setAbsoluteIfNeeded(clone, parent);
      created.push(clone); previous = clone;
    }
  }
  return created;
}

async function removeNode(id: string | undefined): Promise<void> { if (id) (await asSceneNode(id))?.remove(); }
async function restoreFrameSurface(frame: SceneNode, backgroundId: string | undefined): Promise<void> {
  if (backgroundId) { const background = await asSceneNode(backgroundId); if (background) await copySurface(background, frame); }
}
async function cleanup(style: ManagedStyle): Promise<SceneNode | null> {
  const source = await asSceneNode(style.sourceId); if (!source) return null;
  if (style.kind === 'frame') await restoreFrameSurface(source, style.backgroundId);
  await removeNode(style.containerId);
  await Promise.all([...style.borderIds, style.baseId, style.backgroundId, style.maskId].map(removeNode));
  if (style.kind === 'replacement') source.visible = true;
  clearData(source); return source;
}
async function applyToFrame(source: SceneNode, geometry: BevelGeometry): Promise<{ anchor: SceneNode; backgroundId: string; maskId: string }> {
  const frame = source as FrameNode;
  const background = createGeometryVector(geometry.contoursAt(0), 'Bevel background', { x: 0, y: 0 }, geometry);
  await copySurface(frame, background); background.x = 0; background.y = 0;
  const mask = createGeometryVector(geometry.contoursAt(0), 'Bevel mask', { x: 0, y: 0 }, geometry);
  mask.x = 0; mask.y = 0; await mask.setFillsAsync([{ type: 'SOLID', color: { r: 0, g: 0, b: 0 }, opacity: 1 }]); await mask.setStrokesAsync([]); mask.isMask = true;
  frame.insertChild(0, background); frame.insertChild(1, mask); setAbsoluteIfNeeded(background, frame); setAbsoluteIfNeeded(mask, frame);
  await frame.setFillsAsync([]); await frame.setStrokesAsync([]); frame.effects = [];
  return { anchor: frame, backgroundId: background.id, maskId: mask.id };
}

async function applyProfile(bevelEnabled: boolean, bordersEnabled: boolean, bevelSize: number, innerCornerBevelSize: number, onlyRightAngleBevel: boolean, bevelSpreadAngle: number, innerCornerSpreadAngle: number, innerCornerGuidesOutward: boolean, cornerSettings: CornerSetting[], borders: BorderDefinition[]): Promise<void> {
  const error = validateProfile(bevelEnabled, bordersEnabled, bevelSize, innerCornerBevelSize, bevelSpreadAngle, innerCornerSpreadAngle, borders, cornerSettings); if (error) throw new Error(error);
  const normalizedAngle = normalizeBevelSpreadAngle(bevelSpreadAngle);
  const normalizedInnerAngle = normalizeBevelSpreadAngle(innerCornerSpreadAngle);
  const resolved = await resolveTarget(); if (!resolved.target) throw new Error(resolved.reason ?? 'Select a compatible layer.');
  let source = resolved.target.source;
  const geometry = bevelEnabled ? bevelGeometryFor(source, bevelSize, innerCornerBevelSize, onlyRightAngleBevel, normalizedAngle, innerCornerGuidesOutward, normalizedInnerAngle, cornerSettings) : null;
  if (geometry && bordersEnabled) {
    for (const band of buildBands(borders)) {
      geometry.contoursAt(band.inner);
      geometry.contoursAt(band.outer);
    }
  }
  if (resolved.target.style) { const restored = await cleanup(resolved.target.style); if (!restored) throw new Error('The layer could not be restored before updating.'); source = restored; }

  let kind: ManagedStyle['kind'] = 'borders'; let anchor: SceneNode = source; let baseId: string | undefined; let backgroundId: string | undefined; let maskId: string | undefined;
  if (bevelEnabled) {
    if (source.type === 'FRAME') {
      const frameResult = await applyToFrame(source, geometry!); kind = 'frame'; anchor = frameResult.anchor; backgroundId = frameResult.backgroundId; maskId = frameResult.maskId;
    } else {
      const base = createReplacement(source, geometry!); await copyVisual(source, base);
      const parent = source.parent; if (!canContainChildren(parent)) throw new Error('The layer must belong to an editable container.');
      insertAfter(parent, source, base); setAbsoluteIfNeeded(base, parent); source.visible = false;
      kind = 'replacement'; anchor = base; baseId = base.id;
    }
  }

  const borderNodes = !bordersEnabled ? [] : bevelEnabled
    ? await createFilledBands(source, geometry!, borders, anchor)
    : isRectangleLike(source)
      ? await createRectBands(source, 0, borders, anchor)
      : await createNativeBorders(source, borders, anchor);
  const parent = source.parent;
  const nodesToGroup = kind === 'replacement' ? [anchor, ...borderNodes] : borderNodes;
  const container = canContainChildren(parent) ? groupGeneratedNodes(parent, nodesToGroup, `Extra Properties · ${source.name}`) : null;
  const style: ManagedStyle = { version: STYLE_VERSION, kind, sourceId: source.id, bevelEnabled, bordersEnabled, bevelSize, innerCornerBevelSize, onlyRightAngleBevel, bevelSpreadAngle: normalizedAngle, innerCornerSpreadAngle: normalizedInnerAngle, innerCornerGuidesOutward, cornerSettings: cloneValue(cornerSettings), borders, baseId, backgroundId, maskId, containerId: container?.id, borderIds: borderNodes.map((node) => node.id) };
  setStyle(style, [source, anchor, ...(container ? [container] : [])]);
  [anchor, ...borderNodes, ...(container ? [container] : [])].forEach((node) => setAuxiliary(node, source.id, 'visual'));
  figma.currentPage.selection = [kind === 'replacement' && container ? container : anchor];
  post({ type: 'notice', tone: 'success', message: 'Properties applied successfully.' }); await notifySelection();
}
async function restoreProfile(): Promise<void> {
  const resolved = await resolveTarget(); if (!resolved.target?.style) throw new Error('Select a layer managed by Extra Properties.');
  const source = await cleanup(resolved.target.style); if (!source) throw new Error('The original layer could not be found.');
  figma.currentPage.selection = [source]; post({ type: 'notice', tone: 'success', message: 'The original layer was restored.' }); await notifySelection();
}
async function savePreset(name: string, profile: EditableProfile): Promise<void> {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error('Enter a name for the preset.');
  const error = validateProfile(profile.bevelEnabled, profile.bordersEnabled, profile.bevelSize, profile.innerCornerBevelSize, profile.bevelSpreadAngle, profile.innerCornerSpreadAngle, profile.borders, profile.cornerSettings);
  if (error) throw new Error(error);
  const resolved = await resolveTarget();
  let cornerPreview: ShapePreview | undefined;
  if (resolved.target) {
    try {
      const contours = sourceContours(resolved.target.source);
      cornerPreview = shapePreview(resolved.target.source, contours, defaultCornerSettings(contours));
    } catch { /* Borders-only presets do not require corner metadata. */ }
  }
  const presets = readPresets();
  const existingIndex = presets.findIndex((preset) => preset.name.toLocaleLowerCase() === trimmedName.toLocaleLowerCase());
  const preset: Preset = { id: existingIndex >= 0 ? presets[existingIndex].id : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: trimmedName, geometryVersion: PRESET_GEOMETRY_VERSION, ...cloneValue(profile), cornerPreview };
  if (existingIndex >= 0) presets[existingIndex] = preset; else presets.push(preset);
  writePresets(presets); postPresets();
  post({ type: 'notice', tone: 'success', message: existingIndex >= 0 ? 'Preset updated.' : 'Preset saved.' });
}
async function applyPreset(id: string): Promise<void> {
  const preset = readPresets().find((item) => item.id === id);
  if (!preset) throw new Error('That preset no longer exists.');
  const resolved = await resolveTarget();
  if (!resolved.target) throw new Error(resolved.reason ?? 'Select a compatible layer.');
  let corners = cloneValue(preset.cornerSettings);
  try {
    const contours = sourceContours(resolved.target.source);
    corners = mapPresetCorners(preset, shapePreview(resolved.target.source, contours, defaultCornerSettings(contours)));
  } catch (error) { if (preset.bevelEnabled) throw error; }
  await applyProfile(preset.bevelEnabled, preset.bordersEnabled, preset.bevelSize, preset.innerCornerBevelSize, preset.onlyRightAngleBevel, preset.bevelSpreadAngle, preset.innerCornerSpreadAngle, preset.innerCornerGuidesOutward, corners, cloneValue(preset.borders));
  post({ type: 'notice', tone: 'success', message: `Preset “${preset.name}” applied.` });
}
function deletePreset(id: string): void {
  const presets = readPresets();
  const next = presets.filter((preset) => preset.id !== id);
  if (next.length === presets.length) throw new Error('That preset no longer exists.');
  writePresets(next); postPresets(); post({ type: 'notice', tone: 'success', message: 'Preset deleted.' });
}

figma.on('selectionchange', () => { void notifySelection(); });
// Keep Save after Apply in order, including while Figma regenerates the nodes.
let messageQueue: Promise<void> = Promise.resolve();
figma.ui.onmessage = (message: UiToPluginMessage) => {
  messageQueue = messageQueue.then(async () => {
  const mutatesSelection = ['apply', 'applyPreset', 'restore'].includes(message.type);
  if (mutatesSelection) { mutationInProgress = true; ++selectionRevision; }
  try {
    if (message.type === 'ready') { await notifySelection(); postPresets(); }
    if (message.type === 'apply') await applyProfile(message.bevelEnabled, message.bordersEnabled, message.bevelSize, message.innerCornerBevelSize, message.onlyRightAngleBevel, message.bevelSpreadAngle, message.innerCornerSpreadAngle, message.innerCornerGuidesOutward, message.cornerSettings, message.borders);
    if (message.type === 'savePreset') await savePreset(message.name, message.profile);
    if (message.type === 'applyPreset') await applyPreset(message.id);
    if (message.type === 'deletePreset') deletePreset(message.id);
    if (message.type === 'restore') await restoreProfile();
    if (message.type === 'close') figma.closePlugin();
  } catch (error) { post({ type: 'notice', tone: 'error', message: error instanceof Error ? error.message : 'An unexpected error occurred.' }); }
  finally {
    if (mutatesSelection) { mutationInProgress = false; await notifySelection(); }
  }
  }).catch((error) => { post({ type: 'notice', tone: 'error', message: error instanceof Error ? error.message : 'An unexpected error occurred.' }); });
  return messageQueue;
};
void notifySelection();
