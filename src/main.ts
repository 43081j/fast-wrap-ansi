import stringWidth from 'fast-string-width';

const ESC = '\x1B';
const CSI = '\x9B';

const ESC_CODE = 0x1b;
const CSI_CODE = 0x9b;
const BELL_CODE = 0x07;
const ST_CODE = 0x9c;
const BACKSLASH_CODE = 0x5c;
const OPEN_BRACKET_CODE = 0x5b;
const CLOSE_BRACKET_CODE = 0x5d;
const SGR_TERMINATOR_CODE = 0x6d;

const END_CODE = 39;
const ANSI_CSI = '[';
const ANSI_OSC = ']';
const ANSI_SGR_TERMINATOR = 'm';
const OSC8_INTRODUCER = `${ESC}${ANSI_OSC}8;`;
const ANSI_ESCAPE_ST = `${ESC}\\`;
const ESC_REGEX = new RegExp(`[${ESC}${CSI}\n]`, 'g');

const getClosingCode = (openingCode: number): number | undefined => {
  if (openingCode >= 30 && openingCode <= 37) return 39;
  if (openingCode >= 90 && openingCode <= 97) return 39;
  if (openingCode >= 40 && openingCode <= 47) return 49;
  if (openingCode >= 100 && openingCode <= 107) return 49;
  if (openingCode === 1 || openingCode === 2) return 22;
  if (openingCode === 3) return 23;
  if (openingCode === 4) return 24;
  if (openingCode === 7) return 27;
  if (openingCode === 8) return 28;
  if (openingCode === 9) return 29;
  if (openingCode === 0) return 0;
  return undefined;
};

const wrapAnsiCode = (code: number): string =>
  `${ESC}${ANSI_CSI}${code}${ANSI_SGR_TERMINATOR}`;

/**
 * Index just past the CSI sequence whose bytes start at `start`: parameter
 * bytes, intermediate bytes, then one final byte. `-1` when it is truncated.
 */
const csiEnd = (string: string, start: number): number => {
  let index = start;

  while (index < string.length) {
    const code = string.charCodeAt(index);
    if (code < 0x20 || code > 0x3f) break;
    index++;
  }

  const code = string.charCodeAt(index);
  return code >= 0x40 && code <= 0x7e ? index + 1 : -1;
};

/**
 * Index just past the escape sequence starting at `index`, or `-1` when a
 * visible character sits there. Recognises CSI sequences (SGR colors, cursor
 * moves), OSC sequences (an OSC-8 hyperlink, terminated by BEL, by the
 * two-character `ESC \` or by the 8-bit ST) and the two-character escapes.
 */
const escapeEnd = (string: string, index: number): number => {
  const code = string.charCodeAt(index);
  if (code === CSI_CODE) return csiEnd(string, index + 1);
  if (code !== ESC_CODE) return -1;

  const introducer = string.charCodeAt(index + 1);
  if (introducer === OPEN_BRACKET_CODE) return csiEnd(string, index + 2);

  if (introducer === CLOSE_BRACKET_CODE) {
    for (let cursor = index + 2; cursor < string.length; cursor++) {
      const oscCode = string.charCodeAt(cursor);
      if (oscCode === BELL_CODE || oscCode === ST_CODE) return cursor + 1;
      if (
        oscCode === ESC_CODE &&
        string.charCodeAt(cursor + 1) === BACKSLASH_CODE
      ) {
        return cursor + 2;
      }
    }
    return -1;
  }

  return introducer >= 0x40 && introducer <= 0x5f ? index + 2 : -1;
};

/**
 * Normalizes the visible text of a line, one run of text at a time: a
 * combining mark is never composed with the last byte of the escape sequence
 * written before it, which would turn that sequence into one neither a
 * terminal nor a stripper reads back.
 */
const normalizeVisible = (string: string): string => {
  let result = '';
  let visibleStart = 0;
  let search = 0;

  for (;;) {
    ESC_REGEX.lastIndex = search;
    const special = ESC_REGEX.exec(string);

    if (special === null) break;

    const index = special.index;
    const end = escapeEnd(string, index);

    if (end === -1) {
      // No escape after all: the byte is visible text.
      search = index + 1;
      continue;
    }

    if (index > visibleStart) {
      result += string.slice(visibleStart, index).normalize();
    }

    result += string.slice(index, end);
    visibleStart = end;
    search = end;
  }

  if (visibleStart === 0) {
    return string.normalize();
  }

  return result + string.slice(visibleStart).normalize();
};

