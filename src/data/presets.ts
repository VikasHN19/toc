import { PresetAutomaton } from '../types/automata';

export const PRESET_AUTOMATA: PresetAutomaton[] = [
  {
    id: 'ends-with-ab',
    name: 'Ends with "ab"',
    description: 'Classic 3-state DFA accepting strings over {a, b} that end with "ab".',
    languageHint: 'L = { w ∈ {a, b}* | w ends with ab }',
    graph: {
      states: [
        { id: 'q0', name: 'q0', x: 170, y: 240, isInitial: true, isFinal: false },
        { id: 'q1', name: 'q1', x: 380, y: 240, isInitial: false, isFinal: false },
        { id: 'q2', name: 'q2', x: 590, y: 240, isInitial: false, isFinal: true },
      ],
      transitions: [
        { id: 't1', from: 'q0', to: 'q0', label: 'b' },
        { id: 't2', from: 'q0', to: 'q1', label: 'a' },
        { id: 't3', from: 'q1', to: 'q1', label: 'a' },
        { id: 't4', from: 'q1', to: 'q2', label: 'b' },
        { id: 't5', from: 'q2', to: 'q1', label: 'a' },
        { id: 't6', from: 'q2', to: 'q0', label: 'b' },
      ],
    },
  },
  {
    id: 'even-a',
    name: 'Even number of a’s',
    description: 'Two-state DFA where the initial state is also final — demonstrates JFLAP normalization.',
    languageHint: 'L = { w ∈ {a, b}* | #a(w) is even }',
    graph: {
      states: [
        { id: 'q0', name: 'q0', x: 240, y: 240, isInitial: true, isFinal: true },
        { id: 'q1', name: 'q1', x: 510, y: 240, isInitial: false, isFinal: false },
      ],
      transitions: [
        { id: 't1', from: 'q0', to: 'q0', label: 'b' },
        { id: 't2', from: 'q0', to: 'q1', label: 'a' },
        { id: 't3', from: 'q1', to: 'q1', label: 'b' },
        { id: 't4', from: 'q1', to: 'q0', label: 'a' },
      ],
    },
  },
  {
    id: 'multiple-finals',
    name: 'Multiple Final States',
    description: 'Shows JFLAP Step 1 merging two accepting states (q1, q2) into a single unique final state qf.',
    languageHint: 'L = { aⁿ | n ≥ 1 } ∪ { bⁿ | n ≥ 1 }',
    graph: {
      states: [
        { id: 'q0', name: 'q0', x: 200, y: 240, isInitial: true, isFinal: false },
        { id: 'q1', name: 'q1', x: 470, y: 145, isInitial: false, isFinal: true },
        { id: 'q2', name: 'q2', x: 470, y: 335, isInitial: false, isFinal: true },
      ],
      transitions: [
        { id: 't1', from: 'q0', to: 'q1', label: 'a' },
        { id: 't2', from: 'q1', to: 'q1', label: 'a' },
        { id: 't3', from: 'q0', to: 'q2', label: 'b' },
        { id: 't4', from: 'q2', to: 'q2', label: 'b' },
      ],
    },
  },
  {
    id: 'divisible-by-3',
    name: 'Binary Divisible by 3',
    description: 'Famous 3-state DFA for binary numbers divisible by 3 — ideal for comparing state elimination orders.',
    languageHint: 'L = { w ∈ {0, 1}* | val₂(w) ≡ 0 (mod 3) }',
    graph: {
      states: [
        { id: 'q0', name: 'q0', x: 180, y: 240, isInitial: true, isFinal: true },
        { id: 'q1', name: 'q1', x: 400, y: 240, isInitial: false, isFinal: false },
        { id: 'q2', name: 'q2', x: 620, y: 240, isInitial: false, isFinal: false },
      ],
      transitions: [
        { id: 't1', from: 'q0', to: 'q0', label: '0' },
        { id: 't2', from: 'q0', to: 'q1', label: '1' },
        { id: 't3', from: 'q1', to: 'q0', label: '1' },
        { id: 't4', from: 'q1', to: 'q2', label: '0' },
        { id: 't5', from: 'q2', to: 'q1', label: '0' },
        { id: 't6', from: 'q2', to: 'q2', label: '1' },
      ],
    },
  },
  {
    id: 'lambda-nfa',
    name: 'λ-NFA with Parallel Edges',
    description: 'Non-deterministic automaton featuring both λ-transitions and parallel edges between states.',
    languageHint: 'L = (a + b)c* + b*cc*',
    graph: {
      states: [
        { id: 'q0', name: 'q0', x: 150, y: 240, isInitial: true, isFinal: false },
        { id: 'q1', name: 'q1', x: 360, y: 150, isInitial: false, isFinal: false },
        { id: 'q2', name: 'q2', x: 360, y: 330, isInitial: false, isFinal: false },
        { id: 'q3', name: 'q3', x: 580, y: 240, isInitial: false, isFinal: true },
      ],
      transitions: [
        { id: 't1', from: 'q0', to: 'q1', label: 'a' },
        { id: 't2', from: 'q0', to: 'q1', label: 'b' },
        { id: 't3', from: 'q1', to: 'q3', label: 'λ' },
        { id: 't4', from: 'q3', to: 'q3', label: 'c' },
        { id: 't5', from: 'q0', to: 'q2', label: 'λ' },
        { id: 't6', from: 'q2', to: 'q2', label: 'b' },
        { id: 't7', from: 'q2', to: 'q3', label: 'c' },
      ],
    },
  },
];
