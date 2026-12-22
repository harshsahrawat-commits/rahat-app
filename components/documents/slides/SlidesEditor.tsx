"use client";

/**
 * Rahat's slide editor (the slides plan, section 9 of docs/documents-plan.md,
 * pull request 2; Harsh's answer to Q1 of 11 November 2026): what PowerPoint
 * and Google Slides give, cut to version 1. The slides down the left, the
 * slide being edited beside them, its speaker notes below. A slide starts
 * from a layout, and every box on it can still be dragged and resized; no
 * shapes, arrows or rotating.
 *
 * Slides are added in a layout, duplicated, hidden from a show, deleted (never
 * the last) and reordered by dragging them in the list, or with Alt and the
 * arrow keys. A box is selected with a click or Tab, typed in with a second
 * click, a double click or Enter (a table cell by cell: SlideTable.tsx, with
 * its rows, columns and heading row changed from the toolbar), moved by
 * dragging or with the arrow keys
 * (Shift for bigger steps), resized from its handles or with Alt and the
 * arrow keys, restacked and deleted. Ctrl+C, Ctrl+X, Ctrl+V and Ctrl+D copy,
 * cut, paste and duplicate the slide or the box in hand, also from one deck
 * into another; Ctrl+Z and Ctrl+Y take back and bring back any change outside
 * a box being typed in (lib/slides/edit.ts, each change a new deck).
 *
 * The editor holds no rules about who may edit, the lock or saving: the
 * document page passes `editable`, hands `onChange` to the saving line, and
 * reads the deck through the handle when it saves, as it does the document
 * editor's and the sheet's. Theme puts the deck into the school's own theme
 * (the school's logo and name from its letterhead, its documents' font and
 * the admin's heading colour) or one of the four plain ones, in Calibri's
 * twin. Picture puts a picture on the slide, or into a place waiting for
 * one, from the computer (resized, then kept as a file in the school's store:
 * picture.ts) or from the person's Workspace; the deck keeps the file's id,
 * and the editor draws it from a short-lived link the page fetches for it
 * (SlidePictures). A chart is a copy of what one of the person's sheets'
 * charts shows, with Update chart to copy it again (lib/slides/
 * chart.ts), drawn by the sheet's own chart drawing.
 *
 * Present (pull request 4), for whoever may open the deck, editing or not,
 * shows it on the whole screen from the slide in view (Ctrl+Enter), or from
 * the beginning (Ctrl+Shift+Enter), hidden slides skipped (SlideShow.tsx,
 * lib/slides/show.ts); when it ends, the editor shows the slide it ended on.
 */

import "./slides.css";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import {
  ArrowDown,
  ArrowUp,
  BetweenHorizontalEnd,
  BetweenVerticalEnd,
  BarChart3,
  BringToFront,
  ChevronDown,
  ChevronLeft,
  Columns3,
  Copy,
  Eye,
  EyeOff,
  ImageIcon,
  LayoutTemplate,
  MessageSquare,
  Palette,
  PanelTop,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  Rows3,
  SendToBack,
  Sheet,
  Table,
  Trash,
  Type,
  Undo2,
} from "lucide-react";
import SlideText, { SlideTextTools, type SlideTextEditor } from "@/components/documents/editor/SlideText";
import { Divider, ICON, ToolButton } from "@/components/documents/editor/Toolbar";
import {
  addBox,
  addSlide,
  changeBox,
  deleteBox,
  deleteSlide,
  duplicateSlide,
  emptyDeck,
  moveSlide,
  pasteBoxes,
  pasteSlides,
  restackBox,
  setHidden,
  setLayout,
  setNotes,
  setTheme,
  shownSlides,
} from "@/lib/slides/edit";
import { clearOf, moveArea, NEW_CHART_AREA, NEW_PICTURE_AREA, nudge, pictureRatio, placedPicture, resizeArea, type Area, type Handle } from "@/lib/slides/geometry";
import { LAYOUTS, NEW_TABLE, newSlide, TABLE_SIZE, type LayoutId } from "@/lib/slides/layouts";
import { fontStack } from "@/lib/documents/fonts";
import { THEME_NAMES, themeLook, type SchoolBrand } from "@/lib/slides/look";
import {
  checkDeck,
  deckPictureFiles,
  MAX_BOXES,
  MAX_NOTES_CHARS,
  MAX_ALT_CHARS,
  MAX_SLIDES,
  MAX_TABLE_COLS,
  MAX_TABLE_ROWS,
  newSlideId,
  THEMES,
  type Box,
  type ChartBox,
  type Deck,
  type Slide,
  type TableBox,
} from "@/lib/slides/model";
import { presentKey, showStart, type ShowAt } from "@/lib/slides/show";
import { addColumn, addRow, deleteColumn, deleteRow, setCell, setHeader } from "@/lib/slides/table";
import { slideTitle, textFromLines } from "@/lib/slides/text";
import { useDeleteConfirm } from "@/components/app/ConfirmDelete";
import { SLIDES_WORDS as w } from "@/lib/slides/words";
import SheetChart from "@/components/documents/sheet/SheetChart";
import { drawnChart, filledChart, sameChartSource, type SheetChartChoice } from "@/lib/slides/chart";
import SlideShow from "./SlideShow";
import SlideTable, { cellUnder, type CellAt } from "./SlideTable";
import { prepareSlidePicture, SLIDE_PICTURE_TYPES } from "./picture";
import SlideView, { BoxContents, boxPlace, BrandMarks, slideHeight, SlidePictures, textStyle, type PictureLinks } from "./SlideView";

/**
 * How the slide editor reaches the school's store for a deck's pictures, which
 * the document page wires to its server actions: links to show pictures the
 * person may read, and, while editing, sending a picture from the computer
 * and listing the pictures in their Workspace.
 */
export type SlidePicturesApi = {
  links: (fileIds: string[]) => Promise<Record<string, string>>;
  add?: (picture: { blob: Blob; type: "image/png" | "image/jpeg"; name: string }) => Promise<{ ok: true; fileId: string; url: string } | { ok: false; error: string }>;
  workspace?: () => Promise<{ ok: true; value: { fileId: string; title: string; url: string }[] } | { ok: false; error: string }>;
};

/**
 * How the slide editor reaches the person's sheets for a chart, which the
 * document page wires to its server actions: the sheets they may open, and
 * what each chart of one shows now (lib/slides/chart.ts).
 */
export type SlideChartsApi = {
  sheets: () => Promise<{ ok: true; value: { documentId: string; title: string }[] } | { ok: false; error: string }>;
  charts: (documentId: string) => Promise<{ ok: true; value: { title: string; charts: SheetChartChoice[] } } | { ok: false; error: string }>;
};

/** What the document page asks of the slide editor, as of the document editor and the sheet. */
export type SlidesHandle = {
  /** The deck as it stands, to save it. */
  getBody: () => Deck;
  /** Shows another version (an older one, or a colleague's newest), leaving Undo empty. */
  setBody: (body: unknown) => void;
  /** Takes in a version saved already (Rahat's), as one step Undo takes back; false when it is not a deck. */
  takeBody: (body: unknown) => boolean;
  /** Holds the deck still while Rahat answers, or lets go. */
  hold: (on: boolean) => void;
  /** The slide in view, for a comment: its id as the anchor, and its number and title to show. */
  selection: () => { block?: string; quote: string } | null;
  focus: () => void;
};

type Props = {
  /** The deck the editor opens with. Later changes come through setBody. */
  body: unknown;
  editable: boolean;
  /** The presentation's title, so a screen reader names it. */
  label: string;
  /** The school's documents' font, as a CSS font list, for the school's own theme; the plain themes use Calibri's twin. */
  font: string;
  /** The school theme's heading colour (documents' settings), or null for Rahat's own. */
  headingColour?: string | null;
  /** The school's name and logo from its letterhead, which the school's own theme carries on its slides. */
  brand?: SchoolBrand | null;
  /** Called after each change the person makes; the page reads the deck through the handle when it saves. */
  onChange?: () => void;
  onReady?: (handle: SlidesHandle) => void;
  /** The slides an open comment is about, marked in the list. */
  commented?: string[];
  /** The deck's pictures in the school's store; without it pictures show as their places. */
  pictures?: SlidePicturesApi | null;
  /** The person's sheets, to add a chart from while editing; without it Chart is not offered. */
  charts?: SlideChartsApi | null;
};

