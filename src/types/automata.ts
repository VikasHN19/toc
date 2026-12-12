export type AppView = 'editor' | 'convert' | 'tester' | 'guide';

export type EditorTool = 'select' | 'state' | 'transition' | 'delete';

export type NotationStyle = 'jflap' | 'standard';

export interface StateNode {
  id: string;
  name: string;
  x: number;
  y: number;
  isInitial: boolean;
  isFinal: boolean;
  isSynthetic?: boolean; // Added during JFLAP normalization (qs / qf)
}

export interface Transition {
  id: string;
  from: string;
  to: string;
  label: string; // Canonical JFLAP label: '' or 'λ' for empty string, symbols or RE
}

export interface FSMGraph {
  states: StateNode[];
  transitions: Transition[];
}

export type ConversionPhase =
  | 'ready'       // Step 0: Original FA
  | 'normalized'  // Step 1: Dedicated start & single final state
  | 'collapsed'   // Step 2: Parallel transitions combined (GTG)
  | 'eliminating' // Step 3: Intermediate states being eliminated
  | 'complete';   // Step 4: Only start -> final remains

export interface EliminationDetail {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  oldExpr: string;
  rIK: string;
  rKK: string;
  rKJ: string;
  formula: string;
  newExpr: string;
}

export interface ConversionSnapshot {
  stepIndex: number;
  phase: ConversionPhase;
  title: string;
  summary: string;
  graph: FSMGraph;
  eliminatedStateId?: string;
  eliminatedStateName?: string;
  details: EliminationDetail[];
  finalRegex?: string; // Canonical JFLAP string (or '∅')
}

export interface SimulationStep {
  index: number;
  symbolRead: string | null;
  consumedPrefix: string;
  activeStateIds: string[];
}

export interface EquivalenceRow {
  input: string;
  fsmAccepted: boolean;
  reMatched: boolean;
  agrees: boolean;
}

export interface PresetAutomaton {
  id: string;
  name: string;
  description: string;
  languageHint: string;
  graph: FSMGraph;
}
