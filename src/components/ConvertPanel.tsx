import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  FastForward,
  FlaskConical,
  RotateCcw,
  StepBack,
  StepForward,
} from 'lucide-react';
import {
  ConversionSnapshot,
  NotationStyle,
} from '../types/automata';
import {
  getEliminableStates,
  pickBestStateToEliminate,
  previewStateElimination,
} from '../engine/fsmEngine';
import { formatRegexString } from '../engine/regexEngine';

interface ConvertPanelProps {
  history: ConversionSnapshot[];
  currentIndex: number;
  notation: NotationStyle;
  onNotationChange: (n: NotationStyle) => void;
  hoveredElimStateId: string | null;
  onHoverElimState: (id: string | null) => void;
  onStepForward: () => void;
  onStepBack: () => void;
  onEliminateState: (stateId: string) => void;
  onRunAll: () => void;
  onReset: () => void;
  onJumpToStep: (idx: number) => void;
  onOpenTester: () => void;
}

export const ConvertPanel: React.FC<ConvertPanelProps> = ({
  history,
  currentIndex,
  notation,
  onNotationChange,
  hoveredElimStateId,
  onHoverElimState,
  onStepForward,
  onStepBack,
  onEliminateState,
  onRunAll,
  onReset,
  onJumpToStep,
  onOpenTester,
}) => {
  const [copied, setCopied] = useState(false);

  const snapshot = history[currentIndex];
  const eliminableStates = useMemo(
    () => getEliminableStates(snapshot.graph),
    [snapshot.graph]
  );
  const recommendedState = useMemo(
    () => pickBestStateToEliminate(snapshot.graph),
    [snapshot.graph]
  );

  const canEliminate =
    snapshot.phase === 'collapsed' || snapshot.phase === 'eliminating';

  const hoverPreviewDetails = useMemo(() => {
    if (!canEliminate || !hoveredElimStateId) return null;
    return previewStateElimination(snapshot.graph, hoveredElimStateId);
  }, [canEliminate, hoveredElimStateId, snapshot.graph]);

  const hoveredStateName = hoveredElimStateId
    ? snapshot.graph.states.find((s) => s.id === hoveredElimStateId)?.name ?? ''
    : '';

  const formattedFinalRegex = snapshot.finalRegex
    ? formatRegexString(snapshot.finalRegex, notation)
    : null;

  const handleCopyRegex = async () => {
    if (!formattedFinalRegex) return;
    try {
      await navigator.clipboard.writeText(formattedFinalRegex);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  // Determine active stage number (1..4) for clean progress readout
  const stageNumber =
    snapshot.phase === 'ready'
      ? 1
      : snapshot.phase === 'normalized'
      ? 2
      : snapshot.phase === 'complete'
      ? 4
      : 3;

  const nextActionLabel =
    snapshot.phase === 'ready'
      ? '1. Normalize FA'
      : snapshot.phase === 'normalized'
      ? '2. Collapse Parallel'
      : recommendedState
      ? `Eliminate ${recommendedState.name}`
      : 'Complete';

  const activeDetails = hoverPreviewDetails ?? snapshot.details;
  const isShowingPreview = hoverPreviewDetails !== null;

  return (
    <div className="flex flex-col h-full bg-white border-l border-slate-200 overflow-y-auto">
      {/* Stage Header & Notation Switch */}
      <div className="p-5 border-b border-slate-200">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            FA to RE Conversion
          </h2>
          {/* Segmented notation switch */}
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => onNotationChange('jflap')}
              className={`px-2 py-1 text-[11px] font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                notation === 'jflap'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="JFLAP notation: + for union, λ for empty string"
            >
              +, λ
            </button>
            <button
              type="button"
              onClick={() => onNotationChange('standard')}
              className={`px-2 py-1 text-[11px] font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                notation === 'standard'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Standard notation: | for union, ε for empty string"
            >
              |, ε
            </button>
          </div>
        </div>

        {/* Clean 4-stage progress metadata (no static pill capsules) */}
        <div className="mt-3 flex items-center gap-2 text-xs text-slate-500 tabular-nums">
          <span className={stageNumber >= 1 ? 'text-slate-900 font-semibold' : ''}>
            1. Normalize
          </span>
          <span aria-hidden="true">·</span>
          <span className={stageNumber >= 2 ? 'text-slate-900 font-semibold' : ''}>
            2. Collapse
          </span>
          <span aria-hidden="true">·</span>
          <span className={stageNumber >= 3 ? 'text-slate-900 font-semibold' : ''}>
            3. Eliminate
          </span>
          <span aria-hidden="true">·</span>
          <span className={stageNumber === 4 ? 'text-emerald-700 font-semibold' : ''}>
            4. Result
          </span>
        </div>

        {/* Playback / Step Controls */}
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={onStepBack}
            disabled={currentIndex === 0}
            className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            title="Previous step"
            aria-label="Previous step"
          >
            <StepBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onStepForward}
            disabled={snapshot.phase === 'complete'}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:bg-slate-200 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <StepForward className="w-3.5 h-3.5" />
            <span>{nextActionLabel}</span>
          </button>

          <button
            type="button"
            onClick={onRunAll}
            disabled={snapshot.phase === 'complete'}
            className="flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            title="Run all remaining JFLAP steps"
          >
            <FastForward className="w-3.5 h-3.5" />
            <span>Do All</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            disabled={currentIndex === 0}
            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-40 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            title="Restart conversion"
            aria-label="Restart conversion"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Current Step Explanation */}
        <div className="mt-4 pt-3 border-t border-slate-100">
          <p className="text-xs font-semibold text-slate-900">
            Step {snapshot.stepIndex}: {snapshot.title}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {snapshot.summary}
          </p>
        </div>
      </div>

      {/* Final Regular Expression Result Box */}
      {formattedFinalRegex && (
        <div className="p-5 border-b border-slate-200 bg-emerald-50/50">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Derived Regular Expression</span>
            </span>
            <button
              type="button"
              onClick={handleCopyRegex}
              className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy RE</span>
                </>
              )}
            </button>
          </div>

          <div className="p-3 bg-white border border-emerald-200 rounded-lg font-mono text-sm font-semibold text-slate-900 break-all select-all">
            {formattedFinalRegex}
          </div>

          <button
            type="button"
            onClick={onOpenTester}
            className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>Verify Equivalence in String Tester</span>
          </button>
        </div>
      )}

      {/* Interactive State Collapser Picker (Stage 3) */}
      {canEliminate && eliminableStates.length > 0 && (
        <div className="p-5 border-b border-slate-200">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-slate-900">
              Choose State to Eliminate
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {eliminableStates.length} left
            </span>
          </div>
          <p className="text-xs text-slate-600 mb-3">
            Click a state below or directly on the canvas. Elimination order changes RE shape but preserves the exact language.
          </p>

          <div className="space-y-1.5">
            {eliminableStates.map((st) => {
              const inDeg = snapshot.graph.transitions.filter(
                (t) => t.to === st.id && t.from !== st.id
              ).length;
              const outDeg = snapshot.graph.transitions.filter(
                (t) => t.from === st.id && t.to !== st.id
              ).length;
              const hasLoop = snapshot.graph.transitions.some(
                (t) => t.from === st.id && t.to === st.id
              );
              const isRec = recommendedState?.id === st.id;
              const isHovered = hoveredElimStateId === st.id;

              return (
                <button
                  key={st.id}
                  type="button"
                  onMouseEnter={() => onHoverElimState(st.id)}
                  onMouseLeave={() => onHoverElimState(null)}
                  onClick={() => onEliminateState(st.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-left rounded-lg border transition-colors cursor-pointer ${
                    isHovered
                      ? 'bg-amber-50 border-amber-400 text-slate-900'
                      : 'bg-white border-slate-200 hover:border-amber-300 hover:bg-amber-50/50 text-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {st.name}
                    </span>
                    {isRec && (
                      <span className="text-[11px] font-medium text-sky-700">
                        · Recommended
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                    {inDeg} in · {outDeg} out{hasLoop ? ' · loop' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* JFLAP Rip Formula & Transition Update Table */}
      <div className="p-5 border-b border-slate-200">
        <div className="flex items-center justify-between mb-1.5">
          <h3 className="text-xs font-semibold text-slate-900">
            {isShowingPreview
              ? `Preview: Eliminating ${hoveredStateName}`
              : snapshot.eliminatedStateName
              ? `Transitions Updated (Eliminated ${snapshot.eliminatedStateName})`
              : 'State Elimination Formula'}
          </h3>
        </div>

        <p className="text-xs font-mono text-slate-600 mb-3">
          R&apos;ᵢⱼ = Rᵢⱼ {notation === 'jflap' ? '+' : '|'} Rᵢₖ(Rₖₖ)*Rₖⱼ
        </p>

        {activeDetails.length === 0 ? (
          <p className="text-xs text-slate-500">
            {canEliminate
              ? 'Hover any intermediate state to preview every transition bypass computed by JFLAP.'
              : 'Transition algebraic updates will appear here as states are collapsed.'}
          </p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-[11px] font-mono text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-1.5 px-2 font-medium">Pair</th>
                  <th className="py-1.5 px-2 font-medium">Old</th>
                  <th className="py-1.5 px-2 font-medium">New Label</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeDetails.map((d, idx) => (
                  <tr key={`${d.fromId}-${d.toId}-${idx}`} className="align-top">
                    <td className="py-1.5 px-2 text-slate-900 whitespace-nowrap">
                      {d.fromName}→{d.toName}
                    </td>
                    <td className="py-1.5 px-2 text-slate-500 break-all">
                      {formatRegexString(d.oldExpr, notation)}
                    </td>
                    <td className="py-1.5 px-2 text-sky-700 font-semibold break-all">
                      {formatRegexString(d.newExpr, notation)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Step History Log */}
      <div className="p-5">
        <h3 className="text-xs font-semibold text-slate-900 mb-2">
          Derivation History
        </h3>
        <ol className="space-y-1">
          {history.map((snap, idx) => {
            const isCurrent = idx === currentIndex;
            return (
              <li key={idx}>
                <button
                  type="button"
                  onClick={() => onJumpToStep(idx)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    isCurrent
                      ? 'bg-sky-50 text-sky-900 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="truncate">
                    <span className="font-mono tabular-nums mr-1.5 text-slate-400">
                      {idx}.
                    </span>
                    {snap.title}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                    {snap.graph.states.length}Q
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};
