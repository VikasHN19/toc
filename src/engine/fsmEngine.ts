import {
  ConversionSnapshot,
  EliminationDetail,
  EquivalenceRow,
  FSMGraph,
  SimulationStep,
  StateNode,
  Transition,
} from '../types/automata';
import {
  combineParallelLabels,
  computeEliminationExpr,
  EMPTY_SET,
  LAMBDA,
  matchRegexExact,
} from './regexEngine';

export function cloneGraph(graph: FSMGraph): FSMGraph {
  return {
    states: graph.states.map((s) => ({ ...s })),
    transitions: graph.transitions.map((t) => ({ ...t })),
  };
}

export function normalizeTransitionInput(raw: string): string {
  const t = raw.trim();
  if (t === '' || t === 'λ' || t === 'ε' || t === '!' || t.toLowerCase() === 'lambda' || t.toLowerCase() === 'eps') {
    return LAMBDA;
  }
  return t;
}

/**
 * Extracts atomic alphabet symbols from an FSM graph (ignoring λ, ε, +, *, parentheses).
 */
export function extractAlphabet(graph: FSMGraph): string[] {
  const symbols = new Set<string>();
  for (const t of graph.transitions) {
    const raw = normalizeTransitionInput(t.label);
    if (raw === LAMBDA || raw === EMPTY_SET) continue;
    // Allow comma-separated transitions like "a, b"
    const parts = raw.split(',').map((p) => p.trim()).filter(Boolean);
    for (const part of parts) {
      if (part === LAMBDA || part === 'ε') continue;
      for (const ch of part) {
        if (!['+', '|', '∪', '*', '(', ')', 'λ', 'ε', '∅', ' ', '·'].includes(ch)) {
          symbols.add(ch);
        }
      }
    }
  }
  return Array.from(symbols).sort();
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  message: string;
}

export function validateFSM(graph: FSMGraph): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (graph.states.length === 0) {
    issues.push({ severity: 'error', message: 'Add at least one state to define a finite automaton.' });
    return issues;
  }
  const initials = graph.states.filter((s) => s.isInitial);
  if (initials.length === 0) {
    issues.push({ severity: 'error', message: 'Designate one state as the Initial state (q₀) before converting.' });
  } else if (initials.length > 1) {
    issues.push({ severity: 'error', message: 'A finite automaton can have only one Initial state.' });
  }
  const finals = graph.states.filter((s) => s.isFinal);
  if (finals.length === 0) {
    issues.push({
      severity: 'warning',
      message: 'No Final (accepting) state is set. Conversion will yield the empty language ∅.',
    });
  }
  return issues;
}

// ============================================================================
// JFLAP 4-Stage Conversion Engine (FA -> GNFA -> GTG -> State Elimination -> RE)
// ============================================================================

export function createInitialSnapshot(original: FSMGraph): ConversionSnapshot {
  return {
    stepIndex: 0,
    phase: 'ready',
    title: 'Original Finite Automaton',
    summary:
      'Review the automaton structure. Next, JFLAP ensures a unique start state with no incoming transitions and a single accepting state with no outgoing transitions.',
    graph: cloneGraph(original),
    details: [],
  };
}

/**
 * Stage 1: JFLAP GNFA Normalization
 * Ensures:
 *  - Dedicated initial state with 0 incoming edges and not final
 *  - Dedicated single final state with 0 outgoing edges and not initial
 * (Adds qs / qf connected by λ transitions only when needed!)
 */
