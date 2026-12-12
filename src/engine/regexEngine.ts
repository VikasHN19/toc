import { NotationStyle } from '../types/automata';

export const EMPTY_SET = '∅';
export const LAMBDA = 'λ';

export type RegexAST =
  | { type: 'empty' }
  | { type: 'lambda' }
  | { type: 'symbol'; value: string }
  | { type: 'concat'; items: RegexAST[] }
  | { type: 'union'; items: RegexAST[] }
  | { type: 'star'; child: RegexAST };

export function astEmpty(): RegexAST {
  return { type: 'empty' };
}

export function astLambda(): RegexAST {
  return { type: 'lambda' };
}

export function astSymbol(value: string): RegexAST {
  return { type: 'symbol', value };
}

function serializeKey(node: RegexAST): string {
  switch (node.type) {
    case 'empty':
      return '∅';
    case 'lambda':
      return 'λ';
    case 'symbol':
      return `s(${node.value})`;
    case 'star':
      return `*(${serializeKey(node.child)})`;
    case 'concat':
      return `.(${node.items.map(serializeKey).join(',')})`;
    case 'union':
      return `+(${node.items.map(serializeKey).join(',')})`;
  }
}

function astAcceptsLambda(node: RegexAST): boolean {
  switch (node.type) {
    case 'empty':
    case 'symbol':
      return false;
    case 'lambda':
    case 'star':
      return true;
    case 'concat':
      return node.items.every(astAcceptsLambda);
    case 'union':
      return node.items.some(astAcceptsLambda);
  }
}

export function simplifyUnion(rawItems: RegexAST[]): RegexAST {
  const flat: RegexAST[] = [];
  const push = (n: RegexAST) => {
    const s = simplifyAST(n);
    if (s.type === 'empty') return;
    if (s.type === 'union') {
      s.items.forEach(push);
    } else {
      flat.push(s);
    }
  };
  rawItems.forEach(push);

  if (flat.length === 0) return astEmpty();

  // Deduplicate by structural key
  const seen = new Set<string>();
  const unique: RegexAST[] = [];
  for (const item of flat) {
    const k = serializeKey(item);
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(item);
    }
  }

  // If any non-lambda branch already accepts lambda (e.g., a* + λ = a*), drop redundant λ
  const hasNonLambdaNullable = unique.some(
    (item) => item.type !== 'lambda' && astAcceptsLambda(item)
  );
  const filtered = hasNonLambdaNullable
    ? unique.filter((item) => item.type !== 'lambda')
    : unique;

  if (filtered.length === 0) return astLambda();
  if (filtered.length === 1) return filtered[0];
  return { type: 'union', items: filtered };
}

export function simplifyConcat(rawItems: RegexAST[]): RegexAST {
  const flat: RegexAST[] = [];
  for (const raw of rawItems) {
    const s = simplifyAST(raw);
    if (s.type === 'empty') return astEmpty();
    if (s.type === 'lambda') continue;
    if (s.type === 'concat') {
      flat.push(...s.items);
    } else {
      flat.push(s);
    }
  }

  if (flat.length === 0) return astLambda();

  // Collapse adjacent identical stars: r* · r* = r*
  const compacted: RegexAST[] = [];
  for (const item of flat) {
    const prev = compacted[compacted.length - 1];
    if (
      prev &&
      prev.type === 'star' &&
      item.type === 'star' &&
      serializeKey(prev.child) === serializeKey(item.child)
    ) {
      continue;
    }
    compacted.push(item);
  }

  if (compacted.length === 1) return compacted[0];
  return { type: 'concat', items: compacted };
}

export function simplifyStar(rawChild: RegexAST): RegexAST {
  const child = simplifyAST(rawChild);
  if (child.type === 'empty' || child.type === 'lambda') {
    return astLambda();
  }
  if (child.type === 'star') {
    return child;
  }
  if (child.type === 'union') {
    // (λ + r)* = r*
    const withoutLambda = child.items.filter((it) => it.type !== 'lambda');
    if (withoutLambda.length === 0) return astLambda();
    if (withoutLambda.length === 1) {
      return simplifyStar(withoutLambda[0]);
    }
    return { type: 'star', child: { type: 'union', items: withoutLambda } };
  }
  return { type: 'star', child };
}

export function simplifyAST(node: RegexAST): RegexAST {
  switch (node.type) {
    case 'empty':
    case 'lambda':
    case 'symbol':
      return node;
    case 'union':
      return simplifyUnion(node.items);
    case 'concat':
      return simplifyConcat(node.items);
    case 'star':
      return simplifyStar(node.child);
  }
}