/** The layouts a new slide can take, in the order PowerPoint lists its own. */
const LAYOUT_CHOICES: LayoutId[] = ["title", "title-points", "two-columns", "picture-words", "table", "chart", "section", "blank"];
/** A picture's link lasts ten minutes (FILE_LINK_SECONDS); the editor asks for fresh ones before then. */
const LINKS_REFRESH_MS = 8 * 60_000;
const HISTORY = 100;
/** The plain themes' font: Calibri where the computer has it, Rahat's twin of it otherwise (docs/documents-plan.md, section 9). */
const PLAIN_FONT = fontStack("carlito");
const THUMB_W = 152;
const MENU_W = 128;

/** What Ctrl+C or Ctrl+X last took, kept while the tab is open so it pastes into another deck too. */
let clipboard: { slides: Slide[] } | { boxes: Box[] } | null = null;

const HANDLES: { h: Handle; at: CSSProperties; cursor: string }[] = [
  { h: "nw", at: { left: 0, top: 0 }, cursor: "nwse-resize" },
  { h: "n", at: { left: "50%", top: 0 }, cursor: "ns-resize" },
  { h: "ne", at: { left: "100%", top: 0 }, cursor: "nesw-resize" },
  { h: "e", at: { left: "100%", top: "50%" }, cursor: "ew-resize" },
  { h: "se", at: { left: "100%", top: "100%" }, cursor: "nwse-resize" },
  { h: "s", at: { left: "50%", top: "100%" }, cursor: "ns-resize" },
  { h: "sw", at: { left: 0, top: "100%" }, cursor: "nesw-resize" },
  { h: "w", at: { left: 0, top: "50%" }, cursor: "ew-resize" },
];

/** A slide's title: the words of its first title box, or null. */
const isMod = (e: KeyboardEvent) => e.metaKey || e.ctrlKey;
const key = (e: KeyboardEvent) => e.key.toLowerCase();