export function runStage1Normalize(prev: ConversionSnapshot): ConversionSnapshot {
  const graph = cloneGraph(prev.graph);
  const initialState = graph.states.find((s) => s.isInitial);
  const finalStates = graph.states.filter((s) => s.isFinal);

  if (!initialState) {
    return {
      ...prev,
      stepIndex: prev.stepIndex + 1,
      phase: 'complete',
      title: 'No Initial State Found',
      summary: 'Cannot convert without an initial state. Resulting language is empty (∅).',
      finalRegex: EMPTY_SET,
      details: [],
    };
  }

  // Handle empty language (no final states) cleanly
  if (finalStates.length === 0) {
    const maxX = Math.max(...graph.states.map((s) => s.x), 200);
    const avgY = graph.states.reduce((acc, s) => acc + s.y, 0) / graph.states.length;
    const qf: StateNode = {
      id: '__qf__',
      name: 'qf',
      x: maxX + 140,
      y: avgY,
      isInitial: false,
      isFinal: true,
      isSynthetic: true,
    };
    graph.states.push(qf);
    return {
      stepIndex: prev.stepIndex + 1,
      phase: 'complete',
      title: 'Empty Language Detected',
      summary: 'No accepting states exist in the original FA, so no path can reach a final state. Regular expression is ∅.',
      graph,
      details: [],
      finalRegex: EMPTY_SET,
    };
  }

  // Expand any comma-separated transition labels like "a, b" into individual transitions first
  const expandedTransitions: Transition[] = [];
  let tCounter = 0;
  for (const t of graph.transitions) {
    const raw = normalizeTransitionInput(t.label);
    if (raw.includes(',')) {
      const parts = raw.split(',').map((p) => normalizeTransitionInput(p)).filter(Boolean);
      for (const p of parts) {
        expandedTransitions.push({
          id: `${t.id}_split_${tCounter++}`,
          from: t.from,
          to: t.to,
          label: p,
        });
      }
    } else {
      expandedTransitions.push({ ...t, label: raw });
    }
  }
  graph.transitions = expandedTransitions;

  const hasIncomingToInitial = graph.transitions.some((t) => t.to === initialState.id);
  const needNewStart = hasIncomingToInitial || initialState.isFinal;

  const hasOutgoingFromSingleFinal =
    finalStates.length === 1 &&
    graph.transitions.some((t) => t.from === finalStates[0].id);
  const needNewFinal =
    finalStates.length > 1 ||
    finalStates[0].isInitial ||
    hasOutgoingFromSingleFinal;

  const minX = Math.min(...graph.states.map((s) => s.x));
  const maxX = Math.max(...graph.states.map((s) => s.x));
  const avgY =
    graph.states.reduce((acc, s) => acc + s.y, 0) / Math.max(1, graph.states.length);

  const actions: string[] = [];

  if (needNewStart) {
    const qs: StateNode = {
      id: '__qs__',
      name: 'qs',
      x: Math.max(60, minX - 135),
      y: initialState.y,
      isInitial: true,
      isFinal: false,
      isSynthetic: true,
    };
    initialState.isInitial = false;
    graph.states.unshift(qs);
    graph.transitions.push({
      id: '__t_qs_init__',
      from: qs.id,
      to: initialState.id,
      label: LAMBDA,
    });
    actions.push(`Added start state qs with λ → ${initialState.name}`);
  }

  if (needNewFinal) {
    const qf: StateNode = {
      id: '__qf__',
      name: 'qf',
      x: maxX + 140,
      y: avgY,
      isInitial: false,
      isFinal: true,
      isSynthetic: true,
    };
    for (const fs of finalStates) {
      fs.isFinal = false;
      graph.transitions.push({
        id: `__t_fin_${fs.id}__`,
        from: fs.id,
        to: qf.id,
        label: LAMBDA,
      });
    }
    graph.states.push(qf);
    actions.push(
      `Added unique final state qf with λ transitions from ${finalStates.map((s) => s.name).join(', ')}`
    );
  }

  const summary =
    actions.length === 0
      ? 'Automaton already has a clean initial state (no incoming edges) and a single distinct final state (no outgoing edges). Ready to collapse parallel transitions.'
      : actions.join('. ') + '.';

  return {
    stepIndex: prev.stepIndex + 1,
    phase: 'normalized',
    title: 'Normalize Start & Final States',
    summary,
    graph,
    details: [],
  };
}

/**
 * Stage 2: Collapse Parallel Transitions (JFLAP "Collapse Transitions" into GTG)
 */
