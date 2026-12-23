/* eslint-disable @typescript-eslint/naming-convention -- the tables are keyed by files and pieces of code */
/** What each step of `migrate.ts` changes. Texts are matched exactly, so a place that changed on a later master is reported, not guessed. */

type Patch = {
  file: string;
  find: string;
  replace: string;
  /** How many places in the file hold `find`. Default 1. */
  count?: number;
  /** Only while the file holds this text, for places that a later step takes away. */
  when?: string;
};

/** Lines that go in front of a text that is in the file once. */
type Insertion = {file: string; before: string; text: string};

/** Imports a file needs once a step is done with it. */
type ImportSpec = {file: string; name: string; from: string};

/** One property of one style in `src/styles/index.ts`: key, property, old text, new text. */
type StyleValue = readonly [
  key: string,
  property: string,
  from: string,
  to: string,
];

/**
 * What happens to the comment above a style that goes away.
 *  - `drop`: there is none, or it says what the helper class says.
 *  - `stay`: it is about the styles below as well, so it stays where it is.
 *  - `use`: it moves to the place that uses the style.
 */
type CommentRule = 'drop' | 'stay' | 'use';

type Merge = {
  /** The styles that go away. */
  from: string[];
  /** What the app uses instead, in order. */
  to: string[];
  /** The style doesn't exist yet: the first of `from` takes the name and keeps its place. */
  isNew?: boolean;
  comment?: CommentRule;
};

type LocalStyle = {
  /** The name in `staticStyles`. */
  to?: string;
  /** Helper classes and existing styles that say the same, used instead of a new style. */
  use?: string[];
  /** Colours that the component adds inline next to the style: property and theme key. They move into the style. */
  colors?: Record<string, string>;
  /** Comment lines for the new style. Default: the ones it has. */
  comment?: string[];
  commentRule?: CommentRule;
};

type LocalSheet = {
  file: string;
  /** The constant that holds the styles. */
  sheet: string;
  styles: Record<string, LocalStyle>;
  /** Texts in the values, such as a constant of the component, and what they become. */
  replace?: Record<string, string>;
  /** Constants that only the sheet read. */
  constants?: string[];
  before?: Array<Omit<Patch, 'file'>>;
  after?: Array<Omit<Patch, 'file'>>;
};

// ---------------------------------------------------------------- comments

const COMMENT_PATCHES: Patch[] = [
  ...[
    "// import addOutlineWidth from './utils/addOutlineWidth';\n",
    "// import objectFit from './utils/objectFit';\n// import optionAlternateTextPlatformStyles from './utils/optionAlternateTextPlatformStyles';\n",
    "// import textDecorationLine from './utils/textDecorationLine';\n// import textUnderline from './utils/textUnderline';\n",
    `// const picker = (theme: ThemeColors) =>
//   ({
//     backgroundColor: theme.transparent,
//     color: theme.text,
//     ...FontUtils.fontFamily.platform.EXP_NEUE,
//     fontSize: variables.fontSizeNormal,
//     lineHeight: variables.fontSizeNormalHeight,
//     paddingBottom: 8,
//     paddingTop: 23,
//     paddingLeft: 0,
//     paddingRight: 25,
//     height: variables.inputHeight,
//     borderWidth: 0,
//     textAlign: 'left',
//   }) satisfies TextStyle;

`,
    `// const modalNavigatorContainer = (isSmallScreenWidth: boolean) =>
//   ({
//     position: 'absolute',
//     width: isSmallScreenWidth ? '100%' : variables.sideBarWidth,
//     height: '100%',
//   }) satisfies ViewStyle;

`,
    '    // ...textUnderline,\n    // ...objectFit,\n    // ...textDecorationLine,\n',
    '      // transform: `rotate(180deg)`,\n',
    '      // opacity: 0.8,\n',
  ].map(find => ({file: 'src/styles/index.ts', find, replace: ''})),
  {
    file: 'src/styles/theme/colors.ts',
    find: "  // yellowHover: '#FFFF66',\n  // yellowPressed: '#FFFF7A',\n  // yellowStrong: '#FCF50F',\n",
    replace: '',
  },
  {
    file: 'src/styles/theme/colors.ts',
    find: "  // productDark100: '#010409', // black\n",
    replace: '',
  },
  {
    file: 'src/styles/theme/colors.ts',
    find: ` * DO NOT import colors.js into files. Use the theme switching hooks and HOCs instead.
 * For functional components, you can use the \`useTheme\` and \`useThemeStyles\` hooks
 * For class components, you can use the \`withTheme\` and \`withThemeStyles\` HOCs
`,
    replace:
      ' * DO NOT import colors.ts into components. Use the `useTheme` and `useThemeStyles` hooks instead.\n',
  },
  {
    file: 'src/styles/utils/index.ts',
    find: '  // getFileExtensionColorCode,\n',
    replace: '',
  },
  {
    file: 'src/styles/utils/index.ts',
    find: '      // selectedDayBackgroundColor: theme.selectedDayBackground,\n      // selectedDayTextColor: theme.selectedDayTextColor,\n',
    replace: '',
  },
];

/** Entries of `FontUtils` that nothing reads, on every platform and in the type. */
const DEAD_FONTS = [
  'SYSTEM',
  'MONOSPACE_BOLD',
  'EXP_NEUE_ITALIC',
  'EXP_NEUE_BOLD_ITALIC',
  'EXP_NEW_KANSAS_MEDIUM_ITALIC',
];
const FONT_FILES = [
  'src/styles/utils/FontUtils/fontFamily/multiFontFamily/index.ts',
  'src/styles/utils/FontUtils/fontFamily/singleFontFamily/index.ts',
  'src/styles/utils/FontUtils/fontFamily/types.ts',
];
const DEAD_TYPES = {
  file: 'src/styles/utils/types.ts',
  names: ['WorkspaceColorStyle', 'EreceiptColorStyle'],
};

// ------------------------------------------------------------------- split

/**
 * Styles that must not go through `StyleSheet.create`, with the reason as the comment above them. On web a created style becomes a class, and
 * a rule of the page with a stronger selector beats a class but not an inline style.
 */
const PLAIN_STYLES: Array<{comment: string[]; keys: string[]}> = [
  {
    comment: [
      'These set a shadow or an outline on something that can have the focus. On',
      'web the page has a rule for the focus ring (web/index.html) that beats a',
      'created style, so the ring would replace the shadow, or show where it',
      "doesn't today.",
    ],
    keys: [
      'boxShadowNone',
      'devMenuButton',
      'floatingActionButton',
      'noSelect',
      'sessionFeedNewButton',
      'textInputDesktop',
    ],
  },
  {
    comment: [
      "The browser's rules for a filled-in field would beat a created style.",
    ],
    keys: ['textInputDisabled'],
  },
  {
    comment: [
      "On web a plain object can't say box-none, so this does nothing there. As a",
      'created style it would let clicks through.',
    ],
    keys: ['pointerEventsBoxNone'],
  },
  {
    comment: ['A group of styles, not a style.'],
    keys: ['offlineFeedback'],
  },
];

/**
 * Places where a created style would lose to one before it: on web a specific property of a created style (`paddingVertical`,
 * `borderTopLeftRadius`) beats a general one (`padding`), and an inline style beats every created one, whatever the order in the list.
 */
