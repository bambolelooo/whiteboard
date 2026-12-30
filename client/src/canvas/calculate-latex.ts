/**
 * Work out a numbers-only LaTeX expression: `\sqrt{3^2+4^2}` → 5.
 *
 * Read directly rather than through the graph parser: that one accepts
 * variables, functions and curves, and here anything but arithmetic has to be
 * refused, because the source is usually a transcription of handwriting and a
 * confident answer to a misread sum is worse than none.
 *
 * Every failure throws an `Error` whose message is fit to show as it is.
 */

/** Commands that only affect spacing or size. */
const IGNORED =
  /\\(?:left|right|mleft|mright|displaystyle|textstyle|[bB]igg?[lr]?)(?![A-Za-z])|\\[,;:! ]|~|&/g;

const SYMBOLS: [RegExp, string][] = [
  [/\\(?:times|cdot|ast)(?![A-Za-z])|[×·⋅∗]/g, '*'],
  [/\\div(?![A-Za-z])|[÷:]/g, '/'],
  [/[−–]/g, '-'],
  [/\\[dtc]frac(?![A-Za-z])/g, '\\frac'],
  [/\\(?:lvert|rvert|vert)(?![A-Za-z])/g, '|'],
  [/\\lbrack(?![A-Za-z])|\\\{/g, '['],
  [/\\rbrack(?![A-Za-z])|\\\}/g, ']'],
  [/π/g, '\\pi'],
];

/** Digits kept in an answer: past this, doubles show their rounding error. */
const PRECISION = 12;

const UNREADABLE = "Couldn't read all of it. Try writing it more clearly.";

export interface Calculation {
  /** The answer, formatted. */
  text: string;
  /** Whether `text` is the whole answer rather than a rounding of it. */
  exact: boolean;
}

export function calculateLatex(latex: string): Calculation {
  const value = evaluate(prepare(latex));
  if (Number.isNaN(value)) throw new Error('No real answer');
  if (!Number.isFinite(value)) throw new Error('The answer is too large');
  if (Number.isSafeInteger(value)) return { text: String(value + 0), exact: true };
  const rounded = Number(value.toPrecision(PRECISION));
  const digits = rounded.toExponential().split('e')[0]!.replace(/\D/g, '');
  return { text: String(rounded), exact: digits.length < PRECISION };
}

/** The expression alone, in the few symbols {@link evaluate} knows. */
function prepare(latex: string): string {
  let source = latex.replace(/\\(?:begin|end)\{aligned\}/g, '');
  if (/\\\\|\\begin/.test(source)) {
    throw new Error('Select one calculation at a time');
  }
  if (/\\text\{\?\}|\\placeholder/.test(source)) throw new Error(UNREADABLE);
  // TeX sets `1 0` as 10, and the handwriting reader spaces out every symbol.
  source = source.replace(IGNORED, ' ').replace(/(?<=[\d.])\s+(?=[\d.])/g, '');
  for (const [pattern, symbol] of SYMBOLS) source = source.replace(pattern, symbol);
  // `1,000` and `1{,}000`; any other comma could be a decimal point or a list.
  source = source
    .replace(/\{,\}/g, ',')
    .replace(/(?<![\d.,])\d{1,3}(?:,\d{3})+(?![\d,])/g, (n) => n.replace(/,/g, ''));
  if (source.includes(',')) throw new Error('Use a point for decimals, not a comma');
  // What was asked is left of the `=`; anything after it is an answer.
  source = source.split('=')[0]!.trim();
  if (!source) throw new Error('Nothing to work out');
  return source;
}

