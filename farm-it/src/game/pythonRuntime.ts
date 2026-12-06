import {
  canHarvest,
  changeDroneHat,
  clearFarm,
  despawnDroneById,
  despawnExtraDrones,
  getCurrentTile,
  getDroneById,
  getPumpkinArea,
  harvestTile,
  moveDrone,
  plantEntity,
  pumpkinFreshSeconds,
  spawnFarmDrone,
  swapTile,
  tillTile,
  triggerDroneFlip,
  useItem,
} from './farmEngine.ts';
import type { Direction, EntityType, FarmState, HatType, ItemType } from './types.ts';

// ======================== TOKENIZER ========================

type TokenType =
  | 'INDENT'
  | 'DEDENT'
  | 'NEWLINE'
  | 'EOF'
  | 'NUMBER'
  | 'STRING'
  | 'IDENT'
  | 'OP'
  | 'PUNCT';

interface Token {
  type: TokenType;
  value: string;
  line: number;
}

export class PythonError extends Error {
  line: number;
  constructor(line: number, message: string) {
    super(`Linia ${line}: ${message}`);
    this.line = line;
  }
}

const MULTI_OPS = ['==', '!=', '<=', '>=', '//', '**', '+=', '-=', '*='];
const SINGLE_OPS = new Set(['+', '-', '*', '/', '%', '<', '>', '=']);
const PUNCT = new Set(['(', ')', '[', ']', ':', ',', '.']);

export function tokenizePython(source: string): Token[] {
  const tokens: Token[] = [];
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const indentStack = [0];
  let parenDepth = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const lineNum = lineIdx + 1;
    const raw = lines[lineIdx];

    // Check blank or comment-only line
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }

    // Measure leading spaces (tabs count as 4 spaces)
    let indent = 0;
    let i = 0;
    while (i < raw.length && (raw[i] === ' ' || raw[i] === '\t')) {
      indent += raw[i] === '\t' ? 4 : 1;
      i++;
    }

    if (parenDepth === 0) {
      const currentIndent = indentStack[indentStack.length - 1];
      if (indent > currentIndent) {
        indentStack.push(indent);
        tokens.push({ type: 'INDENT', value: '', line: lineNum });
      } else if (indent < currentIndent) {
        while (indentStack.length > 1 && indent < indentStack[indentStack.length - 1]) {
          indentStack.pop();
          tokens.push({ type: 'DEDENT', value: '', line: lineNum });
        }
        if (indent !== indentStack[indentStack.length - 1]) {
          throw new PythonError(lineNum, 'Nieprawidłowe wcięcie (IndentationError).');
        }
      }
    }

    while (i < raw.length) {
      const ch = raw[i];

      if (ch === ' ' || ch === '\t') {
        i++;
        continue;
      }

      if (ch === '#') {
        break; // comment to end of line
      }

      // String literal
      if (ch === '"' || ch === "'") {
        const quote = ch;
        i++;
        let str = '';
        while (i < raw.length && raw[i] !== quote) {
          if (raw[i] === '\\' && i + 1 < raw.length) {
            i++;
            const esc = raw[i];
            if (esc === 'n') str += '\n';
            else if (esc === 't') str += '\t';
            else str += esc;
          } else {
            str += raw[i];
          }
          i++;
        }
        if (i >= raw.length) {
          throw new PythonError(lineNum, 'Niezamknięty napis (string).');
        }
        i++;
        tokens.push({ type: 'STRING', value: str, line: lineNum });
        continue;
      }

      // Number
      if (ch >= '0' && ch <= '9') {
        let num = '';
        let hasDot = false;
        while (i < raw.length && ((raw[i] >= '0' && raw[i] <= '9') || (raw[i] === '.' && !hasDot))) {
          if (raw[i] === '.') hasDot = true;
          num += raw[i];
          i++;
        }
        tokens.push({ type: 'NUMBER', value: num, line: lineNum });
        continue;
      }

      // Identifier or keyword
      if (/[a-zA-Z_]/.test(ch)) {
        let ident = '';
        while (i < raw.length && /[a-zA-Z0-9_]/.test(raw[i])) {
          ident += raw[i];
          i++;
        }
        tokens.push({ type: 'IDENT', value: ident, line: lineNum });
        continue;
      }

      // Multi-char ops
      const two = raw.slice(i, i + 2);
      if (MULTI_OPS.includes(two)) {
        tokens.push({ type: 'OP', value: two, line: lineNum });
        i += 2;
        continue;
      }

      if (SINGLE_OPS.has(ch)) {
        tokens.push({ type: 'OP', value: ch, line: lineNum });
        i++;
        continue;
      }

      if (PUNCT.has(ch)) {
        if (ch === '(' || ch === '[') parenDepth++;
        if (ch === ')' || ch === ']') parenDepth = Math.max(0, parenDepth - 1);
        tokens.push({ type: 'PUNCT', value: ch, line: lineNum });
        i++;
        continue;
      }

      throw new PythonError(lineNum, `Nieoczekiwany znak '${ch}'.`);
    }

    if (parenDepth === 0) {
      tokens.push({ type: 'NEWLINE', value: '', line: lineNum });
    }
  }

  while (indentStack.length > 1) {
    indentStack.pop();
    tokens.push({ type: 'DEDENT', value: '', line: lines.length });
  }
  tokens.push({ type: 'EOF', value: '', line: lines.length });
  return tokens;
}

