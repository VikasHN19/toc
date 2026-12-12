import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  MousePointer2,
  PlusCircle,
  ArrowUpRight,
  Trash2,
  ZoomIn,
  ZoomOut,
  LayoutGrid,
} from 'lucide-react';
import {
  AppView,
  ConversionPhase,
  EditorTool,
  FSMGraph,
  NotationStyle,
  StateNode,
  Transition,
} from '../types/automata';
import { formatRegexString, LAMBDA } from '../engine/regexEngine';
import { normalizeTransitionInput } from '../engine/fsmEngine';

interface AutomataCanvasProps {
  graph: FSMGraph;
  view: AppView;
  tool: EditorTool;
  onToolChange: (tool: EditorTool) => void;
  notation: NotationStyle;
  selectedStateId: string | null;
  selectedTransitionId: string | null;
  onSelectState: (id: string | null) => void;
  onSelectTransition: (id: string | null) => void;
  onAddState: (x: number, y: number) => void;
  onMoveState: (id: string, x: number, y: number) => void;
  onAddTransition: (fromId: string, toId: string, label: string) => void;
  onUpdateTransitionLabel: (id: string, label: string) => void;
  onDeleteState: (id: string) => void;
  onDeleteTransition: (id: string) => void;
  onAutoLayout: () => void;
  // Convert mode props
  conversionPhase?: ConversionPhase;
  hoveredElimStateId?: string | null;
  onHoverElimState?: (id: string | null) => void;
  onEliminateState?: (id: string) => void;
  highlightedEdgePairs?: Set<string>;
  // Tester mode props
  activeSimStateIds?: Set<string>;
}

const STATE_RADIUS = 26;

interface EdgeRenderInfo {
  transition: Transition;
  pathD: string;
  labelX: number;
  labelY: number;
  displayLabel: string;
  isLoop: boolean;
}