function evaluate(source: string): number {
  let at = 0;

  const skipSpace = () => {
    while (source[at] === ' ' || source[at] === '\n' || source[at] === '\t') at += 1;
  };
  /** Consume `text` if it comes next. */
  const take = (text: string): boolean => {
    skipSpace();
    if (!source.startsWith(text, at)) return false;
    // `\pi` must not match the start of a longer command.
    if (/^\\[a-z]+$/.test(text) && /[A-Za-z]/.test(source[at + text.length] ?? '')) {
      return false;
    }
    at += text.length;
    return true;
  };
  const unexpected = (): Error => {
    skipSpace();
    const rest = source.slice(at);
    if (!rest || /^[)\]}+*/^|!.-]/.test(rest)) return new Error('The calculation is incomplete');
    return new Error('Only numbers can be worked out, no letters or functions');
  };
  const close = (text: string) => {
    if (!take(text)) throw unexpected();
  };

  function sum(): number {
    let value = product();
    for (;;) {
      if (take('+')) value = add(value, product());
      else if (take('-')) value = add(value, -product());
      else return value;
    }
  }

  function product(): number {
    let value = signed();
    for (;;) {
      if (take('*')) value *= signed();
      else if (take('/')) value = divide(value, signed());
      else {
        skipSpace();
        // Written side by side: `2(3)`, `2\sqrt{3}`, `2^{5}3^{4}`.
        if (!/^(?:[\d([{]|\\(?:frac|sqrt|pi)(?![A-Za-z]))/.test(source.slice(at))) return value;
        value *= power();
      }
    }
  }

  /** A sign binds looser than a power: `-2^2` is -4. */
  function signed(): number {
    if (take('-')) return -signed();
    if (take('+')) return signed();
    return power();
  }

  function power(): number {
    let value = atom();
    while (take('!')) value = factorial(value);
    if (!take('^')) return value;
    const braced = /^\s*[{\\]/.test(source.slice(at));
    value = raise(value, argument());
    // `2^10` without braces is set as 2¹0, `2^3^2` not at all.
    skipSpace();
    if ((braced ? /[.^!]/ : /[\d.^!]/).test(source[at] ?? '')) throw new Error('Add brackets to show the order');
    return value;
  }

  function atom(): number {
    skipSpace();
    const number = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(source.slice(at))?.[0];
    if (number !== undefined) {
      at += number.length;
      return Number(number) + mixedFraction(number);
    }
    for (const [open, shut] of ['()', '[]', '{}', '||']) {
      if (!take(open!)) continue;
      const value = sum();
      close(shut!);
      return open === '|' ? Math.abs(value) : value;
    }
    if (take('\\frac')) {
      const top = argument();
      return divide(top, argument());
    }
    if (take('\\sqrt')) {
      let index = 2;
      if (take('[')) {
        index = sum();
        close(']');
      }
      return root(argument(), index);
    }
    if (take('\\pi')) return Math.PI;
    throw unexpected();
  }

  /** A whole number against a proper fraction is one number: `2\frac{1}{2}`. */
  function mixedFraction(whole: string): number {
    if (!/^\d+$/.test(whole)) return 0;
    const match = /^\s*\\frac\s*(?:\{\s*(\d+)\s*\}|(\d))\s*(?:\{\s*(\d+)\s*\}|(\d))/.exec(
      source.slice(at),
    );
    if (!match) return 0;
    const top = Number(match[1] ?? match[2]);
    const bottom = Number(match[3] ?? match[4]);
    if (top >= bottom) return 0;
    at += match[0].length;
    return top / bottom;
  }

  /** What a TeX command or `^` takes: a group, or a single symbol. */
  function argument(): number {
    skipSpace();
    if (/\d/.test(source[at] ?? '')) return Number(source[at++]);
    if (source[at] !== '{' && source[at] !== '\\') throw unexpected();
    return atom();
  }

  const value = sum();
  skipSpace();
  if (at < source.length) throw unexpected();
  return value;
}

/** `0.3 - 0.1 - 0.2` is 0, not the 1e-17 that doubles leave behind. */
function add(a: number, b: number): number {
  const total = a + b;
  return Math.abs(total) < Math.abs(a) * 1e-15 ? 0 : total;
}

function divide(top: number, bottom: number): number {
  if (bottom === 0) throw new Error("Can't divide by zero");
  return top / bottom;
}

function raise(base: number, exponent: number): number {
  if (base === 0 && exponent < 0) throw new Error("Can't divide by zero");
  return base ** exponent;
}

function root(value: number, index: number): number {
  if (index === 0) throw new Error("Can't take a zeroth root");
  // An odd root of a negative is real, which `**` alone doesn't know.
  if (value < 0 && Math.abs(index % 2) === 1) return -raise(-value, 1 / index);
  return index === 2 ? Math.sqrt(value) : raise(value, 1 / index);
}

function factorial(value: number): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error('Factorials need a whole number');
  }
  let result = 1;
  for (let n = 2; n <= value && Number.isFinite(result); n += 1) result *= n;
  return result;
}