const SPLIT_PATCHES: Patch[] = [
  {
    file: 'src/components/Button/index.tsx',
    find: `        style={[
          styles.button,
`,
    replace: `        // Flattened because \`innerStyles\` may set \`padding\`: on web that loses to
        // the button's own \`paddingVertical\` when both are created styles.
        style={StyleSheet.flatten([
          styles.button,
`,
  },
  {
    file: 'src/components/Button/index.tsx',
    find: `          link && styles.bgTransparent,
          style,
        ]}
        hoverStyle={[`,
    replace: `          link && styles.bgTransparent,
          style,
        ])}
        hoverStyle={[`,
  },
  {
    file: 'src/components/Checkbox.tsx',
    find: `      style={[
        StyleUtils.getCheckboxPressableStyle(containerBorderRadius + 2),
        style,
      ]} // to align outline on focus, border-radius of pressable should be 2px more than Checkbox
`,
    replace: `      // Flattened because \`style\` may set the padding of one side: on web that
      // loses to the padding set here when it's a created style
      style={StyleSheet.flatten([
        StyleUtils.getCheckboxPressableStyle(containerBorderRadius + 2),
        style,
      ])} // to align outline on focus, border-radius of pressable should be 2px more than Checkbox
`,
  },
];

const SPLIT_IMPORTS: ImportSpec[] = [
  {
    file: 'src/components/Button/index.tsx',
    name: '{StyleSheet}',
    from: 'react-native',
  },
  {
    file: 'src/components/Checkbox.tsx',
    name: '{StyleSheet}',
    from: 'react-native',
  },
];

// ------------------------------------------------------------------- merge

const MERGES: Merge[] = [
  // One name for two copies.
  {
    from: ['supporterPlanRadioOuter', 'sessionVisibilityChoiceRing'],
    to: ['radioButton'],
    isNew: true,
  },
  {
    from: ['supporterPlanRadioInner', 'sessionVisibilityChoiceDot'],
    to: ['radioButtonDot'],
    isNew: true,
  },
  {
    from: ['supporterPlanRadioOuterSelected'],
    to: ['radioButtonSelected'],
    isNew: true,
  },
  {
    from: ['supporterCtaText', 'tipJarCtaText'],
    to: ['textOnBrand'],
    isNew: true,
  },
  {
    from: ['servingStepperLabel', 'sessionDrinkStripLabel'],
    to: ['microCapsLabel'],
    isNew: true,
  },
  // Copies of a style that exists.
  {from: ['paletteWeekPreviewSurface'], to: ['appBG']},
  {from: ['generalSectionTitle'], to: ['textStrong']},
  {from: ['avatar'], to: ['avatarNormal']},
  {from: ['tipJarReceiptNote'], to: ['tipJarFinePrint']},
  {from: ['sidebarLinkActiveText'], to: ['sidebarLinkText']},
  {
    from: ['sessionsCalendarCompactSkeletonNavButton'],
    to: ['periodHeaderNavButtonGap'],
  },
  {
    from: ['tipJarTierNameSelected', 'sessionTabTextActive'],
    to: ['textPlainColor'],
  },
  // Helper classes under another name.
  {from: ['avatarMargin'], to: ['mr3']},
  {from: ['avatarMarginChat'], to: ['mr0']},
  {from: ['avatarMarginSmall', 'avatarMarginSmaller'], to: ['mr2']},
  {from: ['colorPaletteEditButton'], to: ['ph4']},
  {from: ['supporterBadgePill'], to: ['ml0'], comment: 'stay'},
  {from: ['sessionFeedPhotoScale'], to: ['mt1Half'], comment: 'use'},
  {from: ['sessionVisibilityChoices'], to: ['gap2'], comment: 'stay'},
  {from: ['periodHeaderCaret'], to: ['ml1'], comment: 'use'},
  {from: ['sessionsCalendarWeekCellBlank'], to: ['flex1']},
  {from: ['swipeRow'], to: ['overflowHidden'], comment: 'stay'},
  {from: ['sessionNumberLabels'], to: ['flexShrink0', 'ml2']},
  {from: ['sessionNumberPieceClip'], to: ['flex1', 'overflowHidden']},
  {
    from: ['sessionFeedNameRow'],
    to: ['flexRow', 'alignItemsCenter', 'gap2'],
    comment: 'use',
  },
  {
    from: ['signInProviderButtonContent'],
    to: ['flexRow', 'alignItemsCenter', 'gap2'],
  },
  {from: ['sessionPeopleAvatars'], to: ['flexRow', 'alignItemsCenter']},
  {from: ['sessionMenuHeader'], to: ['ph5', 'pb3']},
  {from: ['feedIntroBody'], to: ['ph5', 'pt5', 'pb2']},
  {from: ['feedIntroFooter'], to: ['ph5', 'pt4', 'gap3']},
  {
    from: ['menuItemRowFlex'],
    to: ['flexRow', 'justifyContentBetween', 'alignItemsCenter'],
  },
  {
    from: ['sessionsCalendarHeader'],
    to: ['flex1', 'ph1'],
    comment: 'use',
  },
  {
    from: ['sessionsCalendarDayNameCell'],
    to: ['flex1', 'alignItemsCenter'],
  },
];

/** What the merges leave behind: a comment that names a style that went away, a choice between two equal styles, a size without a use. */
const MERGE_PATCHES: Patch[] = [
  {
    file: 'src/components/SelectionList/RadioListItem.tsx',
    find: 'isFocused ? styles.sidebarLinkText : styles.sidebarLinkText,',
    replace: 'styles.sidebarLinkText,',
  },
  {
    file: 'src/styles/variables.ts',
    find: '  avatarChatSpacing: 12,\n',
    replace: '',
  },
  {
    file: 'src/styles/index.ts',
    find: `    // adjust its defaults \u2014 reset the built-in left margin, fix on-brand text
    // contrast, and anchor the floating best-value tag to the plan card.
`,
    replace: `    // adjust its defaults: fix on-brand text contrast, and anchor the floating
    // best-value tag to the plan card.
`,
  },
];

// ------------------------------------------------------------------ tokens

const VARIABLES = 'src/styles/variables.ts';
const COLORS = 'src/styles/theme/colors.ts';
const VARIABLES_END = '} as const;\n';