export function runStage2CollapseParallel(prev: ConversionSnapshot): ConversionSnapshot {
  const graph = cloneGraph(prev.graph);
  const grouped = new Map<string, Transition[]>();

  for (const t of graph.transitions) {
    const key = `${t.from}-->${t.to}`;
    const list = grouped.get(key) ?? [];
    list.push(t);
    grouped.set(key, list);
  }

  const mergedTransitions: Transition[] = [];
  let mergeCount = 0;
  const details: EliminationDetail[] = [];

  for (const [, group] of grouped.entries()) {
    const fromState = graph.states.find((s) => s.id === group[0].from);
    const toState = graph.states.find((s) => s.id === group[0].to);
    if (group.length === 1) {
      mergedTransitions.push({
        ...group[0],
        label: combineParallelLabels([group[0].label]),
      });
    } else {
      mergeCount++;
      const combined = combineParallelLabels(group.map((g) => g.label));
      mergedTransitions.push({
        id: `gtg_${group[0].from}_${group[0].to}`,
        from: group[0].from,
        to: group[0].to,
        label: combined,
      });
      details.push({
        fromId: group[0].from,
        fromName: fromState?.name ?? group[0].from,
        toId: group[0].to,
        toName: toState?.name ?? group[0].to,
        oldExpr: group.map((g) => g.label).join(', '),
        rIK: '',
        rKK: '',
        rKJ: '',
        formula: group.map((g) => g.label).join(' + '),
        newExpr: combined,
      });
    }
  }

  graph.transitions = mergedTransitions;

  const eliminable = getEliminableStates(graph);
  if (eliminable.length === 0) {
    const finalRegex = extractFinalRegex(graph);
    return {
      stepIndex: prev.stepIndex + 1,
      phase: 'complete',
      title: 'Regular Expression Derived',
      summary:
        'Parallel transitions combined. Only the initial and final states remain, so the single edge label is the final regular expression.',
      graph,
      details,
      finalRegex,
    };
  }

  return {
    stepIndex: prev.stepIndex + 1,
    phase: 'collapsed',
    title: 'Collapse Parallel Transitions (GTG)',
    summary:
      mergeCount > 0
        ? `Merged ${mergeCount} set${mergeCount === 1 ? '' : 's'} of parallel transitions using union (+). Select any intermediate state on the canvas to eliminate it.`
        : 'No parallel transitions needed merging. The Generalized Transition Graph (GTG) is ready for state elimination.',
    graph,
    details,
  };
}

/**
 * Returns all states eligible for elimination (neither initial nor final).
 */
export function getEliminableStates(graph: FSMGraph): StateNode[] {
  return graph.states.filter((s) => !s.isInitial && !s.isFinal);
}

/**
 * Scores states by heuristic (inDeg * outDeg + selfLoop penalty) so auto-elimination produces shorter REs.
 */
export function pickBestStateToEliminate(graph: FSMGraph): StateNode | null {
  const candidates = getEliminableStates(graph);
  if (candidates.length === 0) return null;

  let best = candidates[0];
  let bestScore = Number.POSITIVE_INFINITY;

  for (const st of candidates) {
    const inCount = graph.transitions.filter((t) => t.to === st.id && t.from !== st.id).length;
    const outCount = graph.transitions.filter((t) => t.from === st.id && t.to !== st.id).length;
    const hasLoop = graph.transitions.some((t) => t.from === st.id && t.to === st.id) ? 1 : 0;
    const score = inCount * outCount * 2 + hasLoop;
    if (score < bestScore) {
      bestScore = score;
      best = st;
    }
  }
  return best;
}

/**
 * Previews the transition updates that will happen if state `stateId` is eliminated.
 */