// ======================== AST ========================

type Expr =
  | { kind: 'num'; value: number; line: number }
  | { kind: 'str'; value: string; line: number }
  | { kind: 'bool'; value: boolean; line: number }
  | { kind: 'none'; line: number }
  | { kind: 'var'; name: string; line: number }
  | { kind: 'list'; items: Expr[]; line: number }
  | { kind: 'unary'; op: string; arg: Expr; line: number }
  | { kind: 'binary'; op: string; left: Expr; right: Expr; line: number }
  | { kind: 'attr'; obj: Expr; attr: string; line: number }
  | { kind: 'index'; obj: Expr; index: Expr; line: number }
  | { kind: 'call'; callee: Expr; args: Expr[]; line: number };

type Stmt =
  | { kind: 'expr'; expr: Expr; line: number }
  | { kind: 'assign'; target: string; op: string; value: Expr; line: number }
  | { kind: 'indexAssign'; obj: Expr; index: Expr; value: Expr; line: number }
  | { kind: 'if'; branches: { cond: Expr | null; body: Stmt[]; line: number }[]; line: number }
  | { kind: 'while'; cond: Expr; body: Stmt[]; line: number }
  | { kind: 'for'; varName: string; iter: Expr; body: Stmt[]; line: number }
  | { kind: 'def'; name: string; params: string[]; body: Stmt[]; line: number }
  | { kind: 'return'; value: Expr | null; line: number }
  | { kind: 'break'; line: number }
  | { kind: 'continue'; line: number }
  | { kind: 'pass'; line: number };

