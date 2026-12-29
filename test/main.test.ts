import {test, assert} from 'vitest';
import {stripVTControlCharacters} from 'node:util';
import picocolors from 'picocolors';
import {wrapAnsi} from '../src/main.js';

const styleText = (
  color: keyof Omit<typeof picocolors, 'createColors' | 'isColorSupported'>,
  str: string
) => picocolors[color](str);

const fixture =
  'The quick brown ' +
  styleText('red', 'fox jumped over ') +
  'the lazy ' +
  styleText('green', 'dog and then ran away with the standard horse.');
const twoLines = '12345678\n901234567890';
const twoLinesAndWord = '12345678\n901234567890 12345';
const trailingNewline = '12345678\n';
const trailingNewlineSpace = '12345678\n ';

const hasAnsi = (str: string): boolean => stripVTControlCharacters(str) !== str;

test('wraps string at 20 characters', () => {
  const result = wrapAnsi(fixture, 20);

  assert.equal(
    result,
    'The quick brown \u001B[31mfox\u001B[39m\n\u001B[31mjumped over \u001B[39mthe lazy\n\u001B[32mdog and then ran\u001B[39m\n\u001B[32maway with the\u001B[39m\n\u001B[32mstandard horse.\u001B[39m'
  );
  assert.ok(
    stripVTControlCharacters(result)
      .split('\n')
      .every((line) => line.length <= 20)
  );
});

test('wraps string at 30 characters', () => {
  const result = wrapAnsi(fixture, 30);

  assert.equal(
    result,
    'The quick brown \u001B[31mfox jumped\u001B[39m\n\u001B[31mover \u001B[39mthe lazy \u001B[32mdog and then ran\u001B[39m\n\u001B[32maway with the standard horse.\u001B[39m'
  );
  assert.ok(
    stripVTControlCharacters(result)
      .split('\n')
      .every((line) => line.length <= 30)
  );
});

test('does not break strings longer than "cols" characters', () => {
  const result = wrapAnsi(fixture, 5, {hard: false});

  assert.equal(
    result,
    'The\nquick\nbrown\n\u001B[31mfox\u001B[39m\n\u001B[31mjumped\u001B[39m\n\u001B[31mover\u001B[39m\n\u001B[31m\u001B[39mthe\nlazy\n\u001B[32mdog\u001B[39m\n\u001B[32mand\u001B[39m\n\u001B[32mthen\u001B[39m\n\u001B[32mran\u001B[39m\n\u001B[32maway\u001B[39m\n\u001B[32mwith\u001B[39m\n\u001B[32mthe\u001B[39m\n\u001B[32mstandard\u001B[39m\n\u001B[32mhorse.\u001B[39m'
  );
  assert.ok(
    stripVTControlCharacters(result)
      .split('\n')
      .some((line) => line.length > 5)
  );
});

test('handles colored string that wraps on to multiple lines', () => {
  const result = wrapAnsi(styleText('green', 'hello world') + ' hey!', 5, {
    hard: false
  });
  const lines = result.split('\n');
  assert.ok(hasAnsi(lines[0]));
  assert.ok(hasAnsi(lines[1]));
  assert.ok(!hasAnsi(lines[2]));
});

test('does not prepend newline if first string is greater than "cols"', () => {
  const result = wrapAnsi(styleText('green', 'hello') + '-world', 5, {
    hard: false
  });
  assert.equal(result.split('\n').length, 1);
});