// TODO (jg): one day just expect `Intl.Segmenter` to exist
const segmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter()
    : undefined;
const NON_ASCII_REGEX = /\P{ASCII}/u;
const NON_PRINTABLE_ASCII_REGEX = /[^\x20-\x7E]/;

/**
 * One grapheme cluster of the visible text: the bytes it was written with
 * (escapes inside and around it included), its visible text and its width.
 */
interface Cluster {
  raw: string;
  text: string;
  width: number;
  /** How many bytes of `raw` are escapes written before the cluster. */
  lead: number;
}

/**
 * The grapheme clusters of `string`, escapes carried along. A cluster is never
 * split, so a combining mark stays with the base it modifies and no row break
 * can strand it. ASCII keeps the cheap path: a byte is a whole cluster there.
 */
const clustersOf = (string: string): Cluster[] => {
  let visible = '';
  const starts: number[] = [];
  const characters: number[] = [];
  let lead = 0;

  for (let index = 0; index < string.length;) {
    const end = escapeEnd(string, index);

    if (end !== -1) {
      index = end;
      continue;
    }

    starts.push(lead);
    characters.push(index);
    visible += string[index];
    index++;
    lead = index;
  }

  if (visible.length === 0) {
    return [{raw: string, text: '', width: 0, lead: 0}];
  }

  // The escapes written after the last character belong to no cluster: a
  // separator the trim drops must not take them with it.
  const lastVisibleEnd = lead;

  const cluster = (from: number, to: number): Cluster => {
    const start = starts[from] ?? 0;
    const end = to < visible.length ? (starts[to] ?? 0) : lastVisibleEnd;
    const text = visible.slice(from, to);

    return {
      raw: string.slice(start, end),
      text,
      width: stringWidth(text),
      lead: (characters[from] ?? start) - start
    };
  };

  const clusters: Cluster[] = [];

  if (!NON_ASCII_REGEX.test(visible)) {
    for (let index = 0; index < visible.length; index++) {
      clusters.push(cluster(index, index + 1));
    }
  } else if (segmenter === undefined) {
    // Without `Intl`, a code point is the best cluster there is.
    for (let index = 0; index < visible.length;) {
      const length = (visible.codePointAt(index) as number) > 0xffff ? 2 : 1;
      clusters.push(cluster(index, index + length));
      index += length;
    }
  } else {
    for (const {index, segment} of segmenter.segment(visible)) {
      clusters.push(cluster(index, index + segment.length));
    }
  }

  if (lastVisibleEnd < string.length) {
    clusters.push({
      raw: string.slice(lastVisibleEnd),
      text: '',
      width: 0,
      lead: 0
    });
  }

  return clusters;
};

interface Word {
  separator: string;
  separatorWidth: number;
  word: string;
}

/**
 * Splits a line on its spaces the way `string.split(' ')` does, except that a
 * space a combining mark attaches to is part of the cluster it starts: the
 * separator then carries the mark, rather than leaving it to the word the
 * separator precedes.
 */
const splitWords = (line: string): Word[] => {
  if (!NON_ASCII_REGEX.test(line)) {
    return line.split(' ').map((word, index) => ({
      separator: index === 0 ? '' : ' ',
      separatorWidth: index === 0 ? 0 : 1,
      word
    }));
  }

  const words: Word[] = [];
  let separator = '';
  let separatorWidth = 0;
  let word = '';

  for (const {raw, text, width, lead} of clustersOf(line)) {
    if (text.startsWith(' ')) {
      // Escapes written before the space stay with the word before it, the
      // way `string.split(' ')` leaves them, so a dropped separator never
      // takes a style or a link with it.
      word += raw.slice(0, lead);
      words.push({separator, separatorWidth, word});
      separator = raw.slice(lead);
      separatorWidth = width;
      word = '';
    } else {
      word += raw;
    }
  }

  words.push({separator, separatorWidth, word});

  return words;
};

