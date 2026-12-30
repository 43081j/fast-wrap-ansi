import stringWidth from 'fast-string-width';

const ESC = '\x1B';
const CSI = '\x9B';

const END_CODE = 39;
const ANSI_ESCAPE_BELL = '\u0007';
const ANSI_CSI = '[';
const ANSI_OSC = ']';
const ANSI_SGR_TERMINATOR = 'm';
const ANSI_ESCAPE_LINK = `${ANSI_OSC}8;;`;
const GROUP_REGEX = new RegExp(
  `(?:\\${ANSI_CSI}(?<code>\\d+)m|\\${ANSI_ESCAPE_LINK}(?<uri>[^${ANSI_ESCAPE_BELL}]*)${ANSI_ESCAPE_BELL})`,
  'y'
);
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
const wrapAnsiHyperlink = (url: string): string =>
  `${ESC}${ANSI_ESCAPE_LINK}${url}${ANSI_ESCAPE_BELL}`;

// TODO (jg): one day just expect `Intl.Segmenter` to exist
const hasSegmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
const segmenter = hasSegmenter ? new Intl.Segmenter() : undefined;
const NON_ASCII_REGEX = /\P{ASCII}/u;

const wrapWord = (rows: string[], word: string, columns: number) => {
  // Iterate grapheme clusters, so a combining mark is never pushed to the
  // start of a new row (issue #124). ASCII-only words keep the code point
  // iterator, so the common path stays unchanged.
  const characters = (
    segmenter && NON_ASCII_REGEX.test(word)
      ? Array.from(segmenter.segment(word), (segment) => segment.segment)
      : word
  )[Symbol.iterator]();

  let isInsideEscape = false;
  let isInsideLinkEscape = false;
  let lastRow = rows.at(-1);
  let visible = lastRow === undefined ? 0 : stringWidth(lastRow);
  let currentCharacter = characters.next();
  let nextCharacter = characters.next();
  let rawCharacterIndex = 0;

  while (!currentCharacter.done) {
    const character = currentCharacter.value;
    const characterLength = stringWidth(character);

    if (visible + characterLength <= columns) {
      rows[rows.length - 1] += character;
    } else {
      rows.push(character);
      visible = 0;
    }

    if (character === ESC || character === CSI) {
      isInsideEscape = true;

      isInsideLinkEscape = word.startsWith(
        ANSI_ESCAPE_LINK,
        rawCharacterIndex + 1
      );
    }

    if (isInsideEscape) {
      if (isInsideLinkEscape) {
        if (character === ANSI_ESCAPE_BELL) {
          isInsideEscape = false;
          isInsideLinkEscape = false;
        }
        // A cluster can start with the terminator when a combining mark
        // follows an SGR escape, e.g. 'm' + U+0E31
      } else if (character[0] === ANSI_SGR_TERMINATOR) {
        isInsideEscape = false;
      }
    } else {
      visible += characterLength;

      if (visible === columns && !nextCharacter.done) {
        rows.push('');
        visible = 0;
      }
    }

    currentCharacter = nextCharacter;
    nextCharacter = characters.next();
    rawCharacterIndex += character.length;
  }

  lastRow = rows.at(-1);
  if (!visible && lastRow !== undefined && lastRow.length && rows.length > 1) {
    rows[rows.length - 2] += rows.pop();
  }
};

const NON_PRINTABLE_ASCII_REGEX = /[^\x20-\x7E]/;

const LEADING_MARKS = /^\p{M}+/u;

const stringVisibleTrimSpacesRight = (string: string): string => {
  if (!NON_PRINTABLE_ASCII_REGEX.test(string)) {
    let end = string.length;
    while (end && string.charCodeAt(end - 1) === 32) {
      end--;
    }
    return end === string.length ? string : string.slice(0, end);
  }

  const words = string.split(' ');
  let last = words.length;

  while (last) {
    if (stringWidth(words[last - 1])) {
      break;
    }

    last--;
    if (last > 0 && words[last].charCodeAt(0) >= 0x300) {
      words[last] = words[last].replace(LEADING_MARKS, '');
    }
  }

  if (last === words.length) {
    return string;
  }

  return words.slice(0, last).join(' ') + words.slice(last).join('');
};

export interface Options {
  trim?: boolean;
  wordWrap?: boolean;
  hard?: boolean;
}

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
  let escapeUrl: string | undefined;

  const words = string.split(' ');
  let rows = [''];
  let rowLength = 0;

  for (let index = 0; index < words.length; index++) {
    let word = words[index];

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

      const marks =
        word.charCodeAt(0) >= 0x300 ? LEADING_MARKS.exec(word)?.[0] : undefined;
      if (marks) word = word.slice(marks.length);

      if (rowLength || options.trim === false) {
        rows[rows.length - 1] += marks ? ' ' + marks : ' ';
        rowLength++;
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
    if (escapeUrl) {
      returnValue += wrapAnsiHyperlink('');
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

    if (escapeUrl) {
      returnValue += wrapAnsiHyperlink(escapeUrl);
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
    returnValue += character;

    if (character === '\n') {
      if (preString[index + 1] === '\n') {
        close();
      } else {
        reopen();
      }

      i = index + 1;
      continue;
    }

    // ESC or CSI
    let end = index;
    GROUP_REGEX.lastIndex = index + 1;
    const groupsResult = GROUP_REGEX.exec(preString);

    if (groupsResult) {
      const groups = groupsResult.groups;

      if (groups?.code !== undefined) {
        const code = Number.parseFloat(groups.code);
        escapeCode = code === END_CODE ? undefined : code;
      } else if (groups?.uri !== undefined) {
        escapeUrl = groups.uri.length === 0 ? undefined : groups.uri;
      }

      returnValue += groupsResult[0];
      end += groupsResult[0].length;
    }

    if (preString[end + 1] === '\n') {
      close();
    }

    i = end + 1;
  }

  return returnValue;
};

const CRLF_OR_LF = /\r?\n/;

export function wrapAnsi(string: string, columns: number, options?: Options) {
  return String(string)
    .normalize()
    .split(CRLF_OR_LF)
    .map((line) => exec(line, columns, options))
    .join('\n');
}