test('breaks strings longer than "cols" characters', () => {
  const result = wrapAnsi(fixture, 5, {hard: true});

  assert.equal(
    result,
    'The\nquick\nbrown\n\u001B[31mfox j\u001B[39m\n\u001B[31mumped\u001B[39m\n\u001B[31mover\u001B[39m\n\u001B[31m\u001B[39mthe\nlazy\n\u001B[32mdog\u001B[39m\n\u001B[32mand\u001B[39m\n\u001B[32mthen\u001B[39m\n\u001B[32mran\u001B[39m\n\u001B[32maway\u001B[39m\n\u001B[32mwith\u001B[39m\n\u001B[32mthe\u001B[39m\n\u001B[32mstand\u001B[39m\n\u001B[32mard h\u001B[39m\n\u001B[32morse.\u001B[39m'
  );
  assert.ok(
    stripVTControlCharacters(result)
      .split('\n')
      .every((line) => line.length <= 5)
  );
});

test('removes last row if it contained only ansi escape codes', () => {
  const result = wrapAnsi(styleText('green', 'helloworld'), 2, {hard: true});
  assert.ok(
    stripVTControlCharacters(result)
      .split('\n')
      .every((x) => x.length === 2)
  );
});

test('does not prepend newline if first word is split', () => {
  const result = wrapAnsi(styleText('green', 'hello') + 'world', 5, {
    hard: true
  });
  assert.equal(result.split('\n').length, 2);
});

test('takes into account line returns inside input', () => {
  assert.equal(
    wrapAnsi(twoLines, 10, {hard: true}),
    '12345678\n9012345678\n90'
  );
});

test('word wrapping', () => {
  assert.equal(wrapAnsi(twoLinesAndWord, 15), '12345678\n901234567890\n12345');
});

test('no word-wrapping', () => {
  const result = wrapAnsi(twoLinesAndWord, 15, {wordWrap: false});
  assert.equal(result, '12345678\n901234567890 12\n345');

  const result2 = wrapAnsi(twoLinesAndWord, 5, {wordWrap: false});
  assert.equal(result2, '12345\n678\n90123\n45678\n90 12\n345');

  const result3 = wrapAnsi(trailingNewlineSpace, 5, {wordWrap: false});
  assert.equal(result3, '12345\n678\n');

  const result4 = wrapAnsi(fixture, 5, {wordWrap: false});
  assert.equal(
    result4,
    'The q\nuick\nbrown\n\u001B[31mfox j\u001B[39m\n\u001B[31mumped\u001B[39m\n\u001B[31mover\u001B[39m\n\u001B[31m\u001B[39mthe l\nazy \u001B[32md\u001B[39m\n\u001B[32mog an\u001B[39m\n\u001B[32md the\u001B[39m\n\u001B[32mn ran\u001B[39m\n\u001B[32maway\u001B[39m\n\u001B[32mwith\u001B[39m\n\u001B[32mthe s\u001B[39m\n\u001B[32mtanda\u001B[39m\n\u001B[32mrd ho\u001B[39m\n\u001B[32mrse.\u001B[39m'
  );
});

test('no word-wrapping and no trimming', () => {
  const result = wrapAnsi(twoLinesAndWord, 13, {wordWrap: false, trim: false});
  assert.equal(result, '12345678\n901234567890 \n12345');

  const result2 = wrapAnsi(trailingNewline, 5, {wordWrap: false, trim: false});
  assert.equal(result2, '12345\n678\n');

  const result3 = wrapAnsi(trailingNewlineSpace, 5, {
    wordWrap: false,
    trim: false
  });
  assert.equal(result3, '12345\n678\n ');

  const result4 = wrapAnsi(fixture, 5, {wordWrap: false, trim: false});
  assert.equal(
    result4,
    'The q\nuick \nbrown\n \u001B[31mfox \u001B[39m\n\u001B[31mjumpe\u001B[39m\n\u001B[31md ove\u001B[39m\n\u001B[31mr \u001B[39mthe\n lazy\n \u001B[32mdog \u001B[39m\n\u001B[32mand t\u001B[39m\n\u001B[32mhen r\u001B[39m\n\u001B[32man aw\u001B[39m\n\u001B[32may wi\u001B[39m\n\u001B[32mth th\u001B[39m\n\u001B[32me sta\u001B[39m\n\u001B[32mndard\u001B[39m\n\u001B[32m hors\u001B[39m\n\u001B[32me.\u001B[39m'
  );
});