const wrapWord = (rows: string[], word: string, columns: number) => {
  // A byte of printable ASCII is a whole cluster, and no escape rides along:
  // walk the bytes without building any cluster.
  const plain = !NON_PRINTABLE_ASCII_REGEX.test(word);
  const clusters = plain ? null : clustersOf(word);
  const length = clusters === null ? word.length : clusters.length;

  let visible = stringWidth(rows.at(-1) ?? '');

  for (let index = 0; index < length; index++) {
    const raw = clusters === null ? word[index] : clusters[index].raw;
    const width = clusters === null ? 1 : clusters[index].width;

    if (visible + width <= columns) {
      rows[rows.length - 1] += raw;
    } else {
      rows.push(raw);
      visible = 0;
    }

    visible += width;

    if (visible === columns && index < length - 1) {
      rows.push('');
      visible = 0;
    }
  }

  const lastRow = rows.at(-1);
  if (!visible && lastRow !== undefined && lastRow.length && rows.length > 1) {
    rows[rows.length - 2] += rows.pop();
  }
};

const stringVisibleTrimSpacesRight = (string: string): string => {
  if (!NON_PRINTABLE_ASCII_REGEX.test(string)) {
    let end = string.length;
    while (end && string.charCodeAt(end - 1) === 32) {
      end--;
    }
    return end === string.length ? string : string.slice(0, end);
  }

  const words = splitWords(string);
  let last = words.length;

  while (last) {
    if (stringWidth((words[last - 1] as Word).word)) {
      break;
    }

    last--;
  }

  if (last === words.length) {
    return string;
  }

  let result = '';

  for (let index = 0; index < words.length; index++) {
    const {separator, word} = words[index] as Word;
    // A separator the trim drops goes away with the mark it carries.
    result += index < last ? separator + word : word;
  }

  return result;
};

export interface Options {
  trim?: boolean;
  wordWrap?: boolean;
  hard?: boolean;
}

/**
 * The code an SGR escape sets, when it sets one: `31` for `\x1B[31m`. An
 * escape with parameters (`\x1B[1;31m`) or another final byte (`\x1B[1D`)
 * sets none, and leaves the code rows are closed and reopened with alone.
 */
const sgrCode = (raw: string): number | undefined => {
  let start: number;

  if (raw.charCodeAt(0) === CSI_CODE) start = 1;
  else if (raw.charCodeAt(1) === OPEN_BRACKET_CODE) start = 2;
  else return undefined;

  if (
    raw.length < start + 2 ||
    raw.charCodeAt(raw.length - 1) !== SGR_TERMINATOR_CODE
  ) {
    return undefined;
  }

  const params = raw.slice(start, -1);

  return /^\d+$/.test(params) ? Number.parseFloat(params) : undefined;
};

interface Link {
  url: string;
  /** The bytes that (re)open the link, as they were written. */
  open: string;
  /** The bytes that close it again, with the terminator it was written with. */
  close: string;
}

/** The OSC-8 hyperlink an escape opens, or closes when its URL is empty. */
const linkOf = (raw: string): Link | undefined => {
  if (!raw.startsWith(OSC8_INTRODUCER)) return undefined;

  const terminator = raw.endsWith(ANSI_ESCAPE_ST)
    ? ANSI_ESCAPE_ST
    : raw.slice(-1);
  const body = raw.slice(
    OSC8_INTRODUCER.length,
    raw.length - terminator.length
  );
  const separator = body.indexOf(';');

  if (separator === -1) return undefined;

  return {
    url: body.slice(separator + 1),
    open: raw,
    close: `${OSC8_INTRODUCER}${body.slice(0, separator)};${terminator}`
  };
};