const TOKEN_INSERTIONS: Insertion[] = [
  {
    file: VARIABLES,
    before: VARIABLES_END,
    text: `
  // The least a button gives a finger to hit, in both directions.
  touchTargetSize: 44,
`,
  },
  {
    file: VARIABLES,
    before: VARIABLES_END,
    text: `
  // Text that keeps its size whatever text size is set on the phone. Don't swap
  // these for \`fontSize*\` or \`lineHeight*\` entries with the same number: most
  // of those grow with the setting.
  headerEnvBadgeFontSize: 7,
  countBadgeFontSize: 11,
  filterPillFontSize: 13,
  sectionTitleFontSize: 13,
  topTabBarLabelFontSize: 14,
  dateSelectorTitleFontSize: 17,
  signInProviderButtonFontSize: 17,
  drinkWheelRowNameFontSize: 21,
  joinSessionCodeInputFontSize: 24,
  kpiValueFontSize: 24,
  sessionsCalendarDayLabelLineHeight: 10,
  bottomTabBarLabelLineHeight: 14,
  captureChipDetailLineHeight: 14,
  microCapsLabelLineHeight: 14,
  captureChipTextLineHeight: 16,
  sectionTitleLineHeight: 16,
  sessionDrinkRowDetailLineHeight: 17,
  drinkWheelRowNameLineHeight: 26,
  kpiValueLineHeight: 28,
  sessionJoinCodeLineHeight: 44,
  // For the helper class \`lh16\`, which is named by its number as well.
  fixedLineHeight16: 16,
`,
  },
  {
    file: COLORS,
    before: '  // Dark Mode Theme Colors\n',
    text: `  gray: '#808080',
  // Too faint to see. On a view it's enough to catch a touch.
  nearlyTransparent: 'rgba(0, 0, 0, 0.005)',

  // Google's sign-in button, as their guidelines want it
  googleButtonBorder: '#DADCE0',
  googleButtonText: '#1F1F1F',

`,
  },
  {
    file: COLORS,
    before: 'export {sessionPaletteColors',
    text: `// The hairline rim of the round floating button: the ink on its yellow, at
// 14%, so it keeps an edge where what's behind it is pale or amber.
const FLOATING_ACTION_BUTTON_RIM = 'inset 0 0 0 1px rgba(31, 35, 41, 0.14)';

/** Values for \`boxShadow\`, the same in both themes. */
const shadows = {
  // The rim, then a tight shadow under a soft one.
  floatingActionButton: \`\${FLOATING_ACTION_BUTTON_RIM}, 0 1px 3px rgba(0, 0, 0, 0.2), 0 6px 16px rgba(0, 0, 0, 0.24)\`,
  floatingActionButtonRim: FLOATING_ACTION_BUTTON_RIM,
  devMenuButton: '0 2px 8px rgba(0, 0, 0, 0.2)',
  feedIntroPreview: '0 8px 32px rgba(0, 0, 0, 0.12)',
  modal: '0px 0px 5px 5px rgba(0, 0, 0, 0.1)',
  popoverMenu: '0px 4px 12px 0px rgba(0, 0, 0, 0.06)',
  sessionFeedNewButton: '0 4px 12px rgba(0, 0, 0, 0.16)',
  toast: '0 8px 24px rgba(0, 0, 0, 0.45)',
} satisfies Record<string, string>;

`,
  },
  {
    file: 'src/styles/theme/types.ts',
    before: '\n  // Whatever lies on a photo.',
    text: `  black: Color;
  iconMenuBack: Color;
  /** Behind the picture at the top of a confirmation. */
  confirmImageBG: Color;
  /** The weekly trend line, darker than the bars under it. */
  chartTrendLine: Color;
  /** Can't be seen, but a view with it catches touches. */
  nearlyTransparent: Color;
  /** Google's guidelines set these two for their button on white. */
  googleButtonBorder: Color;
  googleButtonText: Color;
`,
  },
  ...['dark', 'light'].map(theme => ({
    file: `src/styles/theme/themes/${theme}.ts`,
    before: '  photoScrim: ',
    text: `  black: colors.black,
  iconMenuBack: colors.gray,
  confirmImageBG: colors.pink800,
  chartTrendLine: colors.yellow600,
  nearlyTransparent: colors.nearlyTransparent,
  googleButtonBorder: colors.googleButtonBorder,
  googleButtonText: colors.googleButtonText,
`,
  })),
];

const RIM = 'FLOATING_ACTION_BUTTON_RIM';

const TOKEN_VALUES: StyleValue[] = [
  // Shadows
  [
    'floatingActionButton',
    'boxShadow',
    `\`\${${RIM}}, 0 1px 3px rgba(0, 0, 0, 0.2), 0 6px 16px rgba(0, 0, 0, 0.24)\``,
    'shadows.floatingActionButton',
  ],
  ...[
    'floatingActionButtonGlassOverlay',
    'floatingActionButtonGlassTint',
    'floatingActionButtonPressed',
  ].map(
    key => [key, 'boxShadow', RIM, 'shadows.floatingActionButtonRim'] as const,
  ),
  [
    'devMenuButton',
    'boxShadow',
    "'0 2px 8px rgba(0, 0, 0, 0.2)'",
    'shadows.devMenuButton',
  ],
  [
    'sessionFeedNewButton',
    'boxShadow',
    "'0 4px 12px rgba(0, 0, 0, 0.16)'",
    'shadows.sessionFeedNewButton',
  ],
  [
    'feedIntroPreviewSheet',
    'boxShadow',
    "'0 8px 32px rgba(0, 0, 0, 0.12)'",
    'shadows.feedIntroPreview',
  ],
  ...['sessionToast', 'deletedSessionBar'].map(
    key =>
      [
        key,
        'boxShadow',
        "'0 8px 24px rgba(0, 0, 0, 0.45)'",
        'shadows.toast',
      ] as const,
  ),
  // Colours
  ['colorPickerThumb', 'borderColor', "'#FFFFFF'", 'theme.white'],
  ['colorPickerThumb', 'shadowColor', "'#000000'", 'theme.shadow'],
  ['modalBackdrop', 'backgroundColor', "'black'", 'theme.black'],
  ['appleSignInButton', 'backgroundColor', "'#000000'", 'theme.black'],
  ['appleSignInButtonLabel', 'color', "'#FFFFFF'", 'theme.white'],
  ['googleSignInButton', 'backgroundColor', "'#FFFFFF'", 'theme.white'],
  [
    'googleSignInButton',
    'borderColor',
    "'#DADCE0'",
    'theme.googleButtonBorder',
  ],
  ['googleSignInButtonLabel', 'color', "'#1F1F1F'", 'theme.googleButtonText'],
  // Type
  ['headerEnvBadgeText', 'fontSize', '7', 'variables.headerEnvBadgeFontSize'],
  ['sectionTitle', 'fontSize', '13', 'variables.sectionTitleFontSize'],
  ['sectionTitle', 'lineHeight', '16', 'variables.sectionTitleLineHeight'],
  ['sectionTitleSimple', 'fontSize', '13', 'variables.sectionTitleFontSize'],
  [
    'sectionTitleSimple',
    'lineHeight',
    '16',
    'variables.sectionTitleLineHeight',
  ],
  [
    'signInProviderButtonLabel',
    'fontSize',
    '17',
    'variables.signInProviderButtonFontSize',
  ],
  [
    'drinkWheelRowName',
    'fontSize',
    '21',
    'variables.drinkWheelRowNameFontSize',
  ],
  [
    'drinkWheelRowName',
    'lineHeight',
    '26',
    'variables.drinkWheelRowNameLineHeight',
  ],
  [
    'bottomTabBarLabel',
    'lineHeight',
    '14',
    'variables.bottomTabBarLabelLineHeight',
  ],
  ...['microCapsLabel', 'captureSheetLabel'].map(
    key =>
      [key, 'lineHeight', '14', 'variables.microCapsLabelLineHeight'] as const,
  ),
  [
    'captureChipDetail',
    'lineHeight',
    '14',
    'variables.captureChipDetailLineHeight',
  ],
  [
    'captureChipText',
    'lineHeight',
    '16',
    'variables.captureChipTextLineHeight',
  ],
  [
    'sessionDrinkRowDetail',
    'lineHeight',
    '17',
    'variables.sessionDrinkRowDetailLineHeight',
  ],
  [
    'sessionJoinCode',
    'lineHeight',
    '44',
    'variables.sessionJoinCodeLineHeight',
  ],
  ['lh16', 'lineHeight', '16', 'variables.fixedLineHeight16'],
  // The touch target of the buttons drawn at its size, and the room a row leaves for one
  ['paletteBandChip', 'width', '44', 'variables.touchTargetSize'],
  ['paletteBandChip', 'height', '44', 'variables.touchTargetSize'],
  ['paletteBandChip', 'borderRadius', '22', 'variables.touchTargetSize / 2'],
  ['sessionFeedWho', 'paddingRight', '44', 'variables.touchTargetSize'],
  ['sessionFeedMenuButton', 'width', '44', 'variables.touchTargetSize'],
  ['sessionFeedMenuButton', 'height', '44', 'variables.touchTargetSize'],
  ['sessionFeedNewButton', 'height', '44', 'variables.touchTargetSize'],
  [
    'sessionFeedNewButton',
    'borderRadius',
    '22',
    'variables.touchTargetSize / 2',
  ],
  ['sessionFeedBackToTop', 'height', '44', 'variables.touchTargetSize'],
  ['servingStepperButton', 'height', '44', 'variables.touchTargetSize'],
  ['sessionRowMenuButton', 'width', '44', 'variables.touchTargetSize'],
  ['sessionToastAction', 'minHeight', '44', 'variables.touchTargetSize'],
  ['deletedSessionBar', 'minHeight', '44', 'variables.touchTargetSize'],
];