export function previewStateElimination(
  graph: FSMGraph,
  stateId: string
): EliminationDetail[] {
  const incoming = graph.transitions.filter((t) => t.to === stateId && t.from !== stateId);
  const outgoing = graph.transitions.filter((t) => t.from === stateId && t.to !== stateId);
  const selfLoop = graph.transitions.find((t) => t.from === stateId && t.to === stateId);

  const details: EliminationDetail[] = [];

  for (const inEdge of incoming) {
    for (const outEdge of outgoing) {
      const existing = graph.transitions.find(
        (t) => t.from === inEdge.from && t.to === outEdge.to
      );
      const fromState = graph.states.find((s) => s.id === inEdge.from);
      const toState = graph.states.find((s) => s.id === outEdge.to);

      const { simplified, formulaJflap } = computeEliminationExpr(
        existing ? existing.label : null,
        inEdge.label,
        selfLoop ? selfLoop.label : null,
        outEdge.label
      );

      details.push({
        fromId: inEdge.from,
        fromName: fromState?.name ?? inEdge.from,
        toId: outEdge.to,
        toName: toState?.name ?? outEdge.to,
        oldExpr: existing ? existing.label : EMPTY_SET,
        rIK: inEdge.label,
        rKK: selfLoop ? selfLoop.label : '',
        rKJ: outEdge.label,
        formula: formulaJflap,
        newExpr: simplified,
      });
    }
  }

  return details;
}

/**
 * Stage 3: Eliminate a chosen intermediate state `k` (JFLAP State Collapser)
 */
export function runStage3EliminateState(
  prev: ConversionSnapshot,
  stateId: string
): ConversionSnapshot {
  const graph = cloneGraph(prev.graph);
  const target = graph.states.find((s) => s.id === stateId);
  if (!target || target.isInitial || target.isFinal) {
    return prev;
  }

  const details = previewStateElimination(graph, stateId);

  // Remove target state and all transitions incident to it
  graph.states = graph.states.filter((s) => s.id !== stateId);
  graph.transitions = graph.transitions.filter(
    (t) => t.from !== stateId && t.to !== stateId
  );

  // Apply updated / newly created bypass transitions
  for (const d of details) {
    const existingIdx = graph.transitions.findIndex(
      (t) => t.from === d.fromId && t.to === d.toId
    );
    if (existingIdx >= 0) {
      graph.transitions[existingIdx] = {
        ...graph.transitions[existingIdx],
        label: d.newExpr,
      };
    } else {
      graph.transitions.push({
        id: `elim_${prev.stepIndex}_${d.fromId}_${d.toId}`,
        from: d.fromId,
        to: d.toId,
        label: d.newExpr,
      });
    }
  }

  const remaining = getEliminableStates(graph);
  if (remaining.length === 0) {
    const finalRegex = extractFinalRegex(graph);
    return {
      stepIndex: prev.stepIndex + 1,
      phase: 'complete',
      title: `Eliminated ${target.name} — Complete`,
      summary: `Removed ${target.name} and updated ${details.length} transition${details.length === 1 ? '' : 's'}. Only the start and final states remain.`,
      graph,
      eliminatedStateId: target.id,
      eliminatedStateName: target.name,
      details,
      finalRegex,
    };
  }

  return {
    stepIndex: prev.stepIndex + 1,
    phase: 'eliminating',
    title: `Eliminated State ${target.name}`,
    summary:
      details.length > 0
        ? `Removed ${target.name} and applied R'ᵢⱼ = Rᵢⱼ + Rᵢₖ(Rₖₖ)*Rₖⱼ across ${details.length} path${details.length === 1 ? '' : 's'}. ${remaining.length} state${remaining.length === 1 ? '' : 's'} remaining.`
        : `Removed unreachable or dead-end state ${target.name} with no bypass paths needed. ${remaining.length} state${remaining.length === 1 ? '' : 's'} remaining.`,
    graph,
    eliminatedStateId: target.id,
    eliminatedStateName: target.name,
    details,
  };
}

export function extractFinalRegex(graph: FSMGraph): string {
  const initial = graph.states.find((s) => s.isInitial);
  const final = graph.states.find((s) => s.isFinal);
  if (!initial || !final) return EMPTY_SET;

  const directEdges = graph.transitions.filter(
    (t) => t.from === initial.id && t.to === final.id
  );
  if (directEdges.length === 0) return EMPTY_SET;
  return combineParallelLabels(directEdges.map((e) => e.label));
}

/**
 * Runs the entire JFLAP conversion from start to finish and returns all snapshots.
 */
