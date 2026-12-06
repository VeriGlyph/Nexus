// Metadata text strings are at most 64 bytes of UTF-8. The form helpers wrap by
// characters, so they pass their pieces through here to enforce the byte limit.

const utf8 = new TextEncoder();

export function byteLength(str) {
  return utf8.encode(str).length;
}

// Splits a string into pieces of at most `max` UTF-8 bytes without cutting a
// code point. An empty string stays one empty piece.
export function splitText(str, max) {
  const pieces = [];
  let current = "";
  let currentBytes = 0;
  for (const ch of str) {
    const n = byteLength(ch);
    if (currentBytes + n > max) {
      pieces.push(current);
      current = "";
      currentBytes = 0;
    }
    current += ch;
    currentBytes += n;
  }
  if (current !== "" || pieces.length === 0) {
    pieces.push(current);
  }
  return pieces;
}

// Pieces that already fit are returned unchanged; any longer piece (a word
// longer than the width, or multibyte text) is split by bytes.
export function fitBytes(pieces, max) {
  if (!Array.isArray(pieces)) {
    return pieces;
  }
  const out = [];
  for (const piece of pieces) {
    if (byteLength(piece) <= max) {
      out.push(piece);
    } else {
      out.push(...splitText(piece, max));
    }
  }
  return out;
}

const isSpace = (ch) => /\s/.test(ch);

// Wraps one run of text (no line breaks) into pieces of at most `max` bytes,
// breaking at whitespace. A word is cut, on a code point boundary (not a
// grapheme cluster), only when that word alone is longer than `max` bytes.
export function wrapAtSpaces(str, max) {
  const chars = Array.from(str);
  const out = [];
  let i = 0;
  while (i < chars.length) {
    let bytes = 0;
    let end = -1; // longest end at a word boundary
    let fit = i; // longest end that fits at all
    for (let k = i; k < chars.length; k++) {
      bytes += byteLength(chars[k]);
      if (bytes > max) {
        break;
      }
      fit = k + 1;
      if (k + 1 === chars.length || isSpace(chars[k + 1])) {
        end = k + 1;
      }
    }
    const stop = end > i ? end : Math.max(fit, i + 1);
    out.push(chars.slice(i, stop).join(""));
    i = stop;
    while (i < chars.length && isSpace(chars[i]) && end > 0) {
      i++;
    }
  }
  return out;
}

// The text a wrapped description stands for: the pieces joined with a space,
// except where wrapAtSpaces cut inside a word. Such a piece has no whitespace
// and is full: the next character would not have fitted.
export function joinWrapped(pieces, max) {
  if (!Array.isArray(pieces)) {
    return pieces;
  }
  let out = "";
  pieces.forEach((piece, i) => {
    if (i > 0) {
      const prev = pieces[i - 1];
      const first = Array.from(piece)[0] || "";
      const cut =
        piece !== "" &&
        !isSpace(first) &&
        !/\s/.test(prev) &&
        byteLength(prev) + byteLength(first) > max;
      out += cut ? "" : " ";
    }
    out += piece;
  });
  return out;
}