/**
 * Parses a JFLAP/textbook regular expression string into an AST.
 * Supports: '+', '|', '∪' for union; '*' for Kleene star; 'λ', 'ε', '!' for empty string; '∅' for empty set.
 */
export function parseRegex(rawInput: string): RegexAST {
  const trimmed = rawInput.trim();
  if (trimmed === '' || trimmed === LAMBDA || trimmed === 'ε' || trimmed === '!') {
    return astLambda();
  }
  if (trimmed === EMPTY_SET) {
    return astEmpty();
  }

  // Remove whitespace outside meaningful symbols
  const input = trimmed.replace(/\s+/g, '');
  let pos = 0;

  function peek(): string | null {
    return pos < input.length ? input[pos] : null;
  }

  function consume(): string {
    return input[pos++];
  }

  function parseUnion(): RegexAST {
    const branches: RegexAST[] = [parseConcat()];
    while (peek() === '+' || peek() === '|' || peek() === '∪') {
      consume();
      branches.push(parseConcat());
    }
    return simplifyUnion(branches);
  }

  function parseConcat(): RegexAST {
    const factors: RegexAST[] = [];
    while (true) {
      const ch = peek();
      if (ch === null || ch === ')' || ch === '+' || ch === '|' || ch === '∪') {
        break;
      }
      if (ch === '·' || ch === '.') {
        consume();
        continue;
      }
      factors.push(parseStar());
    }
    if (factors.length === 0) return astLambda();
    return simplifyConcat(factors);
  }

  function parseStar(): RegexAST {
    let base = parseAtom();
    while (peek() === '*') {
      consume();
      base = simplifyStar(base);
    }
    return base;
  }

  function parseAtom(): RegexAST {
    const ch = peek();
    if (ch === '(') {
      consume();
      const inner = parseUnion();
      if (peek() === ')') consume();
      return inner;
    }
    if (ch === null) return astLambda();
    consume();
    if (ch === LAMBDA || ch === 'ε' || ch === '!') return astLambda();
    if (ch === EMPTY_SET) return astEmpty();
    return astSymbol(ch);
  }

  return simplifyAST(parseUnion());
}

/**
 * Formats an AST into minimal-parentheses JFLAP ('+', 'λ') or Standard ('|', 'ε') notation.
 */
export function formatAST(
  node: RegexAST,
  notation: NotationStyle = 'jflap'
): string {
  const unionOp = notation === 'jflap' ? '+' : '|';
  const lambdaSym = notation === 'jflap' ? 'λ' : 'ε';

  function fmt(n: RegexAST, parentPrec: number): string {
    switch (n.type) {
      case 'empty':
        return EMPTY_SET;
      case 'lambda':
        return lambdaSym;
      case 'symbol':
        return n.value;
      case 'union': {
        const s = n.items.map((it) => fmt(it, 1)).join(unionOp);
        return parentPrec > 1 ? `(${s})` : s;
      }
      case 'concat': {
        const s = n.items.map((it) => fmt(it, 2)).join('');
        return parentPrec > 2 ? `(${s})` : s;
      }
      case 'star': {
        const inner = n.child;
        const needsParens =
          inner.type === 'union' ||
          inner.type === 'concat' ||
          (inner.type === 'symbol' && inner.value.length > 1);
        const childStr = fmt(inner, needsParens ? 0 : 3);
        return needsParens ? `(${childStr})*` : `${childStr}*`;
      }
    }
  }

  return fmt(simplifyAST(node), 0);
}

/**
 * Converts a canonical JFLAP expression string to the selected display notation.
 */
export function formatRegexString(
  canonicalExpr: string,
  notation: NotationStyle
): string {
  if (!canonicalExpr || canonicalExpr.trim() === '') {
    return notation === 'jflap' ? 'λ' : 'ε';
  }
  const ast = parseRegex(canonicalExpr);
  return formatAST(ast, notation);
}

/**
 * Computes R_new = R_ij + R_ik · (R_kk)* · R_kj using AST algebra.
 */