const LIVE_DOTS = [
  {file: 'src/components/Info/HomeBanner.tsx', name: 'DOT_SIZE', indent: 16},
  {
    file: 'src/components/LiveSessionCard.tsx',
    name: 'LIVE_DOT_SIZE',
    indent: 18,
  },
  {
    file: 'src/components/SessionFeed/SessionFeedWho.tsx',
    name: 'LIVE_DOT_SIZE',
    indent: 18,
  },
  {
    file: 'src/screens/DrinkingSession/FriendSessionSummary/SessionOwnerRow.tsx',
    name: 'LIVE_DOT_SIZE',
    indent: 18,
  },
];

const FILTER_PILLS = [
  'ComparisonToggle',
  'DrinkTypeChipRow',
  'RangeSegmentedControl',
  'SessionTypeToggle',
].map(name => `src/components/Statistics/StatsFilterToolbar/${name}.tsx`);

const KPI_VALUES = [
  'src/components/Charts/KpiCard/KpiCard.tsx',
  'src/components/Items/MonthlyOverviewCard.tsx',
];

/** Sheets that `localSheets` moves later. Their numbers get a name first. */
const SHEET_TYPE_SIZES = [
  ['src/components/CountBadge.tsx', '11', 'countBadgeFontSize'],
  ['src/components/TopTabBar.tsx', '14', 'topTabBarLabelFontSize'],
  [
    'src/screens/Statistics/StatisticsScreenSkeleton.tsx',
    '14',
    'topTabBarLabelFontSize',
  ],
  [
    'src/screens/SharedSession/JoinSessionCodeScreen.tsx',
    '24',
    'joinSessionCodeInputFontSize',
  ],
] as const;

const TOKEN_PATCHES: Patch[] = [
  {
    file: 'src/styles/index.ts',
    find: `// The hairline rim of the round floating button: the ink on its yellow, at
// 14%, so it keeps an edge where what's behind it is pale or amber.
const ${RIM} = 'inset 0 0 0 1px rgba(31, 35, 41, 0.14)';

`,
    replace: '',
  },
  {
    file: 'src/styles/index.ts',
    find: `      // The rim, then a tight shadow under a soft one. A \`boxShadow\` string is
      // the established pattern here (see boxShadowNone) and renders on iOS,
      // Android, and web under RN 0.81.
`,
    replace: `      // A \`boxShadow\` string is the established pattern here (see
      // boxShadowNone) and renders on iOS, Android, and web under RN 0.81.
`,
  },
  {
    file: 'src/styles/utils/index.ts',
    find: '      lineHeight: 10,\n',
    replace:
      '      lineHeight: variables.sessionsCalendarDayLabelLineHeight,\n',
  },
  {
    file: 'src/styles/utils/generators/ModalStyleUtils.ts',
    find: "boxShadow: '0px 0px 5px 5px rgba(0, 0, 0, 0.1)',",
    replace: 'boxShadow: shadows.modal,',
    count: 4,
  },
  {
    file: 'src/styles/utils/generators/ModalStyleUtils.ts',
    find: 'boxShadow: variables.popoverMenuShadow,',
    replace: 'boxShadow: shadows.popoverMenu,',
  },
  {
    file: VARIABLES,
    find: "  popoverMenuShadow: '0px 4px 12px 0px rgba(0, 0, 0, 0.06)',\n",
    replace: '',
  },
  {
    file: COLORS,
    find: 'export {sessionPaletteColors};',
    replace: 'export {sessionPaletteColors, shadows};',
  },
  // Colours in components
  {
    file: 'src/components/Charts/BaseChart/useChartTheme.ts',
    find: '  const {textSupporting, border, borderLighter, appColor, warning, add} =\n    useTheme();',
    replace: `  const {
    textSupporting,
    border,
    borderLighter,
    appColor,
    chartTrendLine,
    warning,
    add,
  } = useTheme();`,
  },
  {
    file: 'src/components/Charts/BaseChart/useChartTheme.ts',
    find: 'trendStroke: colors.yellow600,',
    replace: 'trendStroke: chartTrendLine,',
  },
  {
    file: 'src/components/Charts/BaseChart/useChartTheme.ts',
    find: '    [textSupporting, border, borderLighter, appColor, warning, add],',
    replace: `    [
      textSupporting,
      border,
      borderLighter,
      appColor,
      chartTrendLine,
      warning,
      add,
    ],`,
  },
  {
    file: 'src/components/ConfirmContent.tsx',
    find: 'StyleUtils.getBackgroundColorStyle(colors.pink800)',
    replace: 'StyleUtils.getBackgroundColorStyle(theme.confirmImageBG)',
  },
  {
    file: 'src/components/ColorPicker/SaturationValuePanel.tsx',
    find: 'stopColor="#FFFFFF"',
    replace: 'stopColor={theme.white}',
    count: 2,
  },
  {
    file: 'src/components/ColorPicker/SaturationValuePanel.tsx',
    find: 'stopColor="#000000"',
    replace: 'stopColor={theme.black}',
    count: 2,
  },
  {
    file: 'src/components/ColorPicker/SaturationValuePanel.tsx',
    find: '  const styles = useThemeStyles();\n  const StyleUtils = useStyleUtils();\n',
    replace:
      '  const theme = useTheme();\n  const styles = useThemeStyles();\n  const StyleUtils = useStyleUtils();\n',
  },
  {
    file: 'src/components/Modal/ReanimatedModal/index.tsx',
    find: "  backdropColor = 'black',\n",
    replace: '  backdropColor: backdropColorProp,\n',
  },
  {
    file: 'src/components/Modal/ReanimatedModal/index.tsx',
    find: '  const styles = useThemeStyles();\n',
    replace:
      '  const theme = useTheme();\n  const styles = useThemeStyles();\n  const backdropColor = backdropColorProp ?? theme.black;\n',
  },
  {
    file: 'src/components/PopoverMenu.tsx',
    find: 'iconFill="gray"',
    replace: 'iconFill={theme.iconMenuBack}',
  },
  {
    file: 'src/components/PopoverMenu.tsx',
    find: '  const styles = useThemeStyles();\n',
    replace:
      '  const theme = useTheme();\n  const styles = useThemeStyles();\n',
  },
  {
    file: 'src/components/Popups/NumericSlider.tsx',
    find: "theme.text ? theme.text : '#000000'",
    replace: 'theme.text ? theme.text : theme.black',
  },
  {
    file: 'src/components/TransparentOverlay/TransparentOverlay.tsx',
    find: `  // The overlay is a semi-transparent layer that covers the entire screen and is used to close a modal when clicked.
  // The touch event passes through the transparent overlay to the elements underneath, so we need to prevent that by adding a nearly invisible background color to the overlay.
  const overlay = useMemo(
    () => ({
      backgroundColor: 'rgba(0, 0, 0, 0.005)',
    }),
    [],
  );

`,
    replace: '',
  },
  {
    file: 'src/components/TransparentOverlay/TransparentOverlay.tsx',
    find: 'style={[styles.flex1, styles.cursorDefault, overlay]}',
    replace:
      'style={[\n          styles.flex1,\n          styles.cursorDefault,\n          styles.transparentOverlay,\n        ]}',
  },
  // Sizes in components
  {
    file: 'src/components/DateSelectorModal/index.tsx',
    find: '<Text fontSize={17} style={localStyles.title}>',
    replace:
      '<Text\n          fontSize={variables.dateSelectorTitleFontSize}\n          style={localStyles.title}>',
  },
  ...FILTER_PILLS.map(file => ({
    file,
    find: 'fontSize={13}',
    replace: 'fontSize={variables.filterPillFontSize}',
  })),
  ...KPI_VALUES.map(file => ({
    file,
    when: 'color: accentColor,',
    find: '{color: accentColor, fontSize: 24, lineHeight: 28},',
    replace: `{
              color: accentColor,
              fontSize: variables.kpiValueFontSize,
              lineHeight: variables.kpiValueLineHeight,
            },`,
  })),
  ...SHEET_TYPE_SIZES.map(([file, size, name]) => ({
    file,
    when: 'StyleSheet.create',
    find: `fontSize: ${size},`,
    replace: `fontSize: variables.${name},`,
  })),
  ...LIVE_DOTS.flatMap(({file, name, indent}) => {
    const space = ' '.repeat(indent);
    return [
      {file, find: `const ${name} = 8;\n`, replace: ''},
      {
        file,
        when: name,
        find: `${space}width: ${name},\n${space}height: ${name},\n${space}borderRadius: ${name} / 2,\n`,
        replace: `${space}width: 8,\n${space}height: 8,\n${space}borderRadius: 4,\n`,
      },
    ];
  }),
];

