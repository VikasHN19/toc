import React, { useMemo } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { FSMGraph, NotationStyle, SimulationStep } from '../types/automata';
import {
  extractAlphabet,
  runEquivalenceSuite,
  simulateFSM,
} from '../engine/fsmEngine';
import { formatRegexString, matchRegexExact } from '../engine/regexEngine';

interface TesterPanelProps {
  originalGraph: FSMGraph;
  derivedRegex: string;
  notation: NotationStyle;
  testInput: string;
  onTestInputChange: (val: string) => void;
  simStepIndex: number;
  onSimStepIndexChange: (idx: number) => void;
  simulationSteps: SimulationStep[];
  fsmAccepted: boolean;
}

export const TesterPanel: React.FC<TesterPanelProps> = ({
  originalGraph,
  derivedRegex,
  notation,
  testInput,
  onTestInputChange,
  simStepIndex,
  onSimStepIndexChange,
  simulationSteps,
  fsmAccepted,
}) => {
  const alphabet = useMemo(() => extractAlphabet(originalGraph), [originalGraph]);
  const reMatched = useMemo(
    () => matchRegexExact(derivedRegex, testInput),
    [derivedRegex, testInput]
  );

  const equivalenceRows = useMemo(
    () => runEquivalenceSuite(originalGraph, derivedRegex),
    [originalGraph, derivedRegex]
  );

  const allAgree = equivalenceRows.every((r) => r.agrees);
  const currentStep = simulationSteps[simStepIndex] ?? simulationSteps[0];
  const stateNameById = (id: string) =>
    originalGraph.states.find((s) => s.id === id)?.name ?? id;

  const displayLambda = notation === 'jflap' ? 'λ' : 'ε';
  const formattedRE = formatRegexString(derivedRegex, notation);

  const handleQuickSample = (sample: string) => {
    onTestInputChange(sample);
    const sim = simulateFSM(originalGraph, sample);
    onSimStepIndexChange(Math.max(0, sim.steps.length - 1));
  };

  return (
    <div className="flex flex-col h-full bg-white border-l border-slate-200 overflow-y-auto">
      {/* Header & Derived RE Reference */}
      <div className="p-5 border-b border-slate-200">
        <h2 className="text-base font-semibold text-slate-900">
          String &amp; Equivalence Tester
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Test any input string against both the original FSM and the derived Regular Expression simultaneously.
        </p>

        <div className="mt-3 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
          <div className="text-[11px] font-medium text-slate-500">
            Active Regular Expression
          </div>
          <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900 break-all">
            {formattedRE}
          </div>
        </div>
      </div>

      {/* Interactive Single-String Input & Stepper */}
      <div className="p-5 border-b border-slate-200 space-y-4">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="test-string-input"
              className="text-xs font-semibold text-slate-900"
            >
              Input String w
            </label>
            <button
              type="button"
              onClick={() => handleQuickSample('')}
              className="text-xs font-mono text-sky-700 hover:underline cursor-pointer"
            >
              Test empty ({displayLambda})
            </button>
          </div>
          <input
            id="test-string-input"
            type="text"
            value={testInput}
            onChange={(e) => onTestInputChange(e.target.value)}
            placeholder={
              alphabet.length > 0
                ? `Type symbols from {${alphabet.join(', ')}}...`
                : 'Enter test string...'
            }
            className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        {/* Dual Verdict Comparison (color + icon + explicit text label) */}
        <div className="grid grid-cols-2 gap-3">
          <div
            className={`p-3 rounded-lg border ${
              fsmAccepted
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="text-[11px] font-medium opacity-80">Original FSM</div>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold">
              {fsmAccepted ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Accepted</span>
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Rejected</span>
                </>
              )}
            </div>
          </div>

          <div
            className={`p-3 rounded-lg border ${
              reMatched
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="text-[11px] font-medium opacity-80">Derived RE</div>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold">
              {reMatched ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Matches</span>
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>No Match</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Symbol-by-Symbol Canvas Trace Scrubber */}
        {simulationSteps.length > 0 && currentStep && (
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-900">
                Execution Trace
              </span>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                Step {simStepIndex} / {simulationSteps.length - 1}
              </span>
            </div>

            {/* Tape ribbon */}
            <div className="flex flex-wrap items-center gap-1 mb-3">
              <button
                type="button"
                onClick={() => onSimStepIndexChange(0)}
                className={`px-2 py-1 text-xs font-mono rounded border cursor-pointer ${
                  simStepIndex === 0
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Start
              </button>
              {testInput.split('').map((ch, idx) => {
                const stepNum = idx + 1;
                const isActive = simStepIndex === stepNum;
                const isPast = simStepIndex > stepNum;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSimStepIndexChange(stepNum)}
                    className={`min-w-[28px] px-2 py-1 text-xs font-mono rounded border cursor-pointer ${
                      isActive
                        ? 'bg-sky-600 text-white border-sky-600 font-semibold'
                        : isPast
                        ? 'bg-sky-50 text-sky-900 border-sky-200'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {ch}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-slate-600">
                Active states:{' '}
                <span className="font-mono font-semibold text-emerald-700">
                  {currentStep.activeStateIds.length > 0
                    ? `{${currentStep.activeStateIds.map(stateNameById).join(', ')}}`
                    : '∅ (trapped)'}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onSimStepIndexChange(Math.max(0, simStepIndex - 1))}
                  disabled={simStepIndex === 0}
                  className="p-1.5 text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-md cursor-pointer disabled:cursor-not-allowed"
                  aria-label="Previous trace step"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSimStepIndexChange(
                      Math.min(simulationSteps.length - 1, simStepIndex + 1)
                    )
                  }
                  disabled={simStepIndex >= simulationSteps.length - 1}
                  className="p-1.5 text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-md cursor-pointer disabled:cursor-not-allowed"
                  aria-label="Next trace step"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onSimStepIndexChange(0)}
                  className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                  aria-label="Reset trace"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Batch Equivalence Verification Table */}
      <div className="p-5 flex-1">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-xs font-semibold text-slate-900">
            Batch Equivalence Check
          </h3>
          <span
            className={`text-xs font-semibold tabular-nums ${
              allAgree ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {equivalenceRows.filter((r) => r.agrees).length}/{equivalenceRows.length} match
          </span>
        </div>
        <p className="text-xs text-slate-500 mb-3">
          Click any row to inspect its step-by-step state trace on the canvas.
        </p>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-xs font-mono text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-1.5 px-2.5 font-medium">String</th>
                <th className="py-1.5 px-2.5 font-medium">FSM</th>
                <th className="py-1.5 px-2.5 font-medium">RE</th>
                <th className="py-1.5 px-2.5 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {equivalenceRows.map((row) => (
                <tr
                  key={row.input || '__empty__'}
                  onClick={() => handleQuickSample(row.input)}
                  className={`cursor-pointer hover:bg-sky-50/60 transition-colors ${
                    row.input === testInput ? 'bg-sky-50' : ''
                  }`}
                >
                  <td className="py-1.5 px-2.5 text-slate-900 font-medium">
                    {row.input === '' ? displayLambda : row.input}
                  </td>
                  <td
                    className={`py-1.5 px-2.5 ${
                      row.fsmAccepted ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {row.fsmAccepted ? 'Accept' : 'Reject'}
                  </td>
                  <td
                    className={`py-1.5 px-2.5 ${
                      row.reMatched ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {row.reMatched ? 'Accept' : 'Reject'}
                  </td>
                  <td className="py-1.5 px-2.5 text-right">
                    {row.agrees ? (
                      <span className="text-emerald-700 font-semibold">Equal</span>
                    ) : (
                      <span className="text-rose-700 font-semibold">Diff</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
