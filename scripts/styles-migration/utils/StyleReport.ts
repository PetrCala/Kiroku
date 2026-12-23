/** Turns the result of `auditStyles.ts` into Markdown: the numbers, and the full lists. */
import type {
  InlineObject,
  Place,
  StyleAudit,
  StyleSheetKey,
  ValueMatch,
} from '../auditStyles';
import type {Equivalents} from './StyleCatalog';

/** Where a colour is written on purpose, so it isn't counted among the ones to move. */
const COLOR_EXCEPTIONS: Array<{pattern: RegExp; reason: string}> = [
  {
    pattern: /^src\/libs\/SessionColorPalettes\.ts$/,
    reason: 'saved palette data, keep',
  },
  {pattern: /^src\/languages\//, reason: 'example in a text, keep'},
  {pattern: /^src\/components\/KirokuLogo\//, reason: 'logo artwork, keep'},
  {pattern: /^src\/libs\/DataHandling\.ts$/, reason: 'names of palette steps'},
];

const NUMBER_AREAS = ['index', 'styleUtils', 'components'] as const;

function at({file, line}: Place): string {
  return `${file}:${line}`;
}

function code(text: string): string {
  return `\`${text.replace(/`/g, "'").replace(/\|/g, '\\|')}\``;
}

function toJson(value: unknown): string {
  const text = JSON.stringify(value) ?? 'undefined';
  return text.length > 220 ? `${text.slice(0, 220)}...` : text;
}

function table(header: string[], rows: Array<Array<string | number>>): string {
  if (rows.length === 0) {
    return 'None.';
  }
  return [
    `| ${header.join(' | ')} |`,
    `|${header.map(() => ' --- ').join('|')}|`,
    ...rows.map(row => `| ${row.join(' | ')} |`),
  ].join('\n');
}

function hasExact(equivalents: Equivalents | undefined): boolean {
  return (
    !!equivalents &&
    (equivalents.named.length > 0 || equivalents.helpers.length > 0)
  );
}

function describeEquivalents(equivalents: Equivalents | undefined): string {
  if (!equivalents) {
    return '';
  }
  const join = (names: string[]) => names.map(code).join(' + ');
  const parts = [
    ...equivalents.helpers.slice(0, 2).map(join),
    ...equivalents.named.map(code),
  ];
  if (parts.length > 0) {
    return parts.join(' or ');
  }
  return equivalents.mixed.length > 0
    ? `by value only: ${join(equivalents.mixed[0])}`
    : 'none';
}

function describeVariables(variables: ValueMatch[]): string {
  return variables
    .map(
      ({name, isScaled, kind}) =>
        `${code(name)} (${kind}, ${isScaled ? 'scaled, not exact' : 'unscaled'})`,
    )
    .join(', ');
}

/** Only variables made for the property: a line height of 16 has nothing to do with an icon size of 16. */
function getMatching(property: string, variables: ValueMatch[]): ValueMatch[] {
  const kind = property === 'lineHeight' ? 'line height' : 'font size';
  return variables.filter(variable => variable.kind === kind);
}