/** New styles for values that had no style before. They go to the end of `staticStyles`. */
const TOKEN_STYLES: Array<{key: string; text: string}> = [
  {
    key: 'transparentOverlay',
    text: `    // Covers the screen and closes a modal when pressed. Without a colour of its
    // own it would let the touch through to what's under it.
    transparentOverlay: {
      backgroundColor: theme.nearlyTransparent,
    },
`,
  },
];

const THEME_IMPORT = {name: 'useTheme', from: '@hooks/useTheme'};
const VARIABLES_IMPORT = {name: 'variables', from: '@styles/variables'};

const TOKEN_IMPORTS: ImportSpec[] = [
  {
    file: 'src/styles/index.ts',
    name: '{shadows}',
    from: './theme/colors',
  },
  {
    file: 'src/styles/utils/generators/ModalStyleUtils.ts',
    name: '{shadows}',
    from: '@styles/theme/colors',
  },
  ...[
    'src/components/ColorPicker/SaturationValuePanel.tsx',
    'src/components/Modal/ReanimatedModal/index.tsx',
    'src/components/PopoverMenu.tsx',
  ].map(file => ({file, ...THEME_IMPORT})),
  ...[
    ...FILTER_PILLS,
    ...KPI_VALUES,
    ...SHEET_TYPE_SIZES.map(([file]) => file),
  ].map(file => ({file, ...VARIABLES_IMPORT})),
];

/** Imports that a patch above may have left without a use. */
const TOKEN_UNUSED: Record<string, string[]> = {
  'src/components/Charts/BaseChart/useChartTheme.ts': ['colors'],
  'src/components/ConfirmContent.tsx': ['colors'],
  'src/components/TransparentOverlay/TransparentOverlay.tsx': ['useMemo'],
};

// ------------------------------------------------------------- localSheets

const SHEET_INSERTIONS: Insertion[] = [
  {
    file: VARIABLES,
    before: VARIABLES_END,
    text: `
  // The white margin around a QR code, which cameras need to find its edge.
  qrCodePanelPadding: 12,
  // Legible and above both stores' minimum badge size.
  storeBadgeHeight: 44,
  inviteCodeAvatarSize: 76,
  inviteCodeAvatarRing: 4,
`,
  },
  {
    file: 'src/styles/index.ts',
    before: '// to prevent vertical text offset in Safari for badges',
    text: `// The date picker. A month spans 4-6 weeks; the grid is pinned to the 6-week
// height so the modal never resizes between months (or when switching to the
// year overview).
const DATE_SELECTOR_DAY_HEIGHT = 45;
const DATE_SELECTOR_WEEKS_HEIGHT = 6 * DATE_SELECTOR_DAY_HEIGHT;
const DATE_SELECTOR_MONTH_HEIGHT = 48;
const DATE_SELECTOR_YEAR_LABEL_HEIGHT = 34;

`,
  },
];

/** Styles that aren't in a sheet: constants that a component used as a style. */
const SHEET_STYLES: Array<{key: string; text: string}> = [
  {
    key: 'elapsedTime',
    text: `    // Fixed-width digits, so the text doesn't jitter as the seconds change.
    elapsedTime: {
      fontVariant: ['tabular-nums'],
    },
`,
  },
  {
    key: 'splashGuard',
    text: `    // Painted on top of NavigationRoot but below SplashScreenHider (zIndex 20)
    // while the splash is up, so any one-frame mount lag in SplashScreenHider's
    // tree can never expose React Navigation's white appBG. Plain View only:
    // every JS-rendered child has its own first-paint lag, so the guard
    // contributes the color, not the logo. The native loadingView covers the
    // logo until SplashScreenHider catches up.
    splashGuard: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: theme.splashBG,
      zIndex: 19,
    },
`,
  },
  {
    key: 'narrowColumn',
    text: `    // One column for the body and the footer, so on a wide screen the buttons
    // line up with the text they act on.
    narrowColumn: {
      maxWidth: 420,
    },
`,
  },
];

const FILTER_PILL: LocalStyle = {to: 'filterPill'};

