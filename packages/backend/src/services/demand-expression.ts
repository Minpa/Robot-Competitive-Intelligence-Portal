/**
 * 요구 수준 환산식 계산기 — 작은 재귀 하강 파서 (순수).
 *
 * 허용: 숫자, 식별자, 연산자 + - * /, 괄호, 단항 -, 함수 min / max / sqrt.
 * 식별자는 호출자가 준 범위(scope)에 있는 값만 쓸 수 있다. 동적 코드 실행 기능은 쓰지 않는다.
 */

type Token = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: '+' | '-' | '*' | '/' | '(' | ')' | ',' };

const FUNCTIONS: Record<string, (...a: number[]) => number> = {
  min: (...a) => Math.min(...a),
  max: (...a) => Math.max(...a),
  sqrt: (a) => Math.sqrt(a ?? NaN),
};

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      if (!m) throw new Error(`bad number at ${i}`);
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      out.push({ t: 'id', v: m[0] });
      i += m[0].length;
      continue;
    }
    if ('+-*/(),'.includes(ch)) {
      out.push({ t: 'op', v: ch as '+' });
      i += 1;
      continue;
    }
    throw new Error(`unexpected character ${ch}`);
  }
  return out;
}

type Node =
  | { k: 'num'; v: number }
  | { k: 'id'; v: string }
  | { k: 'neg'; a: Node }
  | { k: 'bin'; op: '+' | '-' | '*' | '/'; a: Node; b: Node }
  | { k: 'call'; fn: string; args: Node[] };

function parse(src: string): Node {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (v: string) => {
    const t = peek();
    return !!t && t.t === 'op' && t.v === v;
  };
  const expectOp = (v: string) => {
    if (!isOp(v)) throw new Error(`expected ${v}`);
    pos += 1;
  };
  function parseExpr(): Node {
    let left = parseTerm();
    while (isOp('+') || isOp('-')) {
      const op = (tokens[pos++] as { v: '+' | '-' }).v;
      left = { k: 'bin', op, a: left, b: parseTerm() };
    }
    return left;
  }
  function parseTerm(): Node {
    let left = parseUnary();
    while (isOp('*') || isOp('/')) {
      const op = (tokens[pos++] as { v: '*' | '/' }).v;
      left = { k: 'bin', op, a: left, b: parseUnary() };
    }
    return left;
  }
  function parseUnary(): Node {
    if (isOp('-')) {
      pos += 1;
      return { k: 'neg', a: parseUnary() };
    }
    return parsePrimary();
  }
  function parsePrimary(): Node {
    const t = peek();
    if (!t) throw new Error('unexpected end');
    if (t.t === 'num') {
      pos += 1;
      return { k: 'num', v: t.v };
    }
    if (t.t === 'id') {
      pos += 1;
      if (isOp('(')) {
        if (!Object.prototype.hasOwnProperty.call(FUNCTIONS, t.v)) throw new Error(`unknown function ${t.v}`);
        pos += 1;
        const args: Node[] = [];
        if (!isOp(')')) {
          args.push(parseExpr());
          while (isOp(',')) {
            pos += 1;
            args.push(parseExpr());
          }
        }
        expectOp(')');
        return { k: 'call', fn: t.v, args };
      }
      return { k: 'id', v: t.v };
    }
    if (isOp('(')) {
      pos += 1;
      const inner = parseExpr();
      expectOp(')');
      return inner;
    }
    throw new Error('unexpected token');
  }
  const root = parseExpr();
  if (pos !== tokens.length) throw new Error('trailing tokens');
  return root;
}

function collect(n: Node, out: Set<string>): void {
  if (n.k === 'id') out.add(n.v);
  else if (n.k === 'neg') collect(n.a, out);
  else if (n.k === 'bin') {
    collect(n.a, out);
    collect(n.b, out);
  } else if (n.k === 'call') n.args.forEach((a) => collect(a, out));
}

/** 식 안에서 쓰인 식별자 (함수 이름 제외) */
export function extractIdentifiers(expr: string): string[] {
  const out = new Set<string>();
  collect(parse(expr), out);
  return [...out];
}

function run(n: Node, scope: Readonly<Record<string, number>>): number {
  switch (n.k) {
    case 'num':
      return n.v;
    case 'id': {
      if (!Object.prototype.hasOwnProperty.call(scope, n.v)) throw new Error(`unknown identifier ${n.v}`);
      return scope[n.v]!;
    }
    case 'neg':
      return -run(n.a, scope);
    case 'bin': {
      const a = run(n.a, scope);
      const b = run(n.b, scope);
      if (n.op === '+') return a + b;
      if (n.op === '-') return a - b;
      if (n.op === '*') return a * b;
      if (b === 0) throw new Error('division by zero');
      return a / b;
    }
    case 'call': {
      const f = FUNCTIONS[n.fn]!;
      return f(...n.args.map((a) => run(a, scope)));
    }
  }
}

/** 식을 계산한다. 알 수 없는 식별자, 0 나눗셈, 유한하지 않은 결과는 오류 */
export function evaluateExpression(expr: string, scope: Readonly<Record<string, number>>): number {
  const v = run(parse(expr), scope);
  if (!Number.isFinite(v)) throw new Error('non-finite result');
  return v;
}