class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  private match(type: TokenType, value?: string): boolean {
    const t = this.peek();
    if (t.type !== type) return false;
    if (value !== undefined && t.value !== value) return false;
    this.pos++;
    return true;
  }

  private expect(type: TokenType, value?: string): Token {
    const t = this.peek();
    if (t.type !== type || (value !== undefined && t.value !== value)) {
      throw new PythonError(
        t.line,
        `Oczekiwano '${value ?? type}', znaleziono '${t.value || t.type}'.`,
      );
    }
    return this.consume();
  }

  parseProgram(): Stmt[] {
    const body: Stmt[] = [];
    while (this.peek().type !== 'EOF') {
      if (this.match('NEWLINE')) continue;
      body.push(this.parseStmt());
    }
    return body;
  }

  private parseBlock(): Stmt[] {
    this.expect('PUNCT', ':');
    this.expect('NEWLINE');
    this.expect('INDENT');
    const stmts: Stmt[] = [];
    while (this.peek().type !== 'DEDENT' && this.peek().type !== 'EOF') {
      if (this.match('NEWLINE')) continue;
      stmts.push(this.parseStmt());
    }
    this.expect('DEDENT');
    return stmts;
  }

  private parseStmt(): Stmt {
    const t = this.peek();

    if (t.type === 'IDENT') {
      if (t.value === 'if') return this.parseIf();
      if (t.value === 'while') return this.parseWhile();
      if (t.value === 'for') return this.parseFor();
      if (t.value === 'def') return this.parseDef();
      if (t.value === 'return') {
        this.consume();
        let value: Expr | null = null;
        if (this.peek().type !== 'NEWLINE' && this.peek().type !== 'EOF') {
          value = this.parseExpr();
        }
        this.match('NEWLINE');
        return { kind: 'return', value, line: t.line };
      }
      if (t.value === 'break') {
        this.consume();
        this.match('NEWLINE');
        return { kind: 'break', line: t.line };
      }
      if (t.value === 'continue') {
        this.consume();
        this.match('NEWLINE');
        return { kind: 'continue', line: t.line };
      }
      if (t.value === 'pass') {
        this.consume();
        this.match('NEWLINE');
        return { kind: 'pass', line: t.line };
      }
    }

    const expr = this.parseExpr();
    const next = this.peek();
    if (next.type === 'OP' && (next.value === '=' || next.value === '+=' || next.value === '-=' || next.value === '*=')) {
      const op = this.consume().value;
      const val = this.parseExpr();
      this.match('NEWLINE');
      if (expr.kind === 'var') {
        return { kind: 'assign', target: expr.name, op, value: val, line: t.line };
      }
      if (expr.kind === 'index' && op === '=') {
        return { kind: 'indexAssign', obj: expr.obj, index: expr.index, value: val, line: t.line };
      }
      throw new PythonError(t.line, 'Nieprawidłowy cel przypisania.');
    }

    this.match('NEWLINE');
    return { kind: 'expr', expr, line: t.line };
  }

  private parseIf(): Stmt {
    const start = this.expect('IDENT', 'if');
    const branches: { cond: Expr | null; body: Stmt[]; line: number }[] = [];
    const cond = this.parseExpr();
    const body = this.parseBlock();
    branches.push({ cond, body, line: start.line });

    while (this.peek().type === 'IDENT' && this.peek().value === 'elif') {
      const elifTok = this.consume();
      const elifCond = this.parseExpr();
      const elifBody = this.parseBlock();
      branches.push({ cond: elifCond, body: elifBody, line: elifTok.line });
    }

    if (this.peek().type === 'IDENT' && this.peek().value === 'else') {
      const elseTok = this.consume();
      const elseBody = this.parseBlock();
      branches.push({ cond: null, body: elseBody, line: elseTok.line });
    }

    return { kind: 'if', branches, line: start.line };
  }

  private parseWhile(): Stmt {
    const start = this.expect('IDENT', 'while');
    const cond = this.parseExpr();
    const body = this.parseBlock();
    return { kind: 'while', cond, body, line: start.line };
  }

  private parseFor(): Stmt {
    const start = this.expect('IDENT', 'for');
    const varTok = this.expect('IDENT');
    this.expect('IDENT', 'in');
    const iter = this.parseExpr();
    const body = this.parseBlock();
    return { kind: 'for', varName: varTok.value, iter, body, line: start.line };
  }

  private parseDef(): Stmt {
    const start = this.expect('IDENT', 'def');
    const nameTok = this.expect('IDENT');
    this.expect('PUNCT', '(');
    const params: string[] = [];
    if (!this.match('PUNCT', ')')) {
      do {
        params.push(this.expect('IDENT').value);
      } while (this.match('PUNCT', ','));
      this.expect('PUNCT', ')');
    }
    const body = this.parseBlock();
    return { kind: 'def', name: nameTok.value, params, body, line: start.line };
  }

  private parseExpr(): Expr {
    return this.parseOr();
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.peek().type === 'IDENT' && this.peek().value === 'or') {
      const t = this.consume();
      left = { kind: 'binary', op: 'or', left, right: this.parseAnd(), line: t.line };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseNot();
    while (this.peek().type === 'IDENT' && this.peek().value === 'and') {
      const t = this.consume();
      left = { kind: 'binary', op: 'and', left, right: this.parseNot(), line: t.line };
    }
    return left;
  }

  private parseNot(): Expr {
    if (this.peek().type === 'IDENT' && this.peek().value === 'not') {
      const t = this.consume();
      return { kind: 'unary', op: 'not', arg: this.parseNot(), line: t.line };
    }
    return this.parseCompare();
  }

  private parseCompare(): Expr {
    let left = this.parseAdd();
    while (true) {
      const t = this.peek();
      if (t.type === 'OP' && ['==', '!=', '<', '<=', '>', '>='].includes(t.value)) {
        this.consume();
        left = { kind: 'binary', op: t.value, left, right: this.parseAdd(), line: t.line };
      } else if (t.type === 'IDENT' && t.value === 'in') {
        this.consume();
        left = { kind: 'binary', op: 'in', left, right: this.parseAdd(), line: t.line };
      } else if (
        t.type === 'IDENT' &&
        t.value === 'not' &&
        this.peek(1).type === 'IDENT' &&
        this.peek(1).value === 'in'
      ) {
        this.consume();
        this.consume();
        left = { kind: 'binary', op: 'not in', left, right: this.parseAdd(), line: t.line };
      } else {
        break;
      }
    }
    return left;
  }

  private parseAdd(): Expr {
    let left = this.parseMul();
    while (this.peek().type === 'OP' && (this.peek().value === '+' || this.peek().value === '-')) {
      const t = this.consume();
      left = { kind: 'binary', op: t.value, left, right: this.parseMul(), line: t.line };
    }
    return left;
  }

  private parseMul(): Expr {
    let left = this.parseUnary();
    while (
      this.peek().type === 'OP' &&
      ['*', '/', '//', '%', '**'].includes(this.peek().value)
    ) {
      const t = this.consume();
      left = { kind: 'binary', op: t.value, left, right: this.parseUnary(), line: t.line };
    }
    return left;
  }

  private parseUnary(): Expr {
    if (this.peek().type === 'OP' && (this.peek().value === '-' || this.peek().value === '+')) {
      const t = this.consume();
      return { kind: 'unary', op: t.value, arg: this.parseUnary(), line: t.line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match('PUNCT', '(')) {
        const args: Expr[] = [];
        if (!this.match('PUNCT', ')')) {
          do {
            args.push(this.parseExpr());
          } while (this.match('PUNCT', ','));
          this.expect('PUNCT', ')');
        }
        expr = { kind: 'call', callee: expr, args, line: expr.line };
      } else if (this.match('PUNCT', '.')) {
        const attr = this.expect('IDENT');
        expr = { kind: 'attr', obj: expr, attr: attr.value, line: attr.line };
      } else if (this.match('PUNCT', '[')) {
        const idx = this.parseExpr();
        this.expect('PUNCT', ']');
        expr = { kind: 'index', obj: expr, index: idx, line: expr.line };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): Expr {
    const t = this.peek();

    if (t.type === 'NUMBER') {
      this.consume();
      return { kind: 'num', value: Number(t.value), line: t.line };
    }
    if (t.type === 'STRING') {
      this.consume();
      return { kind: 'str', value: t.value, line: t.line };
    }
    if (t.type === 'IDENT') {
      this.consume();
      if (t.value === 'True') return { kind: 'bool', value: true, line: t.line };
      if (t.value === 'False') return { kind: 'bool', value: false, line: t.line };
      if (t.value === 'None') return { kind: 'none', line: t.line };
      return { kind: 'var', name: t.value, line: t.line };
    }
    if (this.match('PUNCT', '(')) {
      const expr = this.parseExpr();
      this.expect('PUNCT', ')');
      return expr;
    }
    if (this.match('PUNCT', '[')) {
      const items: Expr[] = [];
      if (!this.match('PUNCT', ']')) {
        do {
          if (this.peek().type === 'PUNCT' && this.peek().value === ']') break;
          items.push(this.parseExpr());
        } while (this.match('PUNCT', ','));
        this.expect('PUNCT', ']');
      }
      return { kind: 'list', items, line: t.line };
    }

    throw new PythonError(t.line, `Nieoczekiwany token '${t.value || t.type}'.`);
  }
}

export function parsePython(source: string): Stmt[] {
  const tokens = tokenizePython(source);
  const parser = new Parser(tokens);
  return parser.parseProgram();
}

// ======================== STEP-ABLE INTERPRETER ========================

type PyUserFn = {
  __kind: 'userFn';
  name: string;
  params: string[];
  body: Stmt[];
  closure: Env;
};

type PyNativeFn = {
  __kind: 'nativeFn';
  name: string;
  isAction: boolean;
  call: (args: PyValue[], line: number) => PyValue;
};

type PyDroneHandle = {
  __kind: 'droneHandle';
  droneId: number;
};

type PyValue =
  | number
  | string
  | boolean
  | null
  | PyValue[]
  | Record<string, unknown>
  | PyUserFn
  | PyNativeFn
  | PyDroneHandle;

interface DroneTask {
  droneId: number;
  gen: ExecGen;
  finished: boolean;
  result: PyValue;
}

class Env {
  parent: Env | null;
  vars = new Map<string, PyValue>();

  constructor(parent: Env | null = null) {
    this.parent = parent;
  }

  get(name: string): PyValue | undefined {
    if (this.vars.has(name)) return this.vars.get(name);
    return this.parent?.get(name);
  }

  has(name: string): boolean {
    if (this.vars.has(name)) return true;
    return this.parent ? this.parent.has(name) : false;
  }

  set(name: string, val: PyValue): void {
    this.vars.set(name, val);
  }
}

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal {
  value: PyValue;
  constructor(value: PyValue) {
    this.value = value;
  }
}

export interface StepResult {
  status: 'running' | 'done' | 'error';
  activeLine: number | null;
  didAction: boolean;
  error?: string;
  logs: string[];
}

type ExecGen = Generator<{ line: number; action: boolean }, PyValue, void>;

const DIRECTIONS = new Set<Direction>(['North', 'South', 'East', 'West']);
const ENTITIES = new Set<EntityType>([
  'Grass',
  'Bush',
  'Tree',
  'Carrot',
  'Pumpkin',
  'Sunflower',
  'Cactus',
]);
const ITEMS = new Set<ItemType>(['Hay', 'Wood', 'Carrot', 'Pumpkin', 'Power', 'Cactus', 'Water']);
const HATS = new Set<HatType>(['None', 'Straw_Hat', 'Wizard_Hat', 'Traffic_Cone', 'Crown']);

function isTruthy(val: PyValue): boolean {
  if (val === null || val === false || val === 0 || val === '') return false;
  if (Array.isArray(val)) return val.length > 0;
  return true;
}

function formatPyValue(val: PyValue): string {
  if (val === null) return 'None';
  if (typeof val === 'boolean') return val ? 'True' : 'False';
  if (Array.isArray(val)) return `[${val.map(formatPyValue).join(', ')}]`;
  if (typeof val === 'object') return '[Obiekt]';
  return String(val);
}

export class PythonRunner {
  private tasks = new Map<number, DroneTask>();
  private currentDroneId = 0;
  private logs: string[] = [];
  private farm: FarmState;
  public activeLine: number | null = null;
  public status: 'idle' | 'running' | 'done' | 'error' = 'idle';
  public lastError: string | null = null;

  constructor(farm: FarmState) {
    this.farm = farm;
  }

  compileAndStart(source: string, droneId = 0, keepIds?: readonly number[]): { ok: boolean; error?: string } {
    this.logs = [];
    this.lastError = null;
    this.activeLine = null;
    this.tasks.clear();
    this.currentDroneId = droneId;
    if (keepIds) despawnExtraDrones(this.farm, keepIds);
    else despawnExtraDrones(this.farm);

    try {
      const ast = parsePython(source);
      const rootEnv = this.createGlobalEnv();
      this.tasks.set(droneId, {
        droneId,
        gen: this.execBlock(ast, rootEnv, 0),
        finished: false,
        result: null,
      });
      this.status = 'running';
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.status = 'error';
      this.lastError = msg;
      this.tasks.clear();
      return { ok: false, error: msg };
    }
  }

  stop(keepIds?: readonly number[]): void {
    this.tasks.clear();
    this.currentDroneId = 0;
    if (keepIds) despawnExtraDrones(this.farm, keepIds);
    else despawnExtraDrones(this.farm);
    this.status = 'idle';
    this.activeLine = null;
  }

  /**
   * Advances Python execution across ALL active drone coroutines in parallel:
   * each living drone executes until it performs 1 physical action (or hits op budget).
   */
  stepUntilAction(maxOps = 220): StepResult {
    if (this.tasks.size === 0 || this.status !== 'running') {
      return {
        status: this.status === 'error' ? 'error' : 'done',
        activeLine: this.activeLine,
        didAction: false,
        error: this.lastError ?? undefined,
        logs: this.drainLogs(),
      };
    }

    try {
      const snapshot = Array.from(this.tasks.values()).filter((t) => !t.finished);
      if (snapshot.length === 0) {
        this.status = 'done';
        this.activeLine = null;
        despawnExtraDrones(this.farm);
        return {
          status: 'done',
          activeLine: null,
          didAction: false,
          logs: this.drainLogs(),
        };
      }

      let anyAction = false;
      const mainTask = this.tasks.get(0);
      const trackChildLines = !mainTask || mainTask.finished;

      for (const task of snapshot) {
        if (task.finished) continue;
        this.currentDroneId = task.droneId;

        for (let op = 0; op < maxOps; op++) {
          const res = task.gen.next();
          if (res.done) {
            task.finished = true;
            task.result = res.value ?? null;
            if (task.droneId !== 0) {
              despawnDroneById(this.farm, task.droneId);
            }
            break;
          }
          if (task.droneId === 0 || trackChildLines) {
            this.activeLine = res.value.line;
          }
          if (res.value.action) {
            anyAction = true;
            break;
          }
        }
      }

      this.currentDroneId = 0;

      // Check whether any drone coroutine (including newly spawned ones) is still active
      let hasAlive = false;
      for (const task of this.tasks.values()) {
        if (!task.finished) {
          hasAlive = true;
          break;
        }
      }

      if (!hasAlive) {
        this.status = 'done';
        this.activeLine = null;
        this.tasks.clear();
        despawnExtraDrones(this.farm);
        return {
          status: 'done',
          activeLine: null,
          didAction: anyAction,
          logs: this.drainLogs(),
        };
      }

      return {
        status: 'running',
        activeLine: this.activeLine,
        didAction: anyAction,
        logs: this.drainLogs(),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.status = 'error';
      this.lastError = msg;
      this.tasks.clear();
      this.currentDroneId = 0;
      despawnExtraDrones(this.farm);
      return {
        status: 'error',
        activeLine: this.activeLine,
        didAction: false,
        error: msg,
        logs: this.drainLogs(),
      };
    }
  }

  private drainLogs(): string[] {
    if (this.logs.length === 0) return [];
    return this.logs.splice(0, this.logs.length);
  }

  private createGlobalEnv(): Env {
    const env = new Env(null);

    // Direction constants
    env.set('North', 'North');
    env.set('South', 'South');
    env.set('East', 'East');
    env.set('West', 'West');

    // Enums matching The Farmer Was Replaced
    env.set('Entities', {
      Grass: 'Grass',
      Bush: 'Bush',
      Tree: 'Tree',
      Carrot: 'Carrot',
      Pumpkin: 'Pumpkin',
      Wilted_Pumpkin: 'Wilted_Pumpkin',
      Sunflower: 'Sunflower',
      Cactus: 'Cactus',
    });
    env.set('Grounds', {
      Grassland: 'Grassland',
      Turf: 'Grassland',
      Soil: 'Soil',
    });
    env.set('Items', {
      Hay: 'Hay',
      Wood: 'Wood',
      Carrot: 'Carrot',
      Pumpkin: 'Pumpkin',
      Power: 'Power',
      Cactus: 'Cactus',
      Water: 'Water',
    });
    env.set('Hats', {
      None: 'None',
      Straw_Hat: 'Straw_Hat',
      Wizard_Hat: 'Wizard_Hat',
      Traffic_Cone: 'Traffic_Cone',
      Crown: 'Crown',
    });

    const fn = (
      name: string,
      isAction: boolean,
      call: (args: PyValue[], line: number) => PyValue,
    ) => {
      env.set(name, { __kind: 'nativeFn', name, isAction, call });
    };

    // Drone physical actions (bound to current coroutine's droneId)
    fn('move', true, (args, line) => {
      const dir = args[0] as Direction;
      if (!DIRECTIONS.has(dir)) {
        throw new PythonError(line, `Nieznany kierunek '${dir}'. Użyj North, South, East lub West.`);
      }
      return moveDrone(this.farm, dir, this.currentDroneId);
    });

    fn('harvest', true, () => harvestTile(this.farm, this.currentDroneId));
    fn('till', true, () => tillTile(this.farm, this.currentDroneId));

    fn('plant', true, (args, line) => {
      const ent = args[0] as EntityType;
      if (!ENTITIES.has(ent)) {
        throw new PythonError(line, `Nieznana uprawa '${ent}'. Użyj Entities.Bush, Entities.Carrot itd.`);
      }
      return plantEntity(this.farm, ent, this.currentDroneId);
    });

    fn('use_item', true, (args, line) => {
      const item = args[0] as ItemType;
      if (!ITEMS.has(item)) {
        throw new PythonError(line, `Nieznany przedmiot '${item}'. Użyj np. Items.Water.`);
      }
      return useItem(this.farm, item, this.currentDroneId);
    });

    fn('swap', true, (args, line) => {
      const dir = args[0] as Direction;
      if (!DIRECTIONS.has(dir)) {
        throw new PythonError(line, `swap() wymaga kierunku (North, South, East, West).`);
      }
      return swapTile(this.farm, dir, this.currentDroneId);
    });

    fn('do_a_flip', true, () => triggerDroneFlip(this.farm, this.currentDroneId));
    fn('clear', true, () => {
      clearFarm(this.farm);
      return null;
    });

    // Multi-drone Megafarm API (authentic to The Farmer Was Replaced)
    fn('spawn_drone', true, (args, line) => {
      const targetFn = args[0];
      if (!targetFn || typeof targetFn !== 'object' || Array.isArray(targetFn) || !('__kind' in targetFn) || targetFn.__kind !== 'userFn') {
        throw new PythonError(line, 'spawn_drone() wymaga nazwy funkcji (np. spawn_drone(pracownik)).');
      }
      const caller = getDroneById(this.farm, this.currentDroneId);
      const spawned = spawnFarmDrone(this.farm, caller.x, caller.y, caller.hat);
      if (!spawned) {
        return null;
      }
      const childGen = this.execUserFn(targetFn as PyUserFn, [], 1);
      this.tasks.set(spawned.id, {
        droneId: spawned.id,
        gen: childGen,
        finished: false,
        result: null,
      });
      return { __kind: 'droneHandle', droneId: spawned.id };
    });

    fn('num_drones', false, () => this.farm.drones.length);
    fn('max_drones', false, () => this.farm.maxDrones);

    fn('has_finished', false, (args) => {
      const handle = args[0];
      if (!handle || typeof handle !== 'object' || Array.isArray(handle) || !('__kind' in handle) || handle.__kind !== 'droneHandle') {
        return true;
      }
      const task = this.tasks.get((handle as PyDroneHandle).droneId);
      return !task || task.finished;
    });

    // wait_for is handled natively in evalExpr so it can yield across ticks cleanly
    fn('wait_for', false, () => null);

    // Sensors & queries (instant, bound to current droneId)
    fn('can_harvest', false, () => canHarvest(this.farm, this.currentDroneId));
    fn('get_ground_type', false, () => getCurrentTile(this.farm, this.currentDroneId).ground);
    fn('get_entity_type', false, () => {
      const e = getCurrentTile(this.farm, this.currentDroneId).entity;
      return e === 'None' ? null : e;
    });
    fn('get_pos_x', false, () => getDroneById(this.farm, this.currentDroneId).x);
    fn('get_pos_y', false, () => getDroneById(this.farm, this.currentDroneId).y);
    fn('get_world_size', false, () => this.farm.worldSize);
    fn('get_water', false, () => Number(getCurrentTile(this.farm, this.currentDroneId).water.toFixed(2)));
    fn('get_pumpkin_area', false, () => getPumpkinArea(this.farm, getCurrentTile(this.farm, this.currentDroneId)));
    fn('get_pumpkin_time', false, () => pumpkinFreshSeconds(this.farm, getCurrentTile(this.farm, this.currentDroneId)) ?? null);
    fn('measure', false, () => getCurrentTile(this.farm, this.currentDroneId).measureValue);
    fn('get_time', false, () => Number(this.farm.elapsedSeconds.toFixed(2)));

    fn('num_items', false, (args, line) => {
      const item = args[0] as ItemType;
      if (!ITEMS.has(item)) {
        throw new PythonError(line, `Nieznany zasób '${item}'.`);
      }
      return this.farm.inventory[item];
    });

    fn('change_hat', false, (args, line) => {
      const hat = args[0] as HatType;
      if (!HATS.has(hat)) {
        throw new PythonError(line, `Nieznana czapka '${hat}'. Użyj Hats.Straw_Hat itd.`);
      }
      return changeDroneHat(this.farm, hat, this.currentDroneId);
    });

    // Python standard built-ins
    fn('range', false, (args, line) => {
      let start = 0;
      let stop = 0;
      let step = 1;
      if (args.length === 1) {
        stop = Number(args[0]);
      } else if (args.length === 2) {
        start = Number(args[0]);
        stop = Number(args[1]);
      } else if (args.length === 3) {
        start = Number(args[0]);
        stop = Number(args[1]);
        step = Number(args[2]);
      } else {
        throw new PythonError(line, 'range() wymaga od 1 do 3 argumentów.');
      }
      if (step === 0 || Number.isNaN(start) || Number.isNaN(stop) || Number.isNaN(step)) {
        throw new PythonError(line, 'Nieprawidłowe argumenty range().');
      }
      const out: number[] = [];
      if (step > 0) {
        for (let i = start; i < stop && out.length < 1000; i += step) out.push(i);
      } else {
        for (let i = start; i > stop && out.length < 1000; i += step) out.push(i);
      }
      return out;
    });

    fn('len', false, (args, line) => {
      const v = args[0];
      if (Array.isArray(v) || typeof v === 'string') return v.length;
      throw new PythonError(line, 'len() działa na listach i napisach.');
    });

    fn('abs', false, (args) => Math.abs(Number(args[0] ?? 0)));
    fn('int', false, (args) => Math.trunc(Number(args[0] ?? 0)));
    fn('str', false, (args) => formatPyValue(args[0] ?? null));
    fn('min', false, (args) => {
      const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
      return Math.min(...flat.map(Number));
    });
    fn('max', false, (args) => {
      const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
      return Math.max(...flat.map(Number));
    });

    fn('print', false, (args) => {
      const text = args.map(formatPyValue).join(' ');
      this.logs.push(text);
      return null;
    });

    return env;
  }

  private *execBlock(stmts: Stmt[], env: Env, depth: number): ExecGen {
    if (depth > 40) {
      throw new PythonError(stmts[0]?.line ?? 1, 'Przekroczono limit głębokości rekurencji.');
    }
    for (const stmt of stmts) {
      yield* this.execStmt(stmt, env, depth);
    }
    return null;
  }

  private *execStmt(stmt: Stmt, env: Env, depth: number): ExecGen {
    yield { line: stmt.line, action: false };

    switch (stmt.kind) {
      case 'pass':
        return null;
      case 'break':
        throw new BreakSignal();
      case 'continue':
        throw new ContinueSignal();
      case 'return': {
        const val = stmt.value ? yield* this.evalExpr(stmt.value, env, depth) : null;
        throw new ReturnSignal(val);
      }
      case 'expr': {
        yield* this.evalExpr(stmt.expr, env, depth);
        return null;
      }
      case 'assign': {
        const rhs = yield* this.evalExpr(stmt.value, env, depth);
        if (stmt.op === '=') {
          env.set(stmt.target, rhs);
        } else {
          const prev = env.get(stmt.target);
          if (prev === undefined) {
            throw new PythonError(stmt.line, `Nieznana zmienna '${stmt.target}'.`);
          }
          if (stmt.op === '+=') {
            env.set(
              stmt.target,
              typeof prev === 'string' || typeof rhs === 'string'
                ? String(prev) + String(rhs)
                : Number(prev) + Number(rhs),
            );
          } else if (stmt.op === '-=') {
            env.set(stmt.target, Number(prev) - Number(rhs));
          } else if (stmt.op === '*=') {
            env.set(stmt.target, Number(prev) * Number(rhs));
          }
        }
        return null;
      }
      case 'indexAssign': {
        const obj = yield* this.evalExpr(stmt.obj, env, depth);
        const idx = yield* this.evalExpr(stmt.index, env, depth);
        const val = yield* this.evalExpr(stmt.value, env, depth);
        if (!Array.isArray(obj)) {
          throw new PythonError(stmt.line, 'Indeksowanie wymaga listy.');
        }
        const i = Number(idx);
        const normIdx = i < 0 ? obj.length + i : i;
        if (normIdx < 0 || normIdx >= obj.length) {
          throw new PythonError(stmt.line, `Indeks ${i} poza zakresem listy.`);
        }
        obj[normIdx] = val;
        return null;
      }
      case 'def': {
        env.set(stmt.name, {
          __kind: 'userFn',
          name: stmt.name,
          params: stmt.params,
          body: stmt.body,
          closure: env,
        });
        return null;
      }
      case 'if': {
        for (const branch of stmt.branches) {
          if (branch.cond === null) {
            yield* this.execBlock(branch.body, env, depth);
            break;
          }
          const condVal = yield* this.evalExpr(branch.cond, env, depth);
          if (isTruthy(condVal)) {
            yield* this.execBlock(branch.body, env, depth);
            break;
          }
        }
        return null;
      }
      case 'while': {
        while (true) {
          const condVal = yield* this.evalExpr(stmt.cond, env, depth);
          if (!isTruthy(condVal)) break;
          try {
            yield* this.execBlock(stmt.body, env, depth);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return null;
      }
      case 'for': {
        const iterVal = yield* this.evalExpr(stmt.iter, env, depth);
        if (!Array.isArray(iterVal)) {
          throw new PythonError(stmt.line, 'Pętla for wymaga listy lub range().');
        }
        for (const item of iterVal) {
          env.set(stmt.varName, item);
          try {
            yield* this.execBlock(stmt.body, env, depth);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return null;
      }
    }
  }

  private *evalExpr(expr: Expr, env: Env, depth: number): ExecGen {
    switch (expr.kind) {
      case 'num':
        return expr.value;
      case 'str':
        return expr.value;
      case 'bool':
        return expr.value;
      case 'none':
        return null;
      case 'var': {
        if (!env.has(expr.name)) {
          throw new PythonError(expr.line, `Nieznana zmienna '${expr.name}'.`);
        }
        return env.get(expr.name)!;
      }
      case 'list': {
        const arr: PyValue[] = [];
        for (const it of expr.items) {
          arr.push(yield* this.evalExpr(it, env, depth));
        }
        return arr;
      }
      case 'unary': {
        const arg = yield* this.evalExpr(expr.arg, env, depth);
        if (expr.op === '-') return -Number(arg);
        if (expr.op === '+') return +Number(arg);
        if (expr.op === 'not') return !isTruthy(arg);
        return arg;
      }
      case 'binary': {
        if (expr.op === 'and') {
          const l = yield* this.evalExpr(expr.left, env, depth);
          if (!isTruthy(l)) return l;
          return yield* this.evalExpr(expr.right, env, depth);
        }
        if (expr.op === 'or') {
          const l = yield* this.evalExpr(expr.left, env, depth);
          if (isTruthy(l)) return l;
          return yield* this.evalExpr(expr.right, env, depth);
        }
        const l = yield* this.evalExpr(expr.left, env, depth);
        const r = yield* this.evalExpr(expr.right, env, depth);
        switch (expr.op) {
          case '+':
            return typeof l === 'string' || typeof r === 'string'
              ? String(l) + String(r)
              : Number(l) + Number(r);
          case '-':
            return Number(l) - Number(r);
          case '*':
            return Number(l) * Number(r);
          case '/':
            if (Number(r) === 0) throw new PythonError(expr.line, 'Dzielenie przez zero.');
            return Number(l) / Number(r);
          case '//':
            if (Number(r) === 0) throw new PythonError(expr.line, 'Dzielenie przez zero.');
            return Math.floor(Number(l) / Number(r));
          case '%': {
            const b = Number(r);
            if (b === 0) throw new PythonError(expr.line, 'Modulo przez zero.');
            return ((Number(l) % b) + b) % b;
          }
          case '**':
            return Math.pow(Number(l), Number(r));
          case '==':
            return l === r;
          case '!=':
            return l !== r;
          case '<':
            return Number(l) < Number(r);
          case '<=':
            return Number(l) <= Number(r);
          case '>':
            return Number(l) > Number(r);
          case '>=':
            return Number(l) >= Number(r);
          case 'in':
            return Array.isArray(r) ? r.includes(l) : String(r).includes(String(l));
          case 'not in':
            return Array.isArray(r) ? !r.includes(l) : !String(r).includes(String(l));
          default:
            return null;
        }
      }
      case 'attr': {
        const obj = yield* this.evalExpr(expr.obj, env, depth);
        if (Array.isArray(obj) && expr.attr === 'append') {
          return {
            __kind: 'nativeFn',
            name: 'append',
            isAction: false,
            call: (args: PyValue[]) => {
              obj.push(args[0] ?? null);
              return null;
            },
          };
        }
        if (obj && typeof obj === 'object' && !Array.isArray(obj) && expr.attr in obj) {
          return (obj as Record<string, PyValue>)[expr.attr];
        }
        throw new PythonError(expr.line, `Brak atrybutu '${expr.attr}'.`);
      }
      case 'index': {
        const obj = yield* this.evalExpr(expr.obj, env, depth);
        const idx = yield* this.evalExpr(expr.index, env, depth);
        if (Array.isArray(obj) || typeof obj === 'string') {
          const i = Number(idx);
          const norm = i < 0 ? obj.length + i : i;
          if (norm < 0 || norm >= obj.length) {
            throw new PythonError(expr.line, `Indeks ${i} poza zakresem.`);
          }
          return obj[norm] as PyValue;
        }
        throw new PythonError(expr.line, 'Nie można indeksować tej wartości.');
      }
      case 'call': {
        const callee = yield* this.evalExpr(expr.callee, env, depth);
        const args: PyValue[] = [];
        for (const a of expr.args) {
          args.push(yield* this.evalExpr(a, env, depth));
        }
        if (callee && typeof callee === 'object' && !Array.isArray(callee)) {
          if ('__kind' in callee && callee.__kind === 'nativeFn') {
            const fnObj = callee as PyNativeFn;
            if (fnObj.name === 'wait_for') {
              const handle = args[0];
              if (
                handle &&
                typeof handle === 'object' &&
                !Array.isArray(handle) &&
                '__kind' in handle &&
                handle.__kind === 'droneHandle'
              ) {
                const task = this.tasks.get((handle as PyDroneHandle).droneId);
                while (task && !task.finished) {
                  yield { line: expr.line, action: true };
                }
                return task ? task.result : null;
              }
              return null;
            }
            const res = fnObj.call(args, expr.line);
            if (fnObj.isAction) {
              yield { line: expr.line, action: true };
            }
            return res;
          }
          if ('__kind' in callee && callee.__kind === 'userFn') {
            return yield* this.execUserFn(callee as PyUserFn, args, depth + 1);
          }
        }
        throw new PythonError(expr.line, 'Ten obiekt nie jest funkcją.');
      }
    }
  }

  private *execUserFn(fnObj: PyUserFn, args: PyValue[], depth: number): ExecGen {
    const fnEnv = new Env(fnObj.closure);
    for (let i = 0; i < fnObj.params.length; i++) {
      fnEnv.set(fnObj.params[i], args[i] ?? null);
    }
    try {
      yield* this.execBlock(fnObj.body, fnEnv, depth);
    } catch (sig) {
      if (sig instanceof ReturnSignal) {
        return sig.value;
      }
      throw sig;
    }
    return null;
  }
}
