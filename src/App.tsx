import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  AppView,
  ConversionSnapshot,
  EditorTool,
  FSMGraph,
  NotationStyle,
} from './types/automata';
import { PRESET_AUTOMATA } from './data/presets';
import {
  cloneGraph,
  createInitialSnapshot,
  exportToJflapXML,
  importFromJflapXML,
  pickBestStateToEliminate,
  runFullConversion,
  runStage1Normalize,
  runStage2CollapseParallel,
  runStage3EliminateState,
  simulateFSM,
  validateFSM,
} from './engine/fsmEngine';
import { EMPTY_SET } from './engine/regexEngine';
import { AutomataCanvas } from './components/AutomataCanvas';
import { EditorPanel } from './components/EditorPanel';
import { ConvertPanel } from './components/ConvertPanel';
import { TesterPanel } from './components/TesterPanel';
import { JflapGuidePanel } from './components/JflapGuidePanel';

const STORAGE_KEY = 'automatalab_fsm_v1';

function loadInitialGraph(): { graph: FSMGraph; presetId: string | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FSMGraph;
      if (parsed && Array.isArray(parsed.states) && Array.isArray(parsed.transitions)) {
        return { graph: parsed, presetId: null };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    graph: cloneGraph(PRESET_AUTOMATA[0].graph),
    presetId: PRESET_AUTOMATA[0].id,
  };
}

