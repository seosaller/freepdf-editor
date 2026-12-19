import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  AnnotationOverlayElement,
  AttachmentItem,
  EditorElement,
  ExtractedTextSpan,
  FontOption,
  FormFieldKind,
  FormOverlayElement,
  FormSymbolKind,
  ImageOverlayElement,
  LinkOverlayElement,
  PdfPageData,
  SavedAsset,
  ShapeKind,
  ShapeOrWhiteoutElement,
  TextOverlayElement,
  ToolMode,
} from '../types';
import {
  ANNOTATE_STANDARD_COLORS,
  ANNOTATE_STRIKEOUT_COLORS,
} from '../constants/fontsAndColors';
import {
  IconTextTool,
  IconCaretDown,
  IconLink,
  IconForms,
  IconImage,
  IconSignature,
  IconEraser,
  IconHighlighter,
  IconShapes,
  IconUndo,
  IconSearch,
  IconTrash,
  IconZoomIn,
  IconZoomOut,
  IconRotateLeft,
  IconRotateRight,
  IconPlusCircle,
  IconThumbnails,
  IconPaperclip,
  IconCommentLines,
  IconStamp,
  IconSparkles,
} from './SejdaIcons';
import { TextFloatingMenu } from './TextFloatingMenu';
import { ShapeFloatingMenu } from './ShapeFloatingMenu';
import { LinkPropertiesPopover } from './LinkPropertiesPopover';
import {
  AttachmentsModal,
  CreateSignatureModal,
  CreateStampModal,
  FindReplaceModal,
  MoreFontsModal,
  PublishFormModal,
} from './Modals';
import { createBlankPdfPage } from '../utils/pdfEngine';
import { loadGoogleFont } from '../utils/assets';

interface PdfEditorWorkspaceProps {
  pages: PdfPageData[];
  setPages: React.Dispatch<React.SetStateAction<PdfPageData[]>>;
  elements: EditorElement[];
  setElements: React.Dispatch<React.SetStateAction<EditorElement[]>>;
  documentFonts: FontOption[];
  stampsAndImages: SavedAsset[];
  setStampsAndImages: React.Dispatch<React.SetStateAction<SavedAsset[]>>;
  signatures: SavedAsset[];
  setSignatures: React.Dispatch<React.SetStateAction<SavedAsset[]>>;
  attachments: AttachmentItem[];
  setAttachments: React.Dispatch<React.SetStateAction<AttachmentItem[]>>;
  onApplyChanges: () => void;
  isExporting: boolean;
  onShowToast: (msg: string) => void;
}

interface HistorySnapshot {
  pages: PdfPageData[];
  elements: EditorElement[];
  deletedSpanIds: string[];
}

