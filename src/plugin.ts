import {
  AUXILIARY_DATA_KEY,
  PLUGIN_DATA_KEY,
  STYLE_VERSION,
  chamferSvg,
  computeBorderPlacements,
  hexToRgb,
  type BorderDefinition,
  type ManagedStyle,
  type PluginToUiMessage,
  type UiSelection,
  type UiToPluginMessage,
  validateProfile,
} from './shared';

type SupportedNode = RectangleNode | FrameNode;
type AnyNode = SceneNode & Record<string, unknown>;
type MutableNode = Record<string, any>;

figma.showUI(__html__, { width: 390, height: 640, themeColors: true, title: 'Extra Properties' });

function post(message: PluginToUiMessage): void {
  figma.ui.postMessage(message);
}

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isSupported(node: SceneNode): node is SupportedNode {
  return node.type === 'RECTANGLE' || node.type === 'FRAME';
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
  const raw = node.getPluginData(PLUGIN_DATA_KEY);
  if (!raw) return null;
  try {
    const style = JSON.parse(raw) as ManagedStyle;
    return style.version === STYLE_VERSION && style.sourceId ? style : null;
  } catch {
    return null;
  }
}

async function stateFromAuxiliary(node: BaseNode): Promise<ManagedStyle | null> {
  const raw = node.getPluginData(AUXILIARY_DATA_KEY);
  if (!raw) return null;
  try {
    const { sourceId } = JSON.parse(raw) as { sourceId?: string };
    return sourceId ? parseStyle(await figma.getNodeByIdAsync(sourceId)) : null;
  } catch {
    return null;
  }
}

function validateSource(node: SceneNode): string | null {
  if (!isSupported(node)) return 'Select a rectangle or frame.';
  if (node.locked) return 'The selected layer is locked.';
  if (node.width <= 0 || node.height <= 0) return 'Layer dimensions must be greater than zero.';
  if (!canContainChildren(node.parent)) return 'The layer must belong to an editable container.';
  return null;
}

interface ResolvedTarget {
  source: SupportedNode;
  style: ManagedStyle | null;
  managedNode: SceneNode;
}

async function resolveTarget(): Promise<{ target?: ResolvedTarget; reason?: string }> {
  const selection = figma.currentPage.selection;
  if (selection.length !== 1) return { reason: 'Select exactly one layer.' };
  const selected = selection[0];
  const style = parseStyle(selected) ?? await stateFromAuxiliary(selected);
  const source = style ? await asSceneNode(style.sourceId) : selected;
  if (!source) return { reason: 'The original layer for this treatment could not be found.' };
  if (!isSupported(source)) return { reason: 'The original layer is no longer a rectangle or frame.' };
  const invalid = validateSource(source);
  if (invalid) return { reason: invalid };
  return { target: { source, style, managedNode: selected } };
}

async function selectionPayload(): Promise<UiSelection> {
  const resolved = await resolveTarget();
  if (!resolved.target) {
    return { label: 'No compatible layer', compatible: false, reason: resolved.reason, managed: false };
  }
  const { source, style } = resolved.target;
  return {
    label: `${source.name} · ${source.type === 'FRAME' ? 'Frame' : 'Rectángulo'}`,
    compatible: true,
    managed: Boolean(style),
    profile: style ? { bevelSize: style.bevelSize, borders: style.borders } : undefined,
  };
}

async function notifySelection(): Promise<void> {
  post({ type: 'selection', payload: await selectionPayload() });
}

function setAuxiliaryData(node: BaseNode, sourceId: string, role: string): void {
  node.setPluginData(AUXILIARY_DATA_KEY, JSON.stringify({ sourceId, role }));
}

function setStyle(style: ManagedStyle, nodes: BaseNode[]): void {
  const encoded = JSON.stringify(style);
  nodes.forEach((node) => node.setPluginData(PLUGIN_DATA_KEY, encoded));
}

function clearManagement(node: BaseNode | null): void {
  if (!node) return;
  node.setPluginData(PLUGIN_DATA_KEY, '');
  node.setPluginData(AUXILIARY_DATA_KEY, '');
}

function insertAfter(parent: BaseNode & ChildrenMixin, reference: SceneNode, node: SceneNode): void {
  const index = parent.children.findIndex((child) => child.id === reference.id);
  parent.insertChild(index < 0 ? parent.children.length : index + 1, node);
}

function setAbsoluteIfNeeded(node: SceneNode, parent: BaseNode | null): void {
  const target = node as unknown as MutableNode;
  const container = parent as unknown as MutableNode | null;
  if (container?.layoutMode && container.layoutMode !== 'NONE' && 'layoutPositioning' in target) {
    target.layoutPositioning = 'ABSOLUTE';
  }
}

