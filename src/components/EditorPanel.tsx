import React, { useRef } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { FSMGraph, NotationStyle } from '../types/automata';
import { PRESET_AUTOMATA } from '../data/presets';
import { extractAlphabet, normalizeTransitionInput, validateFSM } from '../engine/fsmEngine';
import { LAMBDA } from '../engine/regexEngine';

interface EditorPanelProps {
  graph: FSMGraph;
  activePresetId: string | null;
  notation: NotationStyle;
  selectedStateId: string | null;
  selectedTransitionId: string | null;
  onLoadPreset: (presetId: string) => void;
  onClearCanvas: () => void;
  onImportJffFile: (file: File) => void;
  onUpdateState: (id: string, patch: { name?: string; isInitial?: boolean; isFinal?: boolean }) => void;
  onDeleteState: (id: string) => void;
  onUpdateTransitionLabel: (id: string, label: string) => void;
  onDeleteTransition: (id: string) => void;
  onStartConversion: () => void;
  importError: string | null;
}

export const EditorPanel: React.FC<EditorPanelProps> = ({
  graph,
  activePresetId,
  notation,
  selectedStateId,
  selectedTransitionId,
  onLoadPreset,
  onClearCanvas,
  onImportJffFile,
  onUpdateState,
  onDeleteState,
  onUpdateTransitionLabel,
  onDeleteTransition,
  onStartConversion,
  importError,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const alphabet = extractAlphabet(graph);
  const issues = validateFSM(graph);
  const hasErrors = issues.some((i) => i.severity === 'error');

  const selectedState = selectedStateId
    ? graph.states.find((s) => s.id === selectedStateId) ?? null
    : null;
  const selectedTransition = selectedTransitionId
    ? graph.transitions.find((t) => t.id === selectedTransitionId) ?? null
    : null;

  const initialState = graph.states.find((s) => s.isInitial);
  const finalStates = graph.states.filter((s) => s.isFinal);

  const stateNameById = (id: string) =>
    graph.states.find((s) => s.id === id)?.name ?? id;

  return (
    <div className="flex flex-col h-full bg-white border-l border-slate-200 overflow-y-auto">
      {/* Header & Primary Action */}
      <div className="p-5 border-b border-slate-200">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Finite Automaton Editor</h2>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {graph.states.length} {graph.states.length === 1 ? 'state' : 'states'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {graph.transitions.length} {graph.transitions.length === 1 ? 'transition' : 'transitions'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono">
                Σ = {alphabet.length > 0 ? `{${alphabet.join(', ')}}` : '∅'}
              </span>
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            disabled={hasErrors}
            onClick={onStartConversion}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <span>Convert FA to RE</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".jff,.xml"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportJffFile(file);
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Import an existing JFLAP .jff file"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import .jff</span>
          </button>
          <button
            type="button"
            onClick={onClearCanvas}
            className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
            title="Clear canvas"
            aria-label="Clear canvas"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {importError && (
          <div className="mt-3 flex items-start gap-2 p-2.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{importError}</span>
          </div>
        )}

        {issues.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {issues.map((issue, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-2 p-2.5 text-xs rounded-md border ${
                  issue.severity === 'error'
                    ? 'text-rose-700 bg-rose-50 border-rose-200'
                    : 'text-amber-800 bg-amber-50 border-amber-200'
                }`}
              >
                {issue.severity === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{issue.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Selected Element Inspector */}
      {(selectedState || selectedTransition) && (
        <div className="p-5 border-b border-slate-200 bg-slate-50/70">
          {selectedState && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">
                  Selected State · <span className="font-mono">{selectedState.name}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => onDeleteState(selectedState.id)}
                  className="flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>

              <div>
                <label
                  htmlFor="state-name-field"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  State Label
                </label>
                <input
                  id="state-name-field"
                  type="text"
                  value={selectedState.name}
                  onChange={(e) =>
                    onUpdateState(selectedState.id, { name: e.target.value })
                  }
                  className="w-full px-3 py-1.5 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex items-center gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedState.isInitial}
                    onChange={(e) =>
                      onUpdateState(selectedState.id, { isInitial: e.target.checked })
                    }
                    className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  />
                  <span>Initial State (q₀)</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedState.isFinal}
                    onChange={(e) =>
                      onUpdateState(selectedState.id, { isFinal: e.target.checked })
                    }
                    className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  />
                  <span>Final State (F)</span>
                </label>
              </div>
            </div>
          )}

          {selectedTransition && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">
                  Selected Transition ·{' '}
                  <span className="font-mono">
                    {stateNameById(selectedTransition.from)} → {stateNameById(selectedTransition.to)}
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => onDeleteTransition(selectedTransition.id)}
                  className="flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="transition-label-field"
                    className="text-xs font-medium text-slate-600"
                  >
                    Read Symbol (use comma for multiple, or λ)
                  </label>
                  <button
                    type="button"
                    onClick={() => onUpdateTransitionLabel(selectedTransition.id, LAMBDA)}
                    className="text-xs font-mono text-sky-700 hover:underline cursor-pointer"
                  >
                    Set λ
                  </button>
                </div>
                <input
                  id="transition-label-field"
                  type="text"
                  value={selectedTransition.label}
                  onChange={(e) =>
                    onUpdateTransitionLabel(selectedTransition.id, e.target.value)
                  }
                  onBlur={(e) =>
                    onUpdateTransitionLabel(
                      selectedTransition.id,
                      normalizeTransitionInput(e.target.value)
                    )
                  }
                  className="w-full px-3 py-1.5 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Classic JFLAP Examples */}
      <div className="p-5 border-b border-slate-200">
        <label
          htmlFor="preset-select"
          className="block text-xs font-semibold text-slate-900 mb-2"
        >
          Textbook Examples
        </label>
        <div className="space-y-1.5">
          {PRESET_AUTOMATA.map((preset) => {
            const isActive = preset.id === activePresetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onLoadPreset(preset.id)}
                className={`w-full text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-sky-50 border-sky-300 text-slate-900'
                    : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {preset.name}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                    {preset.graph.states.length}Q · {preset.graph.transitions.length}δ
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
                  {preset.languageHint}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Formal Definition & Transition Table */}
      <div className="p-5 space-y-5">
        <div>
          <h3 className="text-xs font-semibold text-slate-900 mb-2">
            Formal 5-Tuple M = (Q, Σ, δ, q₀, F)
          </h3>
          <dl className="space-y-1.5 text-xs font-mono text-slate-700">
            <div className="flex gap-2">
              <dt className="text-slate-500 w-7 shrink-0">Q =</dt>
              <dd className="break-all">
                {graph.states.length > 0
                  ? `{${graph.states.map((s) => s.name).join(', ')}}`
                  : '∅'}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-slate-500 w-7 shrink-0">Σ =</dt>
              <dd>{alphabet.length > 0 ? `{${alphabet.join(', ')}}` : '∅'}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-slate-500 w-7 shrink-0">q₀ =</dt>
              <dd>{initialState ? initialState.name : 'Not set'}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-slate-500 w-7 shrink-0">F =</dt>
              <dd>
                {finalStates.length > 0
                  ? `{${finalStates.map((s) => s.name).join(', ')}}`
                  : '∅'}
              </dd>
            </div>
          </dl>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-slate-900 mb-2">
            Transition Relation δ
          </h3>
          {graph.transitions.length === 0 ? (
            <p className="text-xs text-slate-500">
              No transitions yet. Select the Transition tool to connect states.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs font-mono text-left">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-1.5 px-2.5 font-medium">From</th>
                    <th className="py-1.5 px-2.5 font-medium">Read</th>
                    <th className="py-1.5 px-2.5 font-medium">To</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {graph.transitions.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="py-1.5 px-2.5">{stateNameById(t.from)}</td>
                      <td className="py-1.5 px-2.5 text-sky-700 font-medium">
                        {t.label === LAMBDA
                          ? notation === 'jflap'
                            ? 'λ'
                            : 'ε'
                          : t.label}
                      </td>
                      <td className="py-1.5 px-2.5">{stateNameById(t.to)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
