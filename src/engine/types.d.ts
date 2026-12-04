// The engine's types, for the type check (npm run types, and in npm test): what parse makes (the model), what the
// layout makes (the drawing), what compile returns. The modules name them in JSDoc: @param {Drawing} rm, with
// `import('./types').Drawing` (or '../types' from tidy/ and place/). Not part of src/trace.js.

// ---- what a page inlines before the engine, and what Node lends it ----------------------------------------------
declare global {
  const LUCIDE_CORE: Record<string, string>;
  const LUCIDE_NAMES: string[];
  const LOGO_CORE_DATA: Record<string, { t: string; d: string }>;
  const LOGO_NAME_LIST: string[];
  const INTER_METRICS: any;
  const require: ((id: string) => any) | undefined;
  const process: { env: Record<string, string | undefined>; versions?: { node?: string } } | undefined;
  const module: { exports: any } | undefined;
}

// ---- the model: the diagram as written ------------------------------------------------------------------------
export interface Item { type: 'node' | 'frame' | 'group' | 'lane' | string; id?: string; parent?: Container | null; items?: Item[]; line?: number }
export interface Container extends Item { items: Item[]; title?: string; tags?: string[]; kind?: string; swim?: boolean }

/** A box, as declared (kind, text, tags), then sized (w, h) and, in a drawing, placed (x, y). */
export interface ModelNode extends Item {
  type: 'node'; id: string; kind: string; name: string; note: string; tags: string[]; parent: Container | null; line: number;
  icon?: string; implicit?: boolean; logo?: string;
  // sized
  w?: number; h?: number; nameLines?: string[]; noteWritten?: string; noteLines?: string[]; textH?: number; _nameW?: number; padX?: number;
  iconMarkup?: string | null; logoD?: string | null; logoMain?: boolean; logoSmall?: boolean; markW?: number; rx?: number; ry?: number;
  // placed
  x?: number; y?: number; span?: any; ports?: any[];
  // a table (data models)
  cols?: { name: string; type?: string; marks: string[] }[]; parentsN?: number; childrenN?: number; headH?: number; rowH?: number; rowTop?: number; footH?: number;
  // a junction (a bus drawn as a bar)
  junction?: string; barV?: boolean; barLine?: [Point, Point]; barPieces?: [Point, Point][]; barCurves?: [Point, Point, Point][]; barDots?: Point[];
  [more: string]: any;
}

/** A link, as written: its ends, its kind of line, its label and tags. */
export interface ModelEdge {
  a: string; b: string; op: string; label: string; tags: string[]; dashed: boolean; start: boolean; end: boolean; line: number; i?: number;
  labelStart?: string; labelEnd?: string; lab?: { w: number; h: number; lines?: string[] } | null; labS?: any; labE?: any;
  rail?: any; railFrom?: boolean; lifeline?: boolean; divider?: boolean; intra?: boolean; align?: boolean; stub?: any;
  [more: string]: any;
}

/** A zone, as written: its title, colour tags and what it holds. */
export interface ModelFrame extends Container { type: 'frame'; id: string; title: string; tags: string[]; line: number; textW?: number; titleW?: number; side?: string; spanSide?: boolean; logo?: string;
  /** a lane (swimlane): a band the whole length of the diagram */
  swim?: boolean }

export interface Model {
  mode: 'flow' | 'sequence' | string; direction: string; directionSet?: number; spacing: number; gather: number;
  title: string; caption: string[]; titleBlock: any[]; titleBlockCorner: string; titlePlace: string; sheet: boolean; style: string; handFont?: string;
  nodes: Map<string, ModelNode>; frames: Map<string, ModelFrame>; rails: Map<string, any>; groups: any[]; edges: ModelEdge[]; root: Container;
  keys: any[]; marks: any[]; aligns: any[]; sameSize: any[]; events: any[]; parseNotes: any[]; annotations: any[]; noteStyle: string;
  errors: TraceError[]; tuned?: any; tree?: number; treeShape?: boolean;
  /** a journey line (its line number): the steps numbered; swim: the diagram has lanes */
  journey?: number; swim?: boolean;
  [more: string]: any;
}

// ---- the drawing: the model laid out --------------------------------------------------------------------------
export interface Point { x: number; y: number }

/** A zone in the drawing: its model zone (f), its box, and where its title goes. */
export interface DrawnFrame {
  f: ModelFrame; x: number; y: number; w: number; h: number; depth?: number; widen?: any;
  titleCorner?: string; titleSide?: string; titleTurn?: string; titleLevel?: boolean; titleEdge?: any; titleFit?: any; titleBottom?: boolean; titleLeft?: boolean;
  [more: string]: any;
}

/** A link in the drawing: its model link (e), its route (pts, or bez for a curve), its label's place, its bus. */
export interface DrawnLink {
  e: ModelEdge; pts: Point[] | null; bez?: Point[]; lab?: { x: number; y: number; anchor?: string; [more: string]: any } | null;
  merged?: boolean; mergeHub?: string; mergeRep?: boolean;
  [more: string]: any;
}

/** What the layout returns and every tidy-up step changes in place. */
export interface Drawing {
  model: Model; nodes: ModelNode[]; frames: DrawnFrame[]; edges: DrawnLink[]; width: number; height: number;
  rails?: any[]; notes?: any[]; joins?: Point[]; head?: any; annot?: any; folded?: boolean;
  /** the steps the safety net took back, and why (a test asks that there are none) */
  undone?: string[];
  [more: string]: any;
}

/** The faults no drawing may have (drawingFaults): a count of each. */
export interface Faults { boxes: number; zoneOverBox: number; zones: number; through: number; slanted: number; hug: number }

// ---- compile ---------------------------------------------------------------------------------------------------
/** a problem in the text: its line, and what to write instead */
export interface TraceError { line: number; msg: string }

/** Text widths: (text, a CSS font such as '600 13px Inter, sans-serif') to px; measureText is the engine's own. */
export type Measure = (text: string, font: string) => number;

export interface CompileOptions { idPrefix?: string; lineOffset?: number; off?: string[]; quick?: boolean; onStage?: (name: string, rm: Drawing) => void; [more: string]: any }

export interface CompileResult {
  model: Model; rm: Drawing; errors: TraceError[]; warnings?: string[]; svg?: string;
  /** true when the text holds nothing to draw */
  empty?: boolean;
  /** the SVG as a file of its own, its CSS in it: light or dark, or following the reader's settings */
  standalone?: (theme?: 'light' | 'dark') => string;
}