const LOCAL_SHEETS: LocalSheet[] = [
  {
    file: 'src/components/CountBadge.tsx',
    sheet: 'localStyles',
    styles: {
      badge: {to: 'countBadge', colors: {backgroundColor: 'success'}},
      badgeText: {to: 'countBadgeText', colors: {color: 'textLight'}},
    },
  },
  {
    file: 'src/components/DateSelectorModal/index.tsx',
    sheet: 'localStyles',
    styles: {
      container: {
        to: 'dateSelector',
        colors: {backgroundColor: 'componentBG', borderColor: 'border'},
      },
      title: {to: 'dateSelectorTitle'},
      actions: {to: 'dateSelectorActions'},
      button: {to: 'dateSelectorButton'},
    },
  },
  {
    file: 'src/components/DateSelectorModal/Calendar.tsx',
    sheet: 'localStyles',
    replace: {
      OVERVIEW_HEIGHT: 'DATE_SELECTOR_WEEKS_HEIGHT + DATE_SELECTOR_DAY_HEIGHT',
      WEEKS_HEIGHT: 'DATE_SELECTOR_WEEKS_HEIGHT',
      YEAR_BLOCK_HEIGHT:
        'DATE_SELECTOR_YEAR_LABEL_HEIGHT + 4 * DATE_SELECTOR_MONTH_HEIGHT',
      YEAR_LABEL_HEIGHT: 'DATE_SELECTOR_YEAR_LABEL_HEIGHT',
      MONTH_CELL_HEIGHT: 'DATE_SELECTOR_MONTH_HEIGHT',
    },
    constants: [
      'OVERVIEW_HEIGHT',
      'WEEKS_HEIGHT',
      'YEAR_BLOCK_HEIGHT',
      'YEAR_LABEL_HEIGHT',
      'MONTH_CELL_HEIGHT',
      'DAY_CELL_HEIGHT',
    ],
    styles: {
      header: {to: 'dateSelectorHeader'},
      headerTitleWrapper: {use: ['flex1'], commentRule: 'use'},
      headerTitle: {
        use: ['flexRow', 'justifyContentCenter', 'alignItemsCenter'],
      },
      headerTitleChevronSpacer: {to: 'dateSelectorHeaderSpacer'},
      overview: {to: 'dateSelectorOverview'},
      weeks: {to: 'dateSelectorWeeks'},
      yearBlock: {to: 'dateSelectorYear'},
      yearLabel: {to: 'dateSelectorYearLabel'},
      monthGrid: {use: ['flexRow', 'flexWrap']},
      monthCell: {to: 'dateSelectorMonthCell'},
      monthPill: {to: 'dateSelectorMonth'},
    },
  },
  {
    file: 'src/components/PushNotifications/PushNotificationBanner.tsx',
    sheet: 'localStyles',
    styles: {
      container: {to: 'pushNotificationBannerContainer'},
      banner: {
        to: 'pushNotificationBanner',
        colors: {
          backgroundColor: 'cardBG',
          borderColor: 'border',
          shadowColor: 'shadow',
        },
      },
    },
  },
  {
    file: 'src/components/QRCodePanel.tsx',
    sheet: 'localStyles',
    replace: {QR_PANEL_PADDING: 'variables.qrCodePanelPadding'},
    constants: ['QR_PANEL_PADDING'],
    before: [
      {
        find: 'const logoOffset = QR_PANEL_PADDING + (size - logoSize) / 2;',
        replace:
          'const logoOffset = variables.qrCodePanelPadding + (size - logoSize) / 2;',
      },
      {find: 'export {QR_PANEL_PADDING};\n', replace: ''},
    ],
    styles: {
      panel: {to: 'qrCodePanel', colors: {backgroundColor: 'white'}},
      logo: {use: ['pAbsolute']},
    },
  },
  {
    file: 'src/components/SessionInvitesCard.tsx',
    sheet: 'localStyles',
    styles: {
      declineButton: {
        to: 'sessionInvitesCardDeclineButton',
        colors: {backgroundColor: 'buttonDefaultBG'},
      },
    },
  },
  {
    file: 'src/components/SessionPhotoViewer/index.tsx',
    sheet: 'viewerStyles',
    replace: {
      BAR_HEIGHT: '56',
      BAR_INSET: '8',
      BUTTON_SIZE: 'variables.touchTargetSize',
      SCALE_GAP: '8',
      SCALE_RADIUS: '3',
    },
    constants: [
      'BAR_HEIGHT',
      'BAR_INSET',
      'BUTTON_SIZE',
      'NUMBER_INSET',
      'SCALE_GAP',
      'SCALE_RADIUS',
    ],
    after: [
      {
        find: 'const NUMBER_BOTTOM_GAP = 20;\n',
        replace:
          '/** Between the number at the bottom and the safe area. */\nconst NUMBER_BOTTOM_GAP = 20;\n',
      },
    ],
    styles: {
      bar: {
        to: 'sessionPhotoViewerBar',
        comment: [
          'The photo viewer. The bar at the top holds close, the count and "...".',
        ],
      },
      button: {to: 'sessionPhotoViewerButton'},
      count: {to: 'sessionPhotoViewerCount', colors: {color: 'white'}},
      numbers: {use: ['ph4']},
      scale: {to: 'sessionPhotoViewerScale'},
    },
  },
  {
    file: 'src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx',
    sheet: 'styles',
    replace: {'colors.black': 'theme.black', 'colors.white': 'theme.white'},
    styles: {
      root: {use: ['flex1', 'overflowHidden']},
      background: {to: 'sessionPhotoViewerBackground'},
      chrome: {to: 'sessionPhotoViewerChrome'},
      stage: {use: ['flex1']},
      strip: {use: ['flexRow', 'h100']},
      page: {
        use: ['justifyContentCenter', 'alignItemsCenter', 'pointerEventsNone'],
        commentRule: 'use',
      },
      loading: {to: 'sessionPhotoViewerLoading'},
      failed: {to: 'sessionPhotoViewerError'},
    },
  },
  {
    file: 'src/components/SessionsCalendar/WeekRow.tsx',
    sheet: 'internalStyles',
    before: [
      {
        find: `const pressableStyle = ({pressed}: PressableStateCallbackType) =>
  pressed ? internalStyles.pressed : undefined;

`,
        replace: '',
      },
      {
        find: 'style={pressableStyle}',
        replace:
          'style={({pressed}) =>\n          pressed ? internalStyles.pressed : undefined\n        }',
      },
    ],
    styles: {
      text: {to: 'sessionsCalendarDayText'},
      unitsText: {to: 'sessionsCalendarDayUnitsText'},
      pressed: {to: 'sessionsCalendarDayPressed'},
    },
  },
  {
    file: 'src/components/SessionsCalendar/WeekRowSkeleton.tsx',
    sheet: 'internalStyles',
    styles: {
      tile: {
        to: 'sessionsCalendarSkeletonTile',
        colors: {backgroundColor: 'skeletonBase'},
      },
    },
  },
  {
    file: 'src/components/SharedSession/JoinSessionEntry.tsx',
    sheet: 'localStyles',
    styles: {line: {to: 'joinSessionEntry'}},
  },
  {
    file: 'src/components/SharedSession/JoinSessionLayout.tsx',
    sheet: 'localStyles',
    styles: {
      column: {use: ['w100', 'alignItemsCenter', 'narrowColumn']},
    },
  },
  {
    file: 'src/components/Social/FriendListSectionHeader.tsx',
    sheet: 'localStyles',
    styles: {header: {to: 'friendListSectionHeader'}},
  },
  {
    file: 'src/components/Social/FriendRequestsRow.tsx',
    sheet: 'localStyles',
    replace: {
      '(variables.avatarSizeSmall + 2 * STACKED_AVATAR_BORDER) / 2':
        'variables.avatarSizeSmall / 2 + 2',
      STACKED_AVATAR_BORDER: '2',
    },
    constants: ['STACKED_AVATAR_BORDER'],
    styles: {
      card: {
        to: 'friendRequestsRow',
        colors: {backgroundColor: 'cardSoftBG'},
      },
      stackedAvatar: {
        to: 'friendRequestsRowAvatar',
        colors: {
          borderColor: 'cardSoftBG',
          backgroundColor: 'buttonDefaultBG',
        },
      },
    },
  },
  {
    file: 'src/components/Social/InviteAppDownloadButtons/index.tsx',
    sheet: 'localStyles',
    replace: {BADGE_HEIGHT: 'variables.storeBadgeHeight'},
    constants: ['BADGE_HEIGHT'],
    before: [
      {
        find: '  style: ImageStyle;\n',
        replace:
          "  styleName: 'inviteAppStoreBadge' | 'inviteGooglePlayBadge';\n",
      },
      {
        find: 'style: localStyles.appStoreBadge,',
        replace: "styleName: 'inviteAppStoreBadge',",
      },
      {
        find: 'style: localStyles.googlePlayBadge,',
        replace: "styleName: 'inviteGooglePlayBadge',",
      },
      {
        find: 'style={config.style}',
        replace: 'style={styles[config.styleName]}',
      },
    ],
    styles: {
      divider: {
        to: 'inviteAppDivider',
        colors: {borderTopColor: 'border'},
      },
      badgeRow: {use: ['gap3']},
      appStoreBadge: {to: 'inviteAppStoreBadge'},
      googlePlayBadge: {to: 'inviteGooglePlayBadge'},
    },
  },
  {
    file: 'src/components/Social/NoFriendInfo.tsx',
    sheet: 'localStyles',
    styles: {content: {to: 'noFriendInfo'}},
  },
  {
    file: 'src/components/Social/UserOverview.tsx',
    sheet: 'localStyles',
    before: [
      {find: 'export {localStyles as userOverviewStyles};\n', replace: ''},
    ],
    styles: {
      row: {to: 'userOverviewRow'},
      text: {to: 'userOverviewText'},
      nameLine: {use: ['flexRow', 'alignItemsCenter', 'gap1']},
      statusLine: {to: 'userOverviewStatusLine'},
    },
  },
  {
    file: 'src/components/Statistics/StatsFilterToolbar/ComparisonToggle.tsx',
    sheet: 'styles',
    styles: {pill: FILTER_PILL},
  },
  {
    file: 'src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx',
    sheet: 'styles',
    styles: {
      content: {to: 'drinkTypeChipRow'},
      chip: FILTER_PILL,
    },
  },
  {
    file: 'src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx',
    sheet: 'styles',
    before: [
      {
        find: "    justifyContent: 'center',\n    minWidth: 44,\n  },\n",
        replace:
          "    justifyContent: 'center',\n  },\n  pillWidth: {\n    minWidth: variables.touchTargetSize,\n  },\n",
      },
      {
        find: '            styles.pill,\n',
        replace: '            styles.pill,\n            styles.pillWidth,\n',
      },
      {
        find: '[value, onChange, appColor, border, text, textReversed, translate],',
        replace:
          '[\n      value,\n      onChange,\n      appColor,\n      border,\n      styles.pill,\n      styles.pillWidth,\n      text,\n      textReversed,\n      translate,\n    ],',
      },
    ],
    styles: {
      row: {to: 'rangeSegmentedControl'},
      pill: FILTER_PILL,
      pillWidth: {to: 'rangeSegmentedControlPill'},
    },
  },
  {
    file: 'src/components/Statistics/StatsFilterToolbar/SessionTypeToggle.tsx',
    sheet: 'styles',
    styles: {pill: FILTER_PILL},
  },
  {
    file: 'src/components/Statistics/StatsFilterToolbar/index.tsx',
    sheet: 'styles',
    styles: {
      container: {
        to: 'statsFilterToolbar',
        colors: {backgroundColor: 'appBG', borderBottomColor: 'border'},
        comment: [
          'Shared with its skeleton, so the swap to the real toolbar',
          "doesn't shift the content below it.",
        ],
      },
      row: {to: 'statsFilterToolbarRow'},
      rangeWrapper: {use: ['flex1']},
      rightColumn: {to: 'statsFilterToolbarToggles'},
    },
  },
  {
    file: 'src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx',
    sheet: 'styles',
    styles: {
      container: {
        to: 'statsFilterToolbar',
        colors: {backgroundColor: 'appBG', borderBottomColor: 'border'},
      },
      row: {to: 'statsFilterToolbarSkeletonRow'},
      segmented: {to: 'statsFilterToolbarSkeletonRange'},
      periodRow: {use: ['periodHeader'], commentRule: 'use'},
      periodSpacer: {use: ['flex1']},
      periodNavButton: {use: ['periodHeaderNavButtonGap']},
      chipRow: {to: 'statsFilterToolbarSkeletonChips'},
    },
  },
  {
    file: 'src/components/TopTabBar.tsx',
    sheet: 'styles',
    before: [
      {
        find: `function renderTopTabLabel({
  route,
  color,
}: {
  route: TopTabRoute;
  color: string;
}): React.ReactNode {
`,
        replace: `type TopTabLabelProps = {
  title: TopTabRoute['title'];
  color: string;
};

function TopTabLabel({title, color}: TopTabLabelProps) {
`,
      },
      {
        find: `      {route.title}
    </Text>
  );
}
`,
        replace: `      {title}
    </Text>
  );
}

TopTabLabel.displayName = 'TopTabLabel';

function renderTopTabLabel({
  route,
  color,
}: {
  route: TopTabRoute;
  color: string;
}): React.ReactNode {
  return <TopTabLabel title={route.title} color={color} />;
}
`,
      },
    ],
    styles: {
      tabBar: {
        to: 'topTabBar',
        colors: {backgroundColor: 'appBG', borderBottomColor: 'border'},
      },
      tabBarIndicator: {
        to: 'topTabBarIndicator',
        colors: {backgroundColor: 'success'},
      },
      tabBarLabel: {to: 'topTabBarLabel'},
    },
  },
  {
    file: 'src/screens/DayOverview/DayOverviewScreen.tsx',
    sheet: 'internalStyles',
    styles: {
      hidden: {use: ['opacity0'], commentRule: 'use'},
      fab: {to: 'dayOverviewAddButton'},
    },
  },
  {
    file: 'src/screens/SessionsCalendar/SessionsCalendarScreen.tsx',
    sheet: 'internalStyles',
    styles: {hidden: {use: ['opacity0'], commentRule: 'use'}},
  },
  {
    file: 'src/screens/SharedSession/JoinSessionCodeScreen.tsx',
    sheet: 'localStyles',
    styles: {
      content: {use: ['narrowColumn']},
      codeInput: {to: 'joinSessionCodeInput'},
    },
  },
  {
    file: 'src/screens/SharedSession/SessionInviteScreen.tsx',
    sheet: 'localStyles',
    replace: {'minHeight: 44': 'minHeight: variables.touchTargetSize'},
    styles: {
      content: {use: ['narrowColumn']},
      card: {
        to: 'sessionInviteCard',
        colors: {backgroundColor: 'cardBG', borderColor: 'border'},
      },
      qrPanel: {use: ['mt4']},
      placeholder: {use: ['justifyContentCenter', 'alignItemsCenter', 'ph3']},
      resetRow: {to: 'sessionInviteResetRow'},
    },
  },
  {
    file: 'src/screens/Social/AddFriends/InviteCodeView.tsx',
    sheet: 'localStyles',
    replace: {
      AVATAR_SIZE: 'variables.inviteCodeAvatarSize',
      AVATAR_RING: 'variables.inviteCodeAvatarRing',
      BAND_HEIGHT: '44',
      'minHeight: 44': 'minHeight: variables.touchTargetSize',
      'padding: 12': 'padding: variables.qrCodePanelPadding',
    },
    constants: ['AVATAR_SIZE', 'AVATAR_RING', 'BAND_HEIGHT'],
    styles: {
      content: {use: ['narrowColumn']},
      pass: {
        to: 'inviteCodePass',
        colors: {backgroundColor: 'cardBG', borderColor: 'border'},
      },
      band: {to: 'inviteCodeBand', colors: {backgroundColor: 'appColor'}},
      bandGlyph: {to: 'inviteCodeBandGlyph'},
      avatarRing: {
        to: 'inviteCodeAvatarRing',
        colors: {borderColor: 'cardBG', backgroundColor: 'cardBG'},
      },
      avatar: {to: 'inviteCodeAvatar'},
      qrPanel: {to: 'inviteCodeQRPanel'},
      qrPlaceholder: {use: ['justifyContentCenter', 'alignItemsCenter']},
      linkRow: {to: 'inviteCodeLinkRow', colors: {borderColor: 'border'}},
      linkText: {use: ['flex1']},
    },
  },
  {
    file: 'src/screens/Social/AddFriendScreen.tsx',
    sheet: 'localStyles',
    styles: {content: {use: ['narrowColumn']}},
  },
  {
    file: 'src/screens/Social/FriendListScreen.tsx',
    sheet: 'localStyles',
    styles: {
      searchRow: {
        use: ['flexRow', 'alignItemsCenter', 'pr2'],
        commentRule: 'use',
      },
      searchField: {use: ['flex1', 'mt2']},
    },
  },
  {
    file: 'src/screens/Social/SocialScreen.tsx',
    sheet: 'localStyles',
    styles: {
      addFriendsPill: {
        to: 'addFriendsButton',
        colors: {backgroundColor: 'appColor'},
      },
    },
  },
  {
    file: 'src/screens/Statistics/StatisticsScreenSkeleton.tsx',
    sheet: 'skeletonStyles',
    styles: {
      tabBar: {
        to: 'statisticsSkeletonTabBar',
        colors: {backgroundColor: 'appBG', borderBottomColor: 'border'},
      },
      tabItem: {use: ['flex1', 'alignItemsCenter', 'pv3']},
      tabIndicator: {
        to: 'statisticsSkeletonTabIndicator',
        colors: {backgroundColor: 'success'},
      },
      tabLabel: {to: 'topTabBarLabel'},
      sectionLabel: {use: ['mb1']},
    },
  },
  {
    file: 'src/screens/Statistics/StatisticsTabs.tsx',
    sheet: 'styles',
    after: [
      {
        find: '{backgroundColor: theme.appBG}',
        replace: 'styles.appBG',
      },
    ],
    styles: {
      container: {use: ['flex1']},
      lazyPlaceholder: {use: ['flex1']},
      lazyPlaceholderBody: {use: ['ph3', 'pt4']},
      lazyPlaceholderGap: {to: 'statisticsPlaceholderGap'},
    },
  },
  {
    file: 'src/screens/Statistics/tabs/PatternsTab.tsx',
    sheet: 'styles',
    styles: {
      scroll: {use: ['flex1']},
      scrollContent: {use: ['ph4', 'pb8']},
      histogramRow: {use: ['flexRow', 'gap2']},
      histogramCell: {use: ['flex1']},
    },
  },
  {
    file: 'src/screens/Statistics/tabs/TrendsTab.tsx',
    sheet: 'styles',
    styles: {container: {to: 'trendsTab'}},
  },
];