function countBy<T>(items: T[], getKey: (item: T) => string): string {
  const counts = new Map<string, number>();
  items.forEach(item => {
    const key = getKey(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => `${key} ${count}`)
    .join(', ');
}

function getColorException(file: string): string {
  return COLOR_EXCEPTIONS.find(({pattern}) => pattern.test(file))?.reason ?? '';
}

function isRawColor({kind, file}: {kind: string; file: string}): boolean {
  return kind !== 'transparent' && !getColorException(file);
}

function describeCounts(audit: StyleAudit): string {
  const labels: Partial<Record<keyof StyleAudit['counts'], string>> = {
    style: 'keys of index.ts',
    helper: 'helper classes',
    variable: 'variables',
    themeKey: 'theme keys',
    color: 'colors.ts entries',
    styleUtil: 'StyleUtils functions',
    font: 'font entries',
    declaration: 'other exports and types',
  };
  return table(
    ['What', 'Total', 'Used', 'Only by tests', 'Dead after another', 'Dead'],
    Object.entries(labels).map(([kind, label]) => {
      const counts = audit.counts[kind as keyof StyleAudit['counts']];
      const {used, test, chain, dead} = counts;
      return [label, used + test + chain + dead, used, test, chain, dead];
    }),
  );
}

function writeSummary(audit: StyleAudit): string {
  const {sizes, duplicates, styleSheets, inlineStyles, rawColors} = audit;
  const staticInline = inlineStyles.filter(({isStatic}) => isStatic);
  const countExact = (items: Array<InlineObject | StyleSheetKey>) =>
    items.filter(({equivalents}) => hasExact(equivalents)).length;
  const colors = rawColors.filter(isRawColor);
  const typography = audit.rawTypography.filter(({property}) =>
    /^(fontSize|lineHeight)$/.test(property),
  );
  const exactTypography = typography.filter(({property, variables}) =>
    getMatching(property, variables).some(({isScaled}) => !isScaled),
  );
  const scaledTypography = typography.filter(
    ({property, variables}) =>
      getMatching(property, variables).length > 0 &&
      getMatching(property, variables).every(({isScaled}) => isScaled),
  );
  const numbers = audit.rawNumbers.all;
  const countArea = (area: string) =>
    numbers.filter(number => number.area === area).length;
  const spacing = numbers.filter(
    ({group, value}) => group === 'spacing' && value !== 0,
  );
  const helpersByValue = new Map(
    audit.rawNumbers.byValue.map(({value, helpers}) => [value, helpers]),
  );
  const spacingWithHelper = spacing.filter(({value, property}) =>
    helpersByValue
      .get(value)
      ?.some(helper => helper.endsWith(` (${property})`)),
  );
  const inStyles = ({file}: Place) => file.startsWith('src/styles/');
  return [
    describeCounts(audit),
    '',
    table(
      ['Measure', 'Number'],
      [
        [
          'Lines under `src/styles` (code, commented-out code)',
          `${sizes.total.lines} (${sizes.total.codeLines}, ${sizes.total.commentedOutLines}) in ${sizes.files.length} files`,
        ],
        [
          'Groups of equal keys in index.ts',
          `${duplicates.keys.length} (${duplicates.keys.reduce((sum, {keys}) => sum + keys.length - 1, 0)} keys too many)`,
        ],
        [
          'Keys equal to one to three helper classes',
          duplicates.helperEquivalents.length,
        ],
        ['Pairs that differ in one property', audit.nearDuplicates.length],
        [
          'Groups of equal variables, colors.ts entries, theme keys',
          `${duplicates.variables.length}, ${duplicates.colors.length}, ${duplicates.themeKeys.length}`,
        ],
        [
          'Keys of local `StyleSheet.create` (with an exact equivalent)',
          `${styleSheets.length} in ${new Set(styleSheets.map(({file}) => file)).size} files (${countExact(styleSheets)})`,
        ],
        [
          'Inline style objects: static (with an exact equivalent), dynamic',
          `${staticInline.length} (${countExact(staticInline)}), ${inlineStyles.length - staticInline.length}`,
        ],
        [
          'Styles written out in more than one place in components',
          audit.repeatedStyles.length,
        ],
        ['`useAnimatedStyle` calls, skipped', audit.animatedStyles.length],
        [
          'Raw colours to move: in `src/styles`, in components',
          `${colors.filter(inStyles).length}, ${colors.filter(color => !inStyles(color)).length}`,
        ],
        [
          'Direct imports of `@styles/theme/colors` outside `src/styles`',
          audit.colorImports.length,
        ],
        [
          'Raw font sizes and line heights: in `src/styles`, in components',
          `${typography.filter(inStyles).length}, ${typography.filter(item => !inStyles(item)).length}`,
        ],
        [
          'Of those: with an exact variable, only with a scaled one',
          `${exactTypography.length}, ${scaledTypography.length}`,
        ],
        [
          'Raw spacing, sizes, radii: index.ts, StyleUtils, components',
          NUMBER_AREAS.map(countArea).join(', '),
        ],
        [
          'Raw spacing other than 0 (with a helper class for the same property and value)',
          `${spacing.length} (${spacingWithHelper.length})`,
        ],
      ],
    ),
  ].join('\n');
}

function writeUnused(audit: StyleAudit): string {
  const status = {
    dead: 'nothing uses it',
    chain: 'only dead code uses it',
    test: 'only tests use it',
  };
  return [
    '## b. Unused',
    '',
    describeCounts(audit),
    '',
    table(
      ['Kind', 'Name', 'Place', 'Why', 'Still named by', 'Read by a script'],
      audit.unused.map(entry => [
        entry.kind,
        code(entry.name),
        at(entry),
        status[entry.status],
        entry.usedBy.join(', '),
        entry.scripts.join(', '),
      ]),
    ),
    '',
    '### Whole style files that nothing imports, or that hold only dead code',
    '',
    table(
      ['Files', 'Imported'],
      audit.unusedModules.map(({files, isImported}) => [
        files.join(', '),
        isImported ? 'yes' : 'no',
      ]),
    ),
    '',
    '### Style keys read only by files the app never loads',
    '',
    table(
      ['Key', 'Files'],
      audit.onlyInUnloadedFiles.map(({id, files}) => [
        code(id),
        files.join(', '),
      ]),
    ),
    '',
    `Files no import leads to from the entry points: ${audit.unloadedFiles.join(', ') || 'none'}.`,
    '',
    '### Uses the check can only read in part',
    '',
    'A computed key, or an object that is passed on without its type. When one of these can reach a key, the key counts as used.',
    '',
    table(
      ['Place', 'Object', 'Text', 'Why'],
      audit.opaqueUses.map(use => [
        at(use),
        use.object,
        code(use.text),
        use.reason,
      ]),
    ),
    '',
    `Accesses without a type that carry the name of something listed above: ${audit.untypedUses.map(use => `${use.name} at ${at(use)}`).join(', ') || 'none'}.`,
  ].join('\n');
}

function writeDuplicates({duplicates, undefinedValues}: StyleAudit): string {
  const listGroups = (groups: StyleAudit['duplicates']['variables']) =>
    table(
      ['Names', 'Value', 'Kind'],
      groups.map(({names, value, kind}) => [
        names.map(code).join(', '),
        code(value),
        kind ?? '',
      ]),
    );
  return [
    '## c. Exact duplicates',
    '',
    'Equal on web, iOS and Android, in both themes and at every font scale. Equal in value only: whether two keys mean the same thing is a decision.',
    '',
    '### Keys of index.ts with the same value',
    '',
    table(
      ['Keys', 'Value in the dark theme on web'],
      duplicates.keys.map(({keys, value}) => [
        keys.map(({name, line}) => `${code(name)} (${line})`).join(', '),
        code(toJson(value)),
      ]),
    ),
    '',
    `Keys that look the same only at font scale 1: ${duplicates.keysAtScaleOneOnly.map(names => names.map(code).join(', ')).join('; ') || 'none'}.`,
    '',
    '### Keys that equal one to three helper classes',
    '',
    table(
      ['Key', 'Place', 'Helper classes'],
      duplicates.helperEquivalents.map(entry => [
        code(entry.name),
        at(entry),
        entry.helpers.map(names => names.map(code).join(' + ')).join(' or '),
      ]),
    ),
    '',
    `Helper classes with the same value: ${duplicates.helpers.map(names => names.map(code).join(', ')).join('; ') || 'none'}.`,
    '',
    `Helper classes replaced by a key of the same name: ${duplicates.shadowed.map(({name, by}) => `${code(name)} by ${code(by)}`).join(', ') || 'none'}.`,
    '',
    '### variables.ts: the same value at every scale, and the same kind by name',
    '',
    listGroups(duplicates.variables),
    '',
    '### theme/colors.ts',
    '',
    listGroups(duplicates.colors),
    '',
    '### Theme keys with the same value in both themes',
    '',
    listGroups(duplicates.themeKeys),
    '',
    '### Keys that set a property to `undefined`',
    '',
    'With `StyleSheet.create` these also clear an earlier style on web.',
    '',
    table(
      ['Key', 'Place', 'Properties'],
      undefinedValues.map(entry => [
        code(entry.name),
        at(entry),
        entry.properties.join(', '),
      ]),
    ),
  ].join('\n');
}

function writeComponents(audit: StyleAudit): string {
  const {styleSheets, inlineStyles} = audit;
  return [
    '## e. `StyleSheet.create` outside `src/styles`',
    '',
    `By file: ${countBy(styleSheets, ({file}) => file)}.`,
    '',
    table(
      ['Place', 'Key', 'Text', 'Exact equivalent'],
      styleSheets.map(entry => [
        at(entry),
        code(entry.key) + (entry.isUsed ? '' : ' (unused)'),
        code(entry.text),
        entry.isStatic
          ? describeEquivalents(entry.equivalents)
          : `dynamic: ${code(entry.reason ?? '')}`,
      ]),
    ),
    '',
    '## f. Inline style objects',
    '',
    `How they reach the prop: ${countBy(inlineStyles, ({route}) => route)}.`,
    '',
    '### Static: the same on every render, apart from the theme',
    '',
    table(
      ['Place', 'Prop', 'Text', 'Exact equivalent'],
      inlineStyles
        .filter(({isStatic}) => isStatic)
        .map(entry => [
          at(entry),
          entry.props.join(', '),
          code(entry.text),
          describeEquivalents(entry.equivalents),
        ]),
    ),
    '',
    '### Dynamic: with a value that is only known while the app runs',
    '',
    table(
      ['Place', 'Prop', 'Text', 'Depends on', 'Fixed properties'],
      inlineStyles
        .filter(({isStatic}) => !isStatic)
        .map(entry => [
          at(entry),
          entry.props.join(', '),
          code(entry.text),
          code(entry.reason ?? ''),
          (entry.staticProperties ?? []).map(code).join(', '),
        ]),
    ),
    '',
    '### Styles that components write out more than once',
    '',
    table(
      ['Times', 'Value in the dark theme on web', 'Places'],
      audit.repeatedStyles.map(({value, places}) => [
        places.length,
        code(toJson(value)),
        places.map(at).join(', '),
      ]),
    ),
    '',
    `\`useAnimatedStyle\` calls, not looked into: ${audit.animatedStyles.map(at).join(', ') || 'none'}.`,
  ].join('\n');
}

function writeValues(audit: StyleAudit): string {
  const {rawColors, rawTypography, rawNumbers} = audit;
  return [
    '## g. Raw colours outside `theme/colors.ts`',
    '',
    `By kind: ${countBy(rawColors, ({kind}) => kind)}.`,
    '',
    table(
      ['Place', 'Kind', 'Text', 'Given to', 'Same value', 'Note'],
      rawColors.map(color => [
        at(color),
        color.kind,
        code(color.text),
        color.target && code(color.target),
        [
          ...color.colors.map(name => code(`colors.${name}`)),
          ...color.themeKeys.map(name => code(`theme.${name}`)),
        ].join(', '),
        getColorException(color.file),
      ]),
    ),
    '',
    `Direct imports of \`@styles/theme/colors\` outside \`src/styles\`: ${audit.colorImports.map(at).join(', ') || 'none'}.`,
    '',
    '## h. Raw typography',
    '',
    `By property: ${countBy(rawTypography, ({property}) => property)}.`,
    '',
    'A scaled variable grows with the text size set on the phone, so it never equals a literal.',
    '',
    table(
      ['Place', 'Property', 'Text', 'Variables with this number'],
      rawTypography.map(entry => [
        at(entry),
        entry.property,
        code(entry.text),
        /^(fontSize|lineHeight)$/.test(entry.property)
          ? describeVariables(getMatching(entry.property, entry.variables))
          : '',
      ]),
    ),
    '',
    '## i. Raw spacing, sizes, positions, radii and border widths',
    '',
    ...NUMBER_AREAS.map(
      area =>
        `- ${area}: ${countBy(
          rawNumbers.all.filter(number => number.area === area),
          ({group}) => group,
        )}`,
    ),
    '',
    '### By value',
    '',
    table(
      [
        'Value',
        'index.ts',
        'StyleUtils',
        'Components',
        'Properties',
        'Helper classes',
        'Variables',
      ],
      rawNumbers.byValue.map(entry => [
        entry.value,
        entry.index,
        entry.styleUtils,
        entry.components,
        Object.entries(entry.properties)
          .sort((a, b) => b[1] - a[1])
          .map(([property, count]) => `${property} ${count}`)
          .join(', '),
        entry.helpers.join(', '),
        describeVariables(entry.variables),
      ]),
    ),
    '',
    '### Every place',
    '',
    ...NUMBER_AREAS.flatMap(area => [
      `#### ${area}`,
      '',
      ...rawNumbers.byValue.flatMap(({value}) => {
        const places = rawNumbers.all.filter(
          number => number.area === area && number.value === value,
        );
        return places.length > 0
          ? [
              `- ${value}: ${places
                .map(
                  place =>
                    `${place.property} ${area === 'index' ? place.line : at(place)}${place.isPartial ? ' (part of a sum)' : ''}`,
                )
                .join(', ')}`,
            ]
          : [];
      }),
      '',
    ]),
  ].join('\n');
}

function writeAccess({access}: StyleAudit): string {
  const list = (imports: StyleAudit['access']['imports']) =>
    table(
      ['Place', 'Module', 'Names'],
      imports.map(entry => [
        at(entry),
        code(entry.module),
        entry.names.join(', '),
      ]),
    );
  return [
    '## j. How components reach the system',
    '',
    `Files that call each hook: ${Object.entries(access.hooks)
      .map(([name, count]) => `\`${name}\` ${count}`)
      .join(', ')}.`,
    '',
    `Direct imports by module: ${countBy(access.imports, ({module}) => module)}.`,
    '',
    '### Past the hooks: the styles, themes, colours or `StyleUtils` themselves',
    '',
    list(access.bypasses),
    '',
    '### Every direct import',
    '',
    list(access.imports),
  ].join('\n');
}

function writeStyleReport(audit: StyleAudit): {
  summary: string;
  report: string;
} {
  const summary = writeSummary(audit);
  const {files, total} = audit.sizes;
  const report = [
    '# Style audit',
    '',
    'Written by `bun scripts/styles-migration/auditStyles.ts`. Line numbers belong to the checkout it ran on.',
    '',
    summary,
    '',
    '## a. Size of the files under `src/styles`',
    '',
    table(
      ['File', 'Lines', 'Code', 'Commented-out code', 'Keys or exports'],
      [
        ...files.map(entry => [
          entry.file,
          entry.lines,
          entry.codeLines,
          entry.commentedOutLines.length > 0
            ? `${entry.commentedOutLines.length} (lines ${entry.commentedOutLines.join(', ')})`
            : 0,
          entry.entries,
        ]),
        [
          'Total',
          total.lines,
          total.codeLines,
          total.commentedOutLines,
          total.entries,
        ],
      ],
    ),
    '',
    writeUnused(audit),
    '',
    writeDuplicates(audit),
    '',
    '## d. Keys that differ in one property',
    '',
    'Pairs of static keys of index.ts that share at least two other properties.',
    '',
    table(
      ['Keys', 'Property', 'First', 'Second', 'Shared properties'],
      audit.nearDuplicates.map(({keys, property, values, shared}) => [
        keys.map(code).join(', '),
        property,
        code(values[0]),
        code(values[1]),
        shared,
      ]),
    ),
    '',
    writeComponents(audit),
    '',
    writeValues(audit),
    '',
    writeAccess(audit),
    '',
  ].join('\n');
  return {summary, report};
}

export default writeStyleReport;
