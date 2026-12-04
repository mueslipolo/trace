// The API of src/trace.js (require('trace-diagrams')); the model and the drawing are described in engine/types.d.ts.
import type { CompileOptions, CompileResult, Drawing, Faults, Measure, Model, TraceError } from './engine/types';
export type { CompileOptions, CompileResult, Drawing, Faults, Measure, Model, TraceError };

/** The version of Trace (package.json's), written on the tuned lines it finds. */
export const TRACE_VERSION: string;

/**
 * A diagram's text to a drawing. measure: text widths (measureText, the engine's own, is the same in Node and in a
 * page); ELK: elkjs's constructor (require('elkjs/lib/elk.bundled.js'), or the ELK global in a page).
 * Errors come back in `errors`, each with its line and what to write instead.
 */
export function compile(src: string, measure: Measure, ELK: unknown, opts?: CompileOptions): Promise<CompileResult>;
/** Text widths in Inter (a table of its advance widths), the measure every page and tool uses. */
export function measureText(text: string, font: string): number;
/** The model of a diagram's text, with its errors. */
export function parse(src: string): Model & { errors: TraceError[] };
/** A drawing (compile's rm) as SVG markup. */
export function render(rm: Drawing, opts?: { standalone?: boolean; theme?: 'light' | 'dark' | null; idPrefix?: string }): string;
/** How clear a drawing reads: lower is clearer (docs/how-scoring-works.md). */
export function drawingCost(rm: Drawing): number;
/** The rules every drawing keeps, counted: 0 everywhere is a sound drawing. */
export function drawingFaults(rm: Drawing): Faults;

/** One face of a font a standalone SVG draws with, and the characters it draws in it. */
export interface FontFace { family: string; weight: number; italic: boolean; text: string }
/** The faces an SVG of the engine draws text with. */
export function fontFaces(svg: string): FontFace[];
/** @font-face rules for one family, from URLs (data: URLs to carry the font in the SVG). */
export function fontFaceCSS(family: string, faces: { weight: number; italic: boolean; url: string }[]): string;
/**
 * The SVG with its fonts in it: load(family, faces) gives the @font-face rules for one family (fontFaceCSS), or ''
 * to leave that family to the reader's fonts.
 */
export function embedFonts(svg: string, load: (family: string, faces: FontFace[]) => Promise<string>): Promise<string>;

/** The genetic search behind npm run tune: the clearest tuned line found, or '' when the engine is already clearest. */
export function tuneLayout(src: string, measure: Measure, ELK: unknown, opts?: { time?: number; pop?: number; gens?: number; random?: () => number; stop?: () => boolean; onProgress?: (p: { gen: number; best: number; before: number; tried: number; line: string }) => void }): Promise<{ line: string; before: number; after: number; tried: number }>;
/** The text without its tuned line. */
export function withoutTuned(src: string): string;
/** The text with a tuned line at its end. */
export function withTuned(src: string, line: string): string;
/** A node line with an icon added or replaced, or null when the line is not a node. */
export function withIcon(line: string, name: string): string | null;

/** The CSS of a drawing shown in a page, under a selector of the page's (one palette: PALETTE.light or .dark). */
export function diagramCSS(palette: object, scope: string): string;
/** The CSS a standalone SVG carries. */
export function standaloneCSS(theme?: 'light' | 'dark' | null): string;
export const PALETTE: { light: object; dark: object };
/** The hand fonts of style hand, each with the scale that gives its words the room Inter's take. */
export const HAND_FONTS: Record<string, { scale: number; bold?: boolean }>;