export function runFullConversion(original: FSMGraph): ConversionSnapshot[] {
  const history: ConversionSnapshot[] = [createInitialSnapshot(original)];
  let curr = runStage1Normalize(history[0]);
  history.push(curr);

  if (curr.phase !== 'complete') {
    curr = runStage2CollapseParallel(curr);
    history.push(curr);
  }

  let safety = 0;
  while (curr.phase !== 'complete' && safety < 50) {
    const nextState = pickBestStateToEliminate(curr.graph);
    if (!nextState) break;
    curr = runStage3EliminateState(curr, nextState.id);
    history.push(curr);
    safety++;
  }

  return history;
}

// ============================================================================
// FSM Execution Simulator (Supports DFA, NFA, and λ-NFA with step trace)
// ============================================================================

function getExpandedEdges(graph: FSMGraph): Array<{ from: string; to: string; symbol: string }> {
  const edges: Array<{ from: string; to: string; symbol: string }> = [];
  for (const t of graph.transitions) {
    const raw = normalizeTransitionInput(t.label);
    const parts = raw.split(',').map((p) => normalizeTransitionInput(p)).filter(Boolean);
    for (const part of parts) {
      edges.push({ from: t.from, to: t.to, symbol: part });
    }
  }
  return edges;
}

export function simulateFSM(
  graph: FSMGraph,
  input: string
): { accepted: boolean; steps: SimulationStep[] } {
  const initial = graph.states.find((s) => s.isInitial);
  if (!initial) {
    return { accepted: false, steps: [] };
  }

  const edges = getExpandedEdges(graph);
  const finalIds = new Set(graph.states.filter((s) => s.isFinal).map((s) => s.id));

  const lambdaClosure = (ids: Set<string>): Set<string> => {
    const closure = new Set(ids);
    const stack = Array.from(ids);
    while (stack.length > 0) {
      const curr = stack.pop()!;
      for (const e of edges) {
        if (e.from === curr && e.symbol === LAMBDA && !closure.has(e.to)) {
          closure.add(e.to);
          stack.push(e.to);
        }
      }
    }
    return closure;
  };

  let active = lambdaClosure(new Set([initial.id]));
  const steps: SimulationStep[] = [
    {
      index: 0,
      symbolRead: null,
      consumedPrefix: '',
      activeStateIds: Array.from(active),
    },
  ];

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const moved = new Set<string>();
    for (const stateId of active) {
      for (const e of edges) {
        if (e.from === stateId && e.symbol === ch) {
          moved.add(e.to);
        }
      }
    }
    active = lambdaClosure(moved);
    steps.push({
      index: i + 1,
      symbolRead: ch,
      consumedPrefix: input.slice(0, i + 1),
      activeStateIds: Array.from(active),
    });
  }

  const accepted = Array.from(active).some((id) => finalIds.has(id));
  return { accepted, steps };
}

/**
 * Generates test strings over the FSM alphabet and verifies FSM === RE agreement.
 */
export function runEquivalenceSuite(
  graph: FSMGraph,
  canonicalRegex: string
): EquivalenceRow[] {
  const alphabet = extractAlphabet(graph);
  const testStrings: string[] = [''];

  if (alphabet.length > 0) {
    const maxLen = alphabet.length <= 2 ? 4 : alphabet.length === 3 ? 3 : 2;
    const queue: string[] = [''];
    while (queue.length > 0 && testStrings.length < 32) {
      const prefix = queue.shift()!;
      if (prefix.length >= maxLen) continue;
      for (const sym of alphabet) {
        const next = prefix + sym;
        testStrings.push(next);
        queue.push(next);
        if (testStrings.length >= 32) break;
      }
    }
  }

  return testStrings.map((str) => {
    const fsmAccepted = simulateFSM(graph, str).accepted;
    const reMatched = matchRegexExact(canonicalRegex, str);
    return {
      input: str,
      fsmAccepted,
      reMatched,
      agrees: fsmAccepted === reMatched,
    };
  });
}

