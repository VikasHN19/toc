import React from 'react';
import { ArrowRight, Download } from 'lucide-react';
import { NotationStyle } from '../types/automata';
import { formatRegexString } from '../engine/regexEngine';

interface JflapGuidePanelProps {
  derivedRegex: string;
  notation: NotationStyle;
  onExportJff: () => void;
  onGoToConvert: () => void;
}

const JFLAP_STEPS = [
  {
    number: '01',
    title: 'Create or Open the Finite Automaton',
    menu: 'File → New → Finite Automaton (or Open exported .jff)',
    body: 'Use the State Creator tool to place states, the Transition Creator to connect them, and right-click with the Attribute Editor arrow to mark exactly one Initial state and one or more Final states.',
  },
  {
    number: '02',
    title: 'Launch FA to RE Conversion',
    menu: 'Convert → Convert FA to RE',
    body: 'JFLAP requires a single final state distinct from the initial state. If your FA has multiple final states or the initial state is final, JFLAP prompts you to add a new unique final state connected via λ transitions.',
  },
  {
    number: '03',
    title: 'Collapse Parallel & Empty Transitions',
    menu: 'Toolbar → Transition Collapser & Empty Transitions',
    body: 'Merge multiple edges sharing the same source and target into a single union label (a + b), and establish missing edges as empty set (∅) where required by the Generalized Transition Graph (GTG).',
  },
  {
    number: '04',
    title: 'Eliminate Intermediate States',
    menu: 'Toolbar → State Collapser (click non-initial, non-final states)',
    body: 'Click each intermediate state k to remove it. For every incoming state i and outgoing state j, JFLAP opens the Transition Table showing R\'ᵢⱼ = Rᵢⱼ + Rᵢₖ(Rₖₖ)*Rₖⱼ and updates the graph.',
  },
  {
    number: '05',
    title: 'Export the Final Regular Expression',
    menu: 'Button → Export (once 2 states remain)',
    body: 'When only the start state and unique final state remain, the single edge between them is your Regular Expression. Click Export in JFLAP to open it in the Regular Expression editor.',
  },
];

export const JflapGuidePanel: React.FC<JflapGuidePanelProps> = ({
  derivedRegex,
  notation,
  onExportJff,
  onGoToConvert,
}) => {
  return (
    <div className="flex flex-col h-full bg-white border-l border-slate-200 overflow-y-auto">
      <div className="p-5 border-b border-slate-200">
        <h2 className="text-base font-semibold text-slate-900">
          Desktop JFLAP Walkthrough
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-600">
          Reproduce this exact FSM-to-RE conversion inside JFLAP 7.1, or export your current automaton as a standard <span className="font-mono text-slate-900">.jff</span> XML file to open directly in JFLAP.
        </p>

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={onExportJff}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download .jff for JFLAP</span>
          </button>
          <button
            type="button"
            onClick={onGoToConvert}
            className="flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Interactive Stepper</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {JFLAP_STEPS.map((step) => (
          <div key={step.number} className="pb-4 border-b border-slate-100 last:border-b-0 last:pb-0">
            <h3 className="text-xs font-semibold text-slate-900">
              {step.number}. {step.title}
            </h3>
            <p className="mt-1 text-[11px] font-mono text-sky-700">
              {step.menu}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {step.body}
            </p>
          </div>
        ))}

        {/* Expected Answer Cross-Check */}
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
          <div className="text-xs font-semibold text-slate-900">
            Expected Result for Current Machine
          </div>
          <div className="mt-1.5 font-mono text-xs font-semibold text-sky-800 break-all">
            {formatRegexString(derivedRegex, notation)}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
            Note: Choosing a different state elimination order in JFLAP can produce an algebraically different string that defines the exact same regular language.
          </p>
        </div>
      </div>
    </div>
  );
};