export const AutomataCanvas: React.FC<AutomataCanvasProps> = ({
  graph,
  view,
  tool,
  onToolChange,
  notation,
  selectedStateId,
  selectedTransitionId,
  onSelectState,
  onSelectTransition,
  onAddState,
  onMoveState,
  onAddTransition,
  onUpdateTransitionLabel,
  onDeleteState,
  onDeleteTransition,
  onAutoLayout,
  conversionPhase,
  hoveredElimStateId,
  onHoverElimState,
  onEliminateState,
  highlightedEdgePairs,
  activeSimStateIds,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);

  // Dragging state node
  const [draggingStateId, setDraggingStateId] = useState<string | null>(null);
  const dragOffsetRef = useRef({ dx: 0, dy: 0 });

  // Panning canvas
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ clientX: 0, clientY: 0, panX: 0, panY: 0 });

  // Creating transition (click-click or drag-drop)
  const [pendingFromId, setPendingFromId] = useState<string | null>(null);
  const [pointerWorld, setPointerWorld] = useState<{ x: number; y: number } | null>(null);
  const [isDraggingTransition, setIsDraggingTransition] = useState(false);

  // Inline label modal for newly created or double-clicked transition
  const [labelPrompt, setLabelPrompt] = useState<{
    mode: 'create' | 'edit';
    fromId: string;
    toId: string;
    transitionId?: string;
    x: number;
    y: number;
    value: string;
  } | null>(null);
  const labelInputRef = useRef<HTMLInputElement | null>(null);

  const isInteractiveEditor = view === 'editor';
  const canClickEliminate =
    view === 'convert' &&
    (conversionPhase === 'collapsed' || conversionPhase === 'eliminating');

  useEffect(() => {
    if (labelPrompt) {
      setTimeout(() => {
        labelInputRef.current?.focus();
        labelInputRef.current?.select();
      }, 20);
    }
  }, [labelPrompt]);

  // Reset transition creation when leaving editor or changing tool
  useEffect(() => {
    setPendingFromId(null);
    setIsDraggingTransition(false);
    setLabelPrompt(null);
  }, [view, tool]);

  // Fit graph nicely into view
  const fitToView = useCallback(() => {
    const svg = svgRef.current;
    if (!svg || graph.states.length === 0) {
      setPan({ x: 0, y: 0 });
      setZoom(1);
      return;
    }
    const rect = svg.getBoundingClientRect();
    const xs = graph.states.map((s) => s.x);
    const ys = graph.states.map((s) => s.y);
    const minX = Math.min(...xs) - 90;
    const maxX = Math.max(...xs) + 90;
    const minY = Math.min(...ys) - 100;
    const maxY = Math.max(...ys) + 90;
    const contentW = Math.max(260, maxX - minX);
    const contentH = Math.max(220, maxY - minY);
    const nextZoom = Math.min(1.25, Math.max(0.55, Math.min(rect.width / contentW, rect.height / contentH) * 0.88));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    setZoom(nextZoom);
    setPan({
      x: rect.width / 2 - centerX * nextZoom,
      y: rect.height / 2 - centerY * nextZoom,
    });
  }, [graph.states]);

  // Auto-fit once on initial mount
  const didInitialFitRef = useRef(false);
  useEffect(() => {
    if (!didInitialFitRef.current && graph.states.length > 0) {
      didInitialFitRef.current = true;
      requestAnimationFrame(() => fitToView());
    }
  }, [fitToView, graph.states.length]);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const rect = svg.getBoundingClientRect();
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  // Compute smart Bézier paths for every transition
  const renderedEdges = useMemo<EdgeRenderInfo[]>(() => {
    const stateById = new Map<string, StateNode>();
    graph.states.forEach((s) => stateById.set(s.id, s));

    // Group transitions by directed pair (from->to) so parallel edges fan cleanly
    const pairGroups = new Map<string, Transition[]>();
    for (const t of graph.transitions) {
      const key = `${t.from}->${t.to}`;
      const arr = pairGroups.get(key) ?? [];
      arr.push(t);
      pairGroups.set(key, arr);
    }

    const result: EdgeRenderInfo[] = [];

    for (const t of graph.transitions) {
      const from = stateById.get(t.from);
      const to = stateById.get(t.to);
      if (!from || !to) continue;

      const pairKey = `${t.from}->${t.to}`;
      const reverseKey = `${t.to}->${t.from}`;
      const group = pairGroups.get(pairKey) ?? [t];
      const idxInGroup = group.findIndex((x) => x.id === t.id);
      const hasReverse = pairGroups.has(reverseKey) && t.from !== t.to;

      const displayLabel =
        view === 'convert'
          ? formatRegexString(t.label, notation)
          : t.label === LAMBDA || t.label === ''
          ? notation === 'jflap'
            ? 'λ'
            : 'ε'
          : t.label;

      if (t.from === t.to) {
        // Self-loop above the state; fan height if multiple parallel self-loops
        const loopBoost = idxInGroup * 26;
        const startX = from.x - 10;
        const startY = from.y - STATE_RADIUS + 2;
        const endX = from.x + 10;
        const endY = from.y - STATE_RADIUS + 2;
        const cp1X = from.x - 38 - loopBoost * 0.4;
        const cp1Y = from.y - 84 - loopBoost;
        const cp2X = from.x + 38 + loopBoost * 0.4;
        const cp2Y = from.y - 84 - loopBoost;

        const pathD = `M ${startX} ${startY} C ${cp1X} ${cp1Y}, ${cp2X} ${cp2Y}, ${endX} ${endY}`;
        const labelX = from.x;
        const labelY = from.y - 76 - loopBoost * 0.78;
        result.push({
          transition: t,
          pathD,
          labelX,
          labelY,
          displayLabel,
          isLoop: true,
        });
      } else {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const dist = Math.hypot(dx, dy) || 1;
        const ux = dx / dist;
        const uy = dy / dist;
        // Normal perpendicular vector (points "up/left" relative to direction)
        const nx = -uy;
        const ny = ux;

        let curveOffset = 0;
        if (hasReverse) {
          // Always offset consistently to one side of the directed arrow so A->B and B->A separate cleanly
          curveOffset = 34 + idxInGroup * 26;
        } else if (group.length > 1) {
          const centered = idxInGroup - (group.length - 1) / 2;
          curveOffset = centered * 32;
        }

        const midX = (from.x + to.x) / 2 + nx * curveOffset;
        const midY = (from.y + to.y) / 2 + ny * curveOffset;

        // Tangent vectors at endpoints for exact circle intersection
        const startDirX = curveOffset === 0 ? ux : midX - from.x;
        const startDirY = curveOffset === 0 ? uy : midY - from.y;
        const startLen = Math.hypot(startDirX, startDirY) || 1;
        const sx = from.x + (startDirX / startLen) * STATE_RADIUS;
        const sy = from.y + (startDirY / startLen) * STATE_RADIUS;

        const endDirX = curveOffset === 0 ? -ux : midX - to.x;
        const endDirY = curveOffset === 0 ? -uy : midY - to.y;
        const endLen = Math.hypot(endDirX, endDirY) || 1;
        // Stop 4px short for crisp arrowhead tip
        const ex = to.x + (endDirX / endLen) * (STATE_RADIUS + 4);
        const ey = to.y + (endDirY / endLen) * (STATE_RADIUS + 4);

        const pathD =
          curveOffset === 0
            ? `M ${sx} ${sy} L ${ex} ${ey}`
            : `M ${sx} ${sy} Q ${midX} ${midY} ${ex} ${ey}`;

        // Point on quadratic Bézier at t = 0.5
        const labelX = curveOffset === 0 ? (sx + ex) / 2 : 0.25 * sx + 0.5 * midX + 0.25 * ex;
        const labelY = curveOffset === 0 ? (sy + ey) / 2 : 0.25 * sy + 0.5 * midY + 0.25 * ey;

        result.push({
          transition: t,
          pathD,
          labelX,
          labelY,
          displayLabel,
          isLoop: false,
        });
      }
    }

    return result;
  }, [graph.states, graph.transitions, notation, view]);

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.target !== svgRef.current && (e.target as Element).getAttribute('data-bg') !== 'true') {
      return;
    }

    const world = clientToWorld(e.clientX, e.clientY);

    if (isInteractiveEditor && tool === 'state') {
      onAddState(Math.round(world.x), Math.round(world.y));
      return;
    }

    if (pendingFromId) {
      setPendingFromId(null);
      setIsDraggingTransition(false);
    }

    onSelectState(null);
    onSelectTransition(null);
    setLabelPrompt(null);

    setIsPanning(true);
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const world = clientToWorld(e.clientX, e.clientY);

    if (draggingStateId) {
      const nx = Math.round(world.x + dragOffsetRef.current.dx);
      const ny = Math.round(world.y + dragOffsetRef.current.dy);
      onMoveState(draggingStateId, nx, ny);
      return;
    }

    if (isPanning) {
      const dx = e.clientX - panStartRef.current.clientX;
      const dy = e.clientY - panStartRef.current.clientY;
      setPan({ x: panStartRef.current.panX + dx, y: panStartRef.current.panY + dy });
      return;
    }

    if (pendingFromId) {
      setPointerWorld(world);
    }
  };

  const handleSvgPointerUp = () => {
    setDraggingStateId(null);
    setIsPanning(false);
    if (isDraggingTransition) {
      setIsDraggingTransition(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    const nextZoom = Math.min(2.2, Math.max(0.45, zoom * factor));
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const wx = (mx - pan.x) / zoom;
    const wy = (my - pan.y) / zoom;
    setZoom(nextZoom);
    setPan({ x: mx - wx * nextZoom, y: my - wy * nextZoom });
  };

  const openTransitionLabelPrompt = (fromNode: StateNode, toNode: StateNode) => {
    const midX = fromNode.id === toNode.id ? fromNode.x : (fromNode.x + toNode.x) / 2;
    const midY = fromNode.id === toNode.id ? fromNode.y - 78 : (fromNode.y + toNode.y) / 2;
    setLabelPrompt({
      mode: 'create',
      fromId: fromNode.id,
      toId: toNode.id,
      x: midX * zoom + pan.x,
      y: midY * zoom + pan.y,
      value: 'a',
    });
  };

  const handleStatePointerDown = (e: React.PointerEvent, state: StateNode) => {
    e.stopPropagation();

    if (canClickEliminate) {
      if (!state.isInitial && !state.isFinal) {
        onEliminateState?.(state.id);
      }
      return;
    }

    if (!isInteractiveEditor) {
      onSelectState(state.id);
      return;
    }

    if (tool === 'delete') {
      onDeleteState(state.id);
      return;
    }

    if (tool === 'transition') {
      if (!pendingFromId) {
        setPendingFromId(state.id);
        setIsDraggingTransition(true);
        setPointerWorld({ x: state.x, y: state.y });
      } else {
        const fromNode = graph.states.find((s) => s.id === pendingFromId);
        if (fromNode) {
          openTransitionLabelPrompt(fromNode, state);
        }
        setPendingFromId(null);
        setIsDraggingTransition(false);
      }
      return;
    }

    if (tool === 'select') {
      onSelectState(state.id);
      onSelectTransition(null);
      const world = clientToWorld(e.clientX, e.clientY);
      dragOffsetRef.current = { dx: state.x - world.x, dy: state.y - world.y };
      setDraggingStateId(state.id);
    }
  };

  const handleStatePointerUp = (e: React.PointerEvent, state: StateNode) => {
    if (isInteractiveEditor && tool === 'transition' && isDraggingTransition && pendingFromId) {
      e.stopPropagation();
      // If user dragged onto a different state, complete transition immediately; if released on same state, keep pending so user can click same state for self-loop or another state
      if (pendingFromId !== state.id) {
        const fromNode = graph.states.find((s) => s.id === pendingFromId);
        if (fromNode) {
          openTransitionLabelPrompt(fromNode, state);
        }
        setPendingFromId(null);
      }
      setIsDraggingTransition(false);
    }
  };

  const handleEdgeClick = (e: React.MouseEvent, edge: EdgeRenderInfo) => {
    e.stopPropagation();
    if (isInteractiveEditor && tool === 'delete') {
      onDeleteTransition(edge.transition.id);
      return;
    }
    onSelectTransition(edge.transition.id);
    onSelectState(null);
  };

  const handleEdgeDoubleClick = (e: React.MouseEvent, edge: EdgeRenderInfo) => {
    e.stopPropagation();
    if (!isInteractiveEditor) return;
    setLabelPrompt({
      mode: 'edit',
      fromId: edge.transition.from,
      toId: edge.transition.to,
      transitionId: edge.transition.id,
      x: edge.labelX * zoom + pan.x,
      y: edge.labelY * zoom + pan.y,
      value: edge.transition.label,
    });
  };

  const commitLabelPrompt = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!labelPrompt) return;
    const normalized = normalizeTransitionInput(labelPrompt.value);
    if (labelPrompt.mode === 'create') {
      onAddTransition(labelPrompt.fromId, labelPrompt.toId, normalized);
    } else if (labelPrompt.transitionId) {
      onUpdateTransitionLabel(labelPrompt.transitionId, normalized);
    }
    setLabelPrompt(null);
  };

  const pendingFromNode = pendingFromId
    ? graph.states.find((s) => s.id === pendingFromId)
    : null;

  return (
    <div className="relative flex-1 h-full overflow-hidden canvas-grid select-none">
      {/* Top-Left JFLAP Editor Toolbar (shown only in Editor view) */}
      {isInteractiveEditor && (
        <div
          className="absolute top-4 left-4 z-10 flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg shadow-xs"
          role="toolbar"
          aria-label="Automaton drawing tools"
        >
          <button
            type="button"
            onClick={() => onToolChange('select')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tool === 'select'
                ? 'bg-sky-600 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
            title="Select and move states (V)"
          >
            <MousePointer2 className="w-3.5 h-3.5" />
            <span>Select</span>
          </button>
          <button
            type="button"
            onClick={() => onToolChange('state')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tool === 'state'
                ? 'bg-sky-600 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
            title="Click canvas to add a state (S)"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Add State</span>
          </button>
          <button
            type="button"
            onClick={() => onToolChange('transition')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tool === 'transition'
                ? 'bg-sky-600 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
            title="Drag or click two states to add a transition (T)"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>Transition</span>
          </button>
          <button
            type="button"
            onClick={() => onToolChange('delete')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tool === 'delete'
                ? 'bg-rose-600 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
            title="Click any state or transition to remove it (D)"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      )}

      {/* Contextual instructional hint strip in top-left for Convert / Tester modes */}
      {!isInteractiveEditor && (
        <div className="absolute top-4 left-4 z-10 px-3.5 py-2 bg-white/95 border border-slate-200 rounded-lg text-xs text-slate-600 max-w-md">
          {view === 'convert' && canClickEliminate && (
            <span>
              <strong className="font-semibold text-slate-900">State Collapser active:</strong>{' '}
              Hover an intermediate state to preview{' '}
              <span className="font-mono text-slate-900">R&apos;ᵢⱼ = Rᵢⱼ + Rᵢₖ(Rₖₖ)*Rₖⱼ</span>, then click to eliminate it.
            </span>
          )}
          {view === 'convert' && conversionPhase === 'ready' && (
            <span>
              <strong className="font-semibold text-slate-900">Step 0 — Original FA:</strong>{' '}
              Use the controls on the right to normalize start and final states.
            </span>
          )}
          {view === 'convert' && conversionPhase === 'normalized' && (
            <span>
              <strong className="font-semibold text-slate-900">Step 1 — Normalized FA:</strong>{' '}
              Dedicated start and single final state established. Next, collapse parallel transitions.
            </span>
          )}
          {view === 'convert' && conversionPhase === 'complete' && (
            <span>
              <strong className="font-semibold text-emerald-700">Conversion Complete:</strong>{' '}
              Only the start and final states remain. The edge label is the derived Regular Expression.
            </span>
          )}
          {view === 'tester' && (
            <span>
              <strong className="font-semibold text-slate-900">Live Simulation Canvas:</strong>{' '}
              Active states during input traversal are highlighted in emerald.
            </span>
          )}
          {view === 'guide' && (
            <span>
              <strong className="font-semibold text-slate-900">Reference Automaton:</strong>{' '}
              Follow the desktop JFLAP instructions on the right or export this graph as a{' '}
              <span className="font-mono text-slate-900">.jff</span> file.
            </span>
          )}
        </div>
      )}

      {/* Editor quick instruction when drawing a transition */}
      {isInteractiveEditor && tool === 'transition' && (
        <div className="absolute top-16 left-4 z-10 px-3 py-1.5 bg-white/95 border border-slate-200 rounded-md text-xs text-slate-600">
          {pendingFromNode ? (
            <span>
              From <strong className="font-mono text-slate-900">{pendingFromNode.name}</strong> — click target state (or click{' '}
              <strong className="font-mono text-slate-900">{pendingFromNode.name}</strong> again for a self-loop).
            </span>
          ) : (
            <span>Click or drag from a source state to a target state to create a transition.</span>
          )}
        </div>
      )}

      {/* Main SVG Stage */}
      <svg
        ref={svgRef}
        className={`w-full h-full touch-none ${
          isInteractiveEditor && tool === 'state'
            ? 'cursor-crosshair'
            : isPanning
            ? 'cursor-grabbing'
            : 'cursor-default'
        }`}
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onWheel={handleWheel}
      >
        <defs>
          <marker
            id="arrow-default"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#475569" />
          </marker>
          <marker
            id="arrow-sky"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#0284C7" />
          </marker>
          <marker
            id="arrow-amber"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#D97706" />
          </marker>
          <marker
            id="arrow-emerald"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#059669" />
          </marker>
        </defs>

        <rect data-bg="true" x="0" y="0" width="100%" height="100%" fill="transparent" />

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* Rubber-band preview line when creating a transition */}
          {pendingFromNode && pointerWorld && (
            <line
              x1={pendingFromNode.x}
              y1={pendingFromNode.y}
              x2={pointerWorld.x}
              y2={pointerWorld.y}
              stroke="#0284C7"
              strokeWidth={2}
              strokeDasharray="6 4"
              markerEnd="url(#arrow-sky)"
            />
          )}

          {/* Render Transition Edges */}
          {renderedEdges.map((edge) => {
            const { transition, pathD, labelX, labelY, displayLabel } = edge;
            const isSelected = transition.id === selectedTransitionId;
            const pairKey = `${transition.from}->${transition.to}`;
            const isRecentlyUpdated = highlightedEdgePairs?.has(pairKey) ?? false;

            // Semantic highlighting when hovering a state to eliminate
            let strokeColor = '#475569';
            let markerUrl = 'url(#arrow-default)';
            let strokeWidth = 1.8;

            if (hoveredElimStateId && canClickEliminate) {
              if (transition.from === hoveredElimStateId && transition.to === hoveredElimStateId) {
                strokeColor = '#D97706'; // R_kk* self-loop
                markerUrl = 'url(#arrow-amber)';
                strokeWidth = 2.4;
              } else if (transition.to === hoveredElimStateId) {
                strokeColor = '#0284C7'; // R_ik incoming
                markerUrl = 'url(#arrow-sky)';
                strokeWidth = 2.4;
              } else if (transition.from === hoveredElimStateId) {
                strokeColor = '#059669'; // R_kj outgoing
                markerUrl = 'url(#arrow-emerald)';
                strokeWidth = 2.4;
              }
            } else if (isSelected || isRecentlyUpdated) {
              strokeColor = '#0284C7';
              markerUrl = 'url(#arrow-sky)';
              strokeWidth = 2.4;
            }

            const labelWidth = Math.max(24, displayLabel.length * 7.8 + 14);
            const labelHeight = 22;

            return (
              <g
                key={transition.id}
                className={
                  isInteractiveEditor && tool === 'delete'
                    ? 'cursor-pointer'
                    : isInteractiveEditor
                    ? 'cursor-pointer'
                    : 'cursor-default'
                }
                onClick={(e) => handleEdgeClick(e, edge)}
                onDoubleClick={(e) => handleEdgeDoubleClick(e, edge)}
              >
                {/* Invisible wider hit-target for easy clicking */}
                <path d={pathD} fill="none" stroke="transparent" strokeWidth={14} />
                <path
                  d={pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={strokeWidth}
                  markerEnd={markerUrl}
                />
                {/* Crisp masked label container */}
                <rect
                  x={labelX - labelWidth / 2}
                  y={labelY - labelHeight / 2}
                  width={labelWidth}
                  height={labelHeight}
                  rx={4}
                  fill={isSelected ? '#E0F2FE' : isRecentlyUpdated ? '#F0F9FF' : '#FFFFFF'}
                  fillOpacity={0.96}
                  stroke={isSelected || isRecentlyUpdated ? '#0284C7' : '#CBD5E1'}
                  strokeWidth={isSelected || isRecentlyUpdated ? 1.2 : 0.8}
                />
                <text
                  x={labelX}
                  y={labelY + 4}
                  textAnchor="middle"
                  className="font-mono text-[12px] font-medium select-none"
                  fill={isSelected || isRecentlyUpdated ? '#0369A1' : '#0F172A'}
                >
                  {displayLabel}
                </text>
              </g>
            );
          })}

          {/* Render State Nodes */}
          {graph.states.map((state) => {
            const isSelected = state.id === selectedStateId;
            const isEliminable = canClickEliminate && !state.isInitial && !state.isFinal;
            const isHoveredElim = isEliminable && hoveredElimStateId === state.id;
            const isSimActive = view === 'tester' && (activeSimStateIds?.has(state.id) ?? false);

            let fillColor = '#FFFFFF';
            let strokeColor = '#334155';
            let strokeWidth = 2;

            if (isSimActive) {
              fillColor = '#ECFDF5';
              strokeColor = '#059669';
              strokeWidth = 2.6;
            } else if (isHoveredElim) {
              fillColor = '#FEF3C7';
              strokeColor = '#D97706';
              strokeWidth = 2.6;
            } else if (isSelected) {
              fillColor = '#E0F2FE';
              strokeColor = '#0284C7';
              strokeWidth = 2.5;
            } else if (state.isSynthetic) {
              fillColor = '#F0F9FF';
              strokeColor = '#0284C7';
              strokeWidth = 2;
            }

            return (
              <g
                key={state.id}
                transform={`translate(${state.x}, ${state.y})`}
                className={
                  isEliminable
                    ? 'cursor-pointer'
                    : isInteractiveEditor && tool === 'select'
                    ? 'cursor-grab active:cursor-grabbing'
                    : isInteractiveEditor
                    ? 'cursor-pointer'
                    : 'cursor-default'
                }
                onPointerDown={(e) => handleStatePointerDown(e, state)}
                onPointerUp={(e) => handleStatePointerUp(e, state)}
                onMouseEnter={() => {
                  if (isEliminable) onHoverElimState?.(state.id);
                }}
                onMouseLeave={() => {
                  if (isEliminable) onHoverElimState?.(null);
                }}
              >
                {/* Classic JFLAP Initial State incoming triangle */}
                {state.isInitial && (
                  <polygon
                    points={`${-STATE_RADIUS - 20},-11 ${-STATE_RADIUS - 1},0 ${-STATE_RADIUS - 20},11`}
                    fill={isSimActive ? '#059669' : '#FFFFFF'}
                    stroke={isSimActive ? '#059669' : '#334155'}
                    strokeWidth={1.8}
                  />
                )}

                {/* Dashed elimination affordance ring in Stage 3 */}
                {isEliminable && (
                  <circle
                    r={STATE_RADIUS + 6}
                    fill="none"
                    stroke={isHoveredElim ? '#D97706' : '#CBD5E1'}
                    strokeWidth={isHoveredElim ? 2 : 1.4}
                    strokeDasharray="4 3"
                  />
                )}

                {/* Main state circle */}
                <circle
                  r={STATE_RADIUS}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={strokeWidth}
                />

                {/* Classic JFLAP concentric inner ring for Final/Accepting states */}
                {state.isFinal && (
                  <circle
                    r={STATE_RADIUS - 5}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={1.6}
                  />
                )}

                {/* State label */}
                <text
                  y={4.5}
                  textAnchor="middle"
                  className="font-mono text-[13px] font-semibold select-none pointer-events-none"
                  fill={isSimActive ? '#065F46' : isHoveredElim ? '#92400E' : '#0F172A'}
                >
                  {state.name}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Inline Transition Label Editor Popover */}
      {labelPrompt && (
        <form
          onSubmit={commitLabelPrompt}
          style={{
            left: Math.min(
              Math.max(16, labelPrompt.x - 105),
              (svgRef.current?.clientWidth ?? 600) - 230
            ),
            top: Math.min(
              Math.max(16, labelPrompt.y - 38),
              (svgRef.current?.clientHeight ?? 450) - 95
            ),
          }}
          className="absolute z-20 w-56 p-3 bg-white border border-slate-300 rounded-lg shadow-md"
        >
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="transition-symbol-input"
              className="text-xs font-semibold text-slate-800"
            >
              {labelPrompt.mode === 'create' ? 'Transition Symbol' : 'Edit Transition'}
            </label>
            <button
              type="button"
              onClick={() =>
                setLabelPrompt((prev) => (prev ? { ...prev, value: LAMBDA } : null))
              }
              className="px-1.5 py-0.5 text-xs font-mono text-sky-700 bg-sky-50 hover:bg-sky-100 rounded cursor-pointer"
              title="Insert empty string (lambda)"
            >
              Insert λ
            </button>
          </div>
          <input
            id="transition-symbol-input"
            ref={labelInputRef}
            type="text"
            value={labelPrompt.value}
            onChange={(e) =>
              setLabelPrompt((prev) => (prev ? { ...prev, value: e.target.value } : null))
            }
            onKeyDown={(e) => {
              if (e.key === 'Escape') setLabelPrompt(null);
            }}
            placeholder="e.g. a, b or λ"
            className="w-full px-2.5 py-1.5 text-sm font-mono text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <div className="flex items-center justify-end gap-2 mt-2">
            <button
              type="button"
              onClick={() => setLabelPrompt(null)}
              className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-md cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      )}

      {/* Bottom-Left Precision Viewport Controls */}
      <div className="absolute bottom-4 left-4 z-10 flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg shadow-xs">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.2, z * 1.15))}
          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          title="Zoom in"
          aria-label="Zoom in"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <span className="px-1.5 text-xs font-mono tabular-nums text-slate-600 min-w-[44px] text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.45, z / 1.15))}
          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          title="Zoom out"
          aria-label="Zoom out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-slate-200 mx-0.5" />
        <button
          type="button"
          onClick={fitToView}
          className="flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          title="Fit automaton to view"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Fit</span>
        </button>
        {isInteractiveEditor && (
          <button
            type="button"
            onClick={() => {
              onAutoLayout();
              setTimeout(fitToView, 40);
            }}
            className="flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            title="Arrange states neatly"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Tidy</span>
          </button>
        )}
      </div>

      {/* Bottom-Right Unboxed Legend Metadata */}
      <div className="absolute bottom-4 right-4 z-10 hidden sm:flex items-center gap-4 px-3 py-1.5 bg-white/95 border border-slate-200 rounded-lg text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">
            <polygon points="1,1 10,6 1,11" fill="#FFFFFF" stroke="#334155" strokeWidth="1.4" />
            <circle cx="14" cy="6" r="3.5" fill="#FFFFFF" stroke="#334155" strokeWidth="1.2" />
          </svg>
          Initial
        </span>
        <span aria-hidden="true" className="text-slate-300">·</span>
        <span className="flex items-center gap-1.5">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <circle cx="7" cy="7" r="5.5" fill="#FFFFFF" stroke="#334155" strokeWidth="1.2" />
            <circle cx="7" cy="7" r="3.4" fill="none" stroke="#334155" strokeWidth="1.1" />
          </svg>
          Final
        </span>
        {view === 'convert' && canClickEliminate && (
          <>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-amber-700 font-medium">Click dashed state to eliminate</span>
          </>
        )}
      </div>
    </div>
  );
};
