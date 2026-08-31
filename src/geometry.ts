import type { CornerSetting } from './shared';

export interface Point { x: number; y: number; }
export interface Bounds { minX: number; minY: number; maxX: number; maxY: number; }
export interface BevelGeometry { contoursAt(offset: number): Point[][]; bounds(paths: Point[][]): Bounds; }

const EPSILON = 0.00001;

function add(a: Point, b: Point): Point { return { x: a.x + b.x, y: a.y + b.y }; }
function subtract(a: Point, b: Point): Point { return { x: a.x - b.x, y: a.y - b.y }; }
function scale(point: Point, amount: number): Point { return { x: point.x * amount, y: point.y * amount }; }
function cross(a: Point, b: Point): number { return a.x * b.y - a.y * b.x; }
function dot(a: Point, b: Point): number { return a.x * b.x + a.y * b.y; }
function length(point: Point): number { return Math.hypot(point.x, point.y); }
function unit(point: Point): Point | null {
  const magnitude = length(point);
  return magnitude > EPSILON ? scale(point, 1 / magnitude) : null;
}
function rotate(point: Point, radians: number): Point {
  const cosine = Math.cos(radians); const sine = Math.sin(radians);
  return { x: point.x * cosine - point.y * sine, y: point.x * sine + point.y * cosine };
}
function signedArea(points: Point[]): number {
  return points.reduce((area, point, index) => {
    const next = points[(index + 1) % points.length];
    return area + point.x * next.y - next.x * point.y;
  }, 0) / 2;
}
function pointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const a = polygon[index]; const b = polygon[previous];
    const intersects = (a.y > point.y) !== (b.y > point.y)
      && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}