test('supports fullwidth characters', () => {
  assert.equal(wrapAnsi('안녕하세', 4, {hard: true}), '안녕\n하세');
});

test('supports unicode surrogate pairs', () => {
  assert.equal(
    wrapAnsi('a\uD83C\uDE00bc', 2, {hard: true}),
    'a\n\uD83C\uDE00\nbc'
  );
  assert.equal(
    wrapAnsi('a\uD83C\uDE00bc\uD83C\uDE00d\uD83C\uDE00', 2, {hard: true}),
    'a\n\uD83C\uDE00\nbc\n\uD83C\uDE00\nd\n\uD83C\uDE00'
  );
});

test('wraps whitespace-only input with no trimming', () => {
  assert.equal(wrapAnsi('   ', 2, {trim: false}), '  \n ');
  assert.equal(wrapAnsi('   ', 2, {trim: false, hard: true}), '  \n ');
});

test('trims leading and trailing whitespace only when trimming', () => {
  assert.equal(wrapAnsi('   foo   bar   ', 3), 'foo\nbar');
  assert.equal(wrapAnsi('   foo   bar   ', 6), 'foo\nbar');
  assert.equal(wrapAnsi('   foo   bar   ', 42), 'foo   bar');
  assert.equal(
    wrapAnsi('   foo   bar   ', 42, {trim: false}),
    '   foo   bar   '
  );
});

test('trims leading and trailing whitespace inside a color block only when trimming', () => {
  assert.equal(
    wrapAnsi(styleText('blue', '   foo   bar   '), 6),
    `${styleText('blue', 'foo')}\n${styleText('blue', 'bar')}`
  );
  assert.equal(
    wrapAnsi(styleText('blue', '   foo   bar   '), 42),
    styleText('blue', 'foo   bar')
  );
  assert.equal(
    wrapAnsi(styleText('blue', '   foo   bar   '), 42, {trim: false}),
    styleText('blue', '   foo   bar   ')
  );
});

test('wraps whitespace between words with and without trimming', () => {
  assert.equal(wrapAnsi('foo bar', 3), 'foo\nbar');
  assert.equal(wrapAnsi('foo bar', 3, {hard: true}), 'foo\nbar');
  assert.equal(wrapAnsi('foo bar', 3, {trim: false}), 'foo\n \nbar');
  assert.equal(
    wrapAnsi('foo bar', 3, {trim: false, hard: true}),
    'foo\n \nbar'
  );
});

test('does not duplicate leading spaces with no trimming', () => {
  assert.equal(wrapAnsi(' a ', 10, {trim: false}), ' a ');
  assert.equal(wrapAnsi('   a ', 10, {trim: false}), '   a ');
});

test('preserves spaces around ansi escapes with no trimming', () => {
  assert.equal(
    wrapAnsi(styleText('bgGreen', ` ${styleText('black', 'OK')} `), 100, {
      trim: false
    }),
    styleText('bgGreen', ` ${styleText('black', 'OK')} `)
  );
  assert.equal(
    wrapAnsi(styleText('bgGreen', `  ${styleText('black', 'OK')} `), 100, {
      trim: false
    }),
    styleText('bgGreen', `  ${styleText('black', 'OK')} `)
  );
  assert.equal(
    wrapAnsi(styleText('bgGreen', ' hello '), 10, {hard: true, trim: false}),
    styleText('bgGreen', ' hello ')
  );
});

