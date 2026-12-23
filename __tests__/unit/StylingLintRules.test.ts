/**
 * @jest-environment node
 */
/* eslint-disable no-template-curly-in-string -- the strings are code to lint, template literals included */

/**
 * The styling rules of eslint.config.mjs, run through `bun lint` the way CI runs them.
 *
 * Two things break without a sound there: a selector that stops matching, and a config block that replaces the options of an earlier one and
 * drops a rule. So this lints a few lines as if they stood in a component, in the style files, and in the files with an exception.
 */
import {spawn} from 'child_process';
import path from 'path';

const ROOT = path.resolve(__dirname, '../..');

const RULES = {
  colour: "Don't write a raw colour",
  size: "Don't write a font size",
  sheet: "Don't create a style sheet",
  inline: "Don't write a style object",
  colorsImport: 'Do not import colors directly',
  themeImport: 'Do not import themes directly',
  textImport: "For 'Text', please use",
  enum: "Please don't declare enums",
} as const;

type RuleName = keyof typeof RULES;

type LintMessage = {line: number; message: string};

/** A line of code and the rules it breaks. One name per report, so a rule can be there twice. */
type Line = [code: string, ...broken: RuleName[]];

/** Lints the lines as one file at that path, which doesn't have to exist, and returns them with the rules that were reported. */
async function lint(file: string, lines: Line[]): Promise<Line[]> {
  const output = await new Promise<string>((resolve, reject) => {
    const linter = spawn(
      process.execPath,
      [
        'lint',
        '--no-script',
        '--no-type-aware',
        '--format=json',
        '--stdin',
        `--stdin-filename=${file}`,
      ],
      {cwd: ROOT},
    );
    let stdout = '';
    linter.stdout.on('data', chunk => {
      stdout += String(chunk);
    });
    linter.on('error', reject);
    linter.on('close', () => resolve(stdout));
    linter.stdin.end(lines.map(([code]) => code).join('\n'));
  });

  const [{messages}] = JSON.parse(output) as [{messages: LintMessage[]}];
  return lines.map(([code], index) => {
    const reported = messages
      .filter(({line}) => line === index + 1)
      .flatMap(({message}) =>
        (Object.keys(RULES) as RuleName[]).filter(name =>
          message.includes(RULES[name]),
        ),
      );
    return [code, ...reported];
  });
}

/** What every file has to keep, whatever else its block allows. */
const EVERYWHERE: Line[] = [
  ["import {Text} from 'react-native';", 'textImport'],
  ["import light from '@styles/theme/themes/light';", 'themeImport'],
  ['enum Unit {A}', 'enum'],
];

const COMPONENT: Line[] = [
  ...EVERYWHERE,

  // Colours
  ["const a1 = '#F5C400';", 'colour'],
  ["const a2 = '1px solid #fff';", 'colour'],
  ["const a3 = '0 1px 2px rgba(0, 0, 0, 0.2)';", 'colour'],
  ['const a4 = `0 0 1px hsla(0, 0%, 0%, ${opacity})`;', 'colour'],
  ['const a5 = <Stop stopColor="#FFFFFF" />;', 'colour'],
  ["const a6 = 'transparent';"],
  ['const a7 = `rgba(${red}, ${green}, ${blue}, 0.5)`;'],
  ["const a8 = 'https://kiroku.cz/faq#added';"],
  ["const a9 = 'kiroku#1234';"],

  // Font sizes and line heights
  ['const b1 = {fontSize: 13, lineHeight: 1.5};', 'size', 'size'],
  ['const b2 = {fontSize: isBig ? 13 : variables.fontSizeNormal};', 'size'],
  ['const b3 = <Text fontSize={13} />;', 'size'],
  ['const b4 = StyleUtils.getFontSizeStyle(13);', 'size'],
  ['const b5 = {fontSize: variables.fontSizeNormal, lineHeight: undefined};'],
  ['const b6 = <Text fontSize={variables.fontSizeNormal} width={13} />;'],

  // Local style sheets
  ['const c1 = StyleSheet.create({});', 'sheet'],
  ['const c2 = StyleSheet.flatten(style);'],

  // Inline styles
  ['const d1 = <View style={{flex: 1}} />;', 'inline'],
  ['const d2 = <View titleStyles={[styles.a, on && {flex: 1}]} />;', 'inline'],
  [
    'const d3 = <View style={on ? {flex: 1} : [{flex: 2}]} />;',
    'inline',
    'inline',
  ],
  ['const d4 = <View style={({pressed}) => ({opacity: 1})} />;', 'inline'],
  [
    'const d5 = <View style={{shadowOffset: {width: 0, height: 1}}} />;',
    'inline',
  ],
  ['const d6 = rows.map(() => <View style={{flex: 1}} />);', 'inline'],
  ['const d7 = <View style={StyleSheet.flatten([{flex: 1}])} />;', 'inline'],
  ['const d8 = <View style={[styles.a, on && styles.b]} />;'],
  ['const d9 = <View style={[StyleUtils.getBarStyle({width: 1})]} />;'],
  ['const d10 = <View hitSlop={{top: 8}} />;'],

  // The palette itself
  ["import colors from '@styles/theme/colors';", 'colorsImport'],
  ["import relative from '../styles/theme/colors';", 'colorsImport'],
];

// `bun lint` needs the Bun that runs these tests. On Jest there is none to ask.
const describeOnBun = process.versions.bun ? describe : describe.skip;

describeOnBun('styling lint rules', () => {
  it.each<[string, string, Line[]]>([
    ['a component', 'src/components/Fixture.tsx', COMPONENT],
    [
      'the style sheet',
      'src/styles/index.ts',
      [
        ...EVERYWHERE,
        ["const shadow = 'rgba(0, 0, 0, 0.2)';", 'colour'],
        ['const a = StyleSheet.create({b: {fontSize: 13}});', 'size'],
        ["import colors from '@styles/theme/colors';"],
      ],
    ],
    [
      'the variables',
      'src/styles/variables.ts',
      [
        ...EVERYWHERE,
        ["const shadow = 'rgba(0, 0, 0, 0.2)';", 'colour'],
        ['const a = {fontSize: 13, lineHeight: 16};'],
      ],
    ],
    [
      'the palette',
      'src/styles/theme/colors.ts',
      [
        ...EVERYWHERE,
        ["const yellow = '#F5C400';"],
        ['const a = {fontSize: 13};', 'size'],
      ],
    ],
    [
      'the logo',
      'src/components/KirokuLogo/Fixture.tsx',
      [
        ...EVERYWHERE,
        ['const a = <Path fill="#F5C400" />;'],
        ['const b = <View style={{flex: 1}} />;', 'inline'],
        ["import colors from '@styles/theme/colors';", 'colorsImport'],
      ],
    ],
    [
      'the saved palettes',
      'src/libs/SessionColorPalettes.ts',
      [
        ...EVERYWHERE,
        ["const green = '#008000';"],
        ["import {sessionPaletteColors} from '@styles/theme/colors';"],
      ],
    ],
    [
      'a mock',
      'src/hooks/__mocks__/useFixture.tsx',
      [
        ...EVERYWHERE,
        ["const a = <View style={{color: '#fff', fontSize: 13}} />;"],
      ],
    ],
  ])(
    'reports what it should in %s',
    async (_place, file, lines) => {
      expect(await lint(file, lines)).toEqual(lines);
      // Starting the linter takes a second or two, and far longer on a busy machine.
    },
    60000,
  );
});