function setPositionFrom(node: SceneNode, source: SceneNode, inset = 0): void {
  const target = node as unknown as MutableNode;
  const origin = source as unknown as MutableNode;
  target.x = origin.x + inset;
  target.y = origin.y + inset;
  if ('rotation' in origin) target.rotation = origin.rotation;
}

async function copySurface(source: SceneNode, target: SceneNode): Promise<void> {
  const from = source as unknown as MutableNode;
  const to = target as unknown as MutableNode;
  await to.setFillsAsync(cloneValue(from.fills ?? []));
  await to.setStrokesAsync(cloneValue(from.strokes ?? []));
  if (typeof from.strokeWeight === 'number') to.strokeWeight = from.strokeWeight;
  if (typeof from.strokeAlign === 'string') to.strokeAlign = from.strokeAlign;
  if (typeof from.strokeCap === 'string') to.strokeCap = from.strokeCap;
  if (typeof from.strokeJoin === 'string') to.strokeJoin = from.strokeJoin;
  to.dashPattern = cloneValue(from.dashPattern ?? []);
  to.effects = cloneValue(from.effects ?? []);
}

async function copyFullVisual(source: SceneNode, target: SceneNode): Promise<void> {
  await copySurface(source, target);
  const from = source as unknown as MutableNode;
  const to = target as unknown as MutableNode;
  to.opacity = from.opacity;
  to.blendMode = from.blendMode;
  to.visible = from.visible;
}

function createContour(width: number, height: number, bevel: number, name: string): VectorNode {
  const imported = figma.createNodeFromSvg(chamferSvg(width, height, bevel));
  const vector = imported.findOne((node) => node.type === 'VECTOR');
  if (!vector || vector.type !== 'VECTOR') {
    imported.remove();
    throw new Error('The vector contour could not be created.');
  }
  // SVG import returns a temporary FrameNode. Reparent its vector so callers can
  // place the actual contour beside or inside the selected layer.
  figma.currentPage.appendChild(vector);
  imported.remove();
  vector.name = name;
  return vector;
}

function createAnchoredContour(source: SupportedNode, bevel: number, inset: number, name: string): VectorNode {
  const width = source.width - inset * 2;
  const height = source.height - inset * 2;
  if (width <= 0 || height <= 0) throw new Error('An inside border is too wide for this layer.');
  const adjustedBevel = Math.max(0, bevel - inset);
  const vector = createContour(width, height, adjustedBevel, name);
  setPositionFrom(vector, source, inset);
  return vector;
}

async function createBorder(source: SupportedNode, bevel: number, border: BorderDefinition, inset: number): Promise<VectorNode> {
  const vector = createAnchoredContour(source, bevel, inset, `${border.align.toLowerCase()} border · ${border.weight}px`);
  const rgb = hexToRgb(border.color.hex);
  await vector.setFillsAsync([]);
  await vector.setStrokesAsync([{ type: 'SOLID', color: { r: rgb.r / 255, g: rgb.g / 255, b: rgb.b / 255 }, opacity: border.color.opacity / 100 }]);
  vector.strokeWeight = border.weight;
  vector.strokeAlign = border.align;
  vector.strokeJoin = 'MITER';
  return vector;
}

async function removeNode(id: string | undefined): Promise<void> {
  if (!id) return;
  const node = await asSceneNode(id);
  if (node) node.remove();
}

async function restoreFrameSurface(frame: FrameNode, backgroundId: string | undefined): Promise<void> {
  const background = backgroundId ? await asSceneNode(backgroundId) : null;
  if (background) await copySurface(background, frame);
}

async function cleanup(style: ManagedStyle, restoreOriginal: boolean): Promise<SupportedNode | null> {
  const source = await asSceneNode(style.sourceId);
  if (!source || !isSupported(source)) return null;

  if (style.kind === 'frame' && source.type === 'FRAME' && restoreOriginal) {
    await restoreFrameSurface(source, style.backgroundId);
  }

  await Promise.all([...style.borderIds, style.baseId, style.backgroundId, style.maskId].map(removeNode));
  if (style.kind === 'rectangle' && source.type === 'RECTANGLE' && restoreOriginal) source.visible = true;
  clearManagement(source);
  return source;
}

async function createBorders(source: SupportedNode, bevel: number, borders: BorderDefinition[], reference: SceneNode = source): Promise<VectorNode[]> {
  const parent = source.parent;
  if (!canContainChildren(parent)) throw new Error('Borders cannot be added to this layer.');
  const created: VectorNode[] = [];
  let insertionReference = reference;
  for (const { border, inset } of computeBorderPlacements(borders)) {
    const vector = await createBorder(source, bevel, border, inset);
    insertAfter(parent, insertionReference, vector);
    setAbsoluteIfNeeded(vector, parent);
    created.push(vector);
    insertionReference = vector;
  }
  return created;
}