/** Components whose only style was a constant beside them, or the sheet of another component. */
const SHEET_PATCHES: Patch[] = [
  {
    file: 'src/components/Social/FriendRowSkeleton.tsx',
    find: "import {userOverviewStyles} from './UserOverview';\n",
    replace: '',
  },
  {
    file: 'src/components/Social/FriendRowSkeleton.tsx',
    find: 'function FriendRowSkeleton() {\n',
    replace:
      'function FriendRowSkeleton() {\n  const styles = useThemeStyles();\n',
  },
  {
    file: 'src/components/Social/FriendRowSkeleton.tsx',
    find: 'userOverviewStyles.row}',
    replace: 'styles.userOverviewRow}',
  },
  {
    file: 'src/components/Social/FriendRowSkeleton.tsx',
    find: 'userOverviewStyles.text}',
    replace: 'styles.userOverviewText}',
  },
  {
    file: 'src/components/ElapsedTime.tsx',
    find: `// Fixed-width digits, so the text doesn't jitter as the seconds change.
const tabularNumbersStyle: TextStyle = {fontVariant: ['tabular-nums']};

`,
    replace: '',
  },
  {
    file: 'src/components/ElapsedTime.tsx',
    find: '  const now = useCurrentTime();\n',
    replace:
      '  const styles = useThemeStyles();\n  const now = useCurrentTime();\n',
  },
  {
    file: 'src/components/ElapsedTime.tsx',
    find: '[tabularNumbersStyle, style]',
    replace: '[styles.elapsedTime, style]',
  },
  {
    file: 'src/Kiroku.tsx',
    find: `// Painted on top of NavigationRoot but below SplashScreenHider (zIndex 20)
// while the splash is up, so any one-frame mount lag in SplashScreenHider's
// tree can never expose React Navigation's white appBG. Plain View only
// \u2014 every JS-rendered child has its own first-paint lag, so the guard
// contributes the color, not the logo. The native loadingView covers the
// logo until SplashScreenHider catches up.
const splashGuardStyle = {
  ...StyleSheet.absoluteFillObject,
  backgroundColor: colors.yellowStrong,
  zIndex: 19,
};

`,
    replace: '',
  },
  {
    file: 'src/Kiroku.tsx',
    find: 'style={splashGuardStyle}',
    replace: 'style={styles.splashGuard}',
  },
  {
    file: 'src/Kiroku.tsx',
    find: 'function Kiroku() {\n',
    replace: 'function Kiroku() {\n  const styles = useThemeStyles();\n',
  },
];