export default function App() {
  const initialData = useMemo(() => loadInitialGraph(), []);

  const [view, setView] = useState<AppView>('editor');
  const [graph, setGraph] = useState<FSMGraph>(initialData.graph);
  const [activePresetId, setActivePresetId] = useState<string | null>(initialData.presetId);
  const [tool, setTool] = useState<EditorTool>('select');
  const [notation, setNotation] = useState<NotationStyle>('jflap');

  const [selectedStateId, setSelectedStateId] = useState<string | null>(null);
  const [selectedTransitionId, setSelectedTransitionId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // JFLAP Conversion Stepper State
  const [conversionHistory, setConversionHistory] = useState<ConversionSnapshot[]>(() => [
    createInitialSnapshot(initialData.graph),
  ]);
  const [conversionIndex, setConversionIndex] = useState<number>(0);
  const [hoveredElimStateId, setHoveredElimStateId] = useState<string | null>(null);

  // String Tester State
  const [testInput, setTestInput] = useState<string>('aab');
  const [simStepIndex, setSimStepIndex] = useState<number>(3);

  // Persist current FSM in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(graph));
    } catch {
      // Ignore storage quota errors
    }
  }, [graph]);

  // Helper to mutate FSM graph & reset conversion history cleanly
  const updateGraph = useCallback((updater: (prev: FSMGraph) => FSMGraph, presetId: string | null = null) => {
    setGraph((prev) => {
      const next = updater(prev);
      setConversionHistory([createInitialSnapshot(next)]);
      setConversionIndex(0);
      setHoveredElimStateId(null);
      return next;
    });
    setActivePresetId(presetId);
  }, []);

  // Keyboard shortcuts for JFLAP Editor tools
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (view !== 'editor') return;

      const key = e.key.toLowerCase();
      if (key === 'v') setTool('select');
      else if (key === 's') setTool('state');
      else if (key === 't') setTool('transition');
      else if (key === 'd') setTool('delete');
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedStateId) {
          updateGraph((prev) => ({
            states: prev.states.filter((s) => s.id !== selectedStateId),
            transitions: prev.transitions.filter(
              (t) => t.from !== selectedStateId && t.to !== selectedStateId
            ),
          }));
          setSelectedStateId(null);
        } else if (selectedTransitionId) {
          updateGraph((prev) => ({
            ...prev,
            transitions: prev.transitions.filter((t) => t.id !== selectedTransitionId),
          }));
          setSelectedTransitionId(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [view, selectedStateId, selectedTransitionId, updateGraph]);

  // Editor Handlers
  const handleAddState = useCallback(
    (x: number, y: number) => {
      updateGraph((prev) => {
        const usedNumbers = new Set(
          prev.states
            .map((s) => {
              const m = /^q(\d+)$/.exec(s.name);
              return m ? parseInt(m[1], 10) : -1;
            })
            .filter((n) => n >= 0)
        );
        let nextNum = 0;
        while (usedNumbers.has(nextNum)) nextNum++;
        const id = `q_${Date.now()}_${nextNum}`;
        const newState = {
          id,
          name: `q${nextNum}`,
          x,
          y,
          isInitial: prev.states.length === 0,
          isFinal: false,
        };
        setSelectedStateId(id);
        setSelectedTransitionId(null);
        return {
          ...prev,
          states: [...prev.states, newState],
        };
      });
    },
    [updateGraph]
  );

  const handleMoveState = useCallback((id: string, x: number, y: number) => {
    setGraph((prev) => ({
      ...prev,
      states: prev.states.map((s) => (s.id === id ? { ...s, x, y } : s)),
    }));
  }, []);

  const handleUpdateState = useCallback(
    (id: string, patch: { name?: string; isInitial?: boolean; isFinal?: boolean }) => {
      updateGraph((prev) => ({
        ...prev,
        states: prev.states.map((s) => {
          if (s.id === id) {
            return { ...s, ...patch };
          }
          // Enforce single initial state
          if (patch.isInitial === true && s.isInitial) {
            return { ...s, isInitial: false };
          }
          return s;
        }),
      }));
    },
    [updateGraph]
  );

  const handleDeleteState = useCallback(
    (id: string) => {
      updateGraph((prev) => ({
        states: prev.states.filter((s) => s.id !== id),
        transitions: prev.transitions.filter((t) => t.from !== id && t.to !== id),
      }));
      if (selectedStateId === id) setSelectedStateId(null);
    },
    [selectedStateId, updateGraph]
  );

  const handleAddTransition = useCallback(
    (fromId: string, toId: string, label: string) => {
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      updateGraph((prev) => ({
        ...prev,
        transitions: [...prev.transitions, { id, from: fromId, to: toId, label }],
      }));
      setSelectedTransitionId(id);
      setSelectedStateId(null);
    },
    [updateGraph]
  );

  const handleUpdateTransitionLabel = useCallback(
    (id: string, label: string) => {
      updateGraph((prev) => ({
        ...prev,
        transitions: prev.transitions.map((t) => (t.id === id ? { ...t, label } : t)),
      }));
    },
    [updateGraph]
  );

  const handleDeleteTransition = useCallback(
    (id: string) => {
      updateGraph((prev) => ({
        ...prev,
        transitions: prev.transitions.filter((t) => t.id !== id),
      }));
      if (selectedTransitionId === id) setSelectedTransitionId(null);
    },
    [selectedTransitionId, updateGraph]
  );

  const handleLoadPreset = useCallback(
    (presetId: string) => {
      const preset = PRESET_AUTOMATA.find((p) => p.id === presetId);
      if (!preset) return;
      setImportError(null);
      setSelectedStateId(null);
      setSelectedTransitionId(null);
      updateGraph(() => cloneGraph(preset.graph), preset.id);
      // Set a sensible default test string matching the preset's alphabet
      if (preset.id === 'divisible-by-3') {
        setTestInput('110');
        setSimStepIndex(3);
      } else if (preset.id === 'multiple-finals') {
        setTestInput('aaa');
        setSimStepIndex(3);
      } else if (preset.id === 'lambda-nfa') {
        setTestInput('acc');
        setSimStepIndex(3);
      } else {
        setTestInput('aab');
        setSimStepIndex(3);
      }
    },
    [updateGraph]
  );

  const handleClearCanvas = useCallback(() => {
    setImportError(null);
    setSelectedStateId(null);
    setSelectedTransitionId(null);
    updateGraph(() => ({ states: [], transitions: [] }), null);
  }, [updateGraph]);

  const handleAutoLayout = useCallback(() => {
    setGraph((prev) => {
      const count = prev.states.length;
      if (count === 0) return prev;
      if (count <= 4) {
        // Horizontal linear arrangement
        const ordered = [
          ...prev.states.filter((s) => s.isInitial),
          ...prev.states.filter((s) => !s.isInitial && !s.isFinal),
          ...prev.states.filter((s) => !s.isInitial && s.isFinal),
        ];
        return {
          ...prev,
          states: ordered.map((s, idx) => ({
            ...s,
            x: 160 + idx * 185,
            y: 240,
          })),
        };
      }
      const cx = 400;
      const cy = 250;
      const radius = Math.max(130, count * 30);
      return {
        ...prev,
        states: prev.states.map((s, idx) => {
          const angle = Math.PI + (idx / count) * Math.PI * 2;
          return {
            ...s,
            x: Math.round(cx + Math.cos(angle) * radius),
            y: Math.round(cy + Math.sin(angle) * radius),
          };
        }),
      };
    });
  }, []);

  const handleImportJffFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const imported = importFromJflapXML(text);
        setImportError(null);
        setSelectedStateId(null);
        setSelectedTransitionId(null);
        updateGraph(() => imported, null);
      } catch (err) {
        setImportError(
          err instanceof Error ? err.message : 'Failed to parse JFLAP .jff file.'
        );
      }
    },
    [updateGraph]
  );

  const handleExportJff = useCallback(() => {
    const xml = exportToJflapXML(graph);
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePresetId ?? 'automaton'}.jff`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [graph, activePresetId]);

  // Conversion Handlers
  const handleEnterConvertView = useCallback(() => {
    // Sync snapshot 0 if graph coordinates changed while in editor
    setConversionHistory((prev) => {
      if (prev.length <= 1) {
        return [createInitialSnapshot(graph)];
      }
      return prev;
    });
    setView('convert');
  }, [graph]);

  const handleStepForward = useCallback(() => {
    const current = conversionHistory[conversionIndex];
    if (!current || current.phase === 'complete') return;

    // If user stepped back and is now stepping forward along existing history, advance
    if (conversionIndex < conversionHistory.length - 1) {
      setConversionIndex(conversionIndex + 1);
      return;
    }

    let next: ConversionSnapshot | null = null;
    if (current.phase === 'ready') {
      next = runStage1Normalize(current);
    } else if (current.phase === 'normalized') {
      next = runStage2CollapseParallel(current);
    } else {
      const target = pickBestStateToEliminate(current.graph);
      if (target) {
        next = runStage3EliminateState(current, target.id);
      }
    }

    if (next) {
      const updated = [...conversionHistory.slice(0, conversionIndex + 1), next];
      setConversionHistory(updated);
      setConversionIndex(updated.length - 1);
      setHoveredElimStateId(null);
    }
  }, [conversionHistory, conversionIndex]);

  const handleEliminateChosenState = useCallback(
    (stateId: string) => {
      const current = conversionHistory[conversionIndex];
      if (!current || (current.phase !== 'collapsed' && current.phase !== 'eliminating')) {
        return;
      }
      const next = runStage3EliminateState(current, stateId);
      const updated = [...conversionHistory.slice(0, conversionIndex + 1), next];
      setConversionHistory(updated);
      setConversionIndex(updated.length - 1);
      setHoveredElimStateId(null);
    },
    [conversionHistory, conversionIndex]
  );

  const handleRunAllConversion = useCallback(() => {
    let historySlice = conversionHistory.slice(0, conversionIndex + 1);
    let curr = historySlice[historySlice.length - 1];
    let safety = 0;

    while (curr.phase !== 'complete' && safety < 50) {
      if (curr.phase === 'ready') {
        curr = runStage1Normalize(curr);
      } else if (curr.phase === 'normalized') {
        curr = runStage2CollapseParallel(curr);
      } else {
        const best = pickBestStateToEliminate(curr.graph);
        if (!best) break;
        curr = runStage3EliminateState(curr, best.id);
      }
      historySlice = [...historySlice, curr];
      safety++;
    }

    setConversionHistory(historySlice);
    setConversionIndex(historySlice.length - 1);
    setHoveredElimStateId(null);
  }, [conversionHistory, conversionIndex]);

  const handleResetConversion = useCallback(() => {
    setConversionHistory([createInitialSnapshot(graph)]);
    setConversionIndex(0);
    setHoveredElimStateId(null);
  }, [graph]);

  // Derived RE for Tester & Guide (uses completed custom elimination if available, else auto-computes cleanly)
  const effectiveDerivedRegex = useMemo(() => {
    const completed = conversionHistory.find((s) => s.phase === 'complete' && s.finalRegex);
    if (completed?.finalRegex) return completed.finalRegex;

    const issues = validateFSM(graph);
    if (issues.some((i) => i.severity === 'error')) return EMPTY_SET;
    const autoSteps = runFullConversion(graph);
    return autoSteps[autoSteps.length - 1]?.finalRegex ?? EMPTY_SET;
  }, [conversionHistory, graph]);

  // Live FSM simulation for String Tester
  const simulation = useMemo(
    () => simulateFSM(graph, testInput),
    [graph, testInput]
  );

  const clampedSimStep = Math.min(
    simStepIndex,
    Math.max(0, simulation.steps.length - 1)
  );

  const activeSimStateIds = useMemo(() => {
    const step = simulation.steps[clampedSimStep];
    return new Set<string>(step ? step.activeStateIds : []);
  }, [simulation.steps, clampedSimStep]);

  const handleTestInputChange = useCallback(
    (val: string) => {
      setTestInput(val);
      setSimStepIndex(val.length);
    },
    []
  );

  // Determine which graph & highlights the Canvas should render
  const currentSnapshot = conversionHistory[conversionIndex] ?? conversionHistory[0];
  const canvasGraph = view === 'convert' ? currentSnapshot.graph : graph;

  const highlightedEdgePairs = useMemo(() => {
    if (view !== 'convert') return undefined;
    const set = new Set<string>();
    for (const d of currentSnapshot.details) {
      set.add(`${d.fromId}->${d.toId}`);
    }
    return set;
  }, [view, currentSnapshot.details]);

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'editor', label: 'Editor' },
    { id: 'convert', label: 'Convert to RE' },
    { id: 'tester', label: 'String Tester' },
    { id: 'guide', label: 'JFLAP Guide' },
  ];

  return (
    <div className="h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A] overflow-hidden">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => setView('editor')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          AutomataLab
        </button>

        {/* Zone 2: 4 clean single-line navigation links */}
        <nav
          className="flex items-center gap-6 overflow-x-auto"
          aria-label="Primary workspace navigation"
        >
          {navItems.map((item) => {
            const isActive = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'convert') {
                    handleEnterConvertView();
                  } else {
                    setView(item.id);
                  }
                }}
                className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'text-sky-700'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    className="absolute left-0 right-0 bottom-0 h-0.5 bg-sky-600"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handleExportJff}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .jff</span>
          </button>
        </div>
      </header>

      {/* Two-Zone Educational Sandbox Layout */}
      <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left/Primary Zone (~66% width): Interactive JFLAP Graph Stage */}
        <section
          className="flex-1 min-h-[340px] lg:min-h-0 flex flex-col relative"
          aria-label="Interactive Finite State Machine Canvas"
        >
          <AutomataCanvas
            graph={canvasGraph}
            view={view}
            tool={tool}
            onToolChange={setTool}
            notation={notation}
            selectedStateId={selectedStateId}
            selectedTransitionId={selectedTransitionId}
            onSelectState={setSelectedStateId}
            onSelectTransition={setSelectedTransitionId}
            onAddState={handleAddState}
            onMoveState={handleMoveState}
            onAddTransition={handleAddTransition}
            onUpdateTransitionLabel={handleUpdateTransitionLabel}
            onDeleteState={handleDeleteState}
            onDeleteTransition={handleDeleteTransition}
            onAutoLayout={handleAutoLayout}
            conversionPhase={currentSnapshot.phase}
            hoveredElimStateId={hoveredElimStateId}
            onHoverElimState={setHoveredElimStateId}
            onEliminateState={handleEliminateChosenState}
            highlightedEdgePairs={highlightedEdgePairs}
            activeSimStateIds={activeSimStateIds}
          />
        </section>

        {/* Right Zone (~34% width / 400px-430px): Contextual Control & Concept Deck */}
        <aside className="w-full lg:w-[410px] xl:w-[430px] shrink-0 h-[46vh] lg:h-full overflow-hidden">
          {view === 'editor' && (
            <EditorPanel
              graph={graph}
              activePresetId={activePresetId}
              notation={notation}
              selectedStateId={selectedStateId}
              selectedTransitionId={selectedTransitionId}
              onLoadPreset={handleLoadPreset}
              onClearCanvas={handleClearCanvas}
              onImportJffFile={handleImportJffFile}
              onUpdateState={handleUpdateState}
              onDeleteState={handleDeleteState}
              onUpdateTransitionLabel={handleUpdateTransitionLabel}
              onDeleteTransition={handleDeleteTransition}
              onStartConversion={handleEnterConvertView}
              importError={importError}
            />
          )}

          {view === 'convert' && (
            <ConvertPanel
              history={conversionHistory}
              currentIndex={conversionIndex}
              notation={notation}
              onNotationChange={setNotation}
              hoveredElimStateId={hoveredElimStateId}
              onHoverElimState={setHoveredElimStateId}
              onStepForward={handleStepForward}
              onStepBack={() => setConversionIndex((i) => Math.max(0, i - 1))}
              onEliminateState={handleEliminateChosenState}
              onRunAll={handleRunAllConversion}
              onReset={handleResetConversion}
              onJumpToStep={setConversionIndex}
              onOpenTester={() => setView('tester')}
            />
          )}

          {view === 'tester' && (
            <TesterPanel
              originalGraph={graph}
              derivedRegex={effectiveDerivedRegex}
              notation={notation}
              testInput={testInput}
              onTestInputChange={handleTestInputChange}
              simStepIndex={clampedSimStep}
              onSimStepIndexChange={setSimStepIndex}
              simulationSteps={simulation.steps}
              fsmAccepted={simulation.accepted}
            />
          )}

          {view === 'guide' && (
            <JflapGuidePanel
              derivedRegex={effectiveDerivedRegex}
              notation={notation}
              onExportJff={handleExportJff}
              onGoToConvert={handleEnterConvertView}
            />
          )}
        </aside>
      </main>
    </div>
  );
}