const exec = (
  string: string,
  columns: number,
  options: Options = {}
): string => {
  if (options.trim !== false && string.trim() === '') {
    return '';
  }

  let returnValue = '';
  let escapeCode: number | undefined;
  let escapeLink: Link | undefined;

  const words = splitWords(normalizeVisible(string));
  let rows = [''];
  let rowLength = 0;

  for (let index = 0; index < words.length; index++) {
    const {separator, separatorWidth, word} = words[index] as Word;

    if (options.trim !== false) {
      const row = rows.at(-1) ?? '';
      const trimmed = row.trimStart();
      if (row.length !== trimmed.length) {
        rows[rows.length - 1] = trimmed;
        rowLength = stringWidth(trimmed);
      }
    }

    if (index !== 0) {
      if (
        rowLength >= columns &&
        (options.wordWrap === false || options.trim === false)
      ) {
        rows.push('');
        rowLength = 0;
      }

      if (rowLength || options.trim === false) {
        rows[rows.length - 1] += separator;
        rowLength += separatorWidth;
      }
    }

    const wordLength = stringWidth(word);
    if (options.hard && wordLength > columns) {
      const remainingColumns = columns - rowLength;
      const breaksStartingThisLine =
        1 + Math.floor((wordLength - remainingColumns - 1) / columns);
      const breaksStartingNextLine = Math.floor((wordLength - 1) / columns);
      if (breaksStartingNextLine < breaksStartingThisLine) {
        rows.push('');
      }

      wrapWord(rows, word, columns);
      rowLength = stringWidth(rows.at(-1) ?? '');
      continue;
    }

    if (rowLength + wordLength > columns && rowLength && wordLength) {
      if (options.wordWrap === false && rowLength < columns) {
        wrapWord(rows, word, columns);
        rowLength = stringWidth(rows.at(-1) ?? '');
        continue;
      }

      rows.push('');
      rowLength = 0;
    }

    if (rowLength + wordLength > columns && options.wordWrap === false) {
      wrapWord(rows, word, columns);
      rowLength = stringWidth(rows.at(-1) ?? '');
      continue;
    }

    rows[rows.length - 1] += word;
    rowLength += wordLength;
  }

  if (options.trim !== false) {
    rows = rows.map((row) => stringVisibleTrimSpacesRight(row));
  }

  const preString = rows.join('\n');

  // Early return if there are no escapes to process
  if (!preString.includes(ESC) && !preString.includes(CSI)) {
    return preString;
  }

  const length = preString.length;

  const close = () => {
    if (escapeLink) {
      returnValue += escapeLink.close;
    }

    const closingCode = escapeCode ? getClosingCode(escapeCode) : undefined;
    if (escapeCode && closingCode) {
      returnValue += wrapAnsiCode(closingCode);
    }
  };

  const reopen = () => {
    if (escapeCode && getClosingCode(escapeCode)) {
      returnValue += wrapAnsiCode(escapeCode);
    }

    if (escapeLink) {
      returnValue += escapeLink.open;
    }
  };

  let i = 0;
  while (i < length) {
    ESC_REGEX.lastIndex = i;
    const special = ESC_REGEX.exec(preString);

    if (special === null) {
      returnValue += preString.slice(i);
      break;
    }

    const index = special.index;

    if (index > i) {
      returnValue += preString.slice(i, index);
      if (preString[index] === '\n') {
        close();
      }
    }

    const character = preString[index];

    if (character === '\n') {
      returnValue += character;

      if (preString[index + 1] === '\n') {
        close();
      } else {
        reopen();
      }

      i = index + 1;
      continue;
    }

    // ESC or CSI: the whole sequence goes out as it was written, and what it
    // does to the style the next row reopens is read from its bytes.
    const end = escapeEnd(preString, index);

    if (end === -1) {
      returnValue += character;
      i = index + 1;
      continue;
    }

    const raw = preString.slice(index, end);
    const code = sgrCode(raw);
    if (code !== undefined) {
      escapeCode = code === END_CODE ? undefined : code;
    } else {
      const link = linkOf(raw);
      if (link !== undefined) {
        escapeLink = link.url.length === 0 ? undefined : link;
      }
    }

    returnValue += raw;

    if (preString[end] === '\n') {
      close();
    }

    i = end;
  }

  return returnValue;
};

const CRLF_OR_LF = /\r?\n/;

export function wrapAnsi(string: string, columns: number, options?: Options) {
  return String(string)
    .split(CRLF_OR_LF)
    .map((line) => exec(line, columns, options))
    .join('\n');
}