const SHEET_IMPORTS: ImportSpec[] = [
  {
    file: 'src/components/Social/FriendRowSkeleton.tsx',
    name: 'useThemeStyles',
    from: '@hooks/useThemeStyles',
  },
  {
    file: 'src/components/ElapsedTime.tsx',
    name: 'useThemeStyles',
    from: '@hooks/useThemeStyles',
  },
  {
    file: 'src/Kiroku.tsx',
    name: 'useThemeStyles',
    from: './hooks/useThemeStyles',
  },
  {
    file: 'src/components/QRCodePanel.tsx',
    name: 'variables',
    from: '@styles/variables',
  },
];

const SHEET_UNUSED: Record<string, string[]> = {
  'src/Kiroku.tsx': ['StyleSheet', 'colors'],
};

/** Keys of `index.ts` that say no more than their value, with the theme colour in them. An inline object with that value can become one. */
const GENERAL_KEYS: Record<string, string | null> = {
  appBG: 'appBG',
  bgTransparent: null,
  highlightBG: 'highlightBG',
  textBold: null,
  textDanger: 'danger',
  textOnBrand: 'textOnBrand',
  textPlainColor: 'text',
};

export type {
  CommentRule,
  ImportSpec,
  Insertion,
  LocalSheet,
  LocalStyle,
  Merge,
  Patch,
  StyleValue,
};
export {
  COMMENT_PATCHES,
  DEAD_FONTS,
  DEAD_TYPES,
  FONT_FILES,
  GENERAL_KEYS,
  LOCAL_SHEETS,
  MERGES,
  MERGE_PATCHES,
  PLAIN_STYLES,
  SHEET_IMPORTS,
  SHEET_INSERTIONS,
  SHEET_PATCHES,
  SHEET_STYLES,
  SHEET_UNUSED,
  SPLIT_IMPORTS,
  SPLIT_PATCHES,
  TOKEN_IMPORTS,
  TOKEN_INSERTIONS,
  TOKEN_PATCHES,
  TOKEN_STYLES,
  TOKEN_UNUSED,
  TOKEN_VALUES,
};
