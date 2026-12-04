import type { TraceError } from '../src/trace';

export interface RenderOptions {
  /** one theme; without it an SVG follows the reader's light or dark setting, and a PNG is light */
  theme?: 'light' | 'dark' | null;
  format?: 'svg' | 'png';
  /** carry the fonts in the SVG (true): it reads the same where they are not installed, offline too */
  fonts?: boolean;
  /** a PNG's scale (1.5) */
  zoom?: number;
  /** lines put before the author's text, taken off the line numbers reported */
  lineOffset?: number;
}
export interface Rendered { errors: TraceError[]; warnings: string[]; title?: string; svg?: string; png?: Buffer }

/** A diagram's text to a standalone SVG (its fonts in it) or a PNG. Nothing is drawn when there are errors. */
export function renderTrace(text: string, options?: RenderOptions): Promise<Rendered>;
/** The same as an <img> for an HTML page (or the text and its errors, when it cannot be drawn). */
export function traceImg(text: string, options?: RenderOptions): Promise<Rendered & { html: string }>;
/** A diagram that cannot be drawn, as HTML: what to write instead, line by line, and its text. */
export function errorHtml(text: string, errors: TraceError[]): string;