test('wraps hyperlinks, preserving them on each line', () => {
  const result1 = wrapAnsi(
    'Check out \u001B]8;;https://www.example.com\u0007my website\u001B]8;;\u0007, it is \u001B]8;;https://www.example.com\u0007averylongwordthatneedstobebrokenup\u001B]8;;\u0007.',
    16,
    {hard: true}
  );
  assert.equal(
    result1,
    'Check out \u001B]8;;https://www.example.com\u0007my\u001B]8;;\u0007\n\u001B]8;;https://www.example.com\u0007website\u001B]8;;\u0007, it is\n\u001B]8;;https://www.example.com\u0007averylongwordtha\u001B]8;;\u0007\n\u001B]8;;https://www.example.com\u0007tneedstobebroken\u001B]8;;\u0007\n\u001B]8;;https://www.example.com\u0007up\u001B]8;;\u0007.'
  );

  const result2 = wrapAnsi(
    `Check out \u001B]8;;https://www.example.com\u0007my \uD83C\uDE00 ${styleText('bgGreen', 'website')}\u001B]8;;\u0007, it ${styleText('bgRed', 'is \u001B]8;;https://www.example.com\u0007avery\uD83C\uDE00longwordthatneedstobebrokenup\u001B]8;;\u0007')}.`,
    16,
    {hard: true}
  );
  assert.equal(
    result2,
    'Check out \u001B]8;;https://www.example.com\u0007my \uD83C\uDE00\u001B]8;;\u0007\n\u001B]8;;https://www.example.com\u0007\u001B[42mwebsite\u001B[49m\u001B]8;;\u0007, it \u001B[41mis\u001B[49m\n\u001B[41m\u001B]8;;https://www.example.com\u0007avery\uD83C\uDE00longwordt\u001B]8;;\u0007\u001B[49m\n\u001B[41m\u001B]8;;https://www.example.com\u0007hatneedstobebrok\u001B]8;;\u0007\u001B[49m\n\u001B[41m\u001B]8;;https://www.example.com\u0007enup\u001B]8;;\u0007\u001B[49m.'
  );
});

test('covers non-SGR/non-hyperlink ansi escapes', () => {
  assert.equal(
    wrapAnsi('Hello, \u001B[1D World!', 8),
    'Hello,\u001B[1D\nWorld!'
  );
  assert.equal(
    wrapAnsi('Hello, \u001B[1D World!', 8, {trim: false}),
    'Hello, \u001B[1D \nWorld!'
  );
});

test('normalizes CRLF newlines', () => {
  assert.equal(
    wrapAnsi('foobar\r\nfoobar\r\nfoobar\nfoobar', 3, {hard: true}),
    'foo\nbar\nfoo\nbar\nfoo\nbar\nfoo\nbar'
  );
  assert.equal(
    wrapAnsi('foo bar\r\nfoo bar\r\nfoo bar\nfoo bar', 3),
    'foo\nbar\nfoo\nbar\nfoo\nbar\nfoo\nbar'
  );
});

test('does not move a combining mark to the start of the next line', () => {
  assert.equal(wrapAnsi('พลัง', 2, {hard: true}), 'พลั\nง');
  assert.equal(wrapAnsi('नमस्ते', 3, {hard: true}), 'नम\nस्ते');
});

test('keeps a decomposed sequence whole after NFC normalization', () => {
  // U+FB1D decomposes to U+05D9 + U+05B4 during normalization, so the
  // wrap boundary used to fall between the base letter and its point
  assert.equal(wrapAnsi('!!!!\uFB1D!', 5, {hard: true}), '!!!!\u05D9\u05B4\n!');
  // No precomposed form exists for these combining marks either. NFC also
  // reorders them by canonical combining class (U+0323 before U+0301)
  assert.equal(
    wrapAnsi('abcdq\u0301\u0323x', 5, {hard: true}),
    'abcdq\u0323\u0301\nx'
  );
});