function lineIntersection(point: Point, direction: Point, linePoint: Point, lineDirection: Point): Point | null {
  const denominator = cross(direction, lineDirection);
  if (Math.abs(denominator) <= EPSILON) return null;
  const travel = cross(subtract(linePoint, point), lineDirection) / denominator;
  const result = add(point, scale(direction, travel));
  return Number.isFinite(result.x) && Number.isFinite(result.y) ? result : null;
}
function boundsFor(paths: Point[][]): Bounds {
  const points = paths.flat();
  if (!points.length) throw new Error('The bevel contour has no points.');
  return points.reduce<Bounds>((bounds, point) => ({
    minX: Math.min(bounds.minX, point.x), minY: Math.min(bounds.minY, point.y),
    maxX: Math.max(bounds.maxX, point.x), maxY: Math.max(bounds.maxY, point.y),
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
}

interface Corner {
  beveled: boolean;
  incomingAnchor: Point;
  outgoingAnchor: Point;
  incomingGuide: Point;
  outgoingGuide: Point;
  incomingNormal: Point;
  outgoingNormal: Point;
  incomingStart: Point;
  outgoingStart: Point;
  incomingDirection: Point;
  outgoingDirection: Point;
}

function contourDepth(contour: Point[], allContours: Point[][]): number {
  const sample = contour[0];
  return allContours.reduce((depth, candidate) => candidate === contour || !pointInPolygon(sample, candidate) ? depth : depth + 1, 0);
}

function buildCorners(points: Point[], allContours: Point[][], contourIndex: number, bevelSize: number, spreadAngle: number, innerCornerGuidesOutward: boolean, innerCornerSpreadAngle: number, innerCornerBevelSize: number, onlyRightAngleBevel: boolean, settings: Map<string, CornerSetting>): Corner[] {
  if (points.length < 3) throw new Error('A closed contour needs at least three points.');
  const polygonArea = signedArea(points);
  if (Math.abs(polygonArea) <= EPSILON) throw new Error('A bevel contour cannot have zero area.');
  const isHole = contourDepth(points, allContours) % 2 === 1;
  const clockwise = polygonArea < 0;
  const outwardMultiplier = (clockwise ? -1 : 1) * (isHole ? -1 : 1);
  const outerTargetRadians = spreadAngle * Math.PI / 180;
  const innerTargetRadians = innerCornerSpreadAngle * Math.PI / 180;

  return points.map((current, index) => {
    const previous = points[(index - 1 + points.length) % points.length];
    const next = points[(index + 1) % points.length];
    const incomingDirection = unit(subtract(current, previous));
    const outgoingDirection = unit(subtract(next, current));
    if (!incomingDirection || !outgoingDirection) throw new Error('A bevel contour contains a collapsed segment.');
    const incomingNormal = scale({ x: incomingDirection.y, y: -incomingDirection.x }, outwardMultiplier);
    const outgoingNormal = scale({ x: outgoingDirection.y, y: -outgoingDirection.x }, outwardMultiplier);
    const naturalAngle = Math.atan2(cross(incomingNormal, outgoingNormal), dot(incomingNormal, outgoingNormal));
    if (Math.abs(naturalAngle) < EPSILON) throw new Error('A bevel contour contains a straight-through vertex.');
    const isConcave = cross(incomingDirection, outgoingDirection) * outwardMultiplier < 0;
    const setting = settings.get(`${contourIndex}:${index}`);
    const cornerDegrees = Math.acos(Math.min(1, Math.max(-1, dot(incomingDirection, outgoingDirection)))) * 180 / Math.PI;
    const beveled = setting ? setting.enabled : !onlyRightAngleBevel || Math.abs(cornerDegrees - 90) <= 1;
    const incomingLength = length(subtract(current, previous));
    const outgoingLength = length(subtract(next, current));
    const cut = beveled ? Math.min(Math.max(0, setting?.bevelSize ?? (isConcave ? innerCornerBevelSize : bevelSize)), incomingLength * 0.45, outgoingLength * 0.45) : 0;
    const incomingAnchor = subtract(current, scale(incomingDirection, cut));
    const outgoingAnchor = add(current, scale(outgoingDirection, cut));
    const targetRadians = setting ? setting.spreadAngle * Math.PI / 180 : (isConcave ? innerTargetRadians : outerTargetRadians);
    const desiredAngle = Math.sign(naturalAngle) * targetRadians;
    const rotation = (naturalAngle - desiredAngle) / 2;
    // At concave corners, the two guide rays must open into the notch rather
    // than close into the filled shape, so their symmetric rotation reverses.
    const guideRotation = isConcave && (setting?.guidesOutward ?? innerCornerGuidesOutward) ? -rotation : rotation;
    return {
      beveled,
      incomingAnchor,
      outgoingAnchor,
      incomingGuide: rotate(incomingNormal, guideRotation),
      outgoingGuide: rotate(outgoingNormal, -guideRotation),
      incomingNormal,
      outgoingNormal,
      incomingStart: previous,
      outgoingStart: current,
      incomingDirection,
      outgoingDirection,
    };
  });
}

function contourAtOffset(corners: Corner[], offset: number): Point[] {
  const result: Point[] = [];
  for (let index = 0; index < corners.length; index += 1) {
    const corner = corners[index];
    const nextCorner = corners[(index + 1) % corners.length];
    const outgoingLinePoint = add(corner.outgoingStart, scale(corner.outgoingNormal, offset));
    const outgoingPoint = corner.beveled
      ? lineIntersection(corner.outgoingAnchor, corner.outgoingGuide, outgoingLinePoint, corner.outgoingDirection)
      : lineIntersection(add(corner.incomingStart, scale(corner.incomingNormal, offset)), corner.incomingDirection, outgoingLinePoint, corner.outgoingDirection);
    const incomingLinePoint = add(nextCorner.incomingStart, scale(nextCorner.incomingNormal, offset));
    const incomingPoint = nextCorner.beveled
      ? lineIntersection(nextCorner.incomingAnchor, nextCorner.incomingGuide, incomingLinePoint, nextCorner.incomingDirection)
      : lineIntersection(incomingLinePoint, nextCorner.incomingDirection, add(nextCorner.outgoingStart, scale(nextCorner.outgoingNormal, offset)), nextCorner.outgoingDirection);
    if (!outgoingPoint || !incomingPoint) throw new Error('The bevel guide cannot intersect an offset edge.');
    result.push(outgoingPoint, incomingPoint);
  }
  const compact = result.filter((point, index) => index === 0 || length(subtract(point, result[index - 1])) > EPSILON);
  if (compact.length > 1 && length(subtract(compact[0], compact[compact.length - 1])) <= EPSILON) compact.pop();
  if (compact.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) throw new Error('The bevel contour contains invalid coordinates.');
  return compact;
}

export function buildBevelGeometry(contours: Point[][], bevelSize: number, spreadAngle: number, innerCornerGuidesOutward = true, innerCornerSpreadAngle = spreadAngle, innerCornerBevelSize = bevelSize, onlyRightAngleBevel = false, cornerSettings: CornerSetting[] = []): BevelGeometry {
  if (!Number.isFinite(bevelSize) || bevelSize < 0) throw new Error('Bevel must be a number greater than or equal to 0.');
  if (!Number.isFinite(innerCornerBevelSize) || innerCornerBevelSize < 0) throw new Error('Inner corner bevel must be a number greater than or equal to 0.');
  if (!Number.isFinite(spreadAngle) || spreadAngle < 5 || spreadAngle > 175) throw new Error('Bevel spread angle must be between 5° and 175°.');
  if (!Number.isFinite(innerCornerSpreadAngle) || innerCornerSpreadAngle < 5 || innerCornerSpreadAngle > 175) throw new Error('Inner corner spread angle must be between 5° and 175°.');
  const cleaned = contours.map((contour) => contour.filter((point, index) => index === 0 || length(subtract(point, contour[index - 1])) > EPSILON));
  if (cleaned.some((contour) => contour.length < 3)) throw new Error('A bevel contour needs at least three points.');
  const settings = new Map(cornerSettings.map((setting) => [setting.id, setting]));
  const corners = cleaned.map((contour, index) => buildCorners(contour, cleaned, index, bevelSize, spreadAngle, innerCornerGuidesOutward, innerCornerSpreadAngle, innerCornerBevelSize, onlyRightAngleBevel, settings));
  const contoursAt = (offset: number) => corners.map((contour) => contourAtOffset(contour, offset));
  contoursAt(0);
  return { contoursAt, bounds: boundsFor };
}

export function translatePaths(paths: Point[][], dx: number, dy: number): Point[][] {
  return paths.map((path) => path.map((point) => ({ x: point.x + dx, y: point.y + dy })));
}

export function pathData(paths: Point[][]): string {
  return paths.map((path) => `M ${path.map((point) => `${point.x} ${point.y}`).join(' L ')} Z`).join(' ');
}
