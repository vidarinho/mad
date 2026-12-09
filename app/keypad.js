// Pure number pad logic for the points sheet. Whole numbers 0 to 9999, no minus.
// A pad is { text, touched, replaceNext, rejected }. Every function returns a new pad.

export const MAX_DIGITS = 4;
const MAX_VALUE = 10 ** MAX_DIGITS - 1;

// Add sheet: start at 0. Edit sheet: start at the current value.
// The first key press replaces the starting value.
export function createPad(initial = 0) {
  return { text: String(initial), touched: false, replaceNext: true, rejected: false };
}

export function padDigit(pad, digit) {
  if (!/^\d$/.test(digit)) return { ...pad, rejected: false };
  if (pad.replaceNext || pad.text === '0') {
    return { text: digit, touched: true, replaceNext: false, rejected: false };
  }
  if (pad.text.length >= MAX_DIGITS) return { ...pad, rejected: true };
  return { text: pad.text + digit, touched: true, replaceNext: false, rejected: false };
}

export function padBackspace(pad) {
  const text = pad.text.slice(0, -1) || '0';
  return { text, touched: true, replaceNext: false, rejected: false };
}

// Quick buttons (+1, +5, +10) add to the current value.
export function padAdd(pad, amount) {
  const value = Number(pad.text) + amount;
  if (value > MAX_VALUE) return { ...pad, rejected: true };
  return { text: String(value), touched: true, replaceNext: false, rejected: false };
}