test('keeps emoji sequences whole when wrapping', () => {
  // ZWJ sequence
  assert.equal(
    wrapAnsi('ab\u{1F468}\u200D\u{1F469}\u200D\u{1F467}cd', 5, {hard: true}),
    'ab\u{1F468}\u200D\u{1F469}\u200D\u{1F467}c\nd'
  );
  // Flag pair
  assert.equal(
    wrapAnsi('ab\u{1F1F9}\u{1F1ED}cd', 5, {hard: true}),
    'ab\u{1F1F9}\u{1F1ED}c\nd'
  );
  // Skin tone modifier
  assert.equal(
    wrapAnsi('ab\u{1F44B}\u{1F3FD}cd', 5, {hard: true}),
    'ab\u{1F44B}\u{1F3FD}c\nd'
  );
});

test('keeps a combining mark with the space it attaches to', () => {
  // A mark written after a space is part of the space's cluster, so the row
  // break goes after it, not between the two: it used to be left alone on the
  // next row.
  assert.equal(
    wrapAnsi('한q\u0323x\u00E9 \u0323x', 6, {hard: true, trim: false}),
    '한q\u0323x\u00E9 \u0323\nx'
  );
  assert.equal(
    wrapAnsi('한q\u0323x\u00E9 \u0323x', 6, {hard: true}),
    '한q\u0323x\u00E9\nx'
  );
  assert.equal(
    wrapAnsi('aae\u0301 \u0301ya', 2, {hard: true, trim: false}),
    'aa\n\u00E9 \u0301\nya'
  );
  assert.equal(
    wrapAnsi('aae\u0301 \u0301ya', 2, {hard: true}),
    'aa\n\u00E9\nya'
  );
  assert.equal(
    wrapAnsi('a \u0301 b', 2, {hard: true, trim: false}),
    'a \u0301\n b'
  );
});

test('wraps the grapheme clusters of random text without splitting one', () => {
  const segmenter = new Intl.Segmenter(undefined, {granularity: 'grapheme'});
  const graphemes = (string: string): string[] =>
    [...segmenter.segment(string)].map(({segment}) => segment);

  const pieces = [
    'a',
    'q\u0323',
    '한',
    ' ',
    ' \u0301',
    '\u001B[31m',
    '\u001B[39m'
  ];
  let seed = 42;
  const random = (mod: number): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % mod;
  };

  for (let run = 0; run < 1000; run++) {
    let input = '';
    const length = 1 + random(8);
    for (let index = 0; index < length; index++) {
      input += pieces[random(pieces.length)] as string;
    }

    const columns = 2 + random(9);
    const result = wrapAnsi(input, columns, {hard: true, trim: false});

    assert.deepEqual(
      graphemes(stripVTControlCharacters(result).split('\n').join('')),
      graphemes(stripVTControlCharacters(input))
    );
  }
});

test('normalizes the visible text only, leaving escape sequences alone', () => {
  // The mark sits right after the `m` of the close code: normalizing it with
  // that `m` composes the two, and the escape is no longer read back as one.
  assert.equal(
    wrapAnsi('\u001B[1ma\u001B[22m\u0323a', 1),
    '\u001B[1ma\u001B[22m\u0323a'
  );
  assert.equal(
    wrapAnsi('\u001B[1maa\u001B[22m\u0323a', 1, {hard: true}),
    '\u001B[1ma\u001B[22m\n\u001B[1ma\u001B[22m\u0323\na'
  );
  // The visible text itself is still normalized
  assert.equal(wrapAnsi('a\u0301b', 1, {hard: true}), '\u00E1\nb');
});

test('wraps OSC-8 hyperlinks terminated with ST', () => {
  const open = '\u001B]8;;https://example.com/\u001B\\';
  const close = '\u001B]8;;\u001B\\';

  assert.equal(
    wrapAnsi(`${open}abcdefgh${close}`, 4, {hard: true}),
    `${open}abcd${close}\n${open}efgh${close}`
  );
  assert.equal(
    wrapAnsi(`${open}abcdefgh${close}`, 4, {wordWrap: false}),
    `${open}abcd${close}\n${open}efgh${close}`
  );
  assert.equal(
    wrapAnsi(`${open}abc${close}`, 4, {hard: true}),
    `${open}abc${close}`
  );
});