async function applyToRectangle(source: RectangleNode, bevelSize: number, borders: BorderDefinition[]): Promise<{ style: ManagedStyle; selected: SceneNode }> {
  const parent = source.parent;
  if (!canContainChildren(parent)) throw new Error('The layer must belong to an editable container.');
  const base = createAnchoredContour(source, bevelSize, 0, `Bevel · ${source.name}`);
  await copyFullVisual(source, base);
  insertAfter(parent, source, base);
  setAbsoluteIfNeeded(base, parent);
  source.visible = false;

  const borderNodes = await createBorders(source, bevelSize, borders, base);
  const style: ManagedStyle = {
    version: STYLE_VERSION,
    kind: 'rectangle',
    sourceId: source.id,
    bevelSize,
    borders,
    baseId: base.id,
    borderIds: borderNodes.map((vector) => vector.id),
  };
  setStyle(style, [source, base]);
  [base, ...borderNodes].forEach((node) => setAuxiliaryData(node, source.id, 'visual'));
  return { style, selected: base };
}

async function applyToFrame(source: FrameNode, bevelSize: number, borders: BorderDefinition[]): Promise<{ style: ManagedStyle; selected: SceneNode }> {
  const background = createContour(source.width, source.height, bevelSize, 'Bevel background');
  await copySurface(source, background);
  background.x = 0;
  background.y = 0;

  const mask = createContour(source.width, source.height, bevelSize, 'Bevel mask');
  mask.x = 0;
  mask.y = 0;
  await mask.setFillsAsync([{ type: 'SOLID', color: { r: 0, g: 0, b: 0 }, opacity: 1 }]);
  await mask.setStrokesAsync([]);
  mask.isMask = true;

  source.insertChild(0, background);
  source.insertChild(1, mask);
  setAbsoluteIfNeeded(background, source);
  setAbsoluteIfNeeded(mask, source);
  await source.setFillsAsync([]);
  await source.setStrokesAsync([]);
  source.effects = [];

  const borderNodes = await createBorders(source, bevelSize, borders);
  const style: ManagedStyle = {
    version: STYLE_VERSION,
    kind: 'frame',
    sourceId: source.id,
    bevelSize,
    borders,
    backgroundId: background.id,
    maskId: mask.id,
    borderIds: borderNodes.map((vector) => vector.id),
  };
  setStyle(style, [source]);
  [background, mask, ...borderNodes].forEach((node) => setAuxiliaryData(node, source.id, 'visual'));
  return { style, selected: source };
}

async function applyProfile(bevelSize: number, borders: BorderDefinition[]): Promise<void> {
  const validationError = validateProfile(bevelSize, borders);
  if (validationError) throw new Error(validationError);
  const resolved = await resolveTarget();
  if (!resolved.target) throw new Error(resolved.reason ?? 'Select a compatible layer.');
  let source = resolved.target.source;
  if (resolved.target.style) {
    const cleaned = await cleanup(resolved.target.style, true);
    if (!cleaned) throw new Error('The layer could not be restored before updating.');
    source = cleaned;
  }

  const result = source.type === 'RECTANGLE'
    ? await applyToRectangle(source, bevelSize, borders)
    : await applyToFrame(source, bevelSize, borders);
  figma.currentPage.selection = [result.selected];
  post({ type: 'notice', tone: 'success', message: 'Properties applied successfully.' });
  await notifySelection();
}

async function restoreProfile(): Promise<void> {
  const resolved = await resolveTarget();
  if (!resolved.target?.style) throw new Error('Select a layer managed by Extra Properties.');
  const source = await cleanup(resolved.target.style, true);
  if (!source) throw new Error('The original layer could not be found.');
  figma.currentPage.selection = [source];
  post({ type: 'notice', tone: 'success', message: 'The original layer was restored.' });
  await notifySelection();
}

figma.on('selectionchange', () => { void notifySelection(); });
figma.ui.onmessage = async (message: UiToPluginMessage) => {
  try {
    if (message.type === 'ready') await notifySelection();
    if (message.type === 'apply') await applyProfile(message.bevelSize, message.borders);
    if (message.type === 'restore') await restoreProfile();
    if (message.type === 'close') figma.closePlugin();
  } catch (error) {
    post({ type: 'notice', tone: 'error', message: error instanceof Error ? error.message : 'An unexpected error occurred.' });
  }
};

void notifySelection();
