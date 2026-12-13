export interface AmountEvalResult {
  value: number | null;
  isExpression: boolean;
  error: boolean;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Evaluates a user-entered amount or simple arithmetic expression (+, -, *, /, parentheses)
 * safely using recursive descent without eval().
 */
export function evaluateAmountExpression(raw: string): AmountEvalResult {
  const clean = raw
    .replace(/\s+/g, '')
    .replace(/\$/g, '')
    .replace(/[×xX]/g, '*')
    .replace(/÷/g, '/');

  if (!clean) {
    return { value: null, isExpression: false, error: false };
  }

  if (/[^0-9.+\-*/()]/.test(clean)) {
    return { value: null, isExpression: true, error: true };
  }

  const isExpression = /[+\-*/()]/.test(clean.replace(/^-/, ''));

  let pos = 0;

  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;

    while (pos < clean.length && (clean[pos] === '+' || clean[pos] === '-')) {
      const op = clean[pos++];
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parseFactor();
    if (left === null) return null;

    while (pos < clean.length && (clean[pos] === '*' || clean[pos] === '/')) {
      const op = clean[pos++];
      const right = parseFactor();
      if (right === null) return null;
      if (op === '/') {
        if (Math.abs(right) < 1e-12) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number | null {
    if (pos >= clean.length) return null;

    if (clean[pos] === '+' || clean[pos] === '-') {
      const sign = clean[pos++] === '-' ? -1 : 1;
      const inner = parseFactor();
      return inner === null ? null : sign * inner;
    }

    if (clean[pos] === '(') {
      pos++;
      const inner = parseExpression();
      if (inner === null || clean[pos] !== ')') return null;
      pos++;
      return inner;
    }

    const start = pos;
    let dots = 0;
    while (pos < clean.length && ((clean[pos] >= '0' && clean[pos] <= '9') || clean[pos] === '.')) {
      if (clean[pos] === '.') dots++;
      if (dots > 1) return null;
      pos++;
    }
    if (pos === start || clean.slice(start, pos) === '.') {
      return null;
    }
    const num = Number(clean.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  }

  const result = parseExpression();
  if (result === null || pos !== clean.length || !Number.isFinite(result)) {
    return { value: null, isExpression, error: true };
  }

  return {
    value: round2(result),
    isExpression,
    error: false,
  };
}

/**
 * Appends a quick mobile math shortcut (`+` or `/2`) to an existing amount expression.
 */
export function appendMathOperator(raw: string, op: '+' | '/2'): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/[+\-*/(]$/.test(trimmed)) return trimmed;

  if (op === '+') {
    return `${trimmed}+`;
  }

  // Wrap additive/subtractive expressions in parentheses before dividing by 2
  const withoutLeadingSign = trimmed.replace(/^[+-]/, '');
  if (/[+-]/.test(withoutLeadingSign) && !trimmed.startsWith('(')) {
    return `(${trimmed})/2`;
  }
  return `${trimmed}/2`;
}