// ============================================================================
// Standard JFLAP 7.1 (.jff) XML Serializer & Parser
// ============================================================================

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportToJflapXML(graph: FSMGraph): string {
  const idToNum = new Map<string, number>();
  graph.states.forEach((s, idx) => idToNum.set(s.id, idx));

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8" standalone="no"?><!--Created with AutomataLab (JFLAP-compatible).-->',
    '<structure>',
    '  <type>fa</type>',
    '  <automaton>',
    '    <!--The list of states.-->',
  ];

  for (const s of graph.states) {
    const numId = idToNum.get(s.id) ?? 0;
    lines.push(`    <state id="${numId}" name="${escapeXml(s.name)}">`);
    lines.push(`      <x>${s.x.toFixed(1)}</x>`);
    lines.push(`      <y>${s.y.toFixed(1)}</y>`);
    if (s.isInitial) lines.push('      <initial/>');
    if (s.isFinal) lines.push('      <final/>');
    lines.push('    </state>');
  }

  lines.push('    <!--The list of transitions.-->');
  for (const t of graph.transitions) {
    const fromNum = idToNum.get(t.from);
    const toNum = idToNum.get(t.to);
    if (fromNum === undefined || toNum === undefined) continue;

    const raw = normalizeTransitionInput(t.label);
    const parts = raw.split(',').map((p) => normalizeTransitionInput(p)).filter(Boolean);

    for (const sym of parts) {
      lines.push('    <transition>');
      lines.push(`      <from>${fromNum}</from>`);
      lines.push(`      <to>${toNum}</to>`);
      if (sym === LAMBDA) {
        lines.push('      <read/>');
      } else {
        lines.push(`      <read>${escapeXml(sym)}</read>`);
      }
      lines.push('    </transition>');
    }
  }

  lines.push('  </automaton>');
  lines.push('</structure>');
  return lines.join('\n');
}

export function importFromJflapXML(xmlText: string): FSMGraph {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Invalid XML file. Please select a valid JFLAP .jff file.');
  }

  const typeEl = doc.querySelector('type');
  if (typeEl && typeEl.textContent?.trim().toLowerCase() !== 'fa') {
    throw new Error(
      `Unsupported JFLAP structure type "${typeEl.textContent?.trim()}". Only Finite Automata (fa) files can be converted to Regular Expressions.`
    );
  }

  const stateEls = Array.from(doc.querySelectorAll('state'));
  if (stateEls.length === 0) {
    throw new Error('No <state> elements found in this JFLAP file.');
  }

  const idMap = new Map<string, string>();
  const states: StateNode[] = stateEls.map((el, idx) => {
    const rawId = el.getAttribute('id') ?? String(idx);
    const name = el.getAttribute('name') ?? `q${rawId}`;
    const x = parseFloat(el.querySelector('x')?.textContent ?? '') || 160 + (idx % 4) * 150;
    const y = parseFloat(el.querySelector('y')?.textContent ?? '') || 180 + Math.floor(idx / 4) * 130;
    const isInitial = el.querySelector('initial') !== null;
    const isFinal = el.querySelector('final') !== null;
    const internalId = `q_${rawId}_${idx}`;
    idMap.set(rawId, internalId);
    return { id: internalId, name, x, y, isInitial, isFinal };
  });

  const transitionEls = Array.from(doc.querySelectorAll('transition'));
  const transitions: Transition[] = [];
  transitionEls.forEach((el, idx) => {
    const rawFrom = el.querySelector('from')?.textContent?.trim() ?? '';
    const rawTo = el.querySelector('to')?.textContent?.trim() ?? '';
    const fromId = idMap.get(rawFrom);
    const toId = idMap.get(rawTo);
    if (!fromId || !toId) return;
    const readText = el.querySelector('read')?.textContent?.trim() ?? '';
    const label = readText === '' ? LAMBDA : readText;
    transitions.push({
      id: `t_jff_${idx}`,
      from: fromId,
      to: toId,
      label,
    });
  });

  // Normalize coordinates into pleasant viewport bounds
  const minX = Math.min(...states.map((s) => s.x));
  const minY = Math.min(...states.map((s) => s.y));
  const offsetX = minX < 80 ? 100 - minX : 0;
  const offsetY = minY < 80 ? 100 - minY : 0;

  return {
    states: states.map((s) => ({
      ...s,
      x: Math.round(s.x + offsetX),
      y: Math.round(s.y + offsetY),
    })),
    transitions,
  };
}
