export type Paper = 'dots' | 'grid' | 'lines' | 'plain';

interface Base {
  id: string;
  /** Note this item points to; items sharing `lg` form one ink link. */
  link?: string;
  lg?: string;
  /** Typed caption, so handwriting can be found by search. */
  label?: string;
}
/** `p` is flat: x, y, pressure, x, y, pressure... in world units. */
export interface Stroke extends Base { t: 'stroke'; tool: 'pen' | 'marker'; c: string; w: number; p: number[]; sim?: boolean }
export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'arrow';
/** For line and arrow, w/h are the signed vector to the end point. */
export interface Shape extends Base { t: 'shape'; kind: ShapeKind; x: number; y: number; w: number; h: number; c: string; sw: number; fill?: boolean }
/** Card and doc heights are measured from their content. */
export interface Card extends Base { t: 'card'; x: number; y: number; w: number; h: number; text: string; c: string }
export interface Doc extends Base { t: 'doc'; x: number; y: number; w: number; h: number }
export interface Picture extends Base { t: 'image'; x: number; y: number; w: number; h: number; src: string }
export interface Portal extends Base { t: 'note'; x: number; y: number; w: number; h: number; note: string }
/** One page of a PDF kept in assets/. Page numbers start at 1. */
export interface PdfPage extends Base { t: 'pdf'; x: number; y: number; w: number; h: number; src: string; page: number }
export interface Edge extends Base { t: 'edge'; from: string; to: string; c: string }

export type BoxItem = Card | Doc | Picture | Portal | PdfPage;
export type Item = Stroke | Shape | BoxItem | Edge;
/** A recognised line of handwriting; `k` identifies the strokes it came from. */
export interface InkLine { k: string; text: string; conf: number; x: number; y: number; w: number; h: number }
/** A named spot on the canvas. */
export interface Place { name: string; x: number; y: number; z: number }
export interface Board { version: 1; paper: Paper; items: Item[]; docHidden?: boolean; ocr?: InkLine[]; places?: Place[] }
export interface Box { x: number; y: number; w: number; h: number }

export interface Rev { md: string; ink: string }
export interface NoteData { path: string; md: string; board: Board; rev: Rev }
export interface NoteInfo {
  path: string; mtime: number; tags: string[]; links: string[];
  strokes: number; items: number; excerpt: string; done: number; tasks: number;
}
export interface Index { vault: string; encrypted: boolean; notes: NoteInfo[] }
export interface Task { path: string; n: number; text: string; done: boolean; due?: string }
export interface Version { at: number }
export interface Trashed { at: number; path: string }
export interface SyncState { url: string; user: string; auto: boolean; last?: number; error?: string; running: boolean }
export interface Status { vault: string; state: 'plain' | 'locked' | 'open'; model: boolean; sync: SyncState | null }
export interface SyncResult { sent: number; received: number; removed: number; merged: number; conflicts: string[] }
export interface Hit { path: string; snippet: string }
export type MapLayout = Record<string, [number, number]>;

export const emptyBoard = (): Board => ({ version: 1, paper: 'dots', items: [] });
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