export function computeEliminationExpr(
  rIJ: string | null,
  rIK: string,
  rKK: string | null,
  rKJ: string
): {
  simplified: string;
  formulaJflap: string;
} {
  const astIJ = rIJ ? parseRegex(rIJ) : astEmpty();
  const astIK = parseRegex(rIK);
  const astKK = rKK ? parseRegex(rKK) : null;
  const astKJ = parseRegex(rKJ);

  const loopPart = astKK ? simplifyStar(astKK) : astLambda();
  const throughK = simplifyConcat([astIK, loopPart, astKJ]);
  const combined = simplifyUnion([astIJ, throughK]);

  // Build readable formula string showing the substitution before full simplification
  const ikFmt = formatAST(astIK, 'jflap');
  const kjFmt = formatAST(astKJ, 'jflap');
  const loopFmt = astKK ? formatAST(simplifyStar(astKK), 'jflap') : '';

  const wrapConcat = (expr: string, ast: RegexAST) =>
    ast.type === 'union' ? `(${expr})` : expr;

  const throughStrParts: string[] = [];
  if (astIK.type !== 'lambda') throughStrParts.push(wrapConcat(ikFmt, astIK));
  if (loopFmt && loopFmt !== LAMBDA) throughStrParts.push(loopFmt);
  if (astKJ.type !== 'lambda') throughStrParts.push(wrapConcat(kjFmt, astKJ));
  const throughFormula =
    throughStrParts.length === 0 ? LAMBDA : throughStrParts.join('');

  const formulaJflap = rIJ
    ? `${formatAST(astIJ, 'jflap')} + ${throughFormula}`
    : throughFormula;

  return {
    simplified: formatAST(combined, 'jflap'),
    formulaJflap,
  };
}

/**
 * Combines parallel transition labels into a simplified canonical JFLAP RE.
 */
export function combineParallelLabels(labels: string[]): string {
  const asts = labels.map((l) => parseRegex(l));
  return formatAST(simplifyUnion(asts), 'jflap');
}

// ============================================================================
// Thompson NFA Compiler & Exact Matcher for any Regular Expression AST
// ============================================================================

interface NFANode {
  id: number;
  epsilon: number[];
  transitions: Map<string, number[]>;
}

interface NFAFragment {
  start: number;
  accept: number;
}

export function matchRegexExact(canonicalRegex: string, input: string): boolean {
  const ast = parseRegex(canonicalRegex);
  if (ast.type === 'empty') return false;
  if (ast.type === 'lambda') return input.length === 0;

  const nodes: NFANode[] = [];
  const createNode = (): number => {
    const id = nodes.length;
    nodes.push({ id, epsilon: [], transitions: new Map() });
    return id;
  };

  const build = (node: RegexAST): NFAFragment => {
    switch (node.type) {
      case 'empty': {
        const s = createNode();
        const a = createNode();
        return { start: s, accept: a };
      }
      case 'lambda': {
        const s = createNode();
        const a = createNode();
        nodes[s].epsilon.push(a);
        return { start: s, accept: a };
      }
      case 'symbol': {
        const s = createNode();
        const a = createNode();
        const arr = nodes[s].transitions.get(node.value) ?? [];
        arr.push(a);
        nodes[s].transitions.set(node.value, arr);
        return { start: s, accept: a };
      }
      case 'concat': {
        if (node.items.length === 0) return build(astLambda());
        const frags = node.items.map(build);
        for (let i = 0; i < frags.length - 1; i++) {
          nodes[frags[i].accept].epsilon.push(frags[i + 1].start);
        }
        return { start: frags[0].start, accept: frags[frags.length - 1].accept };
      }
      case 'union': {
        const s = createNode();
        const a = createNode();
        for (const item of node.items) {
          const f = build(item);
          nodes[s].epsilon.push(f.start);
          nodes[f.accept].epsilon.push(a);
        }
        return { start: s, accept: a };
      }
      case 'star': {
        const s = createNode();
        const a = createNode();
        const f = build(node.child);
        nodes[s].epsilon.push(f.start, a);
        nodes[f.accept].epsilon.push(f.start, a);
        return { start: s, accept: a };
      }
    }
  };

  const nfa = build(ast);

  const epsilonClosure = (stateSet: Set<number>): Set<number> => {
    const closure = new Set<number>(stateSet);
    const stack = Array.from(stateSet);
    while (stack.length > 0) {
      const curr = stack.pop()!;
      for (const nxt of nodes[curr].epsilon) {
        if (!closure.has(nxt)) {
          closure.add(nxt);
          stack.push(nxt);
        }
      }
    }
    return closure;
  };

  let current = epsilonClosure(new Set([nfa.start]));
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const nextRaw = new Set<number>();
    for (const stateId of current) {
      const targets = nodes[stateId].transitions.get(ch);
      if (targets) {
        for (const t of targets) nextRaw.add(t);
      }
    }
    current = epsilonClosure(nextRaw);
    if (current.size === 0) return false;
  }

  return current.has(nfa.accept);
}