export const PdfEditorWorkspace: React.FC<PdfEditorWorkspaceProps> = ({
  pages,
  setPages,
  elements,
  setElements,
  documentFonts,
  stampsAndImages,
  setStampsAndImages,
  signatures,
  setSignatures,
  attachments,
  setAttachments,
  onApplyChanges,
  isExporting,
  onShowToast,
}) => {
  const [toolMode, setToolMode] = useState<ToolMode>('text');
  const [openToolbarMenu, setOpenToolbarMenu] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  // Active sub-tool options
  const [activeShapeKind, setActiveShapeKind] = useState<ShapeKind>('rectangle');
  const [activeAnnotateColor, setActiveAnnotateColor] = useState('#FFD500');
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [pendingAsset, setPendingAsset] = useState<{ asset: SavedAsset; kind: 'image' | 'stamp' | 'signature' } | null>(null);
  const [pendingFormField, setPendingFormField] = useState<FormFieldKind | null>(null);
  const [pendingFormSymbol, setPendingFormSymbol] = useState<FormSymbolKind | null>(null);
  const [formEditMode, setFormEditMode] = useState(false);
  const [showTabOrder, setShowTabOrder] = useState(false);

  // Modals & side panels
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [showCreateSignature, setShowCreateSignature] = useState(false);
  const [showCreateStamp, setShowCreateStamp] = useState(false);
  const [showMoreFonts, setShowMoreFonts] = useState(false);
  const [showAttachmentsModal, setShowAttachmentsModal] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [sidePanel, setSidePanel] = useState<'nav' | 'comments' | null>(null);
  const [currentNavPage, setCurrentNavPage] = useState(1);
  const [customAddedFonts, setCustomAddedFonts] = useState<FontOption[]>([]);
  const [eyedropperActive, setEyedropperActive] = useState(false);
  const [deletedSpanIds, setDeletedSpanIds] = useState<string[]>([]);

  // Undo stack
  const [history, setHistory] = useState<HistorySnapshot[]>([]);

  const revertUnchangedOverlay = useCallback(
    (overlayId: string | null) => {
      if (!overlayId) return;
      const el = elements.find((x) => x.id === overlayId);
      if (!el || el.type !== 'text' || !el.sourceSpanId) return;
      const page = pages.find((p) => p.id === el.pageId);
      const orig = page?.extractedSpans.find((s) => s.id === el.sourceSpanId);
      if (!orig) return;
      const unchanged =
        el.text === orig.text &&
        Math.abs(el.xPt - orig.xPt) < 0.25 &&
        Math.abs(el.yPt - orig.yPt) < 0.25 &&
        el.fontFamilyLabel === orig.fontFamilyLabel &&
        Math.abs(el.fontSizePt - orig.fontSizePt) < 0.05 &&
        el.bold === orig.bold &&
        el.italic === orig.italic &&
        el.color.toUpperCase() === orig.color.toUpperCase() &&
        !el.linkUrl;
      if (unchanged) {
        setElements((prev) => prev.filter((x) => x.id !== overlayId));
      }
    },
    [elements, pages, setElements]
  );

  const pushHistory = useCallback(() => {
    setHistory((prev) => [...prev.slice(-24), { pages, elements, deletedSpanIds }]);
  }, [pages, elements, deletedSpanIds]);

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setPages(last.pages);
      setElements(last.elements);
      setDeletedSpanIds(last.deletedSpanIds || []);
      setSelectedId(null);
      setEditingTextId(null);
      return prev.slice(0, -1);
    });
  }, [setPages, setElements]);

  // Drag / draw state
  const [drawSession, setDrawSession] = useState<{
    pageId: string;
    startXPt: number;
    startYPt: number;
    curXPt: number;
    curYPt: number;
    points: Array<{ xPt: number; yPt: number }>;
  } | null>(null);

  const [dragMoveSession, setDragMoveSession] = useState<{
    elementId: string;
    startClientX: number;
    startClientY: number;
    origXPt: number;
    origYPt: number;
    scale: number;
    mode: 'move' | 'resize';
    origWPt: number;
    origHPt: number;
    hasMoved?: boolean;
    clickToEditOnUp?: boolean;
  } | null>(null);

  const toolbarRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const imageUploadInputRef = useRef<HTMLInputElement>(null);
  const pageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );

  // Track viewport width so pages fill ~91% (up to 1300px) just like Sejda
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Auto-scroll to workspace after PDF upload just like Sejda
  useEffect(() => {
    if (workspaceRef.current) {
      const top = workspaceRef.current.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top, behavior: 'auto' });
    }
  }, []);

  // Close top toolbar dropdowns on outside click
  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenToolbarMenu(null);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  // ESC cancels sub-tools back to text; Ctrl+Z undoes
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolMode('text');
        setPendingAsset(null);
        setPendingFormField(null);
        setPendingFormSymbol(null);
        setEyedropperActive(false);
        setOpenToolbarMenu(null);
        revertUnchangedOverlay(selectedId);
        setSelectedId(null);
        setEditingTextId(null);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !editingTextId) {
        e.preventDefault();
        handleUndo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !editingTextId) {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        const isCE = (document.activeElement as HTMLElement | null)?.isContentEditable;
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select' && !isCE) {
          e.preventDefault();
          deleteElement(selectedId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingTextId, selectedId, handleUndo, pushHistory, setElements]);

  // Global mouse move/up for moving or resizing overlays
  useEffect(() => {
    if (!dragMoveSession) return;
    const onMove = (e: MouseEvent) => {
      const dist = Math.hypot(e.clientX - dragMoveSession.startClientX, e.clientY - dragMoveSession.startClientY);
      if (dist < 3 && !dragMoveSession.hasMoved) return;
      if (!dragMoveSession.hasMoved) {
        dragMoveSession.hasMoved = true;
      }
      const dxPt = (e.clientX - dragMoveSession.startClientX) / dragMoveSession.scale;
      const dyPt = (e.clientY - dragMoveSession.startClientY) / dragMoveSession.scale;
      setElements((prev) =>
        prev.map((el) => {
          if (el.id !== dragMoveSession.elementId) return el;
          if (dragMoveSession.mode === 'move') {
            return {
              ...el,
              xPt: Math.max(0, dragMoveSession.origXPt + dxPt),
              yPt: Math.max(0, dragMoveSession.origYPt + dyPt),
            };
          } else {
            return {
              ...el,
              widthPt: Math.max(18, dragMoveSession.origWPt + dxPt),
              heightPt: Math.max(14, dragMoveSession.origHPt + dyPt),
            };
          }
        })
      );
    };
    const onUp = () => {
      if (!dragMoveSession.hasMoved && dragMoveSession.clickToEditOnUp) {
        setSelectedId(dragMoveSession.elementId);
        setEditingTextId(dragMoveSession.elementId);
      }
      setDragMoveSession(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragMoveSession, setElements]);

  const getPageDisplayScale = (page: PdfPageData) => {
    const maxPageW = Math.min(1780, Math.max(620, viewportWidth - 76));
    return (maxPageW * page.zoom) / page.widthPt;
  };

  const measureTextBoxWidthPt = (
    text: string,
    fontSizePt: number,
    fontCss: string,
    bold: boolean,
    italic: boolean
  ) => {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    if (!ctx) return 140;
    ctx.font = `${italic ? 'italic ' : ''}${bold ? '700 ' : '400 '}${fontSizePt}px ${fontCss}`;
    const lines = (text || ' ').split('\n');
    let maxW = 60;
    for (const ln of lines) {
      maxW = Math.max(maxW, ctx.measureText(ln).width + 18);
    }
    return maxW;
  };

  const updateElement = (id: string, patch: Partial<EditorElement>) => {
    setElements((prev) =>
      prev.map((el) => {
        if (el.id !== id) return el;
        const merged = { ...el, ...patch } as EditorElement;
        if (merged.type === 'text') {
          const measuredW = measureTextBoxWidthPt(
            merged.text,
            merged.fontSizePt,
            merged.fontCss,
            merged.bold,
            merged.italic
          );
          merged.widthPt = Math.max(measuredW, 80);
          const lines = Math.max(1, merged.text.split('\n').length);
          merged.heightPt = Math.max(merged.fontSizePt * 1.35 * lines, 20);
        }
        return merged;
      })
    );
  };

  const deleteElement = (id: string) => {
    const target = elements.find((el) => el.id === id);
    if (!target) return;
    pushHistory();
    if (target.type === 'text' && target.replacesRect) {
      const rr = target.replacesRect;
      const baseY = target.baselineYPt !== undefined ? target.baselineYPt : rr.yPt + target.fontSizePt * 0.82;
      const patchTop = baseY - target.fontSizePt * 0.84;
      const patchH = target.fontSizePt * 1.0;
      const whiteoutPatch: ShapeOrWhiteoutElement = {
        type: 'whiteout',
        id: `wo-del-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageId: target.pageId,
        shapeKind: 'whiteout',
        xPt: rr.xPt - 0.5,
        yPt: patchTop,
        widthPt: rr.widthPt + 2,
        heightPt: patchH,
        borderWidth: 0,
        borderColor: 'transparent',
        backgroundColor: target.replacesBgColor || '#FFFFFF',
      };
      if (target.sourceSpanId) {
        setDeletedSpanIds((prev) => [...prev, target.sourceSpanId!]);
      }
      setElements((prev) => [...prev.filter((el) => el.id !== id), whiteoutPatch]);
    } else {
      setElements((prev) => prev.filter((el) => el.id !== id));
    }
    if (selectedId === id) setSelectedId(null);
    if (editingTextId === id) setEditingTextId(null);
  };

  const duplicateElement = (el: EditorElement) => {
    pushHistory();
    const copy = {
      ...el,
      id: `${el.type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      xPt: el.xPt + 16,
      yPt: el.yPt + 16,
    } as EditorElement;
    if (copy.type === 'text') delete copy.replacesRect;
    setElements((prev) => [...prev, copy]);
    setSelectedId(copy.id);
  };

  const convertExtractedSpanToEditable = (
    pageId: string,
    span: ExtractedTextSpan,
    enterEditMode = true
  ): TextOverlayElement => {
    const existing = elements.find((el) => el.type === 'text' && el.sourceSpanId === span.id) as
      | TextOverlayElement
      | undefined;
    if (existing) {
      setSelectedId(existing.id);
      if (enterEditMode) setEditingTextId(existing.id);
      return existing;
    }
    pushHistory();
    const newEl: TextOverlayElement = {
      type: 'text',
      id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pageId,
      xPt: span.xPt,
      yPt: span.yPt,
      widthPt: Math.max(span.widthPt + 24, 90),
      heightPt: Math.max(span.heightPt, span.fontSizePt * 1.15),
      text: span.text,
      fontFamilyLabel: span.fontFamilyLabel,
      fontCss: span.fontCss,
      fontSizePt: span.fontSizePt,
      bold: span.bold,
      italic: span.italic,
      align: 'left',
      color: span.color,
      replacesRect: {
        xPt: span.xPt,
        yPt: span.yPt,
        widthPt: span.widthPt,
        heightPt: span.heightPt,
      },
      replacesBgColor: span.bgColor || '#FFFFFF',
      sourceSpanId: span.id,
      scaleX: span.scaleX,
      cssBaselineRatio: span.cssBaselineRatio,
      baselineYPt: span.baselineYPt,
      initialYPt: span.yPt,
    };
    setElements((prev) => [...prev, newEl]);
    setSelectedId(newEl.id);
    if (enterEditMode) setEditingTextId(newEl.id);
    return newEl;
  };

  const handlePageMouseDown = (e: React.MouseEvent<HTMLDivElement>, page: PdfPageData, scale: number) => {
    if (e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPt = (e.clientX - rect.left) / scale;
    const yPt = (e.clientY - rect.top) / scale;

    // Eyedropper color sampling
    if (eyedropperActive && selectedId) {
      if (page.renderDataUrl) {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = img.width;
          c.height = img.height;
          const ctx = c.getContext('2d')!;
          ctx.drawImage(img, 0, 0);
          const px = Math.min(c.width - 1, Math.max(0, Math.round((xPt / page.widthPt) * c.width)));
          const py = Math.min(c.height - 1, Math.max(0, Math.round((yPt / page.heightPt) * c.height)));
          const d = ctx.getImageData(px, py, 1, 1).data;
          const hex = `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
          updateElement(selectedId, { color: hex });
          onShowToast(`Sampled color ${hex}`);
        };
        img.src = page.renderDataUrl;
      }
      setEyedropperActive(false);
      return;
    }

    // Place pending image / stamp / signature
    if (toolMode === 'image-place' && pendingAsset) {
      pushHistory();
      const el: ImageOverlayElement = {
        type: 'image',
        id: `img-${Date.now()}`,
        pageId: page.id,
        xPt: Math.max(0, xPt - pendingAsset.asset.width / 2),
        yPt: Math.max(0, yPt - pendingAsset.asset.height / 2),
        widthPt: pendingAsset.asset.width,
        heightPt: pendingAsset.asset.height,
        dataUrl: pendingAsset.asset.dataUrl,
        label: pendingAsset.asset.label,
        kind: pendingAsset.kind,
      };
      setElements((prev) => [...prev, el]);
      setSelectedId(el.id);
      setPendingAsset(null);
      setToolMode('text');
      return;
    }

    // Place pending form symbol (X, Check, Dot)
    if (toolMode === 'form-symbol' && pendingFormSymbol) {
      pushHistory();
      const el: FormOverlayElement = {
        type: 'form',
        id: `sym-${Date.now()}`,
        pageId: page.id,
        xPt: Math.max(0, xPt - 8),
        yPt: Math.max(0, yPt - 8),
        widthPt: 18,
        heightPt: 18,
        fieldKind: pendingFormSymbol,
        name: `sym_${Date.now()}`,
        value: '',
        tabOrder: elements.filter((x) => x.type === 'form').length + 1,
      };
      setElements((prev) => [...prev, el]);
      setSelectedId(el.id);
      return;
    }

    // Place pending form field
    if (toolMode === 'form-field' && pendingFormField) {
      pushHistory();
      const defaults: Record<FormFieldKind, { w: number; h: number }> = {
        text: { w: 150, h: 24 },
        textarea: { w: 190, h: 64 },
        dropdown: { w: 150, h: 24 },
        radio: { w: 18, h: 18 },
        checkbox: { w: 18, h: 18 },
        signature: { w: 170, h: 46 },
      };
      const sz = defaults[pendingFormField];
      const count = elements.filter((x) => x.type === 'form').length + 1;
      const el: FormOverlayElement = {
        type: 'form',
        id: `ff-${Date.now()}`,
        pageId: page.id,
        xPt: Math.max(0, xPt - sz.w / 2),
        yPt: Math.max(0, yPt - sz.h / 2),
        widthPt: sz.w,
        heightPt: sz.h,
        fieldKind: pendingFormField,
        name: `field_${count}`,
        value: '',
        checked: false,
        options: pendingFormField === 'dropdown' ? ['Option 1', 'Option 2', 'Option 3'] : undefined,
        tabOrder: count,
      };
      setElements((prev) => [...prev, el]);
      setSelectedId(el.id);
      setPendingFormField(null);
      setToolMode('text');
      return;
    }

    // Place comment pin
    if (toolMode === 'annotate-comment') {
      pushHistory();
      const el: AnnotationOverlayElement = {
        type: 'annotation',
        id: `cmt-${Date.now()}`,
        pageId: page.id,
        kind: 'comment',
        color: '#FFD500',
        xPt,
        yPt,
        widthPt: 22,
        heightPt: 22,
        commentText: '',
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setElements((prev) => [...prev, el]);
      setSelectedId(el.id);
      setSidePanel('comments');
      setToolMode('text');
      return;
    }

    // Drag-to-draw modes (link, whiteout, shape, highlight, underline, strikeout, freehand)
    if (
      toolMode === 'link' ||
      toolMode === 'whiteout' ||
      toolMode === 'shape' ||
      toolMode === 'annotate-highlight' ||
      toolMode === 'annotate-underline' ||
      toolMode === 'annotate-strikeout' ||
      toolMode === 'annotate-freehand-highlight' ||
      toolMode === 'annotate-draw'
    ) {
      setDrawSession({
        pageId: page.id,
        startXPt: xPt,
        startYPt: yPt,
        curXPt: xPt,
        curYPt: yPt,
        points: [{ xPt, yPt }],
      });
      return;
    }

    // Default Text Mode: deselect or create new text box
    if (toolMode === 'text') {
      if (selectedId) {
        revertUnchangedOverlay(selectedId);
        setSelectedId(null);
        setEditingTextId(null);
        return;
      }
      pushHistory();
      const newTxt: TextOverlayElement = {
        type: 'text',
        id: `txt-${Date.now()}`,
        pageId: page.id,
        xPt,
        yPt: Math.max(0, yPt - 8),
        widthPt: 150,
        heightPt: 22,
        text: 'Type your text',
        fontFamilyLabel: 'Helvetica',
        fontCss: "'Helvetica Neue', Helvetica, Arial, sans-serif",
        fontSizePt: 14,
        bold: false,
        italic: false,
        align: 'left',
        color: '#000000',
      };
      setElements((prev) => [...prev, newTxt]);
      setSelectedId(newTxt.id);
      setEditingTextId(newTxt.id);
    }
  };

  const handlePageMouseMove = (e: React.MouseEvent<HTMLDivElement>, page: PdfPageData, scale: number) => {
    if (!drawSession || drawSession.pageId !== page.id) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPt = Math.max(0, Math.min(page.widthPt, (e.clientX - rect.left) / scale));
    const yPt = Math.max(0, Math.min(page.heightPt, (e.clientY - rect.top) / scale));
    setDrawSession((prev) =>
      prev
        ? {
            ...prev,
            curXPt: xPt,
            curYPt: yPt,
            points: [...prev.points, { xPt, yPt }],
          }
        : null
    );
  };

  const handlePageMouseUp = () => {
    if (!drawSession) return;
    const xPt = Math.min(drawSession.startXPt, drawSession.curXPt);
    const yPt = Math.min(drawSession.startYPt, drawSession.curYPt);
    const wPt = Math.abs(drawSession.curXPt - drawSession.startXPt);
    const hPt = Math.abs(drawSession.curYPt - drawSession.startYPt);

    if (toolMode === 'annotate-draw' || toolMode === 'annotate-freehand-highlight') {
      if (drawSession.points.length > 1) {
        pushHistory();
        const el: AnnotationOverlayElement = {
          type: 'annotation',
          id: `ann-${Date.now()}`,
          pageId: drawSession.pageId,
          kind: toolMode === 'annotate-draw' ? 'draw' : 'freehand_highlight',
          color: activeAnnotateColor,
          xPt,
          yPt,
          widthPt: Math.max(8, wPt),
          heightPt: Math.max(8, hPt),
          points: drawSession.points,
        };
        setElements((prev) => [...prev, el]);
      }
      setDrawSession(null);
      return;
    }

    const finalW = wPt < 10 ? 110 : wPt;
    const finalH = hPt < 8 ? (toolMode.startsWith('annotate-') ? 16 : 42) : hPt;

    pushHistory();
    if (toolMode === 'link') {
      const el: LinkOverlayElement = {
        type: 'link',
        id: `lnk-${Date.now()}`,
        pageId: drawSession.pageId,
        xPt,
        yPt,
        widthPt: finalW,
        heightPt: finalH,
        kind: 'url',
        targetValue: 'https://example.com',
      };
      setElements((prev) => [...prev, el]);
      setSelectedId(el.id);
    } else if (toolMode === 'whiteout') {
      const el: ShapeOrWhiteoutElement = {
        type: 'whiteout',
        id: `wo-${Date.now()}`,
        pageId: drawSession.pageId,
        shapeKind: 'whiteout',
        xPt,
        yPt,
        widthPt: finalW,
        heightPt: finalH,
        borderWidth: 0,
        borderColor: 'transparent',
        backgroundColor: '#FFFFFF',
      };
      setElements((prev) => [...prev, el]);
      setSelectedId(el.id);
    } else if (toolMode === 'shape') {
      const el: ShapeOrWhiteoutElement = {
        type: 'shape',
        id: `shp-${Date.now()}`,
        pageId: drawSession.pageId,
        shapeKind: activeShapeKind,
        xPt: activeShapeKind === 'line' || activeShapeKind === 'arrow' ? drawSession.startXPt : xPt,
        yPt: activeShapeKind === 'line' || activeShapeKind === 'arrow' ? drawSession.startYPt : yPt,
        widthPt:
          activeShapeKind === 'line' || activeShapeKind === 'arrow'
            ? drawSession.curXPt - drawSession.startXPt || 100
            : finalW,
        heightPt:
          activeShapeKind === 'line' || activeShapeKind === 'arrow'
            ? drawSession.curYPt - drawSession.startYPt || 0
            : finalH,
        borderWidth: 2,
        borderColor: '#FF0000',
        backgroundColor: 'transparent',
      };
      setElements((prev) => [...prev, el]);
      setSelectedId(el.id);
    } else if (
      toolMode === 'annotate-highlight' ||
      toolMode === 'annotate-underline' ||
      toolMode === 'annotate-strikeout'
    ) {
      const kindMap = {
        'annotate-highlight': 'highlight',
        'annotate-underline': 'underline',
        'annotate-strikeout': 'strikeout',
      } as const;
      const el: AnnotationOverlayElement = {
        type: 'annotation',
        id: `ann-${Date.now()}`,
        pageId: drawSession.pageId,
        kind: kindMap[toolMode],
        color: activeAnnotateColor,
        xPt,
        yPt,
        widthPt: finalW,
        heightPt: finalH,
      };
      setElements((prev) => [...prev, el]);
      setSelectedId(el.id);
    }
    setDrawSession(null);
  };

  // Page operations
  const insertBlankPageAt = (index: number) => {
    pushHistory();
    const blank = createBlankPdfPage();
    setPages((prev) => [...prev.slice(0, index), blank, ...prev.slice(index)]);
  };

  const deletePage = (pageId: string) => {
    if (pages.length <= 1) {
      onShowToast('Cannot delete the only page in the document.');
      return;
    }
    pushHistory();
    setPages((prev) => prev.filter((p) => p.id !== pageId));
    setElements((prev) => prev.filter((el) => el.pageId !== pageId));
  };

  const zoomPage = (pageId: string, delta: number) => {
    setPages((prev) =>
      prev.map((p) =>
        p.id === pageId ? { ...p, zoom: Math.min(2.0, Math.max(0.55, Math.round((p.zoom + delta) * 100) / 100)) } : p
      )
    );
  };

  const rotatePage = (pageId: string, delta: 90 | -90) => {
    pushHistory();
    setPages((prev) =>
      prev.map((p) => {
        if (p.id !== pageId) return p;
        const nextRot = ((p.rotation + delta + 360) % 360) as 0 | 90 | 180 | 270;
        return { ...p, rotation: nextRot };
      })
    );
  };

  // Image upload handler
  const handleImageFileUpload = (files: FileList | null) => {
    if (!files || !files[0]) return;
    const f = files[0];
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const maxW = 180;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const asset: SavedAsset = {
          id: `img-asset-${Date.now()}`,
          label: f.name,
          dataUrl,
          width: Math.round(img.width * scale),
          height: Math.round(img.height * scale),
        };
        setStampsAndImages((prev) => [asset, ...prev]);
        setPendingAsset({ asset, kind: 'image' });
        setToolMode('image-place');
        setOpenToolbarMenu(null);
        onShowToast('Click anywhere on a page to place the image.');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(f);
  };

  // Auto-detect form fields
  const handleAutoDetectFields = () => {
    pushHistory();
    let added = 0;
    const newEls: FormOverlayElement[] = [];
    pages.forEach((p) => {
      p.extractedSpans.forEach((sp) => {
        if (/_{3,}|\[\s*\]|\(\s*\)/.test(sp.text)) {
          added++;
          newEls.push({
            type: 'form',
            id: `ff-auto-${Date.now()}-${added}`,
            pageId: p.id,
            xPt: sp.xPt,
            yPt: sp.yPt,
            widthPt: Math.max(80, sp.widthPt),
            heightPt: Math.max(20, sp.heightPt),
            fieldKind: /\[\s*\]/.test(sp.text) ? 'checkbox' : 'text',
            name: `detected_${added}`,
            value: '',
            tabOrder: elements.length + added,
          });
        }
      });
    });
    if (added === 0 && pages[0]) {
      // Place one smart field if none had underscores
      added = 1;
      newEls.push({
        type: 'form',
        id: `ff-auto-${Date.now()}`,
        pageId: pages[0].id,
        xPt: 72,
        yPt: 180,
        widthPt: 180,
        heightPt: 24,
        fieldKind: 'text',
        name: 'detected_field_1',
        value: '',
        tabOrder: elements.length + 1,
      });
    }
    setElements((prev) => [...prev, ...newEls]);
    setOpenToolbarMenu(null);
    onShowToast(`Detected ${added} form field(s).`);
  };

  // Find & Replace logic across extracted spans + text overlays
  const handleFindCount = (query: string, matchCase: boolean) => {
    if (!query) return 0;
    const cmp = (s: string) => (matchCase ? s : s.toLowerCase());
    const q = cmp(query);
    let count = 0;
    const replacedSpanIds = new Set([
      ...deletedSpanIds,
      ...elements.filter((e): e is TextOverlayElement => e.type === 'text' && !!e.sourceSpanId).map((e) => e.sourceSpanId!),
    ]);
    elements.forEach((el) => {
      if (el.type === 'text' && cmp(el.text).includes(q)) count++;
    });
    pages.forEach((p) => {
      p.extractedSpans.forEach((sp) => {
        if (!replacedSpanIds.has(sp.id) && cmp(sp.text).includes(q)) count++;
      });
    });
    return count;
  };

  const replaceTextOccurrences = (query: string, replacement: string, matchCase: boolean, all: boolean): number => {
    if (!query) return 0;
    pushHistory();
    const flags = matchCase ? (all ? 'g' : '') : all ? 'gi' : 'i';
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, flags);
    let count = 0;

    const replacedSpanIds = new Set([
      ...deletedSpanIds,
      ...elements.filter((e): e is TextOverlayElement => e.type === 'text' && !!e.sourceSpanId).map((e) => e.sourceSpanId!),
    ]);

    const updatedElements = elements.map((el) => {
      if (el.type === 'text' && regex.test(el.text) && (all || count === 0)) {
        count++;
        return { ...el, text: el.text.replace(regex, replacement) };
      }
      return el;
    });

    const newlyConverted: TextOverlayElement[] = [];
    for (const p of pages) {
      for (const sp of p.extractedSpans) {
        if (replacedSpanIds.has(sp.id)) continue;
        if (regex.test(sp.text) && (all || count === 0)) {
          count++;
          newlyConverted.push({
            type: 'text',
            id: `txt-rep-${Date.now()}-${count}`,
            pageId: p.id,
            xPt: sp.xPt,
            yPt: sp.yPt,
            widthPt: Math.max(sp.widthPt + 40, 120),
            heightPt: Math.max(sp.heightPt, sp.fontSizePt * 1.35),
            text: sp.text.replace(regex, replacement),
            fontFamilyLabel: sp.fontFamilyLabel,
            fontCss: sp.fontCss,
            fontSizePt: sp.fontSizePt,
            bold: sp.bold,
            italic: sp.italic,
            align: 'left',
            color: sp.color,
            replacesRect: { xPt: sp.xPt, yPt: sp.yPt, widthPt: sp.widthPt, heightPt: sp.heightPt },
            replacesBgColor: sp.bgColor || '#FFFFFF',
            sourceSpanId: sp.id,
            scaleX: sp.scaleX,
            cssBaselineRatio: sp.cssBaselineRatio,
            baselineYPt: sp.baselineYPt,
            initialYPt: sp.yPt,
          });
        }
      }
    }

    setElements([...updatedElements, ...newlyConverted]);
    return count;
  };

  const selectedElement = elements.find((el) => el.id === selectedId) || null;
  const commentElements = elements.filter((e): e is AnnotationOverlayElement => e.type === 'annotation' && e.kind === 'comment');

  const escBannerText =
    eyedropperActive
      ? 'Click anywhere on the document to pick a color (ESC to cancel)'
      : toolMode === 'whiteout' || toolMode === 'link' || toolMode === 'shape'
      ? 'Press ESC to cancel'
      : pendingAsset
      ? 'Click on page to place (ESC to cancel)'
      : pendingFormField || pendingFormSymbol
      ? 'Click on page to place form element (ESC to cancel)'
      : toolMode.startsWith('annotate-')
      ? 'Drag on page to annotate (ESC to cancel)'
      : null;

  return (
    <div className="editor-workspace" ref={workspaceRef}>
      {escBannerText && <div className="esc-cancel-toast">{escBannerText}</div>}

      {/* Top Sticky Editor Toolbar */}
      <div className="tools-menu-sticky-wrap">
        <div className="tools-menu" ref={toolbarRef}>
          {/* 1. Text split button */}
          <div className="sejda-btn-group">
            <button
              type="button"
              className={`sejda-tool-btn ${toolMode === 'text' ? 'active' : ''}`}
              title="Add text. Change or delete existing text."
              onClick={() => {
                setToolMode('text');
                setPendingAsset(null);
                setOpenToolbarMenu(null);
              }}
            >
              <IconTextTool size={15} />
              <span>Text</span>
            </button>
            <button
              type="button"
              className={`sejda-tool-btn sejda-tool-split-caret ${openToolbarMenu === 'text-more' ? 'solid-active' : ''}`}
              title="More text related tools."
              onClick={() => setOpenToolbarMenu((m) => (m === 'text-more' ? null : 'text-more'))}
            >
              <IconCaretDown size={9} />
            </button>

            {openToolbarMenu === 'text-more' && (
              <div className="sejda-dropdown-panel" style={{ minWidth: 185 }}>
                <button
                  type="button"
                  className="sejda-dropdown-option"
                  onClick={() => {
                    setOpenToolbarMenu(null);
                    setShowFindReplace(true);
                  }}
                >
                  <IconSearch size={14} />
                  <span>Find &amp; Replace</span>
                </button>
              </div>
            )}
          </div>

          {/* 2. Links */}
          <div className="sejda-btn-group">
            <button
              type="button"
              className={`sejda-tool-btn ${toolMode === 'link' ? 'active' : ''}`}
              title="Add links. Change existing links."
              onClick={() => {
                setToolMode('link');
                setOpenToolbarMenu(null);
              }}
            >
              <IconLink size={14} />
              <span>Links</span>
            </button>
          </div>

          {/* 3. Forms */}
          <div className="sejda-btn-group">
            <button
              type="button"
              className={`sejda-tool-btn ${openToolbarMenu === 'forms' ? 'solid-active' : toolMode.startsWith('form-') ? 'active' : ''}`}
              title="Fill out forms. Add new form fields"
              onClick={() => setOpenToolbarMenu((m) => (m === 'forms' ? null : 'forms'))}
            >
              <IconForms size={14} />
              <span>Forms</span>
              <IconCaretDown size={9} />
            </button>

            {openToolbarMenu === 'forms' && (
              <div className="sejda-dropdown-panel forms-dropdown">
                <div className="sejda-dropdown-section-header">ADD TEXT AND SYMBOLS</div>
                <div className="forms-symbols-row">
                  <button
                    type="button"
                    className="forms-symbol-btn"
                    title="Text"
                    onClick={() => {
                      setToolMode('text');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    <IconTextTool size={16} />
                  </button>
                  <button
                    type="button"
                    className="forms-symbol-btn"
                    title="X mark"
                    onClick={() => {
                      setPendingFormSymbol('xmark');
                      setToolMode('form-symbol');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    ✕
                  </button>
                  <button
                    type="button"
                    className="forms-symbol-btn"
                    title="Checkmark"
                    onClick={() => {
                      setPendingFormSymbol('checkmark');
                      setToolMode('form-symbol');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    ✓
                  </button>
                  <button
                    type="button"
                    className="forms-symbol-btn"
                    title="Black dot"
                    onClick={() => {
                      setPendingFormSymbol('blackdot');
                      setToolMode('form-symbol');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    ●
                  </button>
                </div>

                <div className="sejda-dropdown-section-header">ADD NEW FORM FIELDS</div>
                <div className="forms-fields-grid">
                  {(
                    [
                      { kind: 'text', label: 'Text', icon: '▭' },
                      { kind: 'radio', label: 'Radio button', icon: '◉' },
                      { kind: 'textarea', label: 'Text multiline', icon: '▤' },
                      { kind: 'checkbox', label: 'Checkbox', icon: '☑' },
                      { kind: 'dropdown', label: 'Drop-down list', icon: '▾' },
                      { kind: 'signature', label: 'Signature box', icon: '✍' },
                    ] as Array<{ kind: FormFieldKind; label: string; icon: string }>
                  ).map((item) => (
                    <button
                      key={item.kind}
                      type="button"
                      className="sejda-dropdown-option"
                      style={{ padding: '6px 8px' }}
                      onClick={() => {
                        setPendingFormField(item.kind);
                        setToolMode('form-field');
                        setOpenToolbarMenu(null);
                      }}
                    >
                      <span style={{ width: 16, textAlign: 'center', color: '#0282e5' }}>{item.icon}</span>
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>

                <button type="button" className="ai-detect-btn" onClick={handleAutoDetectFields}>
                  <IconSparkles size={14} />
                  <span>Detect fields</span>
                </button>

                <div className="sejda-dropdown-section-header">CHANGE EXISTING FORM FIELDS</div>
                <button
                  type="button"
                  className="sejda-dropdown-option"
                  onClick={() => {
                    setFormEditMode((v) => !v);
                    setOpenToolbarMenu(null);
                  }}
                >
                  <span>{formEditMode ? '🟢' : '⚪'}</span>
                  <span>Form Edit mode</span>
                </button>
                <button
                  type="button"
                  className="sejda-dropdown-option"
                  onClick={() => {
                    setShowTabOrder((v) => !v);
                    setOpenToolbarMenu(null);
                  }}
                >
                  <span>⇅</span>
                  <span>Change tab order</span>
                </button>

                <div className="sejda-dropdown-section-header">SHARE PUBLICLY WITH OTHERS</div>
                <button
                  type="button"
                  className="sejda-dropdown-option"
                  onClick={() => {
                    setOpenToolbarMenu(null);
                    setShowPublishModal(true);
                  }}
                >
                  <span>👥</span>
                  <span>Publish for others to fill &amp; sign</span>
                </button>
              </div>
            )}
          </div>

          {/* 4. Images */}
          <div className="sejda-btn-group">
            <button
              type="button"
              className={`sejda-tool-btn ${openToolbarMenu === 'images' ? 'solid-active' : toolMode === 'image-place' || toolMode === 'delete-image' ? 'active' : ''}`}
              title="Add images. Delete existing images."
              onClick={() => setOpenToolbarMenu((m) => (m === 'images' ? null : 'images'))}
            >
              <IconImage size={14} />
              <span>Images</span>
              <IconCaretDown size={9} />
            </button>

            <input
              ref={imageUploadInputRef}
              type="file"
              accept=".jpg,.jpeg,.gif,.tiff,.tif,.bmp,.png,.webp,image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                handleImageFileUpload(e.target.files);
                e.target.value = '';
              }}
            />

            {openToolbarMenu === 'images' && (
              <div className="sejda-dropdown-panel" style={{ minWidth: 224 }}>
                {stampsAndImages.map((asset) => (
                  <div
                    key={asset.id}
                    className="asset-preview-card"
                    onClick={() => {
                      setPendingAsset({ asset, kind: 'stamp' });
                      setToolMode('image-place');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    <img src={asset.dataUrl} alt={asset.label} style={{ maxHeight: 38, maxWidth: 145 }} />
                    <button
                      type="button"
                      className="asset-preview-remove"
                      title="Remove"
                      onClick={(e) => {
                        e.stopPropagation();
                        setStampsAndImages((prev) => prev.filter((x) => x.id !== asset.id));
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  className="dropdown-btn-secondary"
                  onClick={() => imageUploadInputRef.current?.click()}
                >
                  + New Image
                </button>
                <button
                  type="button"
                  className="dropdown-btn-tertiary"
                  onClick={() => {
                    setToolMode('delete-image');
                    setOpenToolbarMenu(null);
                    onShowToast('Click any placed image on the page to delete it.');
                  }}
                >
                  Delete existing image
                </button>
                <button
                  type="button"
                  className="dropdown-btn-tertiary"
                  onClick={() => {
                    setOpenToolbarMenu(null);
                    setShowCreateStamp(true);
                  }}
                >
                  <IconStamp size={14} />
                  <span>New Stamp</span>
                </button>
              </div>
            )}
          </div>

          {/* 5. Sign */}
          <div className="sejda-btn-group">
            <button
              type="button"
              className={`sejda-tool-btn ${openToolbarMenu === 'sign' ? 'solid-active' : ''}`}
              title="Add signature"
              onClick={() => setOpenToolbarMenu((m) => (m === 'sign' ? null : 'sign'))}
            >
              <IconSignature size={15} />
              <span>Sign</span>
              <IconCaretDown size={9} />
            </button>

            {openToolbarMenu === 'sign' && (
              <div className="sejda-dropdown-panel" style={{ minWidth: 224 }}>
                {signatures.map((sig) => (
                  <div
                    key={sig.id}
                    className="asset-preview-card"
                    onClick={() => {
                      setPendingAsset({ asset: sig, kind: 'signature' });
                      setToolMode('image-place');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    <img src={sig.dataUrl} alt={sig.label} style={{ maxHeight: 38, maxWidth: 150 }} />
                    <button
                      type="button"
                      className="asset-preview-remove"
                      title="Remove"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSignatures((prev) => prev.filter((x) => x.id !== sig.id));
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  className="dropdown-btn-secondary"
                  onClick={() => {
                    setOpenToolbarMenu(null);
                    setShowCreateSignature(true);
                  }}
                >
                  + New Signature
                </button>
              </div>
            )}
          </div>

          {/* 6. Whiteout */}
          <div className="sejda-btn-group">
            <button
              type="button"
              className={`sejda-tool-btn ${toolMode === 'whiteout' ? 'active' : ''}`}
              title="Whiteout"
              onClick={() => {
                setToolMode('whiteout');
                setOpenToolbarMenu(null);
              }}
            >
              <IconEraser size={14} />
              <span>Whiteout</span>
            </button>
          </div>

          {/* 7. Annotate */}
          <div className="sejda-btn-group">
            <button
              type="button"
              className={`sejda-tool-btn ${openToolbarMenu === 'annotate' ? 'solid-active' : toolMode.startsWith('annotate-') ? 'active' : ''}`}
              title="Highlight, underline, strike out text. Draw freehand"
              onClick={() => setOpenToolbarMenu((m) => (m === 'annotate' ? null : 'annotate'))}
            >
              <IconHighlighter size={14} />
              <span>Annotate</span>
              <IconCaretDown size={9} />
            </button>

            {openToolbarMenu === 'annotate' && (
              <div className="sejda-dropdown-panel annotate-dropdown">
                <div className="annotate-row" style={{ paddingTop: 10, paddingBottom: 10 }}>
                  <button
                    type="button"
                    className="annotate-label-btn"
                    onClick={() => setShowAnnotations((v) => !v)}
                  >
                    <span>{showAnnotations ? '🔘' : '⚪'}</span>
                    <span>Show annotations</span>
                  </button>
                </div>

                <div className="sejda-dropdown-section-header">TEXT</div>
                <div className="annotate-row">
                  <button
                    type="button"
                    className="annotate-label-btn"
                    onClick={() => {
                      setActiveAnnotateColor(ANNOTATE_STRIKEOUT_COLORS[0]);
                      setToolMode('annotate-strikeout');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    <span style={{ textDecoration: 'line-through', width: 16, textAlign: 'center' }}>S</span>
                    <span>Strike out</span>
                  </button>
                  <div className="annotate-color-dots">
                    {ANNOTATE_STRIKEOUT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className="annotate-dot"
                        style={{ color: c }}
                        onClick={() => {
                          setActiveAnnotateColor(c);
                          setToolMode('annotate-strikeout');
                          setOpenToolbarMenu(null);
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="annotate-row">
                  <button
                    type="button"
                    className="annotate-label-btn"
                    onClick={() => {
                      setActiveAnnotateColor(ANNOTATE_STANDARD_COLORS[0]);
                      setToolMode('annotate-highlight');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    <IconHighlighter size={14} />
                    <span>Highlight</span>
                  </button>
                  <div className="annotate-color-dots">
                    {ANNOTATE_STANDARD_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className="annotate-dot"
                        style={{ color: c }}
                        onClick={() => {
                          setActiveAnnotateColor(c);
                          setToolMode('annotate-highlight');
                          setOpenToolbarMenu(null);
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="annotate-row">
                  <button
                    type="button"
                    className="annotate-label-btn"
                    onClick={() => {
                      setActiveAnnotateColor(ANNOTATE_STANDARD_COLORS[0]);
                      setToolMode('annotate-underline');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    <span style={{ textDecoration: 'underline', width: 16, textAlign: 'center' }}>U</span>
                    <span>Underline</span>
                  </button>
                  <div className="annotate-color-dots">
                    {ANNOTATE_STANDARD_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className="annotate-dot"
                        style={{ color: c }}
                        onClick={() => {
                          setActiveAnnotateColor(c);
                          setToolMode('annotate-underline');
                          setOpenToolbarMenu(null);
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="sejda-dropdown-section-header">FREEHAND</div>
                <div className="annotate-row">
                  <button
                    type="button"
                    className="annotate-label-btn"
                    onClick={() => {
                      setActiveAnnotateColor(ANNOTATE_STANDARD_COLORS[0]);
                      setToolMode('annotate-freehand-highlight');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    <IconHighlighter size={14} />
                    <span>Highlight</span>
                  </button>
                  <div className="annotate-color-dots">
                    {ANNOTATE_STANDARD_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className="annotate-dot"
                        style={{ color: c }}
                        onClick={() => {
                          setActiveAnnotateColor(c);
                          setToolMode('annotate-freehand-highlight');
                          setOpenToolbarMenu(null);
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="annotate-row">
                  <button
                    type="button"
                    className="annotate-label-btn"
                    onClick={() => {
                      setActiveAnnotateColor('#000000');
                      setToolMode('annotate-draw');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    <span>✎</span>
                    <span>Draw</span>
                  </button>
                  <div className="annotate-color-dots">
                    {ANNOTATE_STANDARD_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className="annotate-dot"
                        style={{ color: c }}
                        onClick={() => {
                          setActiveAnnotateColor(c);
                          setToolMode('annotate-draw');
                          setOpenToolbarMenu(null);
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="sejda-dropdown-section-header">COMMENTS</div>
                <button
                  type="button"
                  className="sejda-dropdown-option"
                  onClick={() => {
                    setToolMode('annotate-comment');
                    setOpenToolbarMenu(null);
                    onShowToast('Click anywhere on a page to place a comment.');
                  }}
                >
                  <IconCommentLines size={14} />
                  <span>Comment</span>
                </button>
              </div>
            )}
          </div>

          {/* 8. Shapes */}
          <div className="sejda-btn-group">
            <button
              type="button"
              className={`sejda-tool-btn ${openToolbarMenu === 'shapes' ? 'solid-active' : toolMode === 'shape' ? 'active' : ''}`}
              title="Add rectangles, ellipse, circles, lines or arrows."
              onClick={() => setOpenToolbarMenu((m) => (m === 'shapes' ? null : 'shapes'))}
            >
              <IconShapes size={14} />
              <span>Shapes</span>
              <IconCaretDown size={9} />
            </button>

            {openToolbarMenu === 'shapes' && (
              <div className="sejda-dropdown-panel" style={{ minWidth: 160 }}>
                {(
                  [
                    { kind: 'ellipse', label: 'Ellipse', icon: '◯' },
                    { kind: 'rectangle', label: 'Rectangle', icon: '▢' },
                    { kind: 'line', label: 'Line', icon: '╲' },
                    { kind: 'arrow', label: 'Arrow', icon: '↘' },
                  ] as Array<{ kind: ShapeKind; label: string; icon: string }>
                ).map((s) => (
                  <button
                    key={s.kind}
                    type="button"
                    className="sejda-dropdown-option"
                    onClick={() => {
                      setActiveShapeKind(s.kind);
                      setToolMode('shape');
                      setOpenToolbarMenu(null);
                    }}
                  >
                    <span style={{ width: 16, textAlign: 'center' }}>{s.icon}</span>
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 9. Undo */}
          <div className="sejda-btn-group">
            <button
              type="button"
              className="sejda-tool-btn"
              title="Undo"
              onClick={handleUndo}
              disabled={history.length === 0}
              style={{ opacity: history.length === 0 ? 0.55 : 1 }}
            >
              <IconUndo size={14} />
              <span>Undo</span>
            </button>
          </div>
        </div>
      </div>

      {/* Right-Side Floating Menu (#thumbs-menu) */}
      <div className="right-floating-menu">
        <button
          type="button"
          className={`right-float-btn ${sidePanel === 'nav' ? 'active' : ''}`}
          title="Navigate through the document"
          onClick={() => setSidePanel((p) => (p === 'nav' ? null : 'nav'))}
        >
          <IconThumbnails size={16} />
        </button>
        <button
          type="button"
          className={`right-float-btn ${showAttachmentsModal ? 'active' : ''}`}
          title="Attachments"
          onClick={() => setShowAttachmentsModal(true)}
        >
          <IconPaperclip size={16} />
        </button>
        <button
          type="button"
          className={`right-float-btn ${sidePanel === 'comments' ? 'active' : ''}`}
          title="Comments"
          onClick={() => setSidePanel((p) => (p === 'comments' ? null : 'comments'))}
        >
          <IconCommentLines size={16} />
        </button>
      </div>

      {/* Pages Column */}
      <div className="pages-column">
        {pages.map((page, pageIdx) => {
          const scale = getPageDisplayScale(page);
          const displayW = page.widthPt * scale;
          const displayH = page.heightPt * scale;
          const pageEls = elements.filter((el) => el.pageId === page.id);
          const replacedSpanIds = new Set([
            ...deletedSpanIds,
            ...pageEls
              .filter((e): e is TextOverlayElement => e.type === 'text' && !!e.sourceSpanId)
              .map((e) => e.sourceSpanId!),
          ]);

          const selectedOnThisPage =
            selectedElement && selectedElement.pageId === page.id ? selectedElement : null;

          return (
            <React.Fragment key={page.id}>
              <div
                ref={(el) => {
                  pageRefs.current[page.id] = el;
                }}
                className="page-above-bar"
              >
                <span className="page-number-label">{pageIdx + 1}</span>
                <div className="page-tools-group">
                  <button
                    type="button"
                    className="page-tool-btn"
                    title="Delete page"
                    onClick={() => deletePage(page.id)}
                  >
                    <IconTrash size={13} />
                  </button>
                  <button
                    type="button"
                    className="page-tool-btn"
                    title="Zoom in"
                    onClick={() => zoomPage(page.id, 0.15)}
                  >
                    <IconZoomIn size={13} />
                  </button>
                  <button
                    type="button"
                    className="page-tool-btn"
                    title="Zoom out"
                    onClick={() => zoomPage(page.id, -0.15)}
                  >
                    <IconZoomOut size={13} />
                  </button>
                  <button
                    type="button"
                    className="page-tool-btn"
                    title="Rotate left"
                    onClick={() => rotatePage(page.id, -90)}
                  >
                    <IconRotateLeft size={13} />
                  </button>
                  <button
                    type="button"
                    className="page-tool-btn"
                    title="Rotate right"
                    onClick={() => rotatePage(page.id, 90)}
                  >
                    <IconRotateRight size={13} />
                  </button>
                </div>
                <button type="button" className="insert-page-btn" onClick={() => insertBlankPageAt(pageIdx)}>
                  <IconPlusCircle size={13} />
                  <span>Insert page here</span>
                </button>
              </div>

              {/* PDF Page Sheet */}
              <div
                className="pdf-page-sheet"
                style={{
                  width: displayW,
                  height: displayH,
                  cursor:
                    eyedropperActive ||
                    toolMode === 'whiteout' ||
                    toolMode === 'link' ||
                    toolMode === 'shape' ||
                    toolMode.startsWith('annotate-')
                      ? 'crosshair'
                      : toolMode === 'text'
                      ? 'text'
                      : 'copy',
                  transform: page.rotation ? `rotate(${page.rotation}deg)` : undefined,
                  margin: page.rotation === 90 || page.rotation === 270 ? '70px 0' : undefined,
                }}
                onMouseDown={(e) => handlePageMouseDown(e, page, scale)}
                onMouseMove={(e) => handlePageMouseMove(e, page, scale)}
                onMouseUp={handlePageMouseUp}
              >
                {page.renderDataUrl && (
                  <img
                    src={page.renderDataUrl}
                    alt={`Page ${pageIdx + 1}`}
                    className="pdf-page-canvas-img"
                    draggable={false}
                  />
                )}

                {/* Original PDF extracted text hit-targets (hover shows dashed blue + move cursor; drag to move, click to edit) */}
                {toolMode === 'text' &&
                  page.extractedSpans.map((sp) => {
                    if (replacedSpanIds.has(sp.id)) return null;
                    return (
                      <div
                        key={sp.id}
                        style={{
                          position: 'absolute',
                          left: sp.xPt * scale - 2,
                          top: sp.yPt * scale - 1,
                          width: sp.widthPt * scale + 4,
                          height: sp.heightPt * scale + 2,
                          fontSize: sp.fontSizePt * scale,
                          fontFamily: sp.fontCss,
                          fontWeight: sp.bold ? 700 : 400,
                          fontStyle: sp.italic ? 'italic' : 'normal',
                          cursor: 'move',
                          borderRadius: 1,
                        }}
                        className="extracted-span-hitbox"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          const created = convertExtractedSpanToEditable(page.id, sp, false);
                          setDragMoveSession({
                            elementId: created.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origXPt: created.xPt,
                            origYPt: created.yPt,
                            origWPt: created.widthPt,
                            origHPt: created.heightPt,
                            scale,
                            mode: 'move',
                            clickToEditOnUp: true,
                          });
                        }}
                      />
                    );
                  })}

                {/* Whiteout patches behind edited original PDF text (tightly fitted so table borders never clip) */}
                {pageEls.map((el) => {
                  if (el.type !== 'text' || !el.replacesRect) return null;
                  const rr = el.replacesRect;
                  const baseY = el.baselineYPt !== undefined ? el.baselineYPt : rr.yPt + el.fontSizePt * 0.82;
                  const patchTop = baseY - el.fontSizePt * 0.76;
                  const patchH = el.fontSizePt * 0.92;
                  return (
                    <div
                      key={`patch-${el.id}`}
                      style={{
                        position: 'absolute',
                        left: (rr.xPt - 0.5) * scale,
                        top: patchTop * scale,
                        width: (rr.widthPt + 2) * scale,
                        height: patchH * scale,
                        backgroundColor: el.replacesBgColor || '#FFFFFF',
                        pointerEvents: 'none',
                      }}
                    />
                  );
                })}

                {/* Whiteouts & Shapes */}
                {pageEls.map((el) => {
                  if (el.type !== 'whiteout' && el.type !== 'shape') return null;
                  const isSel = selectedId === el.id;
                  if (el.shapeKind === 'line' || el.shapeKind === 'arrow') {
                    const x1 = el.xPt * scale;
                    const y1 = el.yPt * scale;
                    const x2 = (el.xPt + el.widthPt) * scale;
                    const y2 = (el.yPt + el.heightPt) * scale;
                    const minX = Math.min(x1, x2) - 10;
                    const minY = Math.min(y1, y2) - 10;
                    const svgW = Math.max(24, Math.abs(x2 - x1) + 20);
                    const svgH = Math.max(24, Math.abs(y2 - y1) + 20);
                    const strokeColor = el.borderColor === 'transparent' ? '#FF0000' : el.borderColor;
                    return (
                      <svg
                        key={el.id}
                        style={{
                          position: 'absolute',
                          left: minX,
                          top: minY,
                          width: svgW,
                          height: svgH,
                          cursor: 'move',
                          overflow: 'visible',
                        }}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setSelectedId(el.id);
                          setDragMoveSession({
                            elementId: el.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origXPt: el.xPt,
                            origYPt: el.yPt,
                            origWPt: el.widthPt,
                            origHPt: el.heightPt,
                            scale,
                            mode: 'move',
                          });
                        }}
                      >
                        {el.shapeKind === 'arrow' && (
                          <defs>
                            <marker
                              id={`arrow-${el.id}`}
                              markerWidth="10"
                              markerHeight="10"
                              refX="7"
                              refY="3"
                              orient="auto"
                            >
                              <path d="M0,0 L0,6 L8,3 z" fill={strokeColor} />
                            </marker>
                          </defs>
                        )}
                        <line
                          x1={x1 - minX}
                          y1={y1 - minY}
                          x2={x2 - minX}
                          y2={y2 - minY}
                          stroke={strokeColor}
                          strokeWidth={Math.max(1, el.borderWidth)}
                          markerEnd={el.shapeKind === 'arrow' ? `url(#arrow-${el.id})` : undefined}
                        />
                      </svg>
                    );
                  }

                  const isDeletedTextPatch = el.id.startsWith('wo-del-');
                  return (
                    <div
                      key={el.id}
                      style={{
                        position: 'absolute',
                        left: el.xPt * scale,
                        top: el.yPt * scale,
                        width: el.widthPt * scale,
                        height: el.heightPt * scale,
                        backgroundColor: el.backgroundColor === 'transparent' ? 'transparent' : el.backgroundColor,
                        border:
                          el.borderWidth > 0 && el.borderColor !== 'transparent'
                            ? `${el.borderWidth}px solid ${el.borderColor}`
                            : isSel
                            ? '1px dashed #0282e5'
                            : 'none',
                        borderRadius: el.shapeKind === 'ellipse' ? '50%' : 0,
                        cursor: isDeletedTextPatch ? 'text' : 'move',
                        pointerEvents: isDeletedTextPatch ? 'none' : 'auto',
                      }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedId(el.id);
                        setDragMoveSession({
                          elementId: el.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origXPt: el.xPt,
                          origYPt: el.yPt,
                          origWPt: el.widthPt,
                          origHPt: el.heightPt,
                          scale,
                          mode: 'move',
                        });
                      }}
                    >
                      {isSel && (
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setDragMoveSession({
                              elementId: el.id,
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              origXPt: el.xPt,
                              origYPt: el.yPt,
                              origWPt: el.widthPt,
                              origHPt: el.heightPt,
                              scale,
                              mode: 'resize',
                            });
                          }}
                          style={{
                            position: 'absolute',
                            right: -5,
                            bottom: -5,
                            width: 10,
                            height: 10,
                            background: '#ffffff',
                            border: '2px solid #0282e5',
                            cursor: 'nwse-resize',
                          }}
                        />
                      )}
                    </div>
                  );
                })}

                {/* Annotations */}
                {showAnnotations &&
                  pageEls.map((el) => {
                    if (el.type !== 'annotation') return null;
                    if (el.kind === 'highlight') {
                      return (
                        <div
                          key={el.id}
                          style={{
                            position: 'absolute',
                            left: el.xPt * scale,
                            top: el.yPt * scale,
                            width: el.widthPt * scale,
                            height: el.heightPt * scale,
                            backgroundColor: el.color,
                            opacity: 0.36,
                            cursor: 'pointer',
                          }}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setSelectedId(el.id);
                          }}
                        />
                      );
                    }
                    if (el.kind === 'underline' || el.kind === 'strikeout') {
                      return (
                        <div
                          key={el.id}
                          style={{
                            position: 'absolute',
                            left: el.xPt * scale,
                            top:
                              el.kind === 'underline'
                                ? (el.yPt + el.heightPt) * scale
                                : (el.yPt + el.heightPt / 2) * scale,
                            width: el.widthPt * scale,
                            height: 2,
                            backgroundColor: el.color,
                            cursor: 'pointer',
                          }}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setSelectedId(el.id);
                          }}
                        />
                      );
                    }
                    if ((el.kind === 'draw' || el.kind === 'freehand_highlight') && el.points) {
                      const d = el.points
                        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.xPt * scale} ${pt.yPt * scale}`)
                        .join(' ');
                      return (
                        <svg
                          key={el.id}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            pointerEvents: 'none',
                          }}
                        >
                          <path
                            d={d}
                            fill="none"
                            stroke={el.color}
                            strokeWidth={el.kind === 'freehand_highlight' ? 14 : 2.5}
                            strokeOpacity={el.kind === 'freehand_highlight' ? 0.35 : 1}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      );
                    }
                    if (el.kind === 'comment') {
                      return (
                        <button
                          key={el.id}
                          type="button"
                          title={el.commentText || 'Comment'}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setSelectedId(el.id);
                            setSidePanel('comments');
                          }}
                          style={{
                            position: 'absolute',
                            left: el.xPt * scale,
                            top: el.yPt * scale,
                            width: 24,
                            height: 24,
                            borderRadius: 4,
                            border: '1px solid #d49b00',
                            background: '#ffe57f',
                            color: '#6d4c00',
                            cursor: 'pointer',
                            fontSize: 13,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: '0 2px 5px rgba(0,0,0,0.18)',
                          }}
                        >
                          💬
                        </button>
                      );
                    }
                    return null;
                  })}

                {/* Links */}
                {pageEls.map((el) => {
                  if (el.type !== 'link') return null;
                  const isSel = selectedId === el.id;
                  return (
                    <div
                      key={el.id}
                      style={{
                        position: 'absolute',
                        left: el.xPt * scale,
                        top: el.yPt * scale,
                        width: el.widthPt * scale,
                        height: el.heightPt * scale,
                        background: 'rgba(2, 130, 229, 0.12)',
                        border: isSel ? '1.5px dashed #0282e5' : '1px dashed rgba(2, 130, 229, 0.55)',
                        cursor: 'move',
                      }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedId(el.id);
                        setDragMoveSession({
                          elementId: el.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origXPt: el.xPt,
                          origYPt: el.yPt,
                          origWPt: el.widthPt,
                          origHPt: el.heightPt,
                          scale,
                          mode: 'move',
                        });
                      }}
                    >
                      {isSel && (
                        <div
                          style={{
                            position: 'absolute',
                            bottom: 'calc(100% + 6px)',
                            left: '50%',
                            transform: 'translateX(-50%)',
                            background: '#000',
                            color: '#fff',
                            fontSize: 12,
                            padding: '4px 10px',
                            borderRadius: 4,
                            whiteSpace: 'nowrap',
                            pointerEvents: 'none',
                          }}
                        >
                          Link to {el.targetValue || 'https://example.com'}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Images / Stamps / Signatures */}
                {pageEls.map((el) => {
                  if (el.type !== 'image') return null;
                  const isSel = selectedId === el.id;
                  return (
                    <div
                      key={el.id}
                      style={{
                        position: 'absolute',
                        left: el.xPt * scale,
                        top: el.yPt * scale,
                        width: el.widthPt * scale,
                        height: el.heightPt * scale,
                        border: isSel ? '1.5px solid #0282e5' : '1px solid transparent',
                        cursor: toolMode === 'delete-image' ? 'not-allowed' : 'move',
                      }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        if (toolMode === 'delete-image') {
                          deleteElement(el.id);
                          setToolMode('text');
                          return;
                        }
                        setSelectedId(el.id);
                        setDragMoveSession({
                          elementId: el.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origXPt: el.xPt,
                          origYPt: el.yPt,
                          origWPt: el.widthPt,
                          origHPt: el.heightPt,
                          scale,
                          mode: 'move',
                        });
                      }}
                    >
                      <img
                        src={el.dataUrl}
                        alt={el.label}
                        draggable={false}
                        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                      />
                      {isSel && (
                        <>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              deleteElement(el.id);
                            }}
                            title="Delete"
                            style={{
                              position: 'absolute',
                              top: -11,
                              right: -11,
                              width: 22,
                              height: 22,
                              borderRadius: '50%',
                              border: '1px solid #0282e5',
                              background: '#fff',
                              color: '#d32f2f',
                              cursor: 'pointer',
                              fontSize: 13,
                            }}
                          >
                            ×
                          </button>
                          <div
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              setDragMoveSession({
                                elementId: el.id,
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                                origXPt: el.xPt,
                                origYPt: el.yPt,
                                origWPt: el.widthPt,
                                origHPt: el.heightPt,
                                scale,
                                mode: 'resize',
                              });
                            }}
                            style={{
                              position: 'absolute',
                              right: -5,
                              bottom: -5,
                              width: 10,
                              height: 10,
                              background: '#fff',
                              border: '2px solid #0282e5',
                              cursor: 'nwse-resize',
                            }}
                          />
                        </>
                      )}
                    </div>
                  );
                })}

                {/* Forms & Symbols */}
                {pageEls.map((el) => {
                  if (el.type !== 'form') return null;
                  const isSel = selectedId === el.id;
                  return (
                    <div
                      key={el.id}
                      style={{
                        position: 'absolute',
                        left: el.xPt * scale,
                        top: el.yPt * scale,
                        width: el.widthPt * scale,
                        height: el.heightPt * scale,
                        outline: isSel || formEditMode ? '1.5px dashed #0282e5' : 'none',
                        cursor: formEditMode ? 'move' : 'default',
                      }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedId(el.id);
                        if (formEditMode) {
                          setDragMoveSession({
                            elementId: el.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origXPt: el.xPt,
                            origYPt: el.yPt,
                            origWPt: el.widthPt,
                            origHPt: el.heightPt,
                            scale,
                            mode: 'move',
                          });
                        }
                      }}
                    >
                      {showTabOrder && (
                        <span
                          style={{
                            position: 'absolute',
                            top: -12,
                            left: -8,
                            background: '#0282e5',
                            color: '#fff',
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '1px 5px',
                            borderRadius: 8,
                          }}
                        >
                          {el.tabOrder}
                        </span>
                      )}

                      {el.fieldKind === 'xmark' && <span style={{ fontSize: 16 * scale, fontWeight: 700 }}>✕</span>}
                      {el.fieldKind === 'checkmark' && <span style={{ fontSize: 16 * scale, fontWeight: 700 }}>✓</span>}
                      {el.fieldKind === 'blackdot' && <span style={{ fontSize: 16 * scale }}>●</span>}
                      {el.fieldKind === 'text' && (
                        <input
                          type="text"
                          value={el.value}
                          placeholder={el.name}
                          onChange={(e) => updateElement(el.id, { value: e.target.value })}
                          style={{
                            width: '100%',
                            height: '100%',
                            border: '1px solid #8ab9e6',
                            background: 'rgba(225, 240, 255, 0.55)',
                            padding: '2px 5px',
                            fontSize: 12 * scale,
                          }}
                        />
                      )}
                      {el.fieldKind === 'textarea' && (
                        <textarea
                          value={el.value}
                          placeholder={el.name}
                          onChange={(e) => updateElement(el.id, { value: e.target.value })}
                          style={{
                            width: '100%',
                            height: '100%',
                            border: '1px solid #8ab9e6',
                            background: 'rgba(225, 240, 255, 0.55)',
                            padding: '3px 5px',
                            fontSize: 12 * scale,
                            resize: 'none',
                          }}
                        />
                      )}
                      {el.fieldKind === 'dropdown' && (
                        <select
                          value={el.value}
                          onChange={(e) => updateElement(el.id, { value: e.target.value })}
                          style={{
                            width: '100%',
                            height: '100%',
                            border: '1px solid #8ab9e6',
                            background: 'rgba(225, 240, 255, 0.7)',
                            fontSize: 12 * scale,
                          }}
                        >
                          {(el.options || ['Option 1', 'Option 2', 'Option 3']).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      )}
                      {el.fieldKind === 'checkbox' && (
                        <input
                          type="checkbox"
                          checked={!!el.checked}
                          onChange={(e) => updateElement(el.id, { checked: e.target.checked })}
                          style={{ width: '100%', height: '100%', margin: 0, cursor: 'pointer' }}
                        />
                      )}
                      {el.fieldKind === 'radio' && (
                        <input
                          type="radio"
                          checked={!!el.checked}
                          onChange={() => updateElement(el.id, { checked: !el.checked })}
                          style={{ width: '100%', height: '100%', margin: 0, cursor: 'pointer' }}
                        />
                      )}
                      {el.fieldKind === 'signature' && (
                        <div
                          onClick={() => {
                            if (!formEditMode) setShowCreateSignature(true);
                          }}
                          style={{
                            width: '100%',
                            height: '100%',
                            border: '1px solid #6ba8e5',
                            background: 'rgba(225, 240, 255, 0.5)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11 * scale,
                            color: '#3c6e9c',
                            fontStyle: 'italic',
                            cursor: 'pointer',
                          }}
                        >
                          Sign here
                        </div>
                      )}
                      {isSel && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            deleteElement(el.id);
                          }}
                          style={{
                            position: 'absolute',
                            top: -10,
                            right: -10,
                            width: 18,
                            height: 18,
                            borderRadius: '50%',
                            border: '1px solid #0282e5',
                            background: '#fff',
                            color: '#d32f2f',
                            fontSize: 11,
                            cursor: 'pointer',
                            lineHeight: 1,
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Text Overlays */}
                {pageEls.map((el) => {
                  if (el.type !== 'text') return null;
                  const isSel = selectedId === el.id;
                  const isEdit = editingTextId === el.id;
                  const baselineRatio = el.cssBaselineRatio || 0.87;
                  const renderTopPt =
                    el.baselineYPt !== undefined && el.initialYPt !== undefined
                      ? el.baselineYPt + (el.yPt - el.initialYPt) - el.fontSizePt * baselineRatio
                      : el.yPt;
                  return (
                    <div
                      key={el.id}
                      className={!isEdit ? 'text-overlay-box' : undefined}
                      style={{
                        position: 'absolute',
                        left: el.xPt * scale,
                        top: renderTopPt * scale,
                        minWidth: Math.max(24, el.widthPt * scale),
                        border: 'none',
                        outline: isEdit
                          ? '1px solid rgba(2, 130, 229, 0.85)'
                          : isSel
                          ? '1px dashed #0282e5'
                          : 'none',
                        padding: 0,
                        cursor: isEdit ? 'text' : 'move',
                        background: 'transparent',
                        zIndex: isEdit ? 15 : 8,
                      }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        if (isEdit) return;
                        setSelectedId(el.id);
                        setDragMoveSession({
                          elementId: el.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origXPt: el.xPt,
                          origYPt: el.yPt,
                          origWPt: el.widthPt,
                          origHPt: el.heightPt,
                          scale,
                          mode: 'move',
                          clickToEditOnUp: true,
                        });
                      }}
                    >
                      {isEdit ? (
                        <div
                          contentEditable
                          suppressContentEditableWarning
                          ref={(node) => {
                            if (node && document.activeElement !== node) {
                              if (node.innerText !== el.text) {
                                node.innerText = el.text;
                              }
                              node.focus();
                              if (el.text === 'Type your text') {
                                const range = document.createRange();
                                range.selectNodeContents(node);
                                const sel = window.getSelection();
                                sel?.removeAllRanges();
                                sel?.addRange(range);
                              }
                            }
                          }}
                          onInput={(e) => {
                            const txt = (e.currentTarget.innerText || '').replace(/\r/g, '');
                            updateElement(el.id, { text: txt });
                          }}
                          onBlur={(e) => {
                            const txt = (e.currentTarget.innerText || '').trim();
                            if (!txt && !el.text.trim() && !el.replacesRect) {
                              deleteElement(el.id);
                            }
                          }}
                          style={{
                            minWidth: 20,
                            outline: 'none',
                            border: 'none',
                            background: 'transparent',
                            whiteSpace: 'pre',
                            fontFamily: el.fontCss,
                            fontSize: el.fontSizePt * scale,
                            fontWeight: el.bold ? 700 : 400,
                            fontStyle: el.italic ? 'italic' : 'normal',
                            textAlign: el.align,
                            color: el.color === 'transparent' ? 'rgba(0,0,0,0.2)' : el.color,
                            lineHeight: 1.05,
                            textDecoration: el.linkUrl ? 'underline' : undefined,
                            transform: el.scaleX ? `scaleX(${el.scaleX})` : undefined,
                            transformOrigin: el.scaleX ? 'left top' : undefined,
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            fontFamily: el.fontCss,
                            fontSize: el.fontSizePt * scale,
                            fontWeight: el.bold ? 700 : 400,
                            fontStyle: el.italic ? 'italic' : 'normal',
                            textAlign: el.align,
                            color: el.color === 'transparent' ? 'transparent' : el.color,
                            lineHeight: 1.05,
                            whiteSpace: 'pre-wrap',
                            textDecoration: el.linkUrl ? 'underline' : undefined,
                            transform: el.scaleX ? `scaleX(${el.scaleX})` : undefined,
                            transformOrigin: el.scaleX ? 'left top' : undefined,
                          }}
                        >
                          {el.text}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Active Draw Preview */}
                {drawSession && drawSession.pageId === page.id && (
                  <>
                    {(toolMode === 'annotate-draw' || toolMode === 'annotate-freehand-highlight') ? (
                      <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                        <path
                          d={drawSession.points
                            .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.xPt * scale} ${pt.yPt * scale}`)
                            .join(' ')}
                          fill="none"
                          stroke={activeAnnotateColor}
                          strokeWidth={toolMode === 'annotate-freehand-highlight' ? 14 : 2.5}
                          strokeOpacity={toolMode === 'annotate-freehand-highlight' ? 0.35 : 1}
                          strokeLinecap="round"
                        />
                      </svg>
                    ) : (
                      <div
                        style={{
                          position: 'absolute',
                          left: Math.min(drawSession.startXPt, drawSession.curXPt) * scale,
                          top: Math.min(drawSession.startYPt, drawSession.curYPt) * scale,
                          width: Math.abs(drawSession.curXPt - drawSession.startXPt) * scale,
                          height: Math.abs(drawSession.curYPt - drawSession.startYPt) * scale,
                          border: '1.5px dashed #0282e5',
                          background:
                            toolMode === 'whiteout'
                              ? 'rgba(255,255,255,0.85)'
                              : toolMode === 'annotate-highlight'
                              ? `${activeAnnotateColor}55`
                              : 'rgba(2,130,229,0.1)',
                          pointerEvents: 'none',
                        }}
                      />
                    )}
                  </>
                )}

                {/* Contextual Floating Toolbars */}
                {selectedOnThisPage && selectedOnThisPage.type === 'text' && (
                  <TextFloatingMenu
                    element={selectedOnThisPage}
                    position={{
                      left: Math.max(4, Math.min(displayW - 475, selectedOnThisPage.xPt * scale)),
                      top: Math.max(-42, selectedOnThisPage.yPt * scale - 42),
                    }}
                    documentFonts={documentFonts}
                    customAddedFonts={customAddedFonts}
                    onUpdate={(patch) => updateElement(selectedOnThisPage.id, patch)}
                    onDuplicate={() => duplicateElement(selectedOnThisPage)}
                    onDelete={() => deleteElement(selectedOnThisPage.id)}
                    onConvertToLink={() => {
                      const url = window.prompt('Enter link URL:', selectedOnThisPage.linkUrl || 'https://example.com');
                      if (url !== null) {
                        updateElement(selectedOnThisPage.id, { linkUrl: url.trim() || undefined });
                      }
                    }}
                    onOpenMoreFonts={() => setShowMoreFonts(true)}
                    onStartEyedropper={() => setEyedropperActive(true)}
                    onStartMove={(e) => {
                      e.stopPropagation();
                      setDragMoveSession({
                        elementId: selectedOnThisPage.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        origXPt: selectedOnThisPage.xPt,
                        origYPt: selectedOnThisPage.yPt,
                        origWPt: selectedOnThisPage.widthPt,
                        origHPt: selectedOnThisPage.heightPt,
                        scale,
                        mode: 'move',
                      });
                    }}
                  />
                )}

                {selectedOnThisPage &&
                  (selectedOnThisPage.type === 'shape' || selectedOnThisPage.type === 'whiteout') && (
                    <ShapeFloatingMenu
                      element={selectedOnThisPage}
                      position={{
                        left: Math.max(4, Math.min(displayW - 220, selectedOnThisPage.xPt * scale)),
                        top: Math.max(-44, selectedOnThisPage.yPt * scale - 44),
                      }}
                      onUpdate={(patch) => updateElement(selectedOnThisPage.id, patch)}
                      onDuplicate={() => duplicateElement(selectedOnThisPage)}
                      onDelete={() => deleteElement(selectedOnThisPage.id)}
                    />
                  )}

                {selectedOnThisPage && selectedOnThisPage.type === 'link' && (
                  <LinkPropertiesPopover
                    element={selectedOnThisPage}
                    position={{
                      left: Math.max(4, Math.min(displayW - 285, selectedOnThisPage.xPt * scale)),
                      top: (selectedOnThisPage.yPt + selectedOnThisPage.heightPt) * scale + 8,
                    }}
                    onUpdate={(patch) => updateElement(selectedOnThisPage.id, patch)}
                    onDelete={() => deleteElement(selectedOnThisPage.id)}
                    onClose={() => setSelectedId(null)}
                  />
                )}
              </div>
            </React.Fragment>
          );
        })}

        <div className="insert-page-between">
          <button type="button" className="insert-page-btn" onClick={() => insertBlankPageAt(pages.length)}>
            <IconPlusCircle size={13} />
            <span>Insert page here</span>
          </button>
        </div>
      </div>

      {/* Navigation Side Panel */}
      {sidePanel === 'nav' && (
        <aside className="side-panel-peach">
          <div className="side-panel-header">
            <button type="button" className="side-panel-close" onClick={() => setSidePanel(null)}>
              ×
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, color: '#6b512e' }}>
              <input
                type="number"
                min={1}
                max={pages.length}
                value={currentNavPage}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10);
                  if (n >= 1 && n <= pages.length) {
                    setCurrentNavPage(n);
                    const target = pages[n - 1];
                    pageRefs.current[target.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }
                }}
                style={{
                  width: 44,
                  textAlign: 'center',
                  padding: '3px 4px',
                  border: '1px solid #d7a65c',
                  borderRadius: 3,
                  background: '#ffffff',
                }}
              />
              <span>/ {pages.length}</span>
            </div>
            <span style={{ width: 18 }} />
          </div>

          <div className="side-panel-body">
            {pages.map((p, idx) => (
              <div
                key={p.id}
                className={`nav-thumb-card ${currentNavPage === idx + 1 ? 'active' : ''}`}
                onClick={() => {
                  setCurrentNavPage(idx + 1);
                  pageRefs.current[p.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              >
                <div className="nav-thumb-img-wrap" style={{ aspectRatio: `${p.widthPt} / ${p.heightPt}` }}>
                  {p.renderDataUrl ? (
                    <img src={p.renderDataUrl} alt={`Thumb ${idx + 1}`} style={{ width: '100%', height: '100%', display: 'block' }} />
                  ) : (
                    <div style={{ width: '100%', height: '100%', background: '#fff' }} />
                  )}
                </div>
                <span style={{ fontSize: 12, color: '#666', marginTop: 5 }}>{idx + 1}</span>
              </div>
            ))}
          </div>
        </aside>
      )}

      {/* Comments Side Panel */}
      {sidePanel === 'comments' && (
        <aside className="side-panel-peach" style={{ width: 279 }}>
          <div className="side-panel-header">
            <strong style={{ fontSize: 15, color: '#555' }}>Comments</strong>
            <button type="button" className="side-panel-close" onClick={() => setSidePanel(null)}>
              ×
            </button>
          </div>
          <div className="side-panel-body">
            {commentElements.length === 0 ? (
              <div style={{ color: '#888', fontSize: 13.5, textAlign: 'center', marginTop: 24 }}>No comments</div>
            ) : (
              commentElements.map((c, idx) => (
                <div
                  key={c.id}
                  style={{
                    background: '#ffffff',
                    borderRadius: 5,
                    padding: 10,
                    marginBottom: 10,
                    boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#888', marginBottom: 6 }}>
                    <span>Comment #{idx + 1} ({c.createdAt})</span>
                    <button
                      type="button"
                      onClick={() => deleteElement(c.id)}
                      style={{ background: 'none', border: 'none', color: '#d32f2f', cursor: 'pointer', fontSize: 12 }}
                    >
                      Delete
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    placeholder="Write a comment..."
                    value={c.commentText || ''}
                    onChange={(e) => updateElement(c.id, { commentText: e.target.value })}
                    style={{
                      width: '100%',
                      padding: 6,
                      border: '1px solid #dddddd',
                      borderRadius: 3,
                      fontSize: 13,
                      resize: 'vertical',
                    }}
                  />
                </div>
              ))
            )}
          </div>
        </aside>
      )}

      {/* Bottom Sticky Apply Changes Bar */}
      <div className="apply-bottom-strip" />
      <div className="submit-button-container">
        <button
          type="button"
          className="apply-changes-btn"
          onClick={onApplyChanges}
          disabled={isExporting}
        >
          <span>{isExporting ? 'Processing...' : 'Apply changes'}</span>
          <span>&rsaquo;</span>
        </button>
      </div>

      {/* Modals */}
      {showFindReplace && (
        <FindReplaceModal
          onClose={() => setShowFindReplace(false)}
          onFindNext={handleFindCount}
          onReplaceOne={(q, r, mc) => replaceTextOccurrences(q, r, mc, false) > 0}
          onReplaceAll={(q, r, mc) => replaceTextOccurrences(q, r, mc, true)}
        />
      )}

      {showCreateSignature && (
        <CreateSignatureModal
          onClose={() => setShowCreateSignature(false)}
          onSave={(asset, saveToLib) => {
            if (saveToLib) {
              setSignatures((prev) => [asset, ...prev]);
            }
            setPendingAsset({ asset, kind: 'signature' });
            setToolMode('image-place');
            onShowToast('Click anywhere on a page to place your signature.');
          }}
        />
      )}

      {showCreateStamp && (
        <CreateStampModal
          onClose={() => setShowCreateStamp(false)}
          onSave={(asset) => {
            setStampsAndImages((prev) => [asset, ...prev]);
            setPendingAsset({ asset, kind: 'stamp' });
            setToolMode('image-place');
            onShowToast('Click anywhere on a page to place your stamp.');
          }}
        />
      )}

      {showMoreFonts && (
        <MoreFontsModal
          selectedFontNames={customAddedFonts.map((f) => f.label)}
          onClose={() => setShowMoreFonts(false)}
          onConfirm={(names) => {
            const opts: FontOption[] = names.map((n) => {
              loadGoogleFont(n);
              return { label: n, css: `'${n}', sans-serif`, googleFamily: n };
            });
            setCustomAddedFonts(opts);
            if (opts.length > 0 && selectedElement?.type === 'text') {
              const last = opts[opts.length - 1];
              updateElement(selectedElement.id, { fontFamilyLabel: last.label, fontCss: last.css });
            }
          }}
        />
      )}

      {showAttachmentsModal && (
        <AttachmentsModal
          attachments={attachments}
          onAdd={(item) => setAttachments((prev) => [...prev, item])}
          onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
          onClose={() => setShowAttachmentsModal(false)}
        />
      )}

      {showPublishModal && (
        <PublishFormModal
          onClose={() => setShowPublishModal(false)}
          onCopy={() => onShowToast('Share link copied to clipboard')}
        />
      )}
    </div>
  );
};