export default function SlidesEditor({ body, editable, label, font: schoolFont, headingColour = null, brand: schoolBrand = null, onChange, onReady, commented = [], pictures = null, charts = null }: Props) {
  const ids = useId();
  const [start] = useState(() => checkDeck(body));
  const broken = !start.ok;
  const [deck, setDeck] = useState<Deck>(() => (start.ok ? start.deck : emptyDeck()));
  const deckNow = useRef(deck);
  const past = useRef<Deck[]>([]);
  const future = useRef<Deck[]>([]);
  const mergeKey = useRef<string | null>(null);
  const [, setHistoryTick] = useState(0);
  const [currentId, setCurrentId] = useState(deck.slides[0]!.id);
  const [selected, setSelected] = useState<string | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const typingTurn = useRef(0);
  const [textEditor, setTextEditor] = useState<SlideTextEditor | null>(null);
  // A table being typed in: the cell it opened in, the cell the cursor is in now, and a count that opens it again after its shape changes.
  const [tableStart, setTableStart] = useState<CellAt>({ r: 0, c: 0 });
  const [cellAt, setCellAt] = useState<CellAt | null>(null);
  const [shapeTurn, setShapeTurn] = useState(0);
  const [held, setHeld] = useState(false);
  const [menu, setMenu] = useState<"new" | "layout" | "theme" | "picture" | "chart" | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  /** Where Present started the show, while it is on. */
  const [showing, setShowing] = useState<ShowAt | null>(null);
  const draggedSlide = useRef<string | null>(null);
  const changed = useRef(onChange);
  changed.current = onChange;

  const canChange = editable && !held && !broken;
  const { askDelete, deleteDialog } = useDeleteConfirm(canChange);
  const at = Math.max(0, deck.slides.findIndex((s) => s.id === currentId));
  const slide = deck.slides[at]!;
  const current = useRef(slide.id);
  current.current = slide.id;
  const look = useMemo(() => themeLook(deck.theme, headingColour), [deck.theme, headingColour]);
  const isSchool = deck.theme === "school";
  const font = isSchool ? schoolFont : PLAIN_FONT;
  const brand = isSchool ? schoolBrand : null;

  // ─── Pictures' links ─────────────────────────────────────────────────────────

  const [links, setLinks] = useState<ReadonlyMap<string, string>>(() => new Map());
  const asked = useRef(new Set<string>());
  const picturesApi = useRef(pictures);
  picturesApi.current = pictures;
  const pictureKey = useMemo(() => deckPictureFiles(deck).join(","), [deck]);

  const fetchLinks = useCallback((ids: string[]) => {
    const api = picturesApi.current;
    if (!api || ids.length === 0) return;
    for (const id of ids) asked.current.add(id);
    api.links(ids).then(
      (got) =>
        setLinks((now) => {
          const next = new Map(now);
          for (const [id, url] of Object.entries(got)) next.set(id, url);
          return next;
        }),
      () => {
        for (const id of ids) asked.current.delete(id);
      },
    );
  }, []);

  // Links for the pictures new to the deck, and fresh ones for all of them before the old run out.
  useEffect(() => {
    const ids = pictureKey ? pictureKey.split(",") : [];
    fetchLinks(ids.filter((id) => !asked.current.has(id)));
    const timer = setInterval(() => fetchLinks(ids), LINKS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [pictureKey, fetchLinks]);

  const lastExpired = useRef(new Map<string, number>());
  const pictureLinks = useMemo<PictureLinks>(
    () => ({
      src: (id) => links.get(id) ?? null,
      expired: (id) => {
        // A picture that truly can't be shown is asked for again once a minute at most.
        if (Date.now() - (lastExpired.current.get(id) ?? 0) < 60_000) return;
        lastExpired.current.set(id, Date.now());
        fetchLinks([id]);
      },
    }),
    [links, fetchLinks],
  );
  const commentedSet = useMemo(() => new Set(commented), [commented]);

  const stage = useRef<HTMLDivElement>(null);
  const stageFrame = useRef<HTMLDivElement>(null);
  const thumbs = useRef(new Map<string, HTMLButtonElement | null>());
  const [stageW, setStageW] = useState(640);
  const stageH = slideHeight(stageW);
  const scale = stageW / 960;

  useEffect(() => {
    const el = stageFrame.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => setStageW(Math.max(240, Math.floor(el.clientWidth)));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // A slide that is gone (taken back, or another version shown) gives way to the first.
  useEffect(() => {
    if (slide.id !== currentId) setCurrentId(slide.id);
  }, [slide.id, currentId]);

  // Not editing any more (done, let go, or Rahat answering): nothing selected, nothing typed in.
  useEffect(() => {
    if (canChange) return;
    setSelected(null);
    setTyping(null);
    setMenu(null);
  }, [canChange]);

  const show = useCallback((next: Deck) => {
    deckNow.current = next;
    setDeck(next);
  }, []);

  /** A change the person made: one step for Undo (consecutive steps with the same merge key are one), then saved. */
  const commit = useCallback(
    (next: Deck, merge: string | null = null) => {
      const now = deckNow.current;
      if (next === now) return;
      if (merge === null || merge !== mergeKey.current) {
        past.current.push(now);
        if (past.current.length > HISTORY) past.current.shift();
      }
      future.current = [];
      mergeKey.current = merge;
      show(next);
      setHistoryTick((t) => t + 1);
      changed.current?.();
    },
    [show],
  );

  const step = (from: RefObject<Deck[]>, to: RefObject<Deck[]>) => {
    const deckThen = from.current.pop();
    if (!deckThen) return;
    to.current.push(deckNow.current);
    mergeKey.current = null;
    setTyping(null);
    show(deckThen);
    setHistoryTick((t) => t + 1);
    changed.current?.();
  };
  const undo = () => step(past, future);
  const redo = () => step(future, past);

  const announced = useRef(false);
  useEffect(() => {
    if (!onReady || announced.current) return;
    announced.current = true;
    onReady({
      getBody: () => deckNow.current,
      setBody: (b) => {
        const checked = checkDeck(b);
        if (!checked.ok) return;
        setTyping(null);
        past.current = [];
        future.current = [];
        mergeKey.current = null;
        show(checked.deck);
        setHistoryTick((t) => t + 1);
      },
      takeBody: (b) => {
        const checked = checkDeck(b);
        if (!checked.ok) return false;
        setTyping(null);
        past.current.push(deckNow.current);
        future.current = [];
        mergeKey.current = null;
        show(checked.deck);
        setHistoryTick((t) => t + 1);
        return true;
      },
      hold: (on) => setHeld(on),
      selection: () => {
        const d = deckNow.current;
        const i = d.slides.findIndex((s) => s.id === current.current);
        if (i === -1) return null;
        return { block: d.slides[i]!.id, quote: w.commentOn(i + 1, slideTitle(d.slides[i]!)) };
      },
      focus: () => stage.current?.focus(),
    });
  }, [onReady, show]);

  // ─── Slides ────────────────────────────────────────────────────────────────

  const go = (slideId: string, focusThumb = false) => {
    setCurrentId(slideId);
    setSelected(null);
    setTyping(null);
    if (focusThumb) requestAnimationFrame(() => thumbs.current.get(slideId)?.focus());
  };

  const focusStage = () => requestAnimationFrame(() => stage.current?.focus({ preventScroll: true }));

  /**
   * Present: full screen is asked for here, while the press still counts as
   * the person's own (browsers allow it only then), and the show is drawn
   * over the page whether or not it is granted.
   */
  const present = (from: "here" | "start") => {
    const start = showStart(deckNow.current, from === "here" ? current.current : null);
    if (!start || broken) return;
    setMenu(null);
    setTyping(null);
    const root = document.documentElement;
    if (!document.fullscreenElement && typeof root.requestFullscreen === "function") void root.requestFullscreen().catch(() => {});
    setShowing(start);
  };

  const newSlideIn = (layout: LayoutId) => {
    setMenu(null);
    focusStage();
    const made = addSlide(deckNow.current, layout, current.current);
    if (!made.slideId) return;
    commit(made.deck);
    go(made.slideId);
  };

  const duplicate = () => {
    const made = duplicateSlide(deckNow.current, current.current);
    if (!made.slideId) return;
    commit(made.deck);
    go(made.slideId);
  };

  const removeSlide = (slideId: string) => {
    const d = deckNow.current;
    const i = d.slides.findIndex((s) => s.id === slideId);
    const next = deleteSlide(d, slideId);
    if (next === d) return;
    commit(next);
    if (slideId === current.current) go(next.slides[Math.min(i, next.slides.length - 1)]!.id);
  };

  const move = (slideId: string, by: number) => {
    const i = deckNow.current.slides.findIndex((s) => s.id === slideId);
    commit(moveSlide(deckNow.current, slideId, i + by));
  };

  const paste = () => {
    if (!clipboard) return;
    if ("slides" in clipboard) {
      const made = pasteSlides(deckNow.current, clipboard.slides, current.current);
      if (!made.slideId) return;
      commit(made.deck);
      go(made.slideId);
      return;
    }
    const made = pasteBoxes(deckNow.current, current.current, clipboard.boxes);
    if (made.boxIds.length === 0) return;
    commit(made.deck);
    setSelected(made.boxIds[0]!);
  };

  const listKey = (e: KeyboardEvent<HTMLButtonElement>, i: number, s: Slide) => {
    const d = deckNow.current;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !e.altKey) {
      e.preventDefault();
      const to = d.slides[i + (e.key === "ArrowDown" ? 1 : -1)];
      if (to) go(to.id, true);
      return;
    }
    if (!canChange) return;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && e.altKey) {
      e.preventDefault();
      move(s.id, e.key === "ArrowDown" ? 1 : -1);
      requestAnimationFrame(() => thumbs.current.get(s.id)?.focus());
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      // The key deletes a whole slide as the Delete slide button does, so it asks as that does. Cutting does not.
      const d = deckNow.current;
      if (d.slides.length > 1) askDelete({ what: w.deleteSlideWhat(d.slides.findIndex((x) => x.id === s.id) + 1), note: w.undoNote, onConfirm: () => removeSlide(s.id) });
    } else if (isMod(e) && (key(e) === "c" || key(e) === "x")) {
      e.preventDefault();
      clipboard = { slides: [structuredClone(s)] };
      if (key(e) === "x") removeSlide(s.id);
    } else if (isMod(e) && key(e) === "v") {
      e.preventDefault();
      paste();
    } else if (isMod(e) && key(e) === "d") {
      e.preventDefault();
      duplicate();
    }
  };

  const dropSlide = () => {
    const id = draggedSlide.current;
    const to = dropAt;
    draggedSlide.current = null;
    setDropAt(null);
    if (!id || to === null || !canChange) return;
    const from = deckNow.current.slides.findIndex((s) => s.id === id);
    if (from === -1) return;
    commit(moveSlide(deckNow.current, id, from < to ? to - 1 : to));
  };

  // ─── Boxes ─────────────────────────────────────────────────────────────────

  /** Starts typing in a text box, or in a table at a cell (the first if none). */
  const startTyping = (boxId: string, cell: CellAt | null = null) => {
    if (!canChange) return;
    typingTurn.current += 1;
    setSelected(boxId);
    setTyping(boxId);
    setMenu(null);
    setTableStart(cell ?? { r: 0, c: 0 });
    setCellAt(cell ?? { r: 0, c: 0 });
  };

  const stopTyping = () => {
    setTyping(null);
    focusStage();
  };

  const addTextBox = () => {
    if (slide.boxes.length >= MAX_BOXES) return;
    const box: Box = { id: newSlideId(), kind: "text", role: "body", size: 24, ...clearOf({ x: 30, y: 40, w: 40, h: 20 }, slide.boxes), text: textFromLines([]) };
    commit(addBox(deckNow.current, current.current, box));
    startTyping(box.id);
  };

  // ─── Pictures ──────────────────────────────────────────────────────────────

  /** The picture box being filled or replaced from the Picture menu, or null for a new picture. */
  const [pictureFor, setPictureFor] = useState<string | null>(null);
  const [pictureBusy, setPictureBusy] = useState(false);
  const [pictureProblem, setPictureProblem] = useState<string | null>(null);
  const [workspaceList, setWorkspaceList] = useState<null | "loading" | string | { fileId: string; title: string; url: string }[]>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const canChangeNow = useRef(canChange);
  canChangeNow.current = canChange;
  const mayAddPictures = Boolean(pictures?.add);

  const openPictures = (boxId: string | null) => {
    if (!canChange || !mayAddPictures) return;
    setPictureFor(boxId);
    setPictureProblem(null);
    setWorkspaceList(null);
    setMenu("picture");
  };

  /** Puts a picture the person may read into the box it was for, keeping that place, or onto the slide as a new box. */
  const placePicture = (target: string | null, fileId: string, url: string, width: number, height: number) => {
    if (!canChangeNow.current) return;
    setLinks((now) => new Map(now).set(fileId, url));
    asked.current.add(fileId);
    const size = { iw: Math.min(10000, Math.max(1, Math.round(width))), ih: Math.min(10000, Math.max(1, Math.round(height))) };
    const onSlide = deckNow.current.slides.find((s) => s.id === current.current);
    const place = target ? onSlide?.boxes.find((b) => b.id === target && b.kind === "picture") : undefined;
    if (place) {
      commit(changeBox(deckNow.current, current.current, place.id, () => ({ id: place.id, kind: "picture", ...placedPicture(place, size.iw, size.ih), file: fileId, ...size })));
      setSelected(place.id);
    } else {
      if (!onSlide || onSlide.boxes.length >= MAX_BOXES) return;
      // Not exactly over a picture already there (#796).
      const box: Box = { id: newSlideId(), kind: "picture", ...clearOf(placedPicture(NEW_PICTURE_AREA, size.iw, size.ih), onSlide.boxes), file: fileId, ...size };
      commit(addBox(deckNow.current, current.current, box));
      setSelected(box.id);
    }
    focusStage();
  };

  const fromComputer = async (file: File | undefined, target: string | null) => {
    const api = picturesApi.current;
    if (!file || !api?.add) return;
    setMenu(null);
    setPictureProblem(null);
    setPictureBusy(true);
    try {
      const ready = await prepareSlidePicture(file);
      if (!ready.ok) {
        setPictureProblem(ready.problem === "type" ? w.pictureType : w.pictureUnreadable);
        return;
      }
      const sent = await api.add({ blob: ready.blob, type: ready.type, name: file.name });
      if (!sent.ok) {
        setPictureProblem(sent.error);
        return;
      }
      placePicture(target, sent.fileId, sent.url, ready.width, ready.height);
    } finally {
      setPictureBusy(false);
    }
  };

  const showWorkspace = async () => {
    const api = picturesApi.current;
    if (!api?.workspace) return;
    setWorkspaceList("loading");
    const got = await api.workspace();
    setWorkspaceList(got.ok ? got.value : got.error);
  };

  const fromWorkspace = async (picture: { fileId: string; url: string }, target: string | null) => {
    setMenu(null);
    setPictureProblem(null);
    setPictureBusy(true);
    try {
      // Its own size in pixels, so it is drawn whole.
      const img = new Image();
      img.src = picture.url;
      await img.decode();
      placePicture(target, picture.fileId, picture.url, img.naturalWidth, img.naturalHeight);
    } catch {
      setPictureProblem(w.pictureUnreadable);
    } finally {
      setPictureBusy(false);
    }
  };

  // ─── Charts ────────────────────────────────────────────────────────────────

  /** The chart box being filled from the Chart menu, or null for a new chart. */
  const [chartFor, setChartFor] = useState<string | null>(null);
  const [sheetList, setSheetList] = useState<null | "loading" | string | { documentId: string; title: string }[]>(null);
  const [sheetOpen, setSheetOpen] = useState<null | { documentId: string; title: string; charts: "loading" | string | SheetChartChoice[] }>(null);
  const [chartBusy, setChartBusy] = useState(false);
  // What Update chart said, with the deck it said it of: Undo, Redo or any other change hides it (#796).
  const [chartNote, setChartNoteFor] = useState<{ problem: boolean; words: string; deck: Deck } | null>(null);
  const setChartNote = useCallback((note: { problem: boolean; words: string } | null) => setChartNoteFor(note && { ...note, deck: deckNow.current }), []);
  const chartsApi = useRef(charts);
  chartsApi.current = charts;
  const mayAddCharts = Boolean(charts);

  // What Update chart said belongs to the chart it was about.
  useEffect(() => setChartNote(null), [selected, currentId, setChartNote]);

  const openCharts = (boxId: string | null) => {
    const api = chartsApi.current;
    if (!canChange || !api) return;
    setChartFor(boxId);
    setChartNote(null);
    setSheetOpen(null);
    setSheetList("loading");
    setMenu("chart");
    api.sheets().then(
      (got) => setSheetList(got.ok ? got.value : got.error),
      () => setSheetList(w.chartGone),
    );
  };

  const openSheet = (sheet: { documentId: string; title: string }) => {
    const api = chartsApi.current;
    if (!api) return;
    setSheetOpen({ ...sheet, charts: "loading" });
    const settle = (charts: string | SheetChartChoice[]) => setSheetOpen((now) => (now?.documentId === sheet.documentId ? { ...now, charts } : now));
    api.charts(sheet.documentId).then(
      (got) => settle(got.ok ? got.value.charts : got.error),
      () => settle(w.chartGone),
    );
  };

  /** Puts a copy of a sheet's chart into the chart place it was for, keeping that place, or onto the slide as a new box. */
  const placeChart = (target: string | null, documentId: string, choice: SheetChartChoice) => {
    if (!canChangeNow.current) return;
    setMenu(null);
    const from = { document: documentId, tab: choice.tab, chart: choice.chart };
    const onSlide = deckNow.current.slides.find((s) => s.id === current.current);
    const place = target ? onSlide?.boxes.find((b) => b.id === target) : undefined;
    if (place?.kind === "chart") {
      commit(changeBox(deckNow.current, current.current, place.id, () => filledChart(place, from, choice.chartData)));
      setSelected(place.id);
    } else {
      if (!onSlide || onSlide.boxes.length >= MAX_BOXES) return;
      const box: ChartBox = { id: newSlideId(), kind: "chart", ...clearOf(NEW_CHART_AREA, onSlide.boxes), chart: choice.chartData, from };
      commit(addBox(deckNow.current, current.current, box));
      setSelected(box.id);
    }
    focusStage();
  };

  /** Update chart: the chart's numbers copied again from the sheet's newest version, one step for Undo. */
  const updateChart = async (boxId: string) => {
    const api = chartsApi.current;
    const slideId = current.current;
    const box = deckNow.current.slides.find((s) => s.id === slideId)?.boxes.find((b) => b.id === boxId);
    if (!api || box?.kind !== "chart" || !box.from) return;
    const from = box.from;
    setChartBusy(true);
    setChartNote(null);
    try {
      const got = await api.charts(from.document);
      if (!got.ok) {
        setChartNote({ problem: true, words: got.error });
        return;
      }
      const choice = got.value.charts.find((c) => c.tab === from.tab && c.chart === from.chart);
      if (!choice) {
        setChartNote({ problem: true, words: w.chartGone });
        return;
      }
      // The deck may have moved on while the sheet was read (Undo, or another chart put in the
      // same box): only the chart still copied from the same place takes the new numbers.
      const now = deckNow.current.slides.find((s) => s.id === slideId)?.boxes.find((b) => b.id === boxId);
      if (!canChangeNow.current || now?.kind !== "chart" || !sameChartSource(now.from, from)) return;
      if (JSON.stringify(now.chart) === JSON.stringify(choice.chartData)) {
        setChartNote({ problem: false, words: w.chartSame });
        return;
      }
      commit(changeBox(deckNow.current, slideId, boxId, () => filledChart(now, from, choice.chartData)));
      setChartNote({ problem: false, words: w.chartUpdated });
    } catch {
      setChartNote({ problem: true, words: w.chartGone });
    } finally {
      setChartBusy(false);
    }
  };

  const addTable = () => {
    if (slide.boxes.length >= MAX_BOXES) return;
    const box: Box = { id: newSlideId(), kind: "table", ...clearOf({ x: 10, y: 25, w: 80, h: 50 }, slide.boxes), cells: NEW_TABLE.map((r) => [...r]), header: true, size: TABLE_SIZE };
    commit(addBox(deckNow.current, current.current, box));
    startTyping(box.id);
  };

  /** A change to a table on this slide, as the table stands now; the changed table, or null (and nothing recorded) when its limits refuse it. */
  const changeTable = (boxId: string, change: (b: TableBox) => TableBox, merge: string | null = null): TableBox | null => {
    const box = deckNow.current.slides.find((s) => s.id === current.current)?.boxes.find((b) => b.id === boxId);
    if (box?.kind !== "table") return null;
    const changed = change(box);
    if (changed === box) return null;
    commit(
      changeBox(deckNow.current, current.current, boxId, () => changed),
      merge,
    );
    return changed;
  };

  /** A row or a column added or deleted: a table being typed in opens again at the cell `to` names in the new table. */
  const reshape = (boxId: string, change: (b: TableBox) => TableBox, to: (b: TableBox) => CellAt) => {
    const changed = changeTable(boxId, change);
    if (!changed || typing !== boxId) return;
    const cell = to(changed);
    setTableStart(cell);
    setCellAt(cell);
    setShapeTurn((t) => t + 1);
  };

  const drag = useRef<{
    boxId: string;
    handle: Handle | null;
    start: Area;
    x0: number;
    y0: number;
    key: string;
    moved: boolean;
    wasSelected: boolean;
    ratio?: number;
  } | null>(null);
  const drags = useRef(0);

  const ratioOf = (box: Box) => (box.kind === "picture" && box.iw && box.ih ? pictureRatio(box.iw, box.ih) : undefined);

  const pointerDown = (e: PointerEvent<HTMLElement>, box: Box, handle: Handle | null) => {
    if (!canChange || e.button !== 0) return;
    // A click in the words being typed places the cursor there.
    if (typing === box.id && handle === null) return;
    e.preventDefault();
    e.stopPropagation();
    if (typing && typing !== box.id) setTyping(null);
    drags.current += 1;
    drag.current = {
      boxId: box.id,
      handle,
      start: { x: box.x, y: box.y, w: box.w, h: box.h },
      x0: e.clientX,
      y0: e.clientY,
      key: `drag-${drags.current}`,
      moved: false,
      wasSelected: selected === box.id,
      ratio: ratioOf(box),
    };
    setSelected(box.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    stage.current?.focus({ preventScroll: true });
  };

  const pointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x0) < 3 && Math.abs(e.clientY - d.y0) < 3) return;
    d.moved = true;
    const dx = ((e.clientX - d.x0) / stageW) * 100;
    const dy = ((e.clientY - d.y0) / stageH) * 100;
    const area = d.handle ? resizeArea(d.start, d.handle, dx, dy, d.ratio) : moveArea(d.start, dx, dy);
    commit(
      changeBox(deckNow.current, current.current, d.boxId, (b) => ({ ...b, ...area })),
      d.key,
    );
  };

  const pointerUp = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved || d.handle || !d.wasSelected) return;
    // A second click on a text box starts typing in it, as in PowerPoint; on a table, in the cell clicked.
    const box = deckNow.current.slides.find((s) => s.id === current.current)?.boxes.find((b) => b.id === d.boxId);
    if (box?.kind === "text") startTyping(box.id);
    else if (box?.kind === "table") startTyping(box.id, cellUnder(document.elementFromPoint(e.clientX, e.clientY)));
    else if (box?.kind === "picture" && !box.file) openPictures(box.id);
    else if (box?.kind === "chart" && !box.chart) openCharts(box.id);
  };

  const stageKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // The box being typed in keeps its own keys (Escape leaves it); Ctrl+Enter is Present's.
    if (typing || !canChange || presentKey(e)) return;
    const box = selected ? slide.boxes.find((b) => b.id === selected) : undefined;
    if (isMod(e) && key(e) === "v") {
      e.preventDefault();
      paste();
      return;
    }
    if (!box) return;
    if (isMod(e) && (key(e) === "c" || key(e) === "x")) {
      e.preventDefault();
      clipboard = { boxes: [structuredClone(box)] };
      if (key(e) === "x") {
        commit(deleteBox(deckNow.current, current.current, box.id));
        setSelected(null);
      }
    } else if (isMod(e) && key(e) === "d") {
      e.preventDefault();
      const made = pasteBoxes(deckNow.current, current.current, [box]);
      if (made.boxIds.length === 0) return;
      commit(made.deck);
      setSelected(made.boxIds[0]!);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const { dx, dy } = nudge(e.key, e.shiftKey);
      // Alt and an arrow moves the right or the bottom edge: wider or narrower, taller or shorter.
      const area = e.altKey ? resizeArea(box, dx !== 0 ? "e" : "s", dx, dy, ratioOf(box)) : moveArea(box, dx, dy);
      commit(
        changeBox(deckNow.current, current.current, box.id, (b) => ({ ...b, x: area.x, y: area.y, w: area.w, h: area.h })),
        `${e.altKey ? "size" : "nudge"}-${box.id}`,
      );
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      askDelete({ what: w.deleteBoxWhat, note: w.undoNote, onConfirm: () => removeBoxById(box.id) });
    } else if (e.key === "Enter" && (box.kind === "text" || box.kind === "table")) {
      e.preventDefault();
      startTyping(box.id);
    } else if (e.key === "Enter" && box.kind === "picture" && !box.file) {
      e.preventDefault();
      openPictures(box.id);
    } else if (e.key === "Enter" && box.kind === "chart" && !box.chart) {
      e.preventDefault();
      openCharts(box.id);
    } else if (e.key === "Escape") {
      setSelected(null);
    }
  };

  /** Ctrl+Z and Ctrl+Y anywhere in the editor but a box being typed in or the notes, which keep their own; Ctrl+Enter presents, editing or not. */
  const editorKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (typing || e.defaultPrevented) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "TEXTAREA" || tag === "INPUT") return;
    const from = presentKey(e);
    if (from) {
      e.preventDefault();
      present(from);
      return;
    }
    if (!canChange) return;
    if (isMod(e) && key(e) === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (isMod(e) && key(e) === "y") {
      e.preventDefault();
      redo();
    }
  };

  const restack = (to: "front" | "back") => {
    if (!selected) return;
    commit(restackBox(deckNow.current, current.current, selected, to));
  };

  const removeBoxById = (boxId: string) => {
    commit(deleteBox(deckNow.current, current.current, boxId));
    setSelected(null);
  };

  const removeBox = () => {
    if (selected) removeBoxById(selected);
  };

  // A menu closes on a click outside it, or Escape.
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const away = (e: globalThis.PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(null);
    };
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const previews = useMemo(() => {
    let n = 0;
    return LAYOUT_CHOICES.map((layout) => ({ layout, slide: newSlide(layout, () => `preview-${(n += 1)}`) }));
  }, []);

  const selectedBox = selected ? slide.boxes.find((b) => b.id === selected) : undefined;
  /** An empty picture place selected: Picture fills it rather than adding a new box. */
  const emptyPlace = canChange && selectedBox?.kind === "picture" && !selectedBox.file ? selectedBox.id : null;
  /** An empty chart place selected: Chart fills it. */
  const emptyChartPlace = canChange && selectedBox?.kind === "chart" && !selectedBox.chart ? selectedBox.id : null;
  const tableBox = selectedBox?.kind === "table" ? selectedBox : undefined;
  // The cell the row and column buttons act on: the one being typed in, if any.
  const tableCell = tableBox && typing === tableBox.id ? cellAt : null;
  const tableRows = tableBox?.cells.length ?? 0;
  const tableCols = tableBox?.cells[0]?.length ?? 0;
  const tooManySlides = deck.slides.length >= MAX_SLIDES;
  const nothingShown = shownSlides(deck).length === 0;
  const tooManyBoxes = slide.boxes.length >= MAX_BOXES;

  const layoutMenu = (pick: (layout: LayoutId) => void) => (
    <div
      role="menu"
      aria-label={w.layoutsLabel}
      className="absolute left-0 top-full z-20 mt-1 grid w-max grid-cols-3 gap-2 rounded-md border border-border bg-bg p-3 shadow-lg"
    >
      {previews.map(({ layout, slide: preview }) => (
        <button
          key={layout}
          type="button"
          role="menuitem"
          onClick={() => pick(layout)}
          className="flex cursor-pointer flex-col items-center gap-1 rounded-md p-1.5 text-[14px] text-text hover:bg-text/6 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
        >
          <span className="block rounded-sm border border-border">
            <SlideView slide={preview} look={look} width={MENU_W} font={font} brand={brand} hints />
          </span>
          {LAYOUTS[layout].name}
        </button>
      ))}
    </div>
  );

  const MENU_ITEM =
    "flex min-h-[44px] cursor-pointer items-center rounded-md px-3 text-left text-[15px] text-text hover:bg-text/6 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary";
  const pictureMenu = (
    <div
      role="menu"
      aria-label={w.picturesLabel}
      className="absolute left-0 top-full z-20 mt-1 flex w-max max-w-[34rem] flex-col gap-1 rounded-md border border-border bg-bg p-2 shadow-lg"
    >
      <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => fileInput.current?.click()}>
        {w.fromComputer}
      </button>
      {pictures?.workspace ? (
        <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => void showWorkspace()}>
          {w.fromWorkspace}
        </button>
      ) : null}
      {workspaceList === "loading" ? (
        <p role="status" className="px-3 py-2 text-[14px] text-muted">
          {w.loadingPictures}
        </p>
      ) : typeof workspaceList === "string" ? (
        <p role="alert" className="px-3 py-2 text-[14px] text-text">
          {workspaceList}
        </p>
      ) : workspaceList && workspaceList.length === 0 ? (
        <p className="max-w-[28rem] px-3 py-2 text-[14px] text-muted">{w.noWorkspacePictures}</p>
      ) : workspaceList ? (
        <div role="group" aria-label={w.workspacePicturesLabel} className="grid max-h-[22rem] grid-cols-3 gap-2 overflow-y-auto p-1">
          {workspaceList.map((p) => (
            <button
              key={p.fileId}
              type="button"
              role="menuitem"
              onClick={() => void fromWorkspace(p, pictureFor)}
              className="flex w-36 cursor-pointer flex-col items-center gap-1 rounded-md p-1.5 text-[13px] text-text hover:bg-text/6 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived link to the school's own file */}
              <img src={p.url} alt="" className="h-20 w-32 rounded-sm border border-border object-contain" />
              <span className="w-full truncate text-center">{p.title}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );

  // The person's sheets, then the charts of the one chosen, each drawn as it will look.
  const chartMenu = (
    <div
      role="menu"
      aria-label={w.chartsLabel}
      className="absolute left-0 top-full z-20 mt-1 flex w-max max-w-[40rem] flex-col gap-1 rounded-md border border-border bg-bg p-2 shadow-lg"
    >
      {sheetOpen ? (
        <>
          <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => setSheetOpen(null)}>
            <ChevronLeft {...ICON} aria-hidden="true" className="mr-1.5" />
            {w.backToSheets}
          </button>
          {sheetOpen.charts === "loading" ? (
            <p role="status" className="px-3 py-2 text-[14px] text-muted">
              {w.loadingCharts}
            </p>
          ) : typeof sheetOpen.charts === "string" ? (
            <p role="alert" className="max-w-[28rem] px-3 py-2 text-[14px] text-text">
              {sheetOpen.charts}
            </p>
          ) : sheetOpen.charts.length === 0 ? (
            <p className="max-w-[28rem] px-3 py-2 text-[14px] text-muted">{w.noCharts}</p>
          ) : (
            <div role="group" aria-label={w.chartsOf(sheetOpen.title)} className="grid max-h-[26rem] grid-cols-2 gap-2 overflow-y-auto p-1">
              {sheetOpen.charts.map((c) => {
                const open = sheetOpen;
                return (
                  <button
                    key={`${c.tab}-${c.chart}`}
                    type="button"
                    role="menuitem"
                    onClick={() => placeChart(chartFor, open.documentId, c)}
                    className="flex w-64 cursor-pointer flex-col gap-1 rounded-md p-1.5 text-left text-[13px] text-text hover:bg-text/6 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <span aria-hidden="true" className="block h-40 w-full overflow-hidden rounded-sm border border-border bg-white">
                      <SheetChart chart={c.chartData} data={drawnChart(c.chartData)} />
                    </span>
                    <span className="w-full truncate">{w.chartChoice(c.chartData.title ?? c.chartData.series[0]?.name ?? w.chart, c.tabName)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : sheetList === "loading" ? (
        <p role="status" className="px-3 py-2 text-[14px] text-muted">
          {w.loadingSheets}
        </p>
      ) : typeof sheetList === "string" ? (
        <p role="alert" className="max-w-[28rem] px-3 py-2 text-[14px] text-text">
          {sheetList}
        </p>
      ) : sheetList && sheetList.length === 0 ? (
        <p className="max-w-[28rem] px-3 py-2 text-[14px] text-muted">{w.noSheets}</p>
      ) : sheetList ? (
        <div role="group" aria-label={w.sheetsLabel} className="flex max-h-[22rem] min-w-[18rem] flex-col overflow-y-auto">
          {sheetList.map((sheet) => (
            <button key={sheet.documentId} type="button" role="menuitem" className={MENU_ITEM} onClick={() => openSheet(sheet)}>
              <Sheet {...ICON} aria-hidden="true" className="mr-2 shrink-0" />
              <span className="truncate">{sheet.title}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );

  // Each theme shown on the slide in hand, as Google Slides' theme panel does.
  const themeMenu = (
    <div
      role="menu"
      aria-label={w.themesLabel}
      className="absolute left-0 top-full z-20 mt-1 grid w-max grid-cols-3 gap-2 rounded-md border border-border bg-bg p-3 shadow-lg"
    >
      {THEMES.map((theme) => (
        <button
          key={theme}
          type="button"
          role="menuitemradio"
          aria-checked={deck.theme === theme}
          onClick={() => {
            setMenu(null);
            focusStage();
            commit(setTheme(deckNow.current, theme));
          }}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-md p-1.5 text-[14px] text-text hover:bg-text/6 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary ${
            deck.theme === theme ? "bg-primary-tint font-medium" : ""
          }`}
        >
          <span className="block rounded-sm border border-border">
            <SlideView
              slide={slide}
              look={themeLook(theme, headingColour)}
              width={MENU_W}
              font={theme === "school" ? schoolFont : PLAIN_FONT}
              brand={theme === "school" ? schoolBrand : null}
              hints
            />
          </span>
          {THEME_NAMES[theme]}
        </button>
      ))}
    </div>
  );

  return (
    <SlidePictures.Provider value={pictureLinks}>
    <div className="flex flex-col gap-3" onKeyDown={editorKey}>
      {broken ? (
        <p role="alert" className="rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
          {w.unreadable}
        </p>
      ) : null}

      {!editable && !broken ? (
        <div className="flex justify-end">
          <PresentButton nothingShown={nothingShown} onPresent={present} />
        </div>
      ) : null}

      {editable && !broken ? (
        <div className="flex flex-col gap-1 rounded-md border border-border bg-bg px-2 py-1" ref={menuRef}>
          <div className="flex flex-wrap items-center gap-1">
            <div className="relative">
              <ToolButton
                icon={<Plus {...ICON} />}
                label={w.newSlide}
                disabled={!canChange || tooManySlides}
                active={menu === "new"}
                onClick={() => setMenu(menu === "new" ? null : "new")}
              />
              {menu === "new" ? layoutMenu(newSlideIn) : null}
            </div>
            <div className="relative">
              <ToolButton
                icon={<LayoutTemplate {...ICON} />}
                label={w.layout}
                disabled={!canChange}
                active={menu === "layout"}
                onClick={() => setMenu(menu === "layout" ? null : "layout")}
              />
              {menu === "layout"
                ? layoutMenu((layout) => {
                    setMenu(null);
                    setTyping(null);
                    focusStage();
                    commit(setLayout(deckNow.current, current.current, layout));
                  })
                : null}
            </div>
            <div className="relative">
              <ToolButton
                icon={<Palette {...ICON} />}
                label={w.theme}
                disabled={!canChange}
                active={menu === "theme"}
                onClick={() => setMenu(menu === "theme" ? null : "theme")}
              />
              {menu === "theme" ? themeMenu : null}
            </div>
            <Divider />
            <ToolButton icon={<Copy {...ICON} />} label={w.duplicate} disabled={!canChange || tooManySlides} onClick={duplicate} />
            <ToolButton
              icon={slide.hidden ? <Eye {...ICON} /> : <EyeOff {...ICON} />}
              label={slide.hidden ? w.show : w.hide}
              disabled={!canChange}
              onClick={() => commit(setHidden(deckNow.current, current.current, !slide.hidden))}
            />
            <ToolButton icon={<ArrowUp {...ICON} />} label={w.moveUp} disabled={!canChange || at === 0} onClick={() => move(slide.id, -1)} />
            <ToolButton
              icon={<ArrowDown {...ICON} />}
              label={w.moveDown}
              disabled={!canChange || at === deck.slides.length - 1}
              onClick={() => move(slide.id, 1)}
            />
            <ToolButton icon={<Trash {...ICON} />} label={w.deleteSlide} disabled={!canChange || deck.slides.length <= 1} onClick={() => askDelete({ what: w.deleteSlideWhat(at + 1), note: w.undoNote, onConfirm: () => removeSlide(slide.id) })} />
            <Divider />
            <ToolButton icon={<Undo2 {...ICON} />} label={w.undo} disabled={!canChange || past.current.length === 0} onClick={undo} />
            <ToolButton icon={<Redo2 {...ICON} />} label={w.redo} disabled={!canChange || future.current.length === 0} onClick={redo} />
            <div className="ml-auto">
              <PresentButton nothingShown={nothingShown} onPresent={present} />
            </div>
          </div>
          {/* Room for two rows of tools, the most a selection brings at desktop widths, so the
              slide below never moves when a text box or a table is chosen (#801). */}
          <div className="flex min-h-[97px] flex-wrap content-start items-center gap-1 border-t border-border pt-1">
            <ToolButton icon={<Type {...ICON} />} label={w.textBox} disabled={!canChange || tooManyBoxes} onClick={addTextBox} />
            <ToolButton icon={<Table {...ICON} />} label={w.table} disabled={!canChange || tooManyBoxes} onClick={addTable} />
            {mayAddPictures ? (
              <div className="relative">
                <ToolButton
                  icon={<ImageIcon {...ICON} />}
                  label={w.picture}
                  disabled={!canChange || (tooManyBoxes && !emptyPlace) || pictureBusy}
                  active={menu === "picture" && pictureFor === emptyPlace}
                  onClick={() => (menu === "picture" && pictureFor === emptyPlace ? setMenu(null) : openPictures(emptyPlace))}
                />
                {menu === "picture" && pictureFor === emptyPlace ? pictureMenu : null}
                <input
                  ref={fileInput}
                  type="file"
                  accept={SLIDE_PICTURE_TYPES.join(",")}
                  className="hidden"
                  onChange={(e) => {
                    void fromComputer(e.target.files?.[0], pictureFor);
                    e.target.value = "";
                  }}
                />
              </div>
            ) : null}
            {mayAddCharts ? (
              <div className="relative">
                <ToolButton
                  icon={<BarChart3 {...ICON} />}
                  label={w.chart}
                  disabled={!canChange || (tooManyBoxes && !emptyChartPlace)}
                  active={menu === "chart" && chartFor === emptyChartPlace}
                  onClick={() => (menu === "chart" && chartFor === emptyChartPlace ? setMenu(null) : openCharts(emptyChartPlace))}
                />
                {menu === "chart" && chartFor === emptyChartPlace ? chartMenu : null}
              </div>
            ) : null}
            {tableBox && canChange ? (
              <>
                <Divider />
                <ToolButton
                  icon={<BetweenHorizontalEnd {...ICON} />}
                  label={w.addRow}
                  disabled={tableRows >= MAX_TABLE_ROWS}
                  onClick={() => {
                    const r = tableCell ? tableCell.r + 1 : tableRows;
                    reshape(tableBox.id, (b) => addRow(b, r), () => ({ r, c: tableCell?.c ?? 0 }));
                  }}
                />
                <ToolButton
                  icon={<BetweenVerticalEnd {...ICON} />}
                  label={w.addColumn}
                  disabled={tableCols >= MAX_TABLE_COLS}
                  onClick={() => {
                    const c = tableCell ? tableCell.c + 1 : tableCols;
                    reshape(tableBox.id, (b) => addColumn(b, c), () => ({ r: tableCell?.r ?? 0, c }));
                  }}
                />
                <ToolButton
                  icon={<Rows3 {...ICON} />}
                  label={w.deleteRow}
                  disabled={!tableCell || tableRows <= 1}
                  onClick={() => {
                    if (!tableCell) return;
                    askDelete({
                      what: w.deleteRowWhat(tableCell.r + 1),
                      note: w.undoNote,
                      onConfirm: () => reshape(tableBox.id, (b) => deleteRow(b, tableCell.r), (b) => ({ r: Math.min(tableCell.r, b.cells.length - 1), c: tableCell.c })),
                    });
                  }}
                />
                <ToolButton
                  icon={<Columns3 {...ICON} />}
                  label={w.deleteColumn}
                  disabled={!tableCell || tableCols <= 1}
                  onClick={() => {
                    if (!tableCell) return;
                    askDelete({
                      what: w.deleteColumnWhat(tableCell.c + 1),
                      note: w.undoNote,
                      onConfirm: () => reshape(tableBox.id, (b) => deleteColumn(b, tableCell.c), (b) => ({ r: tableCell.r, c: Math.min(tableCell.c, (b.cells[0]?.length ?? 1) - 1) })),
                    });
                  }}
                />
                <ToolButton
                  icon={<PanelTop {...ICON} />}
                  label={w.headingRow}
                  active={tableBox.header}
                  onClick={() => changeTable(tableBox.id, (b) => setHeader(b, !b.header))}
                />
              </>
            ) : null}
            {typing && textEditor && selectedBox?.kind === "text" ? (
              <>
                <Divider />
                <SlideTextTools editor={textEditor} />
              </>
            ) : selectedBox && canChange && typing !== selectedBox.id ? (
              <>
                <Divider />
                {selectedBox.kind === "picture" && selectedBox.file && mayAddPictures ? (
                  <>
                    <div className="relative">
                      <ToolButton
                        icon={<ImageIcon {...ICON} />}
                        label={w.replacePicture}
                        disabled={pictureBusy}
                        active={menu === "picture" && pictureFor === selectedBox.id}
                        onClick={() => (menu === "picture" && pictureFor === selectedBox.id ? setMenu(null) : openPictures(selectedBox.id))}
                      />
                      {menu === "picture" && pictureFor === selectedBox.id ? pictureMenu : null}
                    </div>
                    <input
                      type="text"
                      aria-label={w.altLabel}
                      placeholder={`${w.altLabel}: ${w.altHint.toLowerCase()}`}
                      maxLength={MAX_ALT_CHARS}
                      value={selectedBox.alt ?? ""}
                      onChange={(e) => {
                        const alt = e.target.value;
                        commit(
                          changeBox(deckNow.current, current.current, selectedBox.id, (b) => {
                            if (b.kind !== "picture") return b;
                            const rest = { ...b };
                            delete rest.alt;
                            return alt.trim() ? { ...rest, alt } : rest;
                          }),
                          `alt-${selectedBox.id}`,
                        );
                      }}
                      className="min-h-[44px] w-[18rem] rounded-md border border-border bg-bg px-3 text-[15px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
                    />
                  </>
                ) : null}
                {selectedBox.kind === "chart" && selectedBox.chart ? (
                  <div className="relative">
                    {selectedBox.from && mayAddCharts ? (
                      <ToolButton icon={<RefreshCw {...ICON} />} label={w.updateFromSheet} disabled={chartBusy} onClick={() => void updateChart(selectedBox.id)} />
                    ) : null}
                    {menu === "chart" && chartFor === selectedBox.id ? chartMenu : null}
                  </div>
                ) : null}
                <ToolButton icon={<BringToFront {...ICON} />} label={w.front} onClick={() => restack("front")} />
                <ToolButton icon={<SendToBack {...ICON} />} label={w.back} onClick={() => restack("back")} />
                <ToolButton icon={<Trash {...ICON} />} label={w.deleteBox} onClick={() => askDelete({ what: w.deleteBoxWhat, note: w.undoNote, onConfirm: removeBox })} />
              </>
            ) : null}
            {pictureBusy ? (
              <span role="status" className="px-2 text-[14px] text-muted">
                {w.addingPicture}
              </span>
            ) : pictureProblem ? (
              <span role="alert" className="px-2 text-[14px] text-text">
                {pictureProblem}
              </span>
            ) : null}
            {chartBusy ? (
              <span role="status" className="px-2 text-[14px] text-muted">
                {w.updatingChart}
              </span>
            ) : chartNote && chartNote.deck === deck ? (
              <span role={chartNote.problem ? "alert" : "status"} className={`px-2 text-[14px] ${chartNote.problem ? "text-text" : "text-muted"}`}>
                {chartNote.words}
              </span>
            ) : null}
            {tooManySlides || tooManyBoxes ? (
              <span className="ml-auto px-2 text-[14px] text-muted">{tooManySlides ? w.tooManySlides : w.tooManyBoxes}</span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 gap-4">
        <nav aria-label={w.slidesLabel} className="max-h-[75vh] w-[12rem] shrink-0 overflow-y-auto pr-1">
          <ol className="flex flex-col gap-2" onDragLeave={(e) => e.currentTarget === e.target && setDropAt(null)}>
            {deck.slides.map((s, i) => {
              const isCurrent = s.id === slide.id;
              return (
                <li
                  key={s.id}
                  className="relative"
                  draggable={canChange}
                  onDragStart={(e) => {
                    draggedSlide.current = s.id;
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", s.id);
                  }}
                  onDragOver={(e) => {
                    if (!draggedSlide.current) return;
                    e.preventDefault();
                    const r = e.currentTarget.getBoundingClientRect();
                    setDropAt(e.clientY < r.top + r.height / 2 ? i : i + 1);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    dropSlide();
                  }}
                  onDragEnd={() => {
                    draggedSlide.current = null;
                    setDropAt(null);
                  }}
                >
                  {dropAt === i ? <span aria-hidden="true" className="absolute -top-1.5 left-6 right-0 h-1 rounded bg-primary" /> : null}
                  {dropAt === i + 1 && i === deck.slides.length - 1 ? (
                    <span aria-hidden="true" className="absolute -bottom-1.5 left-6 right-0 h-1 rounded bg-primary" />
                  ) : null}
                  <button
                    type="button"
                    ref={(el) => {
                      thumbs.current.set(s.id, el);
                    }}
                    aria-current={isCurrent ? "true" : undefined}
                    aria-label={w.slideLabel(i + 1, slideTitle(s), s.hidden === true)}
                    onClick={() => go(s.id)}
                    onKeyDown={(e) => listKey(e, i, s)}
                    className="flex w-full cursor-pointer items-start gap-1.5 rounded-md p-1 text-left focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <span aria-hidden="true" className="w-5 shrink-0 pt-0.5 text-right text-[13px] tabular-nums text-muted">
                      {i + 1}
                    </span>
                    <span
                      className={`relative block shrink-0 overflow-hidden rounded-sm border ${isCurrent ? "border-primary ring-2 ring-primary" : "border-border"}`}
                    >
                      <span className={s.hidden ? "block opacity-40" : "block"}>
                        <SlideView slide={s} look={look} width={THUMB_W} font={font} brand={brand} />
                      </span>
                      {s.hidden ? (
                        <span className="absolute bottom-1 left-1 inline-flex items-center gap-1 rounded bg-bg/90 px-1 text-[12px] text-text">
                          <EyeOff aria-hidden="true" className="size-3.5" />
                          {w.hidden}
                        </span>
                      ) : null}
                      {commentedSet.has(s.id) ? (
                        <span className="absolute right-1 top-1 rounded bg-bg/90 p-0.5 text-primary" title={w.commented}>
                          <MessageSquare aria-hidden="true" className="size-3.5" />
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div ref={stageFrame} className="w-full">
            <div
              ref={stage}
              role="region"
              tabIndex={0}
              aria-label={`${label.replace(/[\s.]+$/, "")}. ${canChange ? w.stage(at + 1, deck.slides.length) : w.stageReading(at + 1, deck.slides.length)}`}
              onKeyDown={stageKey}
              onPointerDown={(e) => {
                if (e.target !== e.currentTarget) return;
                setSelected(null);
                setTyping(null);
              }}
              onPointerMove={pointerMove}
              onPointerUp={pointerUp}
              onPointerCancel={() => {
                drag.current = null;
              }}
              className="relative overflow-hidden rounded-sm border border-border shadow-sm focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              style={{ width: stageW, height: stageH, background: look.background, fontFamily: font, touchAction: "none" }}
            >
              {brand ? <BrandMarks slide={slide} brand={brand} look={look} scale={scale} /> : null}
              {slide.boxes.map((box) => {
                const isSelected = canChange && selected === box.id;
                const isTyping = typing === box.id && (box.kind === "text" || box.kind === "table");
                return (
                  <div
                    key={box.id}
                    style={{ ...boxPlace(box), cursor: canChange && !isTyping ? "move" : undefined }}
                    className={
                      isSelected
                        ? "outline-2 outline-primary"
                        : canChange
                          ? "outline-1 outline-transparent hover:outline-dashed hover:outline-primary/60"
                          : undefined
                    }
                    tabIndex={canChange ? 0 : -1}
                    role="group"
                    aria-label={w.box(box.kind === "text" ? box.role : box.kind)}
                    onFocus={(e) => {
                      if (canChange && !typing && e.target === e.currentTarget) setSelected(box.id);
                    }}
                    onPointerDown={(e) => pointerDown(e, box, null)}
                    onDoubleClick={(e) => {
                      if (box.kind === "text") startTyping(box.id);
                      else if (box.kind === "table" && typing !== box.id) startTyping(box.id, cellUnder(document.elementFromPoint(e.clientX, e.clientY)));
                      else if (box.kind === "picture") openPictures(box.id);
                      else if (box.kind === "chart") openCharts(box.id);
                    }}
                  >
                    {isTyping && box.kind === "text" ? (
                      <SlideText
                        key={`${box.id}-${typingTurn.current}`}
                        text={box.text}
                        label={`${w.box(box.role)}, ${w.stageReading(at + 1, deck.slides.length)}`}
                        onChange={(text) =>
                          commit(
                            changeBox(deckNow.current, current.current, box.id, (b) => (b.kind === "text" ? { ...b, text } : b)),
                            `text-${box.id}-${typingTurn.current}`,
                          )
                        }
                        onEditor={setTextEditor}
                        onLeave={stopTyping}
                        className="rahat-slide-text"
                        style={{ ...textStyle(box, look, scale), cursor: "text" }}
                      />
                    ) : isTyping && box.kind === "table" ? (
                      <SlideTable
                        key={`${box.id}-${typingTurn.current}-${shapeTurn}`}
                        box={box}
                        look={look}
                        scale={scale}
                        label={`${w.box("table")}, ${w.stageReading(at + 1, deck.slides.length)}`}
                        start={tableStart}
                        onCell={(cell, words) =>
                          changeTable(box.id, (b) => setCell(b, cell.r, cell.c, words), `cell-${box.id}-${cell.r}-${cell.c}-${typingTurn.current}`)
                        }
                        onAt={setCellAt}
                        onPastEnd={() =>
                          reshape(
                            box.id,
                            (b) => addRow(b, b.cells.length),
                            (b) => ({ r: b.cells.length - 1, c: 0 }),
                          )
                        }
                        onLeave={stopTyping}
                      />
                    ) : (
                      <BoxContents box={box} look={look} scale={scale} hints={canChange} />
                    )}
                    {isSelected && !isTyping
                      ? HANDLES.map(({ h, at: place, cursor }) => (
                          <span
                            key={h}
                            aria-hidden="true"
                            title={w.resize}
                            onPointerDown={(e) => pointerDown(e, box, h)}
                            className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-[2px] border-2 border-primary bg-white"
                            style={{ ...place, cursor }}
                          />
                        ))
                      : null}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={`${ids}-notes`} className="text-[15px] font-medium text-text">
              {w.notes}
            </label>
            {canChange || slide.notes ? (
              <textarea
                id={`${ids}-notes`}
                rows={3}
                maxLength={MAX_NOTES_CHARS}
                readOnly={!canChange}
                value={slide.notes ?? ""}
                placeholder={canChange ? w.notesHint : undefined}
                onChange={(e) => commit(setNotes(deckNow.current, current.current, e.target.value), `notes-${current.current}`)}
                className="w-full rounded-md border border-border bg-bg px-3 py-2 text-[15px] leading-[1.5] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
              />
            ) : (
              <p id={`${ids}-notes`} className="text-[15px] text-muted">
                {w.noNotes}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
    {/* Not drawn once editing has ended, so nothing is deleted after it. */}
    {deleteDialog}
    {showing ? (
      <SlideShow
        deck={deck}
        start={showing}
        look={look}
        font={font}
        brand={brand}
        label={label}
        onLeave={(slideId) => {
          setShowing(null);
          if (slideId && slideId !== current.current) go(slideId);
        }}
      />
    ) : null}
    </SlidePictures.Provider>
  );
}

/**
 * Present, and beside it the choice of where the show starts, as Google
 * Slides' Slideshow button has: from the slide in view (the button itself) or
 * from the beginning. Hidden slides are skipped, so with every slide hidden
 * there is nothing to present.
 */
function PresentButton({ nothingShown, onPresent }: { nothingShown: boolean; onPresent: (from: "here" | "start") => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // The menu closes on a click outside it, or Escape.
  useEffect(() => {
    if (!open) return;
    const away = (e: globalThis.PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const pick = (from: "here" | "start") => {
    setOpen(false);
    onPresent(from);
  };
  const BUTTON =
    "inline-flex min-h-[44px] cursor-pointer items-center gap-1 px-2 text-[15px] text-text transition-colors duration-150 hover:bg-text/6 active:bg-text/12 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary";
  const ITEM =
    "flex min-h-[44px] cursor-pointer items-center rounded-md px-3 text-left text-[15px] text-text hover:bg-text/6 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary";
  return (
    <div ref={box} className="relative inline-flex rounded-md border border-border">
      <button type="button" disabled={nothingShown} title={nothingShown ? w.allHidden : w.presentHint} onClick={() => onPresent("here")} className={`${BUTTON} rounded-l-md font-medium`}>
        <Play {...ICON} aria-hidden="true" />
        {w.present}
      </button>
      <button
        type="button"
        disabled={nothingShown}
        aria-label={w.presentMenu}
        title={w.presentMenu}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        className={`${BUTTON} rounded-r-md border-l border-border`}
      >
        <ChevronDown {...ICON} aria-hidden="true" />
      </button>
      {nothingShown ? <span className="sr-only">{w.allHidden}</span> : null}
      {open ? (
        <div id={menuId} role="menu" aria-label={w.presentMenu} className="absolute right-0 top-full z-20 mt-1 flex w-max flex-col gap-1 rounded-md border border-border bg-bg p-2 shadow-lg">
          <button type="button" role="menuitem" onClick={() => pick("here")} className={ITEM}>
            {w.presentHere}
          </button>
          <button type="button" role="menuitem" onClick={() => pick("start")} className={ITEM}>
            {w.presentStart}
          </button>
        </div>
      ) : null}
    </div>
  );
}
