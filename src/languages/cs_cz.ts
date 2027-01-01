import Str from '@libs/common/str';
import pluralizeCzech from '@libs/pluralizeCzech';
import type {DrinkKey} from '@src/types/onyx';
import type {TranslationBase} from './types';
import type {
  BreakdownCenterUnitsParams,
  BreakdownDrinkLabelParams,
  BreakdownPeriodParams,
  BreakdownSliceCaptionParams,
  BreakdownTileSubtitleParams,
  CommonFriendsLabelParams,
  ConfirmWithProviderPromptParams,
  DiscardSessionParams,
  DrinkAtTimeParams,
  DrinkCountParams,
  DrinkNameParams,
  DrinkServingParams,
  DrinkWithCountParams,
  DrinkWithServingParams,
  ServingDetailsParams,
  EntryCountParams,
  HoursAgoParams,
  MinutesAgoParams,
  ServingFieldParams,
  ServingRangeParams,
  SessionStartedAtParams,
  ForgotPasswordSuccessParams,
  FriendRequestsCountParams,
  GroupFreeDaysParams,
  GroupInviteLinkParams,
  GroupNameParams,
  GroupPeopleParams,
  FriendsInCommonParams,
  SuggestedPersonParams,
  InviteDisplayNameParams,
  InviteLinkParams,
  SeenTogetherParams,
  SessionInviteFromParams,
  SessionMembersLabelParams,
  FriendCountParams,
  LastSessionSummaryParams,
  MaxUnitsParams,
  OnboardingStepCounterParams,
  PouredDrinkCountParams,
  PouredDrinkParams,
  QuickAddDrinkParams,
  RecapDrinkCount,
  RecapAddedParams,
  RecapAnnouncementParams,
  RecapDrinkParams,
  RecapDrinksParams,
  RecapDrinkWithCountParams,
  RecapEndParams,
  RecapGapParams,
  RecapLineLabelParams,
  RecapLineLaterParams,
  RecapLineMarkParams,
  RecapLoggedParams,
  RecapNightTotalParams,
  RecapPositionParams,
  RecapStartParams,
  RecapTimeParams,
  RelativeTimeAgoParams,
  SearchQueryParams,
  NewFeedItemsParams,
  PeopleNamesParams,
  SessionConfirmTimezoneChangeParams,
  SessionDefaultNameParams,
  SessionPhotoCountParams,
  SessionDurationParams,
  SessionNightHourParams,
  SessionNightPhotosParams,
  SessionNightSpanParams,
  SessionPhotoLimitParams,
  SessionPhotoParams,
  SessionPhotoUploadParams,
  SessionStartTimeParams,
  DayInWordsParams,
  LastDrinkTimeParams,
  SessionStartUnitsParams,
  AgeParams,
  SessionDescriptionParams,
  SessionNameParams,
  StatsDrillDownTitleParams,
  StatsAlcoholFreeParams,
  StatsAmountParams,
  StatsBusiestHoursParams,
  StatsCountParams,
  StatsDateParams,
  StatsDrinkRowParams,
  StatsDrinkShareParams,
  StatsHourParams,
  StatsLimitRangeParams,
  StatsLiveSessionsParams,
  StatsMonthParams,
  StatsNameParams,
  StatsPlainCountParams,
  StatsRangeParams,
  StatsSessionsOnDaysParams,
  StatsUnitsChangeParams,
  StatsUnitsSameParams,
  StatsWeekdayShareParams,
  StatsWhenParams,
  StatsYearParams,
  StatsTextParams,
  StatsThresholdParams,
  SupporterCancelledStatusParams,
  SupporterPriceParams,
  SupporterPurchaseErrorParams,
  SupporterRenewalDateParams,
  PlusCountParams,
  PlusDateParams,
  PlusFreeParams,
  PlusPaletteNameParams,
  PlusRenewalParams,
  PlusStoreParams,
  PlusTermsTrialParams,
  PlusTrialParams,
  SupporterTipCountParams,
  TipJarPromptTitleParams,
  TipJarPromptDevStatusParams,
  UnitCountParams,
  UpdateEmailSentEmailParams,
  VerifyEmailScreenEmailParmas,
  WeekOfParams,
  WhatsNewVersionParams,
} from './params';

/**
 * What a group is called on screen, and nowhere else: a different name is a
 * change of these forms (docs/groups.md, section 2). The plural "party" reads
 * like the English word, so a text only takes the plural after a number. The
 * words that agree with the noun's gender are here too.
 */
const GROUP_NOUN = {
  nominative: 'parta',
  genitive: 'party',
  dative: 'partě',
  accusative: 'partu',
  locative: 'partě',
  /** After a number: from 2 to 4, and from 5 up */
  few: 'party',
  many: 'part',
  thisAccusative: 'tuto partu',
  oneOfYoursAccusative: 'některou ze svých',
  /** On a label, or first in a sentence */
  Nominative: 'Parta',
  Accusative: 'Partu',
  ThisNominative: 'Tato parta',
  NewNominative: 'Nová parta',
  /** "New" by itself, under the plus */
  New: 'Nová',
};

/**
 * Whether "z" and "s" in front of a number turn into "ze" and "se", because of
 * how it starts when it's read out ("6 ze 7 dnů", "se 3 lidmi"). Right up to 39,
 * which is as far as the days of a month and the other people in a group go.
 */
function takesVowelBefore(count: number): boolean {
  return count >= 30 || [2, 3, 4, 6, 7, 13, 14, 16, 17].includes(count);
}

/** After "v", for "in November". */
const MONTHS_LOCATIVE = [
  'lednu',
  'únoru',
  'březnu',
  'dubnu',
  'květnu',
  'červnu',
  'červenci',
  'srpnu',
  'září',
  'říjnu',
  'listopadu',
  'prosinci',
];

/** After "na", from Sunday. */
const WEEKDAYS_ACCUSATIVE = [
  'neděli',
  'pondělí',
  'úterý',
  'středu',
  'čtvrtek',
  'pátek',
  'sobotu',
];

/** "Kuba", "Kuba a Jana", "Kuba a 2 další", "3 lidé". */
function listPeople({names, otherCount}: GroupPeopleParams): string {
  if (names.length === 0) {
    return `${otherCount} ${pluralizeCzech('člověk', 'lidé', 'lidí', otherCount)}`;
  }
  const parts =
    otherCount > 0
      ? [
          ...names,
          `${otherCount} ${pluralizeCzech('další', 'další', 'dalších', otherCount)}`,
        ]
      : names;
  return parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} a ${parts.at(-1)}`
    : parts.join('');
}

/**
 * The drinks of the morning recap in a sentence. Beers and wine are neuter, the
 * rest masculine, and "první", "jeden" and "váš" follow that.
 */
const RECAP_DRINKS: Record<
  DrinkKey,
  {isNeuter: boolean; one: string; few: string; many: string}
> = {
  small_beer: {
    isNeuter: true,
    one: 'malé pivo',
    few: 'malá piva',
    many: 'malých piv',
  },
  beer: {isNeuter: true, one: 'pivo', few: 'piva', many: 'piv'},
  wine: {isNeuter: true, one: 'víno', few: 'vína', many: 'vín'},
  weak_shot: {
    isNeuter: false,
    one: 'malý panák',
    few: 'malé panáky',
    many: 'malých panáků',
  },
  strong_shot: {
    isNeuter: false,
    one: 'velký panák',
    few: 'velké panáky',
    many: 'velkých panáků',
  },
  cocktail: {
    isNeuter: false,
    one: 'koktejl',
    few: 'koktejly',
    many: 'koktejlů',
  },
  other: {isNeuter: false, one: 'drink', few: 'drinky', many: 'drinků'},
};

function startSentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function joinWithAnd(parts: string[]): string {
  return parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} a ${parts[parts.length - 1]}`
    : parts.join('');
}

/** "3 piva", "5 piv". Beside other types, "other" is "2 jiné drinky". */
function countRecapDrink(
  {key, count}: RecapDrinkCount,
  isBesideOthers: boolean,
): string {
  if (key === 'other' && isBesideOthers) {
    return `${count} ${pluralizeCzech('jiný drink', 'jiné drinky', 'jiných drinků', count)}`;
  }
  const {one, few, many} = RECAP_DRINKS[key];
  return `${count} ${pluralizeCzech(one, few, many, count)}`;
}

/** "3 piva a víno". The drink without a type comes last: "jiný drink". */
function listRecapDrinks(drinks: RecapDrinkCount[]): string {
  const isOther = ({key}: RecapDrinkCount) => key === 'other';
  const sorted = [
    ...drinks.filter(drink => !isOther(drink)),
    ...drinks.filter(isOther),
  ];
  const isBesideOthers = drinks.length > 1;
  return joinWithAnd(
    sorted.map(drink => {
      if (drink.count > 1) {
        return countRecapDrink(drink, isBesideOthers);
      }
      return isOther(drink) && isBesideOthers
        ? 'jiný drink'
        : RECAP_DRINKS[drink.key].one;
    }),
  );
}

/** "2 piva, 1 víno", for a list rather than a sentence. */
function tallyRecapDrinks(drinks: RecapDrinkCount[]): string {
  return drinks
    .map(drink => countRecapDrink(drink, drinks.length > 1))
    .join(', ');
}

/** "v 01:20", but "ve 02:50": the hours that start with two consonants. */
function atTime(time: string): string {
  const hour = Number(time.slice(0, 2));
  const isVocalized = [2, 3, 4, 12, 13, 14, 20, 21, 22, 23].includes(hour);
  return `${isVocalized ? 've' : 'v'} ${time}`;
}

/** A rough end is "asi v 01:20", an exact one "v 01:20". */
function sayRecapEnd({time, isAbout}: RecapEndParams): string {
  return `${isAbout ? 'asi ' : ''}${atTime(time)}`;
}

export default {
  common: {
    cancel: 'Zrušit',
    yes: 'Ano',
    no: 'Ne',
    ok: 'OK',
    askMeLater: 'Zeptat se později',
    name: 'Jméno',
    or: 'Nebo',
    ago: 'Zpět',
    search: 'Hledat',
    next: 'Další',
    previous: 'Předchozí',
    logIn: 'Přihlásit se',
    logInHere: 'Přihlaste se zde',
    signUpHere: 'Zaregistrujte se zde',
    save: 'Uložit',
    password: 'Heslo',
    profile: 'Profil',
    account: 'Účet',
    username: 'Uživatelské jméno',
    clear: 'Vymazat',
    preferences: 'Předvolby',
    unknown: 'Neznámé',
    authentication: 'Ověření',
    google: 'Google',
    apple: 'Apple',
    signInWithGoogle: 'Přihlásit se přes Google',
    signInWithApple: 'Přihlásit se přes Apple',
    signInWith: 'Přihlásit se přes',
    continue: 'Pokračovat',
    skip: 'Přeskočit',
    createAccount: 'Vytvořit účet',
    firstName: 'Křestní jméno',
    lastName: 'Příjmení',
    displayName: 'Přezdívka',
    nickname: 'Přezdívka',
    email: 'E-mail',
    privacy: 'Soukromí',
    hidden: 'Skryté',
    visible: 'Viditelné',
    delete: 'Smazat',
    discard: 'Zahodit',
    close: 'Zavřít',
    loading: 'Načítání',
    download: 'Stáhnout',
    warning: 'Varování',
    manage: 'Spravovat',
    back: 'Zpět',
    yesIKnowWhatIAmDoing: 'Ano, vím, co dělám',
    termsOfService: 'Podmínky služby',
    privacyPolicy: 'Zásady ochrany osobních údajů',
    subscriptionTerms: 'Podmínky předplatného',
    date: 'Datum',
    dob: 'Datum narození',
    gender: 'Pohlaví',
    weight: 'Váha',
    remove: 'Odstranit',
    great: 'Skvělé!',
    notifications: 'Oznámení',
    noResultsFound: 'Žádné výsledky nebyly nalezeny',
    units: 'Jednotky',
    todayAt: 'Dnes v',
    tomorrowAt: 'Zítra v',
    yesterdayAt: 'Včera v',
    success: 'Úspěch',
    copiedToClipboard: 'Zkopírováno do schránky',
    conjunctionAt: 'v',
    error: {
      fieldRequired: 'Toto pole je povinné.',
      characterLimitExceedCounter: ({length, limit}) =>
        `Byl překročen limit znaků (${length}/${limit})`,
      invalidCharacter: 'Neplatný znak',
      userNull:
        'Nepodařilo se najít vašeho uživatele. Prosím přihlaste se znovu.',
      reauthenticationFailed: 'Opětovné ověření selhalo',
    },
    please: 'Prosím',
    fixTheErrors: 'opravte chyby',
    inTheFormBeforeContinuing: 've formuláři před pokračováním',
    confirm: 'Potvrdit',
    done: 'Hotovo',
    more: 'Více',
    you: 'Vy',
    youAppearToBeOffline: 'Vypadá to, že jste offline.',
    thisFeatureRequiresInternet:
      'Tato funkce vyžaduje aktivní připojení k internetu.',
    areYouSure: 'Jste si jisti?',
    yesContinue: 'Ano, pokračovat',
    edit: 'Upravit',
    showMore: 'Zobrazit více',
    showing: 'Zobrazeno',
    of: 'z',
    note: 'Poznámka',
    blackout: 'Blackout',
    timezone: 'Časové pásmo',
  },
  modal: {
    backdropLabel: 'Zavřít',
  },
  calendar: {
    monthNames: [
      'Leden',
      'Únor',
      'Březen',
      'Duben',
      'Květen',
      'Červen',
      'Červenec',
      'Srpen',
      'Září',
      'Říjen',
      'Listopad',
      'Prosinec',
    ],
    monthNamesShort: [
      'Led',
      'Úno',
      'Bře',
      'Dub',
      'Kvě',
      'Čvn',
      'Čvc',
      'Srp',
      'Zář',
      'Říj',
      'Lis',
      'Pro',
    ],
    dayNames: [
      'Neděle',
      'Pondělí',
      'Úterý',
      'Středa',
      'Čtvrtek',
      'Pátek',
      'Sobota',
    ],
    dayNamesShort: ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'],
    today: 'Dnes',
    fullscreenTitle: 'Alkoholové relace',
    loadingOlderMonths: 'Načítání starších měsíců…',
    monthTotalUnits: ({unitCount}: UnitCountParams) =>
      `${unitCount} ${Str.pluralize('jednotka', 'jednotek', unitCount)}`,
    dayTotalUnits: ({unitCount}: UnitCountParams) =>
      `${unitCount} ${Str.pluralize('jednotka', 'jednotek', unitCount)}`,
  },
  textInput: {
    accessibilityLabel: 'Textové pole',
  },
  bottomTabBar: {
    home: 'Domů',
    friends: 'Přátelé',
    settings: 'Nastavení',
    statistics: 'Statistiky',
  },
  drinks: {
    // The keys are in snake_case to match the API
    smallBeer: 'Malé pivo',
    beer: 'Pivo',
    wine: 'Víno',
    weakShot: 'Malý panák',
    strongShot: 'Velký panák',
    cocktail: 'Koktejl',
    other: 'Ostatní',
  },
  units: {
    light: 'Mírná',
    moderate: 'Střední',
  },
  timePeriods: {
    fullSingle: {
      second: 'sekunda',
      minute: 'minuta',
      hour: 'hodina',
      day: 'den',
      week: 'týden',
      month: 'měsíc',
      year: 'rok',
    },
    fullPlural: {
      second: 'sekund',
      minute: 'minut',
      hour: 'hodin',
      day: 'dnů',
      week: 'týdnů',
      month: 'měsíců',
      year: 'let',
    },
    abbreviated: {
      second: 's',
      minute: 'm',
      hour: 'h',
      day: 'd',
      week: 't',
      month: 'M',
      year: 'R',
    },
  },
  session: {
    people: {
      selectAll: 'Vybrat vše',
    },
  },
  agreeToTerms: {
    title: 'Aktualizovali jsme naše podmínky služby',
    description:
      'Doporučujeme vám, abyste si pozorně přečetli aktualizované podmínky služby a zásady ochrany osobních údajů.',
    iHaveRead:
      'Přečetl(a) jsem si a souhlasím s podmínkami služby a zásadami ochrany osobních údajů',
    mustAgree:
      'Než budete pokračovat, musíte souhlasit s podmínkami služby a zásadami ochrany osobních údajů.',
  },
  imageUpload: {
    chooseProfilePicture: 'Vyberte profilový obrázek',
    moveAndZoom: 'Posuňte a přibližte',
  },
  sessionPhotos: {
    title: 'Fotografie',
    addPhoto: 'Přidat fotografii',
    photo: ({index, count}: SessionPhotoParams) =>
      `Fotografie ${index} z ${count}`,
    limitReached: ({limit}: SessionPhotoLimitParams) =>
      `Relace může obsahovat ${limit} fotografií.`,
    takePhoto: 'Vyfotit',
    chooseFromLibrary: 'Vybrat z galerie',
    uploadingPhoto: ({percent}: SessionPhotoUploadParams) =>
      `Nahrávám fotografii, ${percent} %`,
    waitingPhoto: 'Fotografie čeká na nahrání',
    retryUpload: 'Zkusit fotografii nahrát znovu',
    discardUpload: 'Fotografii nenahrávat',
    uploadFailed: ({count}: SessionPhotoCountParams) =>
      count === 1
        ? 'Fotografii se nepodařilo nahrát. Klepnutím to zkusíte znovu.'
        : 'Některé fotografie se nepodařilo nahrát. Klepnutím na fotografii to zkusíte znovu.',
    skipped: ({limit}: SessionPhotoLimitParams) =>
      `Některé fotografie se nevešly. Relace může obsahovat ${limit} fotografií.`,
    offline: 'Jste offline. Fotografie potřebují připojení.',
    remove: 'Odebrat tuto fotografii',
    removePrompt:
      'Odebrat tuto fotografii z relace? Tuto akci nelze vzít zpět.',
    report: 'Nahlásit tuto fotografii',
    viewer: {
      count: ({index, count}: SessionPhotoParams) => `${index} z ${count}`,
    },
    error: {
      load: 'Fotografie této relace se nepodařilo načíst.',
    },
  },
  permissions: {
    permissionDenied: 'Přístup zamítnut',
    youNeedToGrantPermission:
      'Pro fungování této funkce musíte udělit oprávnění.',
    appNeedsAccess:
      'Kiroku potřebuje toto oprávnění. Otevřete nastavení aplikace a udělte přístup.',
    openSettings: 'Otevřít nastavení',
    camera: {
      title: 'Je vyžadován přístup k fotoaparátu',
      message: 'Kiroku potřebuje přístup k fotoaparátu, abyste mohli fotit.',
    },
    notifications: {
      title: 'Je vyžadován přístup k oznámením',
      message:
        'Tato aplikace potřebuje přístup k odesílání oznámení do vašeho zařízení.',
    },
    location: {
      title: 'Je vyžadován přístup k poloze',
      message:
        'Kiroku může u drinků v živé relaci zaznamenat vaši aktuální polohu. Záznam probíhá pouze během otevřené živé relace a pokud máte tuto předvolbu zapnutou.',
    },
  },
  personalDetails: {
    error: {
      hasInvalidCharacter: 'Neplatný znak',
      containsReservedWord: 'Toto jméno obsahuje vyhrazené slovo.',
      containsProfanity:
        'Toto jméno obsahuje nevhodné výrazy. Zvolte prosím jiné.',
      requiredFirstName: 'Křestní jméno nesmí být prázdné',
    },
  },
  searchResult: {
    self: 'To jsem já',
    friend: 'Přítel',
    sent: 'Žádost odeslána',
    accept: 'Přijmout',
    add: 'Poslat žádost',
    blocked: 'Zablokováno',
  },
  socialScreen: {
    title: 'Přátelé',
    friendRequests: 'Žádosti o přátelství',
    noFriendsYet: 'Zatím žádní přátelé',
    noFriendsYetDetail:
      'Pozvěte přátele svým kódem, nebo je najděte podle jména.',
    inviteFriends: 'Pozvat přátele',
    searchByName: 'Hledat podle jména',
    addFriends: 'Přidat přátele',
  },
  friendsFriendsScreen: {
    title: 'Najít přátele přátel',
    seeProfile: 'Zobrazit profil',
    searchUsersFriends: 'Hledat přátele uživatele',
    commonFriends: 'Společní přátelé',
    otherFriends: 'Ostatní přátelé',
    noFriendsFound: 'Nebyli nalezeni žádní přátelé.',
    trySearching: 'Zkuste vyhledat jiné uživatele.',
    hasNoFriends: 'Tento uživatel ještě nepřidal žádné přátele.',
    noCommonFriends: 'Nemáte žádné společné přátele.',
  },
  friendSearchScreen: {
    noUsersFound: 'Neexistují žádní uživatelé s touto přezdívkou.',
    searchWindow: 'Vyhledejte uživatele podle jejich přezdívky',
  },
  friendRequestScreen: {
    requestsReceived: ({requestsCount}: FriendRequestsCountParams) =>
      `Přijaté žádosti (${requestsCount})`,
    requestsSent: ({requestsCount}: FriendRequestsCountParams) =>
      `Odeslané žádosti (${requestsCount})`,
    lookingForNewFriends: 'Hledáte nové přátele?',
    accept: 'Přijmout',
    remove: 'Odstranit',
  },
  friendListScreen: {
    searchYourFriendList: 'Prohledat seznam přátel',
    drinkingNow: ({count}: EntryCountParams) => `Právě pijí · ${count}`,
    friendsCount: ({count}: EntryCountParams) => `Přátelé · ${count}`,
    friendRequestsA11y: ({count}: EntryCountParams) =>
      `${count} ${pluralizeCzech('žádost o přátelství', 'žádosti o přátelství', 'žádostí o přátelství', count)}`,
    haveSessionCode: 'Máte kód relace?',
    joinWithCode: 'Připojit se kódem',
    userList: 'List vašich přátel',
    offlineNoData:
      'Jste offline. Nepodařilo se načíst vaše přátele. Připojte se a zobrazí se zde.',
  },
  friendAction: {
    error: {
      couldNotSendRequest:
        'Nepodařilo se odeslat žádost o přátelství. Zkuste to prosím znovu.',
      couldNotAcceptRequest:
        'Nepodařilo se přijmout žádost o přátelství. Zkuste to prosím znovu.',
      couldNotRemoveRequest:
        'Nepodařilo se odstranit žádost o přátelství. Zkuste to prosím znovu.',
      couldNotUnfriend:
        'Nepodařilo se odebrat tohoto přítele. Zkuste to prosím znovu.',
      couldNotBlockUser:
        'Nepodařilo se zablokovat tohoto uživatele. Zkuste to prosím znovu.',
      couldNotUnblockUser:
        'Nepodařilo se odblokovat tohoto uživatele. Zkuste to prosím znovu.',
    },
  },
  friendSuggestions: {
    title: 'Koho možná znáte',
    friendsInCommon: ({count}: FriendsInCommonParams) =>
      `${count} ${pluralizeCzech('společný přítel', 'společní přátelé', 'společných přátel', count)}`,
    addFriend: 'Přidat',
    requestSent: 'Žádost odeslána',
    requestFailed: 'Žádost se nepodařilo odeslat. Zkuste to znovu.',
    findFriendsPrompt: 'Hledáte někoho jiného?',
    findFriends: 'Najít přátele',
    showPrevious: 'Zobrazit předchozí',
    showNext: 'Zobrazit další',
    person: ({displayName, reason}: SuggestedPersonParams) =>
      `${displayName}, ${reason}`,
    addPerson: ({displayName}: InviteDisplayNameParams) =>
      `Přidat do přátel: ${displayName}`,
    dismissPerson: ({displayName}: InviteDisplayNameParams) =>
      `Nenavrhovat: ${displayName}`,
    menu: {
      open: 'Možnosti návrhů',
      hide: 'Skrýt na 30 dní',
      settings: 'Nastavení návrhů',
    },
    showMe: {
      label: 'Navrhovat mi přátele',
      description: 'Na domovské obrazovce, z přátel vašich přátel.',
    },
    suggestMe: {
      label: 'Navrhovat mě přátelům mých přátel',
      description: 'Uvidí vaše jméno, fotku a společné přátele.',
    },
  },
  addFriendsScreen: {
    title: 'Přidat přátele',
    yourCode: 'Váš kód',
    search: 'Hledat',
    friendNotOnKiroku: 'Někdo z přátel ještě nemá Kiroku?',
    inviteThemHere: 'Pozvěte ho tady',
    sentRequests: ({count}: EntryCountParams) => `Odeslané žádosti · ${count}`,
  },
  inviteCode: {
    cardCta: 'Naskenujte kód a přidejte si mě v Kiroku',
    friendCount: ({friendCount}: FriendCountParams) =>
      `${friendCount} ${Str.pluralize('přítel', 'přátel', friendCount)}`,
    explain:
      'Přátelé kód naskenují fotoaparátem v telefonu a klepnou na Přidat do přátel. Pak se uvidíte na kartě Přátelé.',
    qrCodeLabel: 'QR kód s vaším odkazem pro přidání do přátel',
    share: 'Sdílet odkaz',
    shareMessage: ({link}: InviteLinkParams) =>
      `Přidej si mě do přátel v Kiroku: ${link}`,
    copyLink: 'Kopírovat odkaz',
    linkCopied: 'Odkaz zkopírován',
    resetLink: 'Vytvořit nový odkaz',
    resetDescription: 'Současný odkaz a QR kód přestanou fungovat.',
    resetTitle: 'Vytvořit nový odkaz?',
    resetPrompt:
      'Současný odkaz a QR kód přestanou fungovat. Kdo je ještě nepoužil, bude potřebovat nový.',
    resetConfirm: 'Vytvořit nový',
    tryAgain: 'Zkusit znovu',
    error: {
      couldNotLoad: 'Nepodařilo se načíst váš odkaz.',
      couldNotReset:
        'Nepodařilo se vytvořit nový odkaz. Zkuste to prosím znovu.',
    },
  },
  addFriendScreen: {
    title: 'Přidat přítele',
    invitedYou: ({displayName}: InviteDisplayNameParams) =>
      `${displayName} si vás chce přidat do přátel v Kiroku.`,
    addFriend: 'Přidat do přátel',
    addedTitle: 'Přítel přidán',
    added: ({displayName}: InviteDisplayNameParams) =>
      `Vy a ${displayName} jste teď přátelé.`,
    alreadyFriends: ({displayName}: InviteDisplayNameParams) =>
      `Vy a ${displayName} už jste přátelé.`,
    viewProfile: 'Zobrazit profil',
    ownInvite:
      'Toto je váš vlastní odkaz. Sdílejte ho, aby si vás přátelé mohli přidat.',
    showMyQrCode: 'Zobrazit můj QR kód',
    blocked:
      'Tohoto uživatele jste zablokoval/a. Pokud si ho chcete přidat do přátel, nejdřív ho odblokujte.',
    manageBlockedUsers: 'Spravovat blokované uživatele',
    signInToAdd: 'Přihlásit se a přidat',
    signInHint: 'Přihlaste se nebo si vytvořte účet a hned vás sem vrátíme.',
    getTheApp: 'Stáhněte si aplikaci Kiroku',
    availableOn: 'K dispozici pro iPhone a Android.',
    forYourIphone: 'Na iPhonu použijte App Store.',
    forYourAndroid: 'Na telefonu s Androidem použijte Google Play.',
    appStoreBadge: 'Stáhnout v App Store',
    googlePlayBadge: 'Získat na Google Play',
    invalidTitle: 'Tento odkaz nefunguje',
    invalid:
      'Možná ho mezitím nahradil nový, nebo je špatně opsaný. Požádejte přítele o nový odkaz.',
    tryAgain: 'Zkusit znovu',
    error: {
      couldNotLoad: 'Nepodařilo se načíst pozvánku.',
      couldNotAdd: 'Tohoto přítele se nepodařilo přidat.',
      generic: 'Něco se pokazilo. Zkuste to prosím znovu.',
    },
  },
  // Shared sessions (Sessions v2 W6a). Filled by the join piece (P1a and P1b).
  sharedSessionJoin: {
    title: 'Připojit se k relaci',
    hostedBy: ({displayName}: InviteDisplayNameParams) =>
      `Hostinský: ${displayName}`,
    people: ({count}: EntryCountParams) =>
      `${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)}`,
    liveFor: ({duration}: SessionDurationParams) => `běží ${duration}`,
    confirmTitle: ({sessionName}: SessionNameParams) =>
      `Připojit se k relaci „${sessionName}“?`,
    becomeFriends: ({displayName}: InviteDisplayNameParams) =>
      `Vy a ${displayName} se stanete přáteli. Uvidíte navzájem své relace a statistiky, stejně jako ostatní přátelé.`,
    becomeFriendsWithHost:
      'Vy a hostinský se stanete přáteli. Uvidíte navzájem své relace a statistiky, stejně jako ostatní přátelé.',
    everyoneSeesDrinks:
      'Všichni v této relaci uvidí drinky, které v ní zaznamenáte.',
    privacySettings: 'Nastavit, co přátelé uvidí',
    join: 'Připojit se',
    // The name would have to be declined ("přidat Petra"), so the button
    // leaves it to the line above it.
    joinAndAdd: () => 'Připojit se a přidat do přátel',
    joinAndAddHost: 'Připojit se a přidat do přátel',
    ownSession: {
      label: 'Vaše živá relace',
      move: ({drinkCount}: DrinkCountParams) =>
        `Přesunout ${drinkCount} ${pluralizeCzech('drink', 'drinky', 'drinků', drinkCount)} do této relace`,
      moveDescription: 'Započítají se sem a vaše vlastní relace se odstraní.',
      keep: 'Nechat zvlášť',
      keepDescription:
        'Vaše vlastní relace poběží dál. Ukončíte ji v kalendáři.',
      keepPhotos:
        'Vaše relace má fotografie, proto zatím zůstane zvlášť. Ukončíte ji v kalendáři.',
      keepLegacy:
        'Vaši relaci sem nelze přesunout, proto zůstane zvlášť. Ukončíte ji v kalendáři.',
    },
    opening: 'Otevírání relace…',
    notFoundTitle: 'Relaci nelze najít',
    notFound: 'Možná už skončila, nebo je kód špatně. Požádejte o kód znovu.',
    enterCode: 'Zadat kód',
    tryAgain: 'Zkusit znovu',
    error: {
      couldNotLoad: 'Relaci se nepodařilo načíst.',
      unable: 'K této relaci se nemůžete připojit.',
      conflict:
        'Připojení se nepovedlo. Relace je možná plná, nebo právě skončila.',
      moveRefused:
        'Vaše drinky se nepodařilo přesunout. Pro připojení nechte svou relaci zvlášť.',
      rateLimited: 'Příliš mnoho pokusů. Počkejte chvíli a zkuste to znovu.',
      stillSaving: 'Vaše drinky se ještě ukládají. Zkuste to za chvíli znovu.',
      generic: 'Něco se pokazilo. Zkuste to znovu.',
    },
    code: {
      hint: 'Zadejte kód, který je pod QR kódem relace.',
      label: 'Kód relace',
      invalid: 'Tohle není kód relace. Kód má 6 písmen a číslic.',
    },
    signInToJoin: 'Přihlásit se a připojit',
    signInHint: 'Přihlaste se nebo si vytvořte účet a hned vás sem vrátíme.',
    unavailableTitle: 'Zatím není k dispozici',
    unavailable: 'Připojit se k relaci někoho jiného v Kiroku zatím nejde.',
    invite: {
      title: 'Pozvánka do relace',
      invitedYou: ({displayName}: InviteDisplayNameParams) =>
        `${displayName} vás zve do relace`,
      invitedYouGeneric: 'Máte pozvánku do relace',
      decline: 'Odmítnout',
      goneTitle: 'Pozvánka už neplatí',
      gone: 'Relace možná skončila, nebo jste na pozvánku už odpověděli.',
    },
  },
  notFoundScreen: {
    title: 'Nenalezeno',
  },
  preferencesScreen: {
    title: 'Předvolby',
    generalSection: {
      title: 'Obecné',
      firstDayOfWeek: 'První den v týdnu',
    },
    sessionReplay: {
      label: 'Přehrávat relace, když je otevřu',
      description:
        'Když relaci otevřete poprvé, večer se přehraje drink po drinku. Uloženo jen v tomto zařízení.',
    },
    drinksAndUnitsSection: {
      title: 'Drinky a jednotky',
      description:
        'Nastavte přepočet drinků na jednotky a kdy se mění barva relace',
      drinksToUnits: 'Drinky na jednotky',
      unitsToColors: 'Jednotky na barvy',
      colorPalette: 'Barevná paleta',
    },
    saving: 'Ukládání vašich předvoleb…',
    unsavedChanges: 'Máte neuložené změny. Opravdu se chcete vrátit zpět?',
  },
  locationPrompt: {
    title: 'Označování drinků polohou',
    prompt:
      'Kiroku může ke každému drinku zaznamenanému během živé relace připojit vaši aktuální polohu, takže se později můžete podívat, kde která relace proběhla. Zařízení vás poté požádá o přístup k poloze. Toto nastavení můžete kdykoli změnit v Nastavení → Soukromí.',
  },
  privacyScreen: {
    title: 'Soukromí',
    friendsVisibilitySection: {
      title: 'Přátelé',
    },
    hideFromAllFriends: {
      label: 'Skrýt má data před všemi přáteli',
      description:
        'Když je zapnuto, žádný přítel neuvidí vaše alkoholové relace.',
    },
    newSessionVisibility: {
      description:
        'Relace, které už máte, se nezmění. Kdo uvidí jednotlivou relaci, můžete i tak změnit v jejích podrobnostech.',
    },
    diagnosticsSection: {
      title: 'Diagnostika',
    },
    crashReporting: {
      label: 'Odesílat hlášení o pádech',
      description:
        'Odesílejte hlášení o pádech, abychom mohli rychleji opravovat chyby.',
    },
    usageData: {
      label: 'Sdílet, jak používáte Kiroku',
      description:
        'Odesílá, které části aplikace otevíráte, kdy zaznamenáváte relaci a jak dlouho vám to trvá. Nikdy neodesílá, co a kolik pijete, kde jste, ani nic z toho, co napíšete.',
    },
    communicationsSection: {
      title: 'Komunikace',
    },
    emailMarketing: {
      label: 'Novinky o aplikaci e-mailem',
      description:
        'Občas vám e-mailem pošleme novinky a tipy k aplikaci Kiroku. Kdykoli to můžete vypnout.',
    },
    locationSection: {
      title: 'Poloha',
    },
    trackLocationDuringSessions: {
      label: 'Označovat drinky polohou',
      description: 'Označte každý drink místem, kde jste ho zaznamenali.',
      permissionBlocked:
        'Nepodařilo se zjistit vaši polohu. Povolte v prohlížeči tomuto webu přístup k poloze a zkuste to znovu.',
    },
    nearbyFriends: {
      description: 'Zjistěte, když je někdo z přátel možná poblízku.',
      on: 'Zapnuto',
      off: 'Vypnuto',
    },
    clearLocationHistory: {
      label: 'Vymazat historii polohy',
      description:
        'Smažte všechny uložené polohy. Vaše relace a drinky zůstanou.',
      confirmPrompt:
        'Tímto trvale smažete polohu uloženou u každého drinku ve všech svých relacích. Relace a drinky zůstanou a označování polohou se tím nevypne.',
      acknowledge: 'Chápu, že to nejde vrátit zpět',
      success: 'Vaše historie polohy byla vymazána.',
      pending: 'Mazání historie polohy…',
      queued: 'Historie polohy se vymaže, až budete zase online.',
      error: 'Historii polohy se nepodařilo vymazat. Zkuste to prosím znovu.',
    },
    blockingSection: {
      title: 'Blokování',
    },
    blockedUsers: {
      label: 'Zablokovaní uživatelé',
      description: 'Zobrazte a spravujte lidi, které jste zablokovali.',
    },
    accountSection: {
      title: 'Účet',
    },
    manageAccount: {
      label: 'Správa účtu',
      description: 'Možnosti účtu, včetně smazání vašeho účtu.',
    },
    error: {
      save: 'Nepodařilo se uložit nastavení soukromí. Zkuste to prosím znovu.',
    },
  },
  notificationsScreen: {
    title: 'Oznámení',
    pushSection: {
      title: 'Push oznámení',
    },
    pushNotifications: {
      label: 'Push oznámení',
      description: 'Dostávejte do telefonu oznámení o aktivitě přátel.',
    },
    friendRequests: {
      label: 'Žádosti o přátelství',
      description:
        'Když vám někdo pošle žádost o přátelství nebo přijme tu vaši.',
    },
    sessionInvites: {
      label: 'Pozvánky do relací',
      description: 'Když vás přítel pozve do relace.',
    },
    friendNearby: {
      label: 'Přátelé poblíž',
      description:
        'Když je někdo z přátel možná poblízku a oběma vám běží relace. Neříká kdo.',
    },
    groupInvites: {
      label: `Pozvánky do ${GROUP_NOUN.genitive}`,
      description: `Když vás přítel pozve do ${GROUP_NOUN.genitive}.`,
    },
    blockedBySystem: 'Oznámení pro Kiroku máte vypnutá v nastavení telefonu.',
    openSettings: 'Otevřít nastavení',
    mobileOnly: 'Oznámení chodí do mobilní aplikace Kiroku.',
  },
  pushNotificationPrompt: {
    title: 'Zapnout oznámení?',
    prompt:
      'Dáme vám vědět, když někdo přijme vaši žádost o přátelství nebo vám nějakou pošle. Změnit to můžete kdykoli v Nastavení.',
    confirm: 'Zapnout',
    cancel: 'Teď ne',
  },
  blockedUsersScreen: {
    title: 'Zablokovaní uživatelé',
    unblockNote:
      'Odblokování nepřidá daného člověka zpět mezi přátele. Abyste byli znovu přáteli, musí jeden z vás poslat novou žádost o přátelství.',
    unblock: 'Odblokovat',
    unknownUser: 'Zablokovaný uživatel',
    emptyList: {
      title: 'Zatím jste nikoho nezablokovali',
      subtitle:
        'Když někoho zablokujete, objeví se zde, abyste ho mohli později odblokovat.',
    },
  },
  unitsToColorsScreen: {
    title: 'Jednotky na barvy',
    description:
      'Nastavte maximální počet jednotek pro mírnou a střední relaci. Cokoli nad tím už je náročná relace.',
  },
  colorPaletteScreen: {
    title: 'Barvy relací',
    description:
      'Vyberte si barevnou paletu pro ukazatele relací v kalendáři i na obrazovkách relací.',
    palettes: {
      classic: 'Klasická',
      sunset: 'Západ slunce',
      ocean: 'Oceán',
      mono: 'Monochromatická',
      colorblindSafe: 'Pro barvoslepé',
      brand: 'Značka',
      pink: 'Růžová',
    },
    descriptions: {
      classic: 'Barvy semaforu',
      sunset: 'Teplé zemité tóny',
      ocean: 'Klidné modré a tyrkysové',
      mono: 'Pouze odstíny šedé',
      colorblindSafe: 'Rozlišitelné pro barvoslepé',
      brand: 'Značkové barvy Kiroku',
      pink: 'Růžová až po červenou',
    },
    useOwnPaletteForOthers: {
      label: 'Používat moji paletu pro všechny',
      description:
        'Relace přátel se zobrazí ve vybrané paletě místo v jejich vlastní.',
    },
    custom: {
      label: 'Vlastní',
      description: 'Vyberte si vlastní barvu pro každou úroveň relace.',
      createYourOwn: 'Vytvořte si vlastní',
      select: 'Použít vlastní paletu',
      edit: 'Upravit vlastní paletu',
    },
    editor: {
      title: 'Vlastní paleta',
      selectBand: 'Vyberte úroveň a poté zvolte její barvu.',
      save: 'Uložit paletu',
    },
    bands: {
      green: 'Žádné drinky',
      yellow: 'Mírná',
      orange: 'Střední',
      red: 'Náročná',
      black: 'Blackout',
    },
    hex: {
      label: 'Hex barva',
      placeholder: '#RRGGBB',
      invalid: 'Zadejte platnou hex barvu, například #1A2B3C.',
    },
  },
  drinksToUnitsScreen: {
    title: 'Drinky na jednotky',
    description: 'Zvolte, kolika jednotkám je roven každý z drinků',
  },
  languageScreen: {
    language: 'Jazyk',
    languages: {
      en: {
        label: 'Angličtina',
      },
      cs_cz: {
        label: 'Čeština',
      },
    },
  },
  themeScreen: {
    theme: 'Motiv',
    themes: {
      dark: {
        label: 'Tmavý',
      },
      light: {
        label: 'Světlý',
      },
      system: {
        label: 'Systémový',
      },
    },
    loading: 'Nastavuji motiv. Prosím čekejte…',
    chooseThemeBelowOrSync:
      'Vyberte motiv níže, nebo jej synchronizujte s nastavením vašeho zařízení.',
  },
  adminScreen: {
    title: 'Nástroje pro administrátory',
    generalSection: 'Obecné',
    seeFeedback: 'Zobrazit zpětnou vazbu',
    seeBugReports: 'Zobrazit hlášení chyb',
    feedback: 'Zpětná vazba',
    bugReports: 'Hlášení chyb',
  },
  sessionSummaryScreen: {
    friend: {
      report: 'Nahlásit tuto relaci',
      unavailable: 'Tato relace není dostupná.',
    },
    generalSection: {
      sessionColor: 'Barva relace',
      name: 'Název',
      units: 'Jednotky',
      type: 'Typ relace',
      startTime: 'Čas zahájení',
      lastDrinkAdded: 'Poslední přidaný drink',
      endTime: 'Čas ukončení',
    },
    statsSection: {
      duration: 'Délka',
      drinks: 'Drinky',
    },
    drinksSection: {
      title: 'Zkonzumované drinky',
    },
    detailsSection: {
      title: 'Podrobnosti',
    },
  },
  appShareScreen: {
    title: 'Sdílet aplikaci',
    sectionTitle: 'Sezvěte své přátele!',
    prompt:
      'Líbí se vám Kiroku? Sdílejte ho s přáteli! Stačí poslat odkaz nebo naskenovat QR kód.',
    link: 'Zkopírovat odkaz ke sdílení do schránky',
    linkCopied: 'Odkaz ke sdílení byl zkopírován do schránky!',
    qrCode: 'Zobrazit QR kód',
    error: {
      copy: 'Chyba při kopírování do schránky. Zkuste to prosím znovu.',
    },
  },
  settingsScreen: {
    title: 'Nastavení',
    general: 'Obecné',
    reportBug: 'Nahlásit chybu',
    giveFeedback: 'Poslat zpětnou vazbu',
    help: 'Nápověda a podpora',
    signOut: 'Odhlásit se',
    shareTheApp: 'Sdílet aplikaci',
    adminTools: 'Nástroje pro administrátory',
    about: 'O aplikaci',
    signOutConfirmationText: 'Opravdu se chcete odhlásit?',
    signOutUnsentSessionsText:
      'Některé změny u drinků a relací se ještě neodeslaly. Pokud se teď odhlásíte, přijdete o ně.',
    signOutUnsentChangesText:
      'Některé změny se ještě neodeslaly. Pokud se teď odhlásíte, přijdete o ně.',
    signingOut: 'Odhlašuji…',
    aboutScreen: {
      viewTheCode: 'Zobrazit zdrojový kód',
      aboutKiroku: 'O Kiroku',
      description:
        'Kiroku je mobilní aplikace, která vám pomáhá sledovat konzumaci alkoholu.',
      joinDiscord: 'Připojte se na náš Discord',
      versionLetter: 'v',
    },
    termsOfServiceScreen: {
      loading: 'Načítám Podmínky služby…',
    },
    subscriptionTermsScreen: {
      loading: 'Načítám Podmínky předplatného…',
    },
    helpScreen: {
      loading: 'Načítám podporu…',
    },
    error: {},
  },
  supporter: {
    badgeAccessibilityLabel: 'Kiroku Supporter',
    menuEntry: 'Podpořit Kiroku',
    tipJar: {
      title: 'Dýško koutek',
      subtitle:
        'Kiroku je zdarma a bez reklam. Pro podpoření aplikace nás můžete pozvat na pivko.',
      heroTitle: 'Pozvi vývojáře na pivko',
      tierSmallBeerShort: 'Malé pivo',
      tierBeerShort: 'Velké pivo',
      tierRoundShort: 'Runda',
      mostPopular: 'Oblíbené',
      ctaSmallBeer: ({price}: SupporterPriceParams) =>
        `Koupit malé pivo · ${price}`,
      ctaBeer: ({price}: SupporterPriceParams) =>
        `Koupit velké pivo · ${price}`,
      ctaRound: ({price}: SupporterPriceParams) => `Koupit rundu · ${price}`,
      // Czech has three forms here: 1 pivo, 2-4 piva, 5+ piv.
      thanksCount: ({count}: SupporterTipCountParams) => {
        if (count === 1) {
          return 'Koupili jste nám pivo';
        }
        if (count >= 2 && count <= 4) {
          return `Koupili jste nám ${count} piva`;
        }
        return `Koupili jste nám ${count} piv`;
      },
      unlocksNothing:
        'Příspěvky jsou dobrovolné a nic neodemykají. Aplikace zůstává stejná pro všechny.',
      thanks: 'Děkujeme za pivo. Teď si běž dát jedno ty!',
      cheersTitle: 'Na zdraví.',
      receiptNote: 'Víc piv pro nás, lepší aplikace pro vás!',
      loading: 'Načítám dýško koutek…',
      unavailable:
        'Dýško koutek se teď nepodařilo načíst. Zkontrolujte připojení a zkuste to znovu.',
      webUnavailable: 'Příspěvky jsou dostupné v mobilní aplikaci.',
      purchaseError: ({message}: SupporterPurchaseErrorParams) =>
        `Nákup se nezdařil: ${message}. Zkuste to prosím znovu.`,
    },
    // Playful headline, so tykání (a punchline); the body and buttons stay plain.
    // The card only appears from 5 sessions up, so the 5+ form "relací" is
    // always right.
    tipJarPrompt: {
      title: ({sessionCount}: TipJarPromptTitleParams) =>
        `${sessionCount} zaznamenaných relací. Nepozveš vývojáře na pivko?`,
      body: 'Kiroku je zdarma a bez reklam. Příspěvky nic neodemykají.',
      accept: 'Pozvat na pivko',
      notNow: 'Teď ne',
      never: 'Už se neptat',
    },
    paywallScreen: {
      title: 'Podpořit Kiroku',
      heroPill: 'Odznak podporovatele',
      heroTitle: 'Staňte se Kiroku Supporter',
      heroSubtitle:
        'Vyjádřete svou podporu a získejte exkluzivní odznak podporovatele.',
      featureBadgeTitle: 'Odznak podporovatele',
      featureBadgeDescription:
        'Exkluzivní odznak zobrazený na vašem veřejném profilu',
      featureSupportTitle: 'Podpora vývoje',
      featureSupportDescription:
        'Pomozte udržet Kiroku zdarma a aktivně vyvíjené',
      featureEarlyAccessTitle: 'Předčasný přístup',
      featureEarlyAccessDescription:
        'Buďte první, kdo se dozví o nových funkcích a aktualizacích',
      planAnnualTitle: 'Roční',
      planMonthlyTitle: 'Měsíční',
      planMonthlyBilling: 'Účtováno měsíčně',
      bestValue: 'Nejlepší cena',
      pricePerYearShort: ({price}: SupporterPriceParams) => `${price} / rok`,
      pricePerMonthShort: ({price}: SupporterPriceParams) => `${price} / měs`,
      pricePerYear: ({price}: SupporterPriceParams) => `${price} / rok`,
      pricePerMonth: ({price}: SupporterPriceParams) => `${price} / měsíc`,
      startSupportingCta: ({price}: SupporterPriceParams) =>
        `Podpořit za ${price}`,
      loading: 'Načítám detaily předplatného…',
      thanksTitle: 'Jste Kiroku Supporter',
      thanksSubtitle:
        'Děkujeme za podporu. Odznak podporovatele je nyní viditelný na vašem profilu.',
      unavailableTitle: 'Předplatné není dostupné',
      unavailableSubtitle:
        'Nepodařilo se nám načíst předplatné podporovatele. Zkontrolujte připojení a zkuste to znovu.',
      purchaseError: ({message}: SupporterPurchaseErrorParams) =>
        `Nákup se nezdařil: ${message}. Zkuste to prosím znovu.`,
      restoreError: ({message}: SupporterPurchaseErrorParams) =>
        `Obnovení se nezdařilo: ${message}. Zkuste to prosím znovu.`,
      restorePurchases: 'Obnovit nákupy',
      restoreEmpty:
        'Na tomto účtu jsme nenašli žádné předchozí předplatné podporovatele. Pokud jste si jej pořídili na jiném zařízení, přihlaste se stejným účtem a zkuste to znovu.',
      autoRenewalNotice:
        'Předplatné se měsíčně automaticky obnovuje, dokud jej nezrušíte. Spravovat či zrušit jej můžete kdykoliv v App Store nebo Google Play, nejpozději 24 hodin před obnovením.',
      retry: 'Zkusit znovu',
      manageSubscriptionLink: 'Spravovat předplatné',
    },
    manageSubscription: {
      title: 'Správa předplatného',
      statusHeader: 'Stav předplatného',
      status: {
        active: 'Aktivní',
        cancelled: ({date}: SupporterCancelledStatusParams) =>
          `Zrušeno, aktivní do ${date}`,
        gracePeriod: 'Problém s platbou',
        expired: 'Vypršelo',
      },
      renewsOn: ({date}: SupporterRenewalDateParams) => `Obnoví se ${date}`,
      expiredOn: ({date}: SupporterRenewalDateParams) => `Vypršelo ${date}`,
      manageInAppStore: 'Spravovat v App Store',
      manageInGooglePlay: 'Spravovat v Google Play',
      restorePurchases: 'Obnovit nákupy',
      restoreSuccess: 'Nákupy obnoveny. Váš status podporovatele je aktivní.',
      restoreError: ({message}: SupporterPurchaseErrorParams) =>
        `Obnovení se nezdařilo: ${message}. Zkuste to prosím znovu.`,
      restoreEmpty:
        'Na tomto účtu nebylo nalezeno žádné aktivní předplatné podporovatele.',
      billingIssueCopy:
        'Vaši platbu se nepodařilo zpracovat. Aktualizujte způsob platby, abyste si zachovali status podporovatele.',
      expiredCopy:
        'Vaše předplatné podporovatele vypršelo. Předplatné si můžete obnovit na obrazovce Podpořit Kiroku.',
    },
  },
  // Kiroku Plus (docs/premium.md). Tykání in the headlines only, the rest is
  // vykání. The name takes no ending and is neuter.
  plus: {
    name: 'Kiroku Plus',
    coinAccessibilityLabel: 'Má Kiroku Plus',
    appStore: 'App Store',
    googlePlay: 'Google Play',
    page: {
      title: 'Připiš si Kiroku na lístek',
      subtitle: `Pár věcí navíc pro vás a vaši ${GROUP_NOUN.accusative}. Platí se měsíčně.`,
      perks: {
        adFree: {title: 'Žádné reklamy', text: 'Ani ty naše.'},
        extraPalettes: {
          title: ({count}: PlusCountParams) =>
            `${count} ${pluralizeCzech('další paleta', 'další palety', 'dalších palet', count)}`,
          text: 'Pojmenované po drincích. Vaše večery v nich uvidí i přátelé.',
        },
        customPalette: {
          title: 'Vlastní paleta',
          text: 'Namíchejte si pět barev, které nemá nikdo jiný.',
        },
        coin: {
          title: 'Mince vedle vašeho jména',
          text: 'V přehledu, v seznamech i na profilu.',
        },
        crews: {
          title: ({count}: PlusCountParams) =>
            `Až ${count} ${pluralizeCzech(`vlastní ${GROUP_NOUN.nominative}`, `vlastní ${GROUP_NOUN.few}`, `vlastních ${GROUP_NOUN.many}`, count)}`,
          text: 'Založte jednu do práce a druhou pro všechny ostatní.',
        },
        people: {
          title: ({count}: PlusCountParams) =>
            `${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)} v jedné relaci`,
          text: ({count}: PlusCountParams) =>
            `Bez Plus jich ${pluralizeCzech('je', 'jsou', 'je', count)} ${count}.`,
        },
        photos: {
          title: ({count}: PlusCountParams) =>
            `${count} ${pluralizeCzech('fotografie', 'fotografie', 'fotografií', count)} v relaci`,
          text: ({count}: PlusCountParams) => `Bez Plus jich je ${count}.`,
        },
      },
      freeTitle: 'Vždycky zdarma',
      freeText: ({hasSharedSessions, hasCrews}: PlusFreeParams) =>
        `${[
          'Zaznamenávání',
          'celá historie',
          'přátelé',
          ...(hasSharedSessions ? ['společné relace'] : []),
          ...(hasCrews ? [`připojení k ${GROUP_NOUN.dative}`] : []),
        ].join(', ')} a statistiky.`,
      perMonth: 'měsíčně',
      getPlus: 'Pořídit Kiroku Plus',
      startTrial: ({length}: PlusTrialParams) => `Vyzkoušet ${length} zdarma`,
      trialDays: ({count}: PlusCountParams) =>
        `${count} ${pluralizeCzech('den', 'dny', 'dní', count)}`,
      trialMonths: ({count}: PlusCountParams) =>
        `${count} ${pluralizeCzech('měsíc', 'měsíce', 'měsíců', count)}`,
      renewal: ({store}: PlusStoreParams) =>
        `Předplatné se obnovuje každý měsíc, dokud ho nezrušíte. Zrušit ho můžete kdykoli v ${store}.`,
      renewalAfterTrial: ({length, price, date, store}: PlusTermsTrialParams) =>
        `${length} zdarma, potom ${price} měsíčně od ${date}, dokud předplatné nezrušíte. Zrušit ho můžete kdykoli v ${store}.`,
      restore: 'Obnovit nákupy',
      loading: 'Volám na bar…',
      unavailable:
        'Plus se teď nepodařilo načíst. Zkontrolujte připojení a zkuste to znovu.',
      web: 'Plus si pořídíte v mobilní aplikaci. Pokud ho máte, platí i tady.',
      pending: 'Nákup čeká na schválení. Plus začne platit, jakmile projde.',
      alreadyOwned:
        'Na tomto účtu v obchodě už Kiroku Plus je. Obnovte nákupy, ať platí i tady.',
      stillReaching:
        'Máte to na lístku. Něco z toho může dorazit až za chvíli.',
      purchaseError: 'Nákup neprošel. Zkuste to znovu.',
      restoreEmpty:
        'Na tomto účtu v obchodě jsme Kiroku Plus nenašli. Pokud jste ho koupili přes jiný účet, nejdřív se přihlaste k němu.',
      restored: 'Vítejte zpátky. Plus zase platí.',
      otherAccount:
        'Toto předplatné patří k jinému účtu v Kiroku. Přihlaste se k němu, ať ho můžete používat.',
    },
    member: {
      title: 'Kiroku už máš na lístku',
      renews: ({date, store, price}: PlusRenewalParams) =>
        price
          ? `${date} se předplatné v ${store} obnoví za ${price}.`
          : `${date} se předplatné v ${store} obnoví.`,
      ends: ({date}: PlusDateParams) => `Platí do ${date}. Už se neobnoví.`,
      neverEnds: 'Je to na nás, napořád.',
      giftUntil: ({date}: PlusDateParams) => `Je to na nás do ${date}.`,
      paymentFailed: ({store}: PlusStoreParams) =>
        `Poslední platba neprošla. Zkontrolujte platební údaje v ${store}, ať o Plus nepřijdete.`,
      paused: ({store}: PlusStoreParams) => `Pozastaveno v ${store}.`,
      ended: ({date}: PlusDateParams) =>
        `Plus skončilo ${date}. Všechno, co jste zaznamenali, tu zůstává.`,
      otherStore: ({store}: PlusStoreParams) =>
        `Pořídili jste ho v ${store}, spravuje se tedy tam.`,
      manage: 'Spravovat nebo zrušit',
      wearPalette: 'Změnit paletu',
      mixPalette: 'Namíchat vlastní',
      startCrew: `Založit další ${GROUP_NOUN.accusative}`,
      deleteNote: ({store}: PlusStoreParams) =>
        `Smazáním aplikace ani účtu v Kiroku předplatné neskončí. Ukončíte ho jen v ${store}.`,
    },
    settings: {
      text: 'Bez reklam, víc palet a mince u jména',
      renews: ({date}: PlusDateParams) => `Obnoví se ${date}`,
      ends: ({date}: PlusDateParams) => `Platí do ${date}`,
      paymentFailed: 'Poslední platba neprošla',
      tipJar:
        'Kiroku můžete podpořit přes Plus, nebo nás pozvat na pivko. To druhé nic neodemyká.',
    },
    ads: {
      label: 'Naše vlastní reklama',
      seePlus: 'Co Plus přidává',
      notNow: 'Teď ne',
      adFree: {
        title: 'Tuhle reklamu jsme si sem dali sami.',
        text: 'S Kiroku Plus zmizí, a všechny ostatní taky.',
        button: 'Pryč se mnou',
      },
      palette: {
        title: 'Kalendář umí každou barvu, kterou namícháš.',
        text: 'Vaše večery v ní uvidí i přátelé.',
        button: 'Namíchat',
      },
      spritz: {
        title: 'Tvému kalendáři by slušel Spritz.',
        text: 'Vyzkoušejte si šest palet pojmenovaných po drincích. S Plus si necháte kteroukoli.',
        button: 'Vyzkoušet',
      },
      coin: {
        title: 'Pořiď si minci ke jménu.',
        text: 'Pivo za ni nedostanete, ale přátelé ji uvidí.',
        button: 'Ukázat',
      },
      crews: {
        title: `${GROUP_NOUN.Nominative} z práce o té druhé vědět nemusí.`,
        text: ({count}: PlusCountParams) => `S Plus jich založíte až ${count}.`,
        button: 'Ukázat',
      },
      photos: {
        title: ({count}: PlusCountParams) =>
          `${count} ${pluralizeCzech('fotografie', 'fotografie', 'fotografií', count)} nestačí?`,
        text: ({count}: PlusCountParams) =>
          `S Plus se jich do jedné relace vejde ${count}.`,
        button: 'Udělat místo',
      },
    },
    limits: {
      seePlus: 'Co je Kiroku Plus',
      notNow: 'Teď ne',
      crews: {
        title: ({count}: PlusCountParams) =>
          count === 1
            ? `Jednu ${GROUP_NOUN.accusative} máte zdarma. Tahle by byla navíc.`
            : `Zdarma můžete založit nejvýš ${count}. Tahle by byla navíc.`,
        lockedTitle: `Založení ${GROUP_NOUN.genitive} je součástí Kiroku Plus.`,
        text: ({count}: PlusCountParams) =>
          `S Kiroku Plus jich můžete založit až ${count}. Připojit se k ${GROUP_NOUN.dative} někoho jiného nikdy nic nestojí.`,
      },
      photos: {
        title: ({count}: PlusCountParams) =>
          `${pluralizeCzech('To je', 'To jsou', 'To je', count)} ${count} ${pluralizeCzech('fotografie', 'fotografie', 'fotografií', count)}, víc se jich bez Plus nevejde.`,
        text: ({count}: PlusCountParams) =>
          `S Plus se jich vejde ${count}. Ty, které tu máte, zůstanou tak jako tak.`,
      },
      customPalette: {
        title: 'Vlastní paleta je součástí Kiroku Plus.',
        text: 'Pět barev, ve kterých vaše večery uvidí i přátelé.',
        keepsOwn: 'Paletu, kterou máte, si necháte.',
      },
      people: {
        title: ({count}: PlusCountParams) =>
          `Bez Plus se k vašemu stolu ${pluralizeCzech(`vejde ${count} člověk`, `vejdou ${count} lidé`, `vejde ${count} lidí`, count)}.`,
        text: ({count}: PlusCountParams) =>
          `S Plus je tu místo pro ${count} a stačí, když ho má jeden z vás.`,
      },
    },
    palettes: {
      section: 'S Plus',
      suitsYou: ({name}: PlusPaletteNameParams) => `${name} ti sluší.`,
      wearIt: 'S Kiroku Plus vám zůstane',
      keepIt: 'Nechat si',
    },
  },
  premiumFeatures: {
    plusBadge: 'Plus',
    upsellAccessibilityLabel: 'Funkce Kiroku Plus. Klepnutím se dozvíte více.',
  },
  accountScreen: {
    title: 'Detaily profilu',
    generalOptions: {
      title: 'Obecné',
    },
    personalDetails: {
      title: 'Osobní údaje',
      subtitle:
        'Tyto údaje nám pomáhají poskytovat vám co nejlepší uživatelský zážitek.',
    },
  },
  drinkingSession: {
    type: {
      live: 'Živá',
      edit: 'Zpětná',
    },
    live: {
      title: 'Živá',
      description: 'Přidávejte drinky průběžně',
    },
    edit: {
      title: 'Zpětná',
      description: 'Zaznamenejte své minulé relace',
    },
    error: {
      missingId: 'Chybí ID relace',
    },
    // Czech says "Páteční večer", not "Pátek večer": the weekday becomes an
    // adjective, picked by index (0 is Sunday) instead of the noun the code
    // passes in `weekday`. A session with no time of day is named after the
    // noun alone ("Pátek"), which the code builds without a string.
    defaultName: ({weekdayIndex, partOfDay}: SessionDefaultNameParams) =>
      `${
        [
          'Nedělní',
          'Pondělní',
          'Úterní',
          'Středeční',
          'Čtvrteční',
          'Páteční',
          'Sobotní',
        ][weekdayIndex] ?? ''
      } ${partOfDay}`.trim(),
    partOfDay: {
      morning: 'ráno',
      lunchtime: 'poledne',
      afternoon: 'odpoledne',
      evening: 'večer',
      night: 'noc',
    },
  },
  startSession: {
    ongoingSessions: 'Probíhající relace',
    startNewSession: 'Spustit novou relaci',
    newSessionExplained: 'Spustit relaci (plovoucí tlačítko)',
    openRunningSession: 'Otevřít probíhající relaci',
    dayMenu: {
      title: 'Kdy to bylo?',
      today: 'Dnes',
      yesterday: 'Včera',
      anotherDay: 'Jiný den',
      dayFormat: 'EEEE d. M.',
      shortDayFormat: 'd. M.',
      todayDescription: ({day}: DayInWordsParams) =>
        `${day} Přidávejte průběžně`,
      yesterdayDescription: ({day}: DayInWordsParams) =>
        `${day} Doplňte drinky`,
      yesterdayLoggedDescription: ({day}: DayInWordsParams) =>
        `${day} Doplňte, co máte zapsané`,
      anotherDayDescription: 'Vyberte datum a doplňte drinky',
      endFirst: ({day}: DayInWordsParams) => `Nejdřív ukončete relaci z ${day}`,
      stillRunning: ({time}: LastDrinkTimeParams) =>
        `Ještě běží, poslední drink: ${time}`,
      stillRunningNoDrinks: 'Ještě běží, zatím bez drinků',
    },
    sessionFrom: ({startTime}: SessionStartTimeParams) =>
      `Relace od ${startTime}`,
    unavailableTitle: 'Relace se nenačetly',
    unavailableMessage:
      'Nepodařilo se načíst vaše relace. Připojte se k internetu a zkuste to znovu.',
  },
  userNameScreen: {
    headerTitle: 'Uživatelské jméno',
    explanation:
      'Zobrazení vašeho jména pomáhá vašim přátelům snadno vás najít a poznat na vašem profilu.',
    note: 'Poznámka: Vaše jméno se zatím jinde v aplikaci nezobrazuje. Pracujeme na tom!',
  },
  displayNameScreen: {
    headerTitle: 'Přezdívka',
    isShownOnProfile: 'Vaše přezdívka se zobrazuje na vašem profilu.',
  },
  onboarding: {
    title: 'Začínáme',
    stepCounter: ({currentStep, totalSteps}: OnboardingStepCounterParams) =>
      `Krok ${currentStep} z ${totalSteps}`,
    terms: {
      heading: 'Přečtěte si prosím naše podmínky služby',
      description:
        'Před pokračováním si prosím přečtěte podmínky služby a zásady ochrany osobních údajů.',
    },
    usualDrinks: {
      heading: 'Co obvykle pijete?',
      changeLater: 'Změnit to můžete v Nastavení.',
    },
  },
  usualDrinks: {
    title: 'Co obvykle pijete',
    description:
      'Začněte tím, co pijete nejčastěji. Vybrané drinky se vám budou nabízet jako první.',
    serving: ({ml, abv}: DrinkServingParams) => `${ml} ml · ${abv} %`,
    changeServing: ({drink, serving}: DrinkWithServingParams) =>
      `Změnit velikost a sílu: ${drink}, ${serving}`,
  },
  timezoneScreen: {
    timezone: 'Časové pásmo',
    isShownOnProfile: 'Vaše časové pásmo je zobrazeno na vašem profilu.',
    getLocationAutomatically: 'Automaticky zjistit polohu',
  },
  emailScreen: {
    title: 'Aktualizovat e-mail',
    prompt:
      'Váš e-mail se používá k přihlášení a k zasílání důležitých oznámení.',
    note: 'Poznámka: Po potvrzení vám na novou adresu pošleme ověřovací e-mail. Pro dokončení změny ji budete muset ověřit a poté aplikaci restartovat, abyste viděli změny.',
    enterEmail: 'Zadejte svou e-mailovou adresu',
    submit: 'Aktualizovat e-mail',
    sending: 'Aktualizujeme e-mail…',
    success: ({email}: UpdateEmailSentEmailParams) =>
      `E-mail s instrukcemi ke změně e-mailové adresy byl odeslán na ${email}. Po změně e-mailu prosím znovu načtěte aplikaci.`,
    enterPasswordToConfirm: 'Pro ověření vaší identity zadejte prosím heslo.',
    enterPassword: 'Zadejte heslo',
  },
  verifyEmailScreen: {
    title: 'Ověřte svůj e-mail',
    body: ({email}: VerifyEmailScreenEmailParmas) =>
      `Poslali jsme ověřovací odkaz na adresu ${email ?? 'vaši adresu'}. Otevřete jej pro potvrzení a vraťte se zpět. Nevidíte ho? Podívejte se do složky spamu.`,
    sendFailed: ({email}: VerifyEmailScreenEmailParmas) =>
      `Ověřovací e-mail se nám nepodařilo odeslat na adresu ${email ?? 'vaši adresu'}. Klepněte na 'Znovu odeslat e-mail' a zkuste to ještě jednou.`,
    resendEmail: 'Znovu odeslat e-mail',
    emailSent: 'Ověřovací e-mail byl odeslán.',
    emailVerified: 'E-mail byl ověřen!',
    iHaveVerified: 'E-mail mám ověřený',
    useADifferentEmail: 'Špatný e-mail? Použijte jiný',
    skipVerificationDevOnly: 'Přeskočit ověření (pouze pro vývoj)',
    changeEmail: {
      title: 'Použít jiný e-mail',
      prompt:
        'Zadejte novou adresu a heslo. Ověřovací odkaz vám pošleme na ni.',
      newEmailLabel: 'Nová e-mailová adresa',
      passwordLabel: 'Vaše heslo',
      submit: 'Odeslat ověřovací odkaz',
      sent: ({email}: VerifyEmailScreenEmailParmas) =>
        `Ověřovací odkaz byl odeslán na ${email}. Otevřete jej a pak klepněte na 'E-mail mám ověřený'.`,
      back: 'Zpět',
      error: {
        passwordRequired: 'Zadejte prosím heslo.',
      },
    },
    error: {
      generic: 'Chyba při ověřování vašeho e-mailu',
      sending: 'Chyba při odesílání ověřovacího e-mailu',
      emailSentRecently:
        'Před odesláním dalšího ověřovacího e-mailu chvíli vyčkejte.',
      emailNotVerified: 'Váš e-mail stále nebyl ověřen.',
    },
  },
  reportBugScreen: {
    title: 'Nahlásit chybu',
    prompt: 'Co se stalo? Prosím podrobně popište vzniklou chybu níže.',
    describeBug: 'Popište chybu zde',
    submit: 'Odeslat hlášení',
    sent: 'Hlášení chyby bylo odesláno!',
  },
  feedbackScreen: {
    title: 'Zpětná vazba',
    prompt: 'Co byste chtěli, abychom zlepšili?',
    enterFeedback: 'Zadejte svou zpětnou vazbu zde',
    submit: 'Odeslat zpětnou vazbu',
    sent: 'Zpětná vazba odeslána!',
  },
  accountSuspendedScreen: {
    title: 'Účet pozastaven',
    body: 'Váš účet byl pozastaven kvůli porušení našich pravidel komunity. Pokud si myslíte, že jde o omyl, kontaktujte podporu.',
    contactSupport: 'Kontaktovat podporu',
  },
  reportUserScreen: {
    title: 'Nahlásit',
    prompt:
      'Proč tohoto uživatele nahlašujete? Vaše hlášení je soukromé a bude předáno našemu moderátorskému týmu.',
    photoPrompt:
      'Proč tuto fotografii nahlašujete? Vaše hlášení je soukromé a bude předáno našemu moderátorskému týmu.',
    sessionPrompt:
      'Proč tuto relaci nahlašujete? Vaše hlášení je soukromé a bude předáno našemu moderátorskému týmu.',
    reasons: {
      session: 'Nevhodná relace',
      inappropriateName: 'Nevhodné jméno',
      inappropriatePhoto: 'Nevhodný profilový obrázek',
      sessionPhoto: 'Nevhodná fotografie z relace',
      harassment: 'Obtěžování nebo šikana',
      other: 'Něco jiného',
    },
    descriptionLabel: 'Přidejte podrobnosti (volitelné)',
    alsoBlock: 'Také zablokovat tohoto uživatele',
    submit: 'Odeslat hlášení',
    successTitle: 'Hlášení přijato',
    successMessage:
      'Děkujeme za upozornění. Náš moderátorský tým tohoto uživatele prověří.',
    queuedTitle: 'Hlášení uloženo',
    queuedMessage: 'Odešleme ho, až budete zase online.',
  },
  manageAccountScreen: {
    title: 'Správa účtu',
    dangerZone: {
      title: 'Nevratné akce',
      subtitle: 'Tyto akce jsou trvalé a nelze je vrátit zpět.',
    },
    deleteAccount: {
      title: 'Smazat účet',
    },
  },
  deleteAccountScreen: {
    deleteAccount: 'Smazat účet',
    reasonForLeavingPrompt:
      'Mrzí nás, že odcházíte! Mohli byste nám prosím sdělit proč, abychom se mohli zlepšit?',
    enterMessageHere: 'Zadejte zde svou zprávu',
    deleteAccountWarning: 'Smazání účtu nelze vrátit zpět.',
    deleteAccountPermanentlyDeleteData:
      'Opravdu chcete smazat svůj účet? Tím trvale odstraníte všechna svá data.',
    enterPasswordToConfirm: 'Zadejte prosím své heslo pro potvrzení.',
    enterPassword: 'Zadejte heslo',
    deletingAccount: 'Probíhá mazání vašeho účtu…',
    confirmWithProviderPrompt: ({provider}: ConfirmWithProviderPromptParams) =>
      `Pro potvrzení smazání budete vyzváni k přihlášení pomocí ${provider}.`,
    error: {
      unsupportedProvider:
        'Pokud chcete smazat účet s přihlášením přes Apple nebo Google, otevřete Kiroku v telefonu.',
    },
  },
  profileScreen: {
    title: 'Profil',
    titleNotSelf: 'Profil uživatele',
    seeAllFriends: 'Zobrazit všechny přátele',
    seeCommonFriends: 'Zobrazit společné přátele',
    manageFriend: 'Spravovat přítele',
    report: 'Nahlásit',
    unfriendPrompt: 'Opravdu chcete tohoto uživatele odebrat z přátel?',
    unfriend: 'Odebrat z přátel',
    blockUser: 'Zablokovat uživatele',
    blockUserTitle: 'Zablokovat tohoto uživatele?',
    blockUserPrompt:
      'Zablokování zruší vaše přátelství a skryje vás navzájem. Daný uživatel vás nenajde ani vám nepošle žádost o přátelství. Později ho můžete odblokovat.',
    hideDataFromFriend: 'Skrýt má data před tímto přítelem',
    showDataToFriend: 'Zobrazit má data tomuto příteli',
    hiddenFromFriend: 'Tento přítel nevidí vaše alkoholové relace.',
    hideFromFriendPending:
      'Vaše alkoholové relace se před tímto přítelem skryjí, až budete zase online.',
    showToFriendPending:
      'Vaše alkoholové relace se tomuto příteli zobrazí, až budete zase online.',
    commonFriendsLabel: ({hasCommonFriends}: CommonFriendsLabelParams) =>
      `${hasCommonFriends ? 'Společní přátelé:' : 'Přátelé:'}`,
    profileImage: 'Profilový obrázek',
    photoLoadError: 'Profilový obrázek se nepodařilo načíst.',
    offlineUnavailableTitle: 'Profil se nepodařilo načíst',
    offlineUnavailableMessage:
      'Tento profil se nepodařilo načíst v režimu offline. Pro zobrazení se znovu připojte.',
    sessionsUnavailableTitle: 'Relace se nepodařilo načíst',
    sessionsEnd: 'Žádné starší relace.',
    privateTitle: 'Soukromý profil',
    privateMessage: 'Relace tohoto uživatele jsou soukromé.',
  },
  statistics: {
    title: 'Statistiky',
    period: {
      weekOf: ({date}: WeekOfParams) => `Týden od ${date}`,
    },
    tabs: {
      overview: {
        label: 'Přehled',
        hero: {
          label: 'Jednotky za období',
          unit: 'jednotek',
        },
        delta: {
          vsPrevious: 'vs předchozí',
        },
        sections: {
          highlights: 'Hlavní body',
          consumption: 'Konzumace',
          heavyDays: 'Náročné dny',
        },
        kpi: {
          afDays: {label: 'Dny bez alkoholu'},
          dryStreak: {label: 'Nejdelší série bez alkoholu', unit: 'dní'},
          sessions: {label: 'Relace'},
          heaviestDay: {label: 'Nejnáročnější den', unit: 'jednotek'},
          avgPerDrinkingDay: {label: 'Průměr / den pití', unit: 'jednotek'},
          monthlyAvg: {label: 'Průměr / měsíc', unit: 'jednotek'},
          daysOverYellow: {
            label: ({threshold}: StatsThresholdParams) =>
              `Dny nad ${threshold}`,
          },
          daysOverOrange: {
            label: ({threshold}: StatsThresholdParams) =>
              `Dny nad ${threshold}`,
          },
          pctOver: {
            label: ({threshold}: StatsThresholdParams) =>
              `% dní nad ${threshold}`,
          },
        },
        texture: {
          series: {
            title: 'Jednotky podle období',
            a11y: 'Jednotky za dílčí období',
          },
          distribution: {
            title: 'Dny podle intenzity',
            a11y: 'Rozložení dní podle intenzity pití',
            af: 'Bez alk.',
            light: 'Mírná',
            moderate: 'Střední',
            heavy: 'Náročná',
          },
        },
        empty: {
          neverLogged: {
            title: 'Zatím žádné záznamy',
            body: 'Až zaznamenáte první relaci, objeví se zde váš přehled za období.',
          },
          noDataInRange:
            'Žádné relace v tomto období. Každý uplynulý den byl bez alkoholu.',
        },
        sparseFooter:
          'Zatím máte jen málo záznamů. Postupně, jak budete přidávat další, se čísla zpřesní.',
      },
      trends: {
        label: 'Trendy',
        weeklyTrend: {
          title: 'Týdenní jednotky',
          emptyLabel: 'Váš trend se ukáže, jak budou přibývat data.',
          legend: {
            perWeek: 'Za týden',
            trend: 'Trend',
          },
          captions: {
            trendingDown: 'Vaše týdenní konzumace klesá.',
            trendingUp: 'Vaše týdenní konzumace roste.',
            neutral: 'Vaše týdenní hodnoty se pohybují v obvyklém rozmezí.',
            notEnoughData:
              'Pokračujte v zaznamenávání. Trend se ukáže, až bude víc dat.',
          },
        },
        afRate: {
          title: 'Míra dnů bez alkoholu',
          emptyLabel:
            'Vaše míra dnů bez alkoholu se ukáže, jak budou přibývat data.',
        },
        drinkTypeStack: {
          title: 'Mix drinků v čase',
          emptyLabel: 'Váš mix drinků se ukáže, jak budete přidávat data.',
        },
        comparison: {
          legend: 'Předchozí období',
        },
      },
      patterns: {
        label: 'Návyky',
      },
      breakdown: {
        label: 'Rozpis',
        donut: {
          title: 'Jednotky podle druhu drinku',
          subtitle: 'Složení za aktuální období.',
          centerUnits: ({count}: BreakdownCenterUnitsParams) => `${count}`,
          centerCaption: 'jednotek',
          empty: 'Zatím není co rozdělit.',
          sliceCaption: ({label, units, share}: BreakdownSliceCaptionParams) =>
            `${label}: ${units} jednotek (${share} %)`,
          a11y: 'Koláč složení podle druhu drinku',
          current: 'Aktuální',
          previous: 'Předchozí',
        },
        multiples: {
          title: 'Týdenní trend podle druhu',
          subtitle: 'Malý graf pro každý druh s daty v tomto období.',
          empty: 'Zatím žádné trendy podle druhu. Zkuste širší období.',
          tileSubtitle: ({units}: BreakdownTileSubtitleParams) =>
            `${units} jednotek za období`,
          a11yTile: ({label}: BreakdownDrinkLabelParams) =>
            `Týdenní trend pro ${label}`,
        },
        concentration: {
          moreVaried: ({period}: BreakdownPeriodParams) =>
            `Tento ${period} jste pil/a více druhů než minulý.`,
          moreFocused: ({period}: BreakdownPeriodParams) =>
            `Tento ${period} jste pil/a méně druhů než minulý.`,
          aboutTheSame: ({period}: BreakdownPeriodParams) =>
            `Skladba drinků je zhruba stejná jako minulý ${period}.`,
          period: {
            week: 'týden',
            month: 'měsíc',
            sixMonths: '6 měsíců',
            year: 'rok',
            window: 'interval',
          },
        },
      },
    },
    legend: {
      drinkTypeA11y: 'Legenda druhů drinků',
    },
    charts: {
      hourOfDay: {
        title: 'Hodina dne',
        empty: 'Zatím není co zobrazit.',
      },
      dowHour: {
        title: 'Den v týdnu × hodina',
        empty: 'Zatím není co zobrazit.',
      },
      drinksPerSession: {
        title: 'Drinků na relaci',
        empty: 'Žádné relace k započtení.',
        p75Copy: ({value}: {value: number}) =>
          `75 % vašich relací má ${value} drinků nebo méně.`,
      },
      sessionDuration: {
        title: 'Délka relace',
        empty: 'Žádné relace k změření.',
        p75Copy: ({value}: {value: string}) =>
          `75 % vašich relací je kratších než ${value}.`,
      },
    },
    drilldown: {
      empty: 'V tomto výběru žádné relace.',
      close: 'Zavřít',
      title: {
        day: ({label}: StatsDrillDownTitleParams) => `Relace dne ${label}`,
        isoWeek: ({label}: StatsDrillDownTitleParams) => `Týden ${label}`,
        month: ({label}: StatsDrillDownTitleParams) =>
          `Relace v měsíci ${label}`,
        hour: ({label}: StatsDrillDownTitleParams) => `Relace kolem ${label}`,
        dow: ({label}: StatsDrillDownTitleParams) => `Relace: ${label}`,
        dowHour: ({label}: StatsDrillDownTitleParams) => label,
        drinkType: ({label}: StatsDrillDownTitleParams) => `Relace: ${label}`,
        isoWeekDrinkType: ({label}: StatsDrillDownTitleParams) => label,
        sessionDrinkCountBin: ({label}: StatsDrillDownTitleParams) =>
          `Relace s ${label}`,
        sessionDurationBin: ({label}: StatsDrillDownTitleParams) =>
          `Relace trvající ${label}`,
      },
    },
    filters: {
      range: {
        W: 'T',
        M: 'M',
        sixM: '6M',
        Y: 'R',
        all: 'Vše',
        custom: 'Vlastní',
      },
      drinkType: {
        all: 'Všechny drinky',
      },
      sessionType: {
        liveOnly: 'Jen živé relace',
      },
      comparison: {
        none: 'Porovnat',
        previousPeriod: 'vs minulé období',
        previousYear: 'vs minulý rok',
      },
      label: {
        thisWeek: 'Tento týden',
        thisMonth: 'Tento měsíc',
        thisYear: 'Tento rok',
        allTime: 'Celé období',
      },
      customRange: {
        title: 'Vyberte rozsah dat',
        apply: 'Použít',
        cancel: 'Zrušit',
      },
      a11y: {
        rangeSegmentedControl: 'Výběr časového rozsahu',
        drinkTypeChipRow: 'Filtr typu drinku',
        sessionTypeToggle: 'Zobrazit jen živé relace',
        comparisonToggle: 'Režim porovnání',
        previousPeriod: 'Předchozí období',
        nextPeriod: 'Další období',
        rangeLabel: 'Vybraný rozsah dat, dvojitým klepnutím změníte',
        jumpToLatest: 'Přejít na nejnovější období',
        revertToPreset: 'Vrátit se na předchozí rozsah',
      },
    },
  },
  dayOverviewScreen: {
    noDrinkingSessions: 'Žádné alkoholové relace',
    addSessionExplained: 'Přidat relaci (plovoucí tlačítko)',
    selectSessionDate: 'Vyberte datum nové relace',
    ongoing: 'Probíhá',
  },
  ownSessions: {
    title: 'Vaše relace',
    search: 'Hledejte podle názvu, drinku nebo data',
    noMatches: ({query}: SearchQueryParams) =>
      `Hledání „${query}“ neodpovídá žádná relace.`,
    noMatchesDetail: 'Zkuste název, drink nebo měsíc.',
    incomplete:
      'Starší relace se nenačetly, proto zde chybí. Zkontrolujte připojení a zkuste to znovu.',
    end: 'To jsou všechny vaše zaznamenané relace.',
  },
  periodStatistics: {
    kinds: {
      label: 'Časové období',
      week: 'Týden',
      month: 'Měsíc',
      halfYear: '6 měsíců',
      year: 'Rok',
      all: 'Vše',
    },
    // Patterns for date-fns, in the order this language writes a date.
    dateFormats: {
      dayOfMonth: 'd.',
      dayInRange: 'd. M.',
      lastDayInRange: 'd. MMMM',
      weekdayAndDay: 'EEEEEE d. M.',
      dayAndMonth: 'd. MMMM',
      monthInRange: 'LLLL',
      weekdayInitial: 'EEEEEE',
    },
    range: ({from, to}: StatsRangeParams) => `${from} až ${to}`,
    since: ({date}: StatsDateParams) => `Od ${date}`,
    // What a chart reads as while none of its bars is picked.
    nothingSelected: 'Nic není vybráno',
    comparison: {
      versus: ({name}: StatsNameParams) => `vs. ${name}`,
      switchTo: ({name}: StatsNameParams) => `Porovnat s obdobím ${name}`,
    },
    showAllPeriods: ({name}: StatsNameParams) =>
      `${name}, zobrazit všechna období`,
    // When something was, as a part of a sentence.
    when: {
      inMonth: ({monthIndex, year}: StatsMonthParams) =>
        year
          ? `v ${MONTHS_LOCATIVE[monthIndex]} ${year}`
          : `v ${MONTHS_LOCATIVE[monthIndex]}`,
      inYear: ({year}: StatsYearParams) => `v roce ${year}`,
      thisWeek: 'tento týden',
      thatWeek: 'v tom týdnu',
      theseSixMonths: 'v těchto 6 měsících',
      fromMonthToMonth: ({from, to}: StatsRangeParams) => `od ${from} do ${to}`,
      since: ({date}: StatsDateParams) => `od ${date}`,
      weekBefore: 'týden předtím',
      weekYearBefore: 've stejném týdnu o rok dříve',
      sixMonthsBefore: 'v předchozích 6 měsících',
      sixMonthsYearBefore: 've stejných 6 měsících o rok dříve',
      // The same, for as many days of it as have passed of the running period.
      atThisPoint: {
        inMonth: ({monthIndex, year}: StatsMonthParams) =>
          year
            ? `touto dobou v ${MONTHS_LOCATIVE[monthIndex]} ${year}`
            : `touto dobou v ${MONTHS_LOCATIVE[monthIndex]}`,
        inYear: ({year}: StatsYearParams) => `touto dobou v roce ${year}`,
        weekBefore: 'touto dobou o týden dříve',
        sixMonthsBefore: 'touto dobou v předchozích 6 měsících',
        yearBefore: 'touto dobou o rok dříve',
      },
    },
    units: ({count, text}: StatsCountParams) =>
      `${text} ${pluralizeCzech('jednotka', 'jednotky', 'jednotek', count)}`,
    unitsLabel: ({count}: StatsPlainCountParams) =>
      pluralizeCzech('jednotka', 'jednotky', 'jednotek', count),
    drinks: ({count, text}: StatsCountParams) =>
      `${text} ${pluralizeCzech('drink', 'drinky', 'drinků', count)}`,
    days: ({count, text}: StatsCountParams) =>
      `${text} ${pluralizeCzech('den', 'dny', 'dní', count)}`,
    sessions: ({count, text}: StatsCountParams) =>
      `${text} ${pluralizeCzech('relace', 'relace', 'relací', count)}`,
    daysWithDrinks: ({count, text}: StatsCountParams) =>
      `${text} ${pluralizeCzech('den', 'dny', 'dní', count)} s alkoholem`,
    change: {
      more: ({amount}: StatsAmountParams) => `o ${amount} více`,
      fewer: ({amount}: StatsAmountParams) => `o ${amount} méně`,
      same: 'zhruba stejně',
      none: 'stejně',
    },
    unitsCard: {
      title: 'Celkem',
      more: ({amount, when, before}: StatsUnitsChangeParams) =>
        `O ${amount} více než ${when} (${before})`,
      fewer: ({amount, when, before}: StatsUnitsChangeParams) =>
        `O ${amount} méně než ${when} (${before})`,
      same: ({when, before}: StatsUnitsSameParams) =>
        `Zhruba stejně jako ${when} (${before})`,
      sessionsOnDays: ({sessions, days}: StatsSessionsOnDaysParams) =>
        `${sessions}, ${days}`,
      startedLogging: ({date}: StatsDateParams) => `Záznamy máte od ${date}.`,
      average: {
        week: ({amount}: StatsAmountParams) => `Průměr ${amount} týdně`,
        month: ({amount}: StatsAmountParams) => `Průměr ${amount} měsíčně`,
        quarter: ({amount}: StatsAmountParams) =>
          `Průměr ${amount} za čtvrtletí`,
        year: ({amount}: StatsAmountParams) => `Průměr ${amount} ročně`,
      },
    },
    addsUp: {
      title: 'Jak to vychází',
      daysWithDrinks: ({count}: StatsPlainCountParams) =>
        `${pluralizeCzech('den', 'dny', 'dní', count)} s alkoholem`,
      unitsADay: ({count}: StatsPlainCountParams) =>
        `${pluralizeCzech('jednotka', 'jednotky', 'jednotek', count)} na den`,
      times: 'krát',
      moreDays: ({when}: StatsWhenParams) =>
        `Více jednotek než ${when}, hlavně proto, že dní s alkoholem bylo více.`,
      fewerDays: ({when}: StatsWhenParams) =>
        `Méně jednotek než ${when}, hlavně proto, že dní s alkoholem bylo méně.`,
      moreEachTime: ({when}: StatsWhenParams) =>
        `Více jednotek než ${when}, hlavně proto, že jich na každý den s alkoholem připadlo více.`,
      fewerEachTime: ({when}: StatsWhenParams) =>
        `Méně jednotek než ${when}, hlavně proto, že jich na každý den s alkoholem připadlo méně.`,
      moreOfBoth: ({when}: StatsWhenParams) =>
        `Více jednotek než ${when}: více dní s alkoholem a více jednotek na každý z nich.`,
      fewerOfBoth: ({when}: StatsWhenParams) =>
        `Méně jednotek než ${when}: méně dní s alkoholem a méně jednotek na každý z nich.`,
      moreDaysLessEachTime:
        'Dní s alkoholem bylo více, ale jednotek na každý z nich méně.',
      fewerDaysMoreEachTime:
        'Dní s alkoholem bylo méně, ale jednotek na každý z nich více.',
      same: ({when}: StatsWhenParams) => `Zhruba stejně jednotek jako ${when}.`,
    },
    running: {
      title: 'Průběžný součet',
      until: ({date}: StatsDateParams) => `Do ${date}`,
      wholePeriod: 'Za celé období',
    },
    daysCard: {
      title: 'Vaše dny',
      alcoholFree: ({text, total, totalText}: StatsAlcoholFreeParams) =>
        `${text} z ${totalText} ${total === 1 ? 'dne' : 'dní'} bez alkoholu`,
      biggest: 'Nejvíc za jeden den',
      longestRun: 'Nejdelší série bez alkoholu',
      footnote: 'Dny bez záznamu se počítají jako dny bez alkoholu.',
    },
    // What a colour stands for. The limits are the person's own.
    steps: {
      alcoholFree: 'Bez alkoholu',
      upTo: ({text, count}: StatsCountParams) =>
        `Do ${text} ${count === 1 || !Number.isInteger(count) ? 'jednotky' : 'jednotek'}`,
      between: ({from, to, count}: StatsLimitRangeParams) =>
        `${from} až ${to} ${pluralizeCzech('jednotka', 'jednotky', 'jednotek', count)}`,
      over: ({text, count}: StatsCountParams) =>
        `Nad ${text} ${pluralizeCzech('jednotku', 'jednotky', 'jednotek', count)}`,
    },
    // Units by what kind of day they're from, in columns under one caption.
    split: {
      caption: 'Jednotky podle denního součtu',
      upTo: ({text}: StatsTextParams) => `do ${text}`,
      between: ({from, to}: StatsRangeParams) => `${from} až ${to}`,
      over: ({text}: StatsTextParams) => `nad ${text}`,
      blackout: 'blackout',
    },
    weekdays: {
      title: 'Dny v týdnu',
      one: ({weekdays, share}: StatsWeekdayShareParams) =>
        `Na ${weekdays.map(day => WEEKDAYS_ACCUSATIVE[day]).join(' a ')} připadá ${share} vašich jednotek.`,
      two: ({weekdays, share}: StatsWeekdayShareParams) =>
        `Na ${weekdays.map(day => WEEKDAYS_ACCUSATIVE[day]).join(' a ')} připadá ${share} vašich jednotek.`,
      even: 'Žádný den v týdnu nevyčnívá.',
      footnote: 'Průměr jednotek na den včetně dní bez alkoholu.',
      onAverage: 'v průměru',
    },
    drinksCard: {
      title: 'Co pijete',
      share: ({name, share}: StatsDrinkShareParams) =>
        `${name} tvoří ${share} vašich jednotek.`,
      open: ({name, drinks, units}: StatsDrinkRowParams) =>
        `${name}, ${drinks}, ${units}`,
    },
    hours: {
      title: 'Denní doba',
      busiest: ({from, to, share}: StatsBusiestHoursParams) =>
        `Na dobu od ${from} do ${to} připadá ${share} jednotek z vašich živých relací.`,
      footnote: ({count}: StatsLiveSessionsParams) =>
        `Živé relace: ${count}, z každé prvních dvanáct hodin.`,
      // Over a list of whole sessions, which hold more than the hour does.
      inThisHour: ({units, sessions}: StatsHourParams) =>
        `${units} v této hodině, ${sessions}`,
    },
    toCome: {
      weekdays:
        'Dny v týdnu se ukážou po dvou týdnech a aspoň třech dnech s alkoholem.',
      hours: 'Denní doba se ukáže po pěti živých relacích.',
    },
    nothingLogged: ({when}: StatsWhenParams) =>
      `${Str.UCFirst(when)} nemáte nic zaznamenáno.`,
    neverLogged: {
      message:
        'Jakmile zaznamenáte relaci, uvidíte tu, kolik a kdy jste pili a jak to vychází proti dřívějšku.',
      button: 'Začít relaci',
    },
    history: {
      offline: {
        since: ({date}: StatsDateParams) =>
          `Zobrazují se relace od ${date}. Starší se načtou po připojení k internetu.`,
        missing:
          'Relace z této doby zatím nejsou v zařízení. Načtou se po připojení k internetu.',
        unavailable:
          'Vaše relace zatím nejsou v zařízení. Načtou se po připojení k internetu.',
      },
      failed: {
        since: ({date}: StatsDateParams) =>
          `Zobrazují se relace od ${date}. Starší se nepodařilo načíst. Zkuste Statistiky otevřít znovu.`,
        missing:
          'Relace z této doby se nepodařilo načíst. Zkuste Statistiky otevřít znovu.',
        unavailable:
          'Vaše relace se nepodařilo načíst. Zkuste Statistiky otevřít znovu.',
      },
      loading: 'Načítání starších relací',
    },
    notLoaded: {
      offline:
        'Tato obrazovka zatím není v zařízení. Načte se po připojení k internetu.',
      failed: 'Tuto obrazovku se nepodařilo načíst.',
      tryAgain: 'Zkusit znovu',
    },
    periodList: {
      week: 'Všechny týdny',
      month: 'Všechny měsíce',
      halfYear: 'Všechna šestiměsíční období',
      year: 'Všechny roky',
    },
  },
  sessionNumbers: {
    units: ({unitCount}: UnitCountParams) =>
      pluralizeCzech('jednotka', 'jednotky', 'jednotek', unitCount),
    soFar: ({duration}: SessionDurationParams) => `zatím ${duration}`,
  },
  sessionNight: {
    title: 'Večer',
    span: ({from, to}: SessionNightSpanParams) => `Od ${from} do ${to}`,
    hour: ({from, to, drinkCount}: SessionNightHourParams) =>
      `${from} až ${to}: ${drinkCount} ${pluralizeCzech('drink', 'drinky', 'drinků', drinkCount)}`,
    photos: ({photoCount}: SessionNightPhotosParams) =>
      `${photoCount} ${pluralizeCzech('fotografie', 'fotografie', 'fotografií', photoCount)}`,
  },
  sessionMenu: {
    open: 'Možnosti relace',
    openFor: ({sessionName}: SessionNameParams) =>
      `Možnosti relace: ${sessionName}`,
    edit: 'Upravit relaci',
    addPhotos: 'Přidat fotografie',
    makePrivate: 'Nastavit jako soukromou',
    makePrivateDescription: 'Tuto relaci uvidíte jen vy',
    showToFriends: 'Ukázat přátelům',
    delete: 'Smazat relaci',
    dayFormat: 'd. MMMM',
    dayWithYearFormat: 'd. MMMM yyyy',
    deleted: ({sessionName}: SessionNameParams) => `Smazáno: ${sessionName}`,
  },
  joinedSessionPage: {
    title: 'Propojené relace',
    alsoThere: 'Také u toho',
    alone: 'S vaší relací teď není propojená žádná jiná.',
    gone: 'Tyto relace už se neukazují společně.',
    offline: 'Jste offline. Relace se tu ukážou, až budete zase online.',
    couldNotLoad: 'Relace se nepodařilo načíst.',
    tryAgain: 'Zkusit znovu',
    leave: 'Odpojit se',
    leaveDescription: 'Relace i drinky vám zůstanou',
    leaveTitle: 'Odpojit se od ostatních?',
    leavePrompt:
      'Relace i drinky vám zůstanou. Společně s ostatními se už relace ukazovat nebude.',
    stay: 'Zůstat',
  },
  joinedSession: {
    rounds: {
      // The names stand after a colon, where they need no declension.
      roundFor: (people: GroupPeopleParams) =>
        `Runda pro: ${listPeople(people)}`,
      from: ({displayName}: InviteDisplayNameParams) =>
        `Zaznamenal/a ${displayName}`,
      fromSomeone: 'Zaznamenal někdo jiný',
      removeForAll: 'Odebrat všem',
      removedForAll: 'Runda odebrána všem',
      someone: 'Někdo',
      loggedDrink: ({displayName, drink}: PouredDrinkParams) =>
        `${displayName} vám zaznamenal/a: ${drink}`,
      loggedDrinks: ({displayName, count}: PouredDrinkCountParams) =>
        `${displayName} vám zaznamenal/a ${count} ${pluralizeCzech('drink', 'drinky', 'drinků', count)}`,
      othersLoggedDrinks: ({count}: EntryCountParams) =>
        `Ostatní vám zaznamenali ${count} ${pluralizeCzech('drink', 'drinky', 'drinků', count)}`,
      show: 'Zobrazit',
    },
    invite: {
      explain: 'Každý má dál svou vlastní relaci. Přátelé je uvidí společně.',
      qrCodeLabel: 'QR kód s odkazem pro propojení s vaší relací',
      shareMessage: ({link}: InviteLinkParams) =>
        `Připoj se ke mně v Kiroku: ${link}`,
      resetPrompt:
        'Současný kód, odkaz a QR kód přestanou fungovat. Kdo už je připojený, zůstane.',
      ended:
        'Vaše relace skončila, takže už nemá kód. Přátele ale pozvat můžete.',
      afterwardsTitle: 'S kým jste byli?',
      afterwardsExplain:
        'Přidají svou relaci z toho večera a přátelé vás uvidí společně.',
      withYou: 'S vámi',
      roomLeft: ({count}: EntryCountParams) =>
        `Místo je ještě pro ${count} ${pluralizeCzech('osobu', 'osoby', 'osob', count)}.`,
    },
    join: {
      // The name stands as a subject, where it needs no declension.
      keepsYours: ({displayName}: SeenTogetherParams) =>
        `Vaše relace zůstane vaše. Přátelé ji uvidí společně ${displayName ? `s tou, kterou má ${displayName}` : 's relacemi ostatních'}.`,
      startsYours: 'Žádná relace vám teď neběží, připojením ji zahájíte.',
      leaveCurrent: (people: GroupPeopleParams) =>
        `Od ostatních se odpojíte (${listPeople(people)}). Vaše drinky vám zůstanou.`,
      leaveCurrentUnknown:
        'Od lidí, se kterými teď jste, se odpojíte. Vaše drinky vám zůstanou.',
      leaveAndJoin: 'Odpojit se a připojit sem',
      which: 'Která to byla?',
      running: 'Právě běží',
      addEvening: 'Přidat tento večer',
      addEveningDescription:
        'Nová relace se stejnými časy. Drinky do ní doplníte.',
      noSession:
        'Z té doby nemáte žádnou relaci. Přidejte ji se stejnými časy a doplňte do ní své drinky.',
      inviteGone: 'Možná vypršela, nebo jste na ni už odpověděli.',
    },
    people: {
      invite: 'Pozvat lidi',
      count: ({count}: EntryCountParams) =>
        `Lidé v propojených relacích: ${count}`,
      // A colon, since "v" turns into "ve" before some hours.
      endedAt: ({time}: SessionStartedAtParams) => `Konec: ${time}`,
      // No preposition, since "z" and "k" change before some hours.
      asOf: ({time}: SessionStartedAtParams) => `naposledy ${time}`,
      showEverybody: 'Zobrazit drinky všech',
      seePhotosAndCaptions: 'Zobrazit fotky a popisky',
      takeBack: 'Zrušit',
      takeBackLabel: ({displayName}: InviteDisplayNameParams) =>
        `Zrušit pozvánku: ${displayName}`,
      takeBackFailed: 'Pozvánku se nepodařilo zrušit. Zkuste to znovu.',
      add: 'Přidat lidi, se kterými jste byli',
      with: (people: GroupPeopleParams) => `S vámi: ${listPeople(people)}`,
    },
    error: {
      leaveToShare:
        'Tato relace je propojená s relacemi ostatních. Nejdřív se odpojte, pak ji můžete sdílet.',
      leaveJoined:
        'Vaše relace je propojená s jinými. Nejdřív se odpojte a pak to zkuste znovu.',
      leaveShared:
        'Jste ve sdílené relaci. Nejdřív ji opusťte a pak to zkuste znovu.',
      tooFarApart:
        'Mezi těmito relacemi je víc než den, takže je propojit nejde.',
      sessionEnded: 'Vaše relace mezitím skončila. Zkuste to znovu.',
      stillLive:
        'Někomu relace ještě běží, takže večer zatím přidat nejde. Připojte se rovnou teď.',
      full: 'Pro dalšího člověka už není místo.',
      gone: 'Tohle už není k dispozici.',
      unable: 'Připojit se nemůžete.',
      unableToInvite: 'Teď nikoho pozvat nemůžete.',
      stillSaving: 'Vaše drinky se ještě ukládají. Zkuste to za chvíli znovu.',
      rateLimited: 'Příliš mnoho pokusů. Počkejte chvíli a zkuste to znovu.',
      offline: 'Jste offline. Připojte se a zkuste to znovu.',
      generic: 'Něco se pokazilo. Zkuste to znovu.',
    },
  },
  morningRecap: {
    lastNight: 'Včera večer',
    yesterday: 'Včera',
    lastNightTest: 'Včera večer (test, nic se neuloží)',
    close: 'Zavřít rekapitulaci',
    dayFormat: 'EEEEEE d. M.',
    stillRunning: ({day, time}: RecapStartParams) =>
      `${day} · od ${time} · stále běží`,
    startedAt: ({day, time}: RecapStartParams) => `${day} · od ${time}`,
    endedAt: ({time, isAbout}: RecapEndParams) =>
      `${isAbout ? 'asi ' : ''}do ${time}`,
    startsAndEnds: ({time}: RecapTimeParams) =>
      `začátek i konec ${atTime(time)}`,
    opening: {
      morning: 'Dnes ráno',
      afternoon: 'Dnes odpoledne',
      evening: 'Dnes večer',
    },
    cue: {
      single: ({drinkKey}: RecapDrinkParams) =>
        `${RECAP_DRINKS[drinkKey].isNeuter ? 'Jedno' : 'Jeden'} ${RECAP_DRINKS[drinkKey].one}`,
      onlyDrink: 'Jediný zaznamenaný drink.',
      drinks: ({drinks}: RecapDrinksParams) =>
        startSentence(listRecapDrinks(drinks)),
      allLogged: 'To je vše, co máte zaznamenané.',
      first: ({drinkKey}: RecapDrinkParams) =>
        `${RECAP_DRINKS[drinkKey].isNeuter ? 'Vaše' : 'Váš'} první ${RECAP_DRINKS[drinkKey].one}`,
      logged: ({drinkCount, addedCount}: RecapLoggedParams) =>
        `${drinkCount} ${pluralizeCzech('zaznamenaný drink', 'zaznamenané drinky', 'zaznamenaných drinků', drinkCount)}${addedCount > 0 ? `, ${addedCount} ${pluralizeCzech('přidaný', 'přidané', 'přidaných', addedCount)}` : ''}`,
      position: ({from, to, drinkCount}: RecapPositionParams) =>
        `${from === to ? `${from}.` : `${from}. až ${to}.`} drink ${takesVowelBefore(drinkCount) ? 'ze' : 'z'} ${drinkCount} zaznamenaných.`,
    },
    goThrough: 'Projít si večer',
    goOn: 'Pokračovat',
    nothingMissing: 'Nic nechybí',
    nothingMore: 'Nic dalšího',
    question: {
      gap: ({from, to}: RecapGapParams) =>
        `Něco mezi ${from}\u00A0a\u00A0${to}?`,
      after: ({time}: RecapTimeParams) => `A po ${time}?`,
      afterOnly: ({time}: RecapTimeParams) => `Co bylo po ${time}?`,
      hint: 'Každým klepnutím přidáte jeden drink.',
      full: ({maxUnits}: MaxUnitsParams) =>
        `Relace může mít nejvýše ${maxUnits} jednotek.`,
      unavailable: 'Teď to nejde přidat. Zkuste to za chvíli.',
      somethingElse: 'Něco jiného',
      add: ({drinkKey, count}: RecapDrinkWithCountParams) =>
        `Přidat: ${drinkKey === 'other' ? 'jiný ' : ''}${RECAP_DRINKS[drinkKey].one}${count > 0 ? `, přidáno: ${count}` : ''}`,
      takeBack: ({drinkKey, count}: RecapDrinkWithCountParams) =>
        `Odebrat: ${drinkKey === 'other' ? 'jiný ' : ''}${RECAP_DRINKS[drinkKey].one}, přidáno: ${count}`,
      nothingAdded: 'Zatím tu nic není.',
      nothingRemembered: 'Na nic si nevzpomínám',
      added: ({drinkKey, time = '', count, end}: RecapAnnouncementParams) =>
        `Přidáno: ${RECAP_DRINKS[drinkKey].one}, asi ${atTime(time)}. Tady přidáno: ${count} ${pluralizeCzech('drink', 'drinky', 'drinků', count)}.${end ? ` Večer teď končí ${sayRecapEnd(end)}.` : ''}`,
      takenBack: ({drinkKey, count, end}: RecapAnnouncementParams) =>
        `Odebráno: ${RECAP_DRINKS[drinkKey].one}. Tady přidáno: ${count} ${pluralizeCzech('drink', 'drinky', 'drinků', count)}.${end ? ` Večer teď končí ${sayRecapEnd(end)}.` : ''}`,
    },
    summary: {
      title: 'Souhrn večera',
      total: ({drinkCount, unitCount}: RecapNightTotalParams) =>
        `${drinkCount} ${pluralizeCzech('drink', 'drinky', 'drinků', drinkCount)} · ${String(unitCount).replace('.', ',')} ${pluralizeCzech('jednotka', 'jednotky', 'jednotek', unitCount)}`,
      loggedLastNight: 'Zaznamenáno včera',
      loggedYesterday: 'Zaznamenáno včera',
      logged: ({drinks}: RecapDrinksParams) => tallyRecapDrinks(drinks),
      addedToday: 'Přidáno dnes',
      added: ({drinks, times}: RecapAddedParams) =>
        `${tallyRecapDrinks(drinks)} ${times.length > 3 ? `asi od ${times[0]} do ${times[times.length - 1]}` : `asi ${atTime(joinWithAnd(times))}`}`,
      nothing: 'Nic',
      ends: 'Konec',
      endsAt: ({time, isAbout}: RecapEndParams) =>
        `${sayRecapEnd({time, isAbout})}, s posledním drinkem`,
      saving: ({time, isAbout}: RecapEndParams) =>
        `Po uložení bude konec relace ${sayRecapEnd({time, isAbout})}, ne teď.`,
      save: 'Uložit a ukončit relaci',
    },
    refused: {
      misfits: ({drinks}: RecapDrinksParams) =>
        `Nejde přidat: ${listRecapDrinks(drinks)}`,
      noUnits:
        'Drink, který má v nastavení 0 jednotek, do relace přidat nejde.',
      takeBack: () => 'Odebrat',
      unavailable: 'Teď to nejde uložit',
      tryLater: 'Relace stále běží. Zkuste to za chvíli znovu.',
      tryAgain: 'Zkusit znovu',
      leave: 'Odejít a nic nepřidat',
      unconfirmed: 'Relaci teď nejde ověřit',
      mayHaveEnded: 'Možná už skončila na jiném zařízení.',
      isKept: 'O přidané drinky nepřijdete.',
      finishLater: 'Dokončit později',
    },
    ended: {
      title: 'Tato relace už skončila',
      shared: 'Tato relace je teď sdílená',
      joined: 'Do této relace teď mohou přidávat drinky i ostatní',
      stillRunning:
        'Relace pořád běží. Přidat drinky a ukončit ji můžete přímo v ní.',
      notSaved: 'Drinky přidané tady se neuložily.',
      someNotSaved: 'Některé drinky přidané tady se neuložily.',
      canEdit: 'Drinky a časy můžete dál upravovat přímo v relaci.',
      open: 'Otevřít relaci',
      deleted: 'Tato relace byla smazána',
      emptied: 'V této relaci už nejsou žádné drinky',
    },
    // "Páteční večer asi do 00:35". Without a verb, which would have to agree
    // with a name anybody can type.
    justEnded: ({time, isAbout}: RecapEndParams) =>
      `${isAbout ? 'asi ' : ''}do ${time}`,
    line: {
      label: ({marks, end}: RecapLineLabelParams) =>
        `Průběh večera: ${marks.join(', ')}${end ? `. Konec ${sayRecapEnd(end)}` : ''}`,
      logged: ({time, drinks}: RecapLineMarkParams) =>
        `${time} ${listRecapDrinks(drinks)}`,
      later: ({time, drinkCount}: RecapLineLaterParams) =>
        `${time} ${drinkCount === 1 ? '' : `${drinkCount} `}${pluralizeCzech('zaznamenaný drink', 'zaznamenané drinky', 'zaznamenaných drinků', drinkCount)}`,
      added: ({time, drinkKey}: RecapTimeParams & RecapDrinkParams) =>
        `asi ${atTime(time)} ${RECAP_DRINKS[drinkKey].one}, přidáno dnes`,
    },
    test: 'Rekapitulace (test)',
  },
  // Shared sessions (Sessions v2 W6a). Filled by the friend invites piece (P3).
  sharedSessionInvites: {
    picker: {
      title: 'Pozvat přátele',
      search: 'Hledat mezi přáteli',
      friendList: 'Vaši přátelé',
      select: ({displayName}: InviteDisplayNameParams) =>
        `Pozvat: ${displayName}`,
      inSession: 'V relaci',
      invited: 'Pozvánka odeslána',
      alreadyInvited: 'Už má pozvánku',
      unable: 'Nelze pozvat',
      send: ({friendCount}: FriendCountParams) =>
        friendCount > 0
          ? `Pozvat ${friendCount} ${pluralizeCzech('přítele', 'přátele', 'přátel', friendCount)}`
          : 'Pozvat přátele',
      sent: ({count}: EntryCountParams) =>
        `${count} ${pluralizeCzech('pozvánka odeslána', 'pozvánky odeslány', 'pozvánek odesláno', count)}`,
      done: 'Hotovo',
      roomLeft: ({count}: EntryCountParams) =>
        `V relaci je místo ještě pro ${count} ${pluralizeCzech('osobu', 'osoby', 'osob', count)}.`,
      full: 'Relace je plná.',
      onlyHost: 'Do této relace může zvát jen hostinský.',
      error: {
        conflict: 'Relace je plná nebo už skončila.',
        unable: 'Do této relace nemůžete zvát.',
        rateLimited:
          'Příliš mnoho pozvánek najednou. Chvíli počkejte a zkuste to znovu.',
        offline: 'Jste offline. Připojte se a zkuste to znovu.',
        generic: 'Pozvánky se nepodařilo odeslat. Zkuste to znovu.',
      },
    },
    homeCard: {
      invitedYou: ({displayName}: InviteDisplayNameParams) =>
        `${displayName} vás zve`,
      someoneInvitedYou: 'Někdo vás zve',
      someone: 'Někdo',
      count: ({count}: EntryCountParams) =>
        `${count} ${pluralizeCzech('pozvánka do relace', 'pozvánky do relací', 'pozvánek do relací', count)}`,
      join: 'Připojit se',
      inviteA11y: ({displayName, sessionName}: SessionInviteFromParams) =>
        `${displayName} vás zve do relace ${sessionName}`,
      joinA11y: ({sessionName}: SessionNameParams) =>
        `Připojit se k relaci ${sessionName}`,
      declineA11y: ({sessionName}: SessionNameParams) =>
        `Odmítnout pozvánku do relace ${sessionName}`,
      showInvites: 'Zobrazit pozvánky',
      hideInvites: 'Skrýt pozvánky',
      declineFailed: 'Pozvánku se nepodařilo odmítnout. Zkuste to znovu.',
    },
  },
  // Nearby friends (docs/nearby-join.md). Never says that anybody is drinking,
  // and never where anybody is. Names stay in the nominative.
  nearbyFriends: {
    title: 'Přátelé poblíž',
    settings: {
      intro:
        'Když vám i někomu z přátel běží relace ve stejné části města, Kiroku to řekne vám oběma. Pak může kdokoli z vás spustit společnou relaci.',
      switchDescription:
        'Telefon odesílá do Kiroku čtverec mapy široký asi 800\u00A0m, nikdy přesné místo. Po skončení relace se smaže. Funkce běží vždy jen na jednom zařízení.',
      onOtherDevice:
        'Zapnuto na jiném zařízení. Když funkci zapnete tady, přesune se sem.',
      permissionOff:
        'Kiroku nemá přístup k vaší poloze, takže vás nemůže s nikým spojit.',
      preciseOff:
        'Kiroku zná jen vaši přibližnou polohu, takže vás nemůže s nikým spojit. Zapněte přesnou polohu v nastavení.',
      noPosition:
        'Kiroku teď nemůže zjistit vaši polohu, takže vás nemůže s nikým spojit. Bude to zkoušet, dokud vám běží relace.',
      openSettings: 'Otevřít nastavení',
      allowInBrowser:
        'Kiroku nemá přístup k vaší poloze. Povolte ho tomuto webu v prohlížeči a zkuste to znovu.',
      allowAgain:
        'Prohlížeč chce znovu povolit přístup k poloze. Do té doby vás Kiroku nemůže s nikým spojit.',
      allowLocation: 'Povolit polohu',
      friends: 'Přátelé',
      friendsDescription:
        'Vyberte, s kým vás může Kiroku spojit. Druhá strana si musí vybrat i vás. Neřekneme jí to.',
      friendsOff:
        'Zapněte přátele poblíž a vyberte, s kým vás může Kiroku spojit.',
      noFriends: 'Až si přidáte přátele, objeví se tady.',
      turnOnForAll: 'Zapnout u všech',
      friendSwitchA11y: ({displayName}: InviteDisplayNameParams) =>
        `Přátelé poblíž: ${displayName}`,
      howItWorks: 'Jak to funguje',
      howItWorksRunning:
        'Funguje to, jen když vám běží relace a máte otevřené Kiroku.',
      howItWorksBoth: 'Musíte se vybrat navzájem.',
      howItWorksSquare:
        'Čtverec se odešle na server Kiroku. Se čtverci přátel se porovnává 30 minut.',
      howItWorksDeleted:
        'Smaže se, jakmile vaše relace skončí, nebo po 3 hodinách bez nového čtverce.',
      howItWorksSilent:
        'Přátelé nikdy nevidí, kde jste, a o vypnutí se nedozví.',
      saveFailed: 'Změnu se nepodařilo uložit. Zkuste to znovu.',
    },
    homeLine: {
      status: ({count}: EntryCountParams) =>
        `Přátelé poblíž: zapnuto · ${count} ${pluralizeCzech('přítel', 'přátelé', 'přátel', count)}`,
      turnOff: 'Vypnout',
      turnOffA11y: 'Vypnout přátele poblíž',
    },
    match: {
      title: ({displayName}: InviteDisplayNameParams) =>
        `${displayName} je možná poblízku`,
      titleGeneric: 'Někdo z přátel je možná poblízku',
      askedTitle: ({displayName}: InviteDisplayNameParams) =>
        `${displayName} se chce připojit`,
      askedTitleGeneric: 'Někdo z přátel se chce připojit',
      count: ({count}: EntryCountParams) =>
        `${count} ${pluralizeCzech('přítel je možná', 'přátelé jsou možná', 'přátel je možná', count)} poblízku`,
      startShared: 'Spojit relace?',
      inviteToShared: 'Poslat pozvánku?',
      askToJoin: 'Připojit se k relaci?',
      wantsToJoin: 'Chce se přidat',
      ended: 'Relace už skončila',
      someone: 'Někdo z přátel',
      join: 'Připojit se',
      open: 'Otevřít',
      notNow: 'Teď ne',
      dismiss: 'Zavřít',
      showAll: 'Zobrazit přátele',
      hideAll: 'Skrýt přátele',
      dismissFailed: 'Nepodařilo se to skrýt. Zkuste to znovu.',
      listText: 'Je možná poblízku',
      listTextAsked: 'Chce se připojit k vaší relaci',
    },
    screen: {
      invite: () => 'Pozvat',
      inviteGeneric: 'Pozvat',
      ask: 'Požádat o připojení',
      letIn: () => 'Pustit dál',
      letInGeneric: 'Pustit dál',
      stopMatching: () => 'Přestat upozorňovat',
      stopMatchingGeneric: 'Přestat upozorňovat',
      done: 'Hotovo',
      inviteBody:
        'Oběma vám běží relace. Když druhá strana pozvánku přijme, budete v jedné relaci a uvidíte navzájem své drinky.',
      askBody:
        'Druhá strana už je ve společné relaci. Když vás pustí dál, přijde vám pozvánka. Ve společné relaci vidí všichni navzájem své drinky.',
      letInBody:
        'Odešleme pozvánku do vaší relace. Po připojení uvidíte navzájem své drinky.',
      endedBody: 'Relace už skončila, takže se není k čemu připojit.',
      sent: 'Pozvánka odeslána. Jakmile ji druhá strana přijme, budete v jedné relaci.',
      asked:
        'Žádost odeslána. Když vás druhá strana pustí dál, přijde vám pozvánka.',
      goneTitle: 'Tohle oznámení už tu není',
      gone: 'Tato oznámení zmizí po hodině nebo po skončení vaší relace.',
      cannotInvite: 'Do vaší relace teď nelze pozvat.',
      failed: 'Nepovedlo se to. Zkuste to znovu.',
    },
    menu: {
      turnOn: 'Zapnout upozornění na blízkost',
      turnOff: 'Vypnout upozornění na blízkost',
      failed: 'Upozornění se nepodařilo zapnout. Zkuste to znovu.',
    },
  },
  // The bell on Home and the list behind it (docs/notifications.md).
  notificationCenter: {
    title: 'Oznámení',
    // The bell, for screen readers.
    bellA11y: ({count}: EntryCountParams) =>
      count > 0 ? `Oznámení, nové: ${count}` : 'Oznámení',
    waiting: ({count}: EntryCountParams) => `Čeká na vás · ${count}`,
    new: ({count}: EntryCountParams) => `Nové · ${count}`,
    earlier: 'Dříve',
    accept: 'Přijmout',
    acceptFriendRequestA11y: 'Přijmout žádost o přátelství',
    declineFriendRequestA11y: 'Odmítnout žádost o přátelství',
    // The second line of a row. The first is who it's from.
    text: {
      friendRequestReceived: 'Chce se s vámi přátelit',
      friendRequestAccepted: 'Žádost o přátelství přijata',
      friendViaInviteLink: 'Jste přátelé díky vašemu zvacímu odkazu',
      sessionInvite: ({sessionName}: SessionNameParams) =>
        `Zve vás do relace ${sessionName}`,
      sessionAutoClosed: ({sessionName}: SessionNameParams) =>
        `Vaše relace ${sessionName} zůstala otevřená, tak jsme ji ukončili.`,
      groupInvite: ({groupName}: GroupNameParams) =>
        `Zve vás do ${GROUP_NOUN.genitive} ${groupName}`,
      groupMemberJoined: ({groupName}: GroupNameParams) =>
        `Nově v ${GROUP_NOUN.locative} ${groupName}`,
      groupAdmin: ({groupName}: GroupNameParams) =>
        `${groupName}: jste teď správce.`,
      groupOwner: ({groupName}: GroupNameParams) =>
        `${groupName}: jste teď vlastník.`,
    },
    empty: {
      title: 'Zatím tu nic není',
      message:
        'Objeví se tu žádosti o přátelství, pozvánky do relací a novinky z Kiroku.',
    },
  },
  // Groups (docs/groups.md). The word itself comes from GROUP_NOUN.
  groups: {
    screenTitle: GROUP_NOUN.Nominative,
    peopleCount: ({count}: EntryCountParams) =>
      `${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)}`,
    you: 'Vy',
    someone: 'Někdo',
    tryAgain: 'Zkusit znovu',
    loading: 'Načítání…',
    goneTitle: `${GROUP_NOUN.ThisNominative} už tu není`,
    gone: `Možná už neexistuje, nebo v ${GROUP_NOUN.locative} už nejste.`,
    couldNotLoadTitle: `${GROUP_NOUN.Accusative} se nepodařilo načíst`,
    offlineNoData: 'Jste offline. Objeví se tu, až budete zase online.',
    unavailableTitle: 'Zatím není k dispozici',
    unavailable: `${GROUP_NOUN.Nominative} v Kiroku zatím není.`,
    roles: {
      owner: 'Vlastník',
      admin: 'Správce',
    },
    error: {
      notFound: 'Tohle už není k dispozici.',
      notAllowed: `Na tohle vaše role v ${GROUP_NOUN.locative} nestačí.`,
      full: `V ${GROUP_NOUN.locative} už není místo.`,
      tooManyGroups: `Další ${GROUP_NOUN.accusative} už mít nemůžete. Nejdřív opusťte ${GROUP_NOUN.oneOfYoursAccusative}.`,
      notSharing: 'Měsíc ostatních uvidíte, až se zapojíte do srovnání.',
      sessionNotLive: 'Tato relace už skončila.',
      conflict: 'Mezitím se něco změnilo. Zkuste to znovu.',
      profanity: 'Toto jméno obsahuje nevhodný výraz. Zvolte jiné.',
      invalid: 'Nepovedlo se to. Zkontrolujte údaje a zkuste to znovu.',
      rateLimited: 'Příliš mnoho pokusů. Počkejte chvíli a zkuste to znovu.',
      offline: 'Jste offline. Připojte se a zkuste to znovu.',
      stillSaving: 'Vaše drinky se ještě ukládají. Zkuste to za chvíli znovu.',
      generic: 'Něco se pokazilo. Zkuste to znovu.',
    },
    icons: {
      fox: 'Liška',
      bear: 'Medvěd',
      owl: 'Sova',
      cat: 'Kočka',
      dog: 'Pes',
      octopus: 'Chobotnice',
      pizza: 'Kousek pizzy',
      burger: 'Hamburger',
      taco: 'Mexické taco',
      avocado: 'Avokádo',
      football: 'Fotbalový míč',
      basketball: 'Basketbalový míč',
      bike: 'Kolo',
      ski: 'Lyže',
      guitar: 'Kytara',
      headphones: 'Sluchátka',
      microphone: 'Mikrofon',
      sun: 'Slunce',
      moon: 'Měsíc',
      lightning: 'Blesk',
      snowflake: 'Vločka',
      beer: 'Pivo',
      wine: 'Víno',
      coffee: 'Káva',
    },
    strip: {
      heading: ({count}: EntryCountParams) =>
        `${GROUP_NOUN.Nominative} · ${count}`,
      listA11y: GROUP_NOUN.Nominative,
      open: ({groupName}: GroupNameParams) => `Otevřít: ${groupName}`,
      openWithSession: ({groupName}: GroupNameParams) =>
        `Otevřít: ${groupName}, běží relace`,
      new: GROUP_NOUN.New,
      newA11y: `Založit ${GROUP_NOUN.accusative}`,
      question: 'Chodíte ven pořád se stejnými lidmi?',
      start: `Založte ${GROUP_NOUN.accusative}`,
    },
    invites: {
      invitedYou: ({displayName}: InviteDisplayNameParams) =>
        `Zve vás ${displayName}`,
      someoneInvitedYou: 'Někdo vás zve',
      join: 'Připojit se',
      joinA11y: ({groupName}: GroupNameParams) => `Připojit se: ${groupName}`,
      declineA11y: ({groupName}: GroupNameParams) =>
        `Odmítnout pozvánku: ${groupName}`,
      more: ({count}: EntryCountParams) =>
        `a ${count} ${pluralizeCzech('další', 'další', 'dalších', count)}`,
      moreA11y: 'Zobrazit všechny pozvánky',
      less: 'Zobrazit méně',
      declineFailed: 'Pozvánku se nepodařilo odmítnout. Zkuste to znovu.',
    },
    create: {
      title: GROUP_NOUN.NewNominative,
      nameLabel: 'Jméno',
      pictureLabel: 'Obrázek',
      submit: 'Vytvořit',
      couldNotCreate: `${GROUP_NOUN.Accusative} se nepodařilo vytvořit. Zkuste to znovu.`,
      nameError: {
        empty: `Dejte ${GROUP_NOUN.dative} jméno.`,
        tooLong: ({count}: EntryCountParams) =>
          `Jméno může mít nejvýš ${count} ${pluralizeCzech('znak', 'znaky', 'znaků', count)}.`,
        profanity: 'Toto jméno obsahuje nevhodný výraz. Zvolte jiné.',
      },
    },
    edit: {
      title: 'Jméno a obrázek',
      save: 'Uložit',
      couldNotSave: 'Změnu se nepodařilo uložit. Zkuste to znovu.',
    },
    page: {
      membersA11y: ({count}: EntryCountParams) =>
        `${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)}. Otevřít seznam`,
      settingsA11y: `Nastavení ${GROUP_NOUN.genitive}`,
      startSession: 'Začít relaci',
      bringIn: `Přizvat ${GROUP_NOUN.accusative}`,
      openYours: 'Otevřít svou relaci',
      invite: 'Pozvat',
      inviteA11y: `Pozvat lidi do ${GROUP_NOUN.genitive}`,
      onlyYou: 'Zatím jste tu jen vy. Pozvěte lidi, se kterými chodíte ven.',
      nonFriends: ({count}: EntryCountParams) =>
        `${takesVowelBefore(count) ? 'Se' : 'S'} ${count} ${pluralizeCzech('člověkem', 'lidmi', 'lidmi', count)} odsud nejste přátelé, takže nevidíte jejich relace ani měsíc`,
      sessions: 'Relace',
      noSessions: 'Zatím žádné relace',
      noSessionsDetail:
        'Až někdo z vašich přátel odsud zaznamená relaci, objeví se tady.',
      sessionsFailed: 'Relace se nepodařilo načíst.',
      sessionsEnd: 'To jsou všechny relace vašich přátel odsud.',
    },
    session: {
      host: ({displayName}: InviteDisplayNameParams) =>
        `Hostinský: ${displayName}`,
      yours: 'Hostinský: vy',
      people: ({names, otherCount}: GroupPeopleParams) =>
        otherCount > 0
          ? `${names.join(', ')} a ${otherCount} ${pluralizeCzech('další', 'další', 'dalších', otherCount)}`
          : names.join(', '),
      since: ({time}: SessionStartedAtParams) => `od ${time}`,
      join: 'Připojit se',
      joinA11y: ({sessionName}: SessionNameParams) =>
        `Připojit se k relaci ${sessionName}`,
      open: 'Otevřít',
      openA11y: ({sessionName}: SessionNameParams) =>
        `Otevřít relaci ${sessionName}`,
      couldNotJoin: 'Relaci se nepodařilo otevřít. Zkuste to znovu.',
    },
    month: {
      title: 'Tento měsíc',
      lastMonth: 'Minulý měsíc',
      // The noun and the preposition both go with the second number.
      count: ({freeDays, days}: GroupFreeDaysParams) =>
        `${freeDays} ${takesVowelBefore(days) ? 'ze' : 'z'} ${days} ${pluralizeCzech('dne', 'dnů', 'dnů', days)} bez alkoholu`,
      nothingLogged: 'Nic zaznamenaného',
      usual: {
        beer: 'Pivo',
        wine: 'Víno',
        cocktail: 'Koktejly',
        shot: 'Panáky',
      },
      usualA11y: {
        beer: 'hlavně pivo',
        wine: 'hlavně víno',
        cocktail: 'hlavně koktejly',
        shot: 'hlavně panáky',
      },
      ownBefore: ({count}: EntryCountParams) =>
        `Minulý měsíc ke stejnému dni: ${count}`,
      ownBeforeA11y: ({count}: EntryCountParams) =>
        `minulý měsíc ke stejnému dni ${count}`,
      seeEveryone: 'Zobrazit všechny',
      onlyYou:
        'Zatím tu nikdo další nesrovnává. Přátelé, kteří se přidají, se ukážou pod vámi.',
      drinks: `Co ${GROUP_NOUN.nominative} pije`,
      drink: {
        beer: ({count}: EntryCountParams) =>
          `Pivo: ${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)}`,
        wine: ({count}: EntryCountParams) =>
          `Víno: ${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)}`,
        cocktail: ({count}: EntryCountParams) =>
          `Koktejly: ${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)}`,
        shot: ({count}: EntryCountParams) =>
          `Panáky: ${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)}`,
      },
      drinkA11y: {
        beer: ({count}: EntryCountParams) =>
          `Hlavně pivo: ${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)}`,
        wine: ({count}: EntryCountParams) =>
          `Hlavně víno: ${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)}`,
        cocktail: ({count}: EntryCountParams) =>
          `Hlavně koktejly: ${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)}`,
        shot: ({count}: EntryCountParams) =>
          `Hlavně panáky: ${count} ${pluralizeCzech('člověk', 'lidé', 'lidí', count)}`,
      },
      note: 'Dny, kdy není nic zaznamenáno. Soukromé relace se nepočítají.',
      noDaysYet: 'Měsíc se začne počítat zítra.',
      failed: 'Měsíc se nepodařilo načíst.',
      offline: 'Jste offline. Měsíc se tu ukáže, až budete zase online.',
      offer: {
        title: 'Jaký měsíc mají ostatní?',
        text: `Srovnejte si s přáteli v ${GROUP_NOUN.locative} dny bez alkoholu a to, co kdo obvykle pije.`,
        terms:
          'Přátelé, kteří tu srovnávají teď nebo začnou později, uvidí, kolik dnů bez alkoholu máte tento a minulý měsíc a co pijete nejčastěji. Nikdy kolik, ani kde.',
        accept: 'Srovnat můj měsíc',
        notNow: 'Teď ne',
        folded: 'Srovnat si měsíc s přáteli',
      },
      stop: 'Přestat srovnávat',
      couldNotStart: 'Srovnání se nepodařilo zapnout. Zkuste to znovu.',
      couldNotStop: 'Srovnání se nepodařilo vypnout. Zkuste to znovu.',
      hiddenFromAll:
        'Svá data skrýváte před všemi přáteli, proto ve srovnání nejste.',
      openPrivacy: 'Otevřít nastavení soukromí',
    },
    members: {
      title: 'Lidé',
      addFriend: 'Přidat do přátel',
      addFriendA11y: ({displayName}: InviteDisplayNameParams) =>
        `Přidat do přátel: ${displayName}`,
      requestSent: 'Žádost odeslána',
      acceptRequest: 'Přijmout žádost',
      optionsA11y: ({displayName}: InviteDisplayNameParams) =>
        `Možnosti: ${displayName}`,
      block: 'Zablokovat',
      blockAlsoRemoves: `Zároveň tím tohoto člověka odeberete z ${GROUP_NOUN.genitive}.`,
      report: 'Nahlásit',
      makeAdmin: 'Udělat správcem',
      makeAdminTitle: ({displayName}: InviteDisplayNameParams) =>
        `Nový správce: ${displayName}?`,
      makeAdminPrompt: `Správce může zvát lidi, odebírat členy, vytvořit nový odkaz a měnit jméno a obrázek ${GROUP_NOUN.genitive}.`,
      unmakeAdmin: 'Odebrat roli správce',
      remove: `Odebrat z ${GROUP_NOUN.genitive}`,
      removeTitle: ({displayName}: InviteDisplayNameParams) =>
        `Odebrat: ${displayName}?`,
      removePrompt:
        'Oznámení o tom nikdo nedostane. Přes odkaz už se tento člověk nevrátí, jen na pozvánku od správce.',
      removeConfirm: 'Odebrat',
      couldNotRemove: 'Odebrat se nepodařilo. Zkuste to znovu.',
      couldNotChangeRole: 'Roli se nepodařilo změnit. Zkuste to znovu.',
      invited: ({count}: EntryCountParams) => `Pozvaní · ${count}`,
      invitedBy: ({displayName}: InviteDisplayNameParams) =>
        `Zve: ${displayName}`,
      invitedByYou: 'Zvete vy',
      takeBack: 'Stáhnout',
      takeBackA11y: ({displayName}: InviteDisplayNameParams) =>
        `Stáhnout pozvánku: ${displayName}`,
      couldNotTakeBack: 'Pozvánku se nepodařilo stáhnout. Zkuste to znovu.',
    },
    invite: {
      title: 'Pozvat',
      scanToJoin: 'Naskenujte a připojte se',
      qrCodeLabel: `QR kód s odkazem do ${GROUP_NOUN.genitive}`,
      explain:
        'Přátelé kód naskenují fotoaparátem v telefonu, nebo otevřou odkaz. Funguje, dokud ho někdo nezmění.',
      shareLink: 'Sdílet odkaz',
      shareMessage: ({groupName, link}: GroupInviteLinkParams) =>
        `Přidej se v Kiroku, jsme tam jako ${groupName}: ${link}`,
      copyLink: 'Kopírovat odkaz',
      linkCopied: 'Odkaz zkopírován',
      pickFriends: 'Vybrat přátele',
      couldNotLoad: 'Odkaz se nepodařilo načíst.',
      offline: 'Jste offline. Odkaz se tu ukáže, až budete zase online.',
      onlyAdmins: `Do ${GROUP_NOUN.genitive} tu mohou zvát jen správci.`,
    },
    inviteFriends: {
      title: 'Pozvat přátele',
      inGroup: `Je v ${GROUP_NOUN.locative}`,
      invited: 'Pozvánka odeslána',
      alreadyInvited: 'Už má pozvánku',
      unable: 'Nelze pozvat',
      roomLeft: ({count}: EntryCountParams) =>
        `V ${GROUP_NOUN.locative} je místo ještě pro ${count} ${pluralizeCzech('osobu', 'osoby', 'osob', count)}.`,
      full: `V ${GROUP_NOUN.locative} už není místo.`,
      couldNotSend: 'Pozvánky se nepodařilo odeslat. Zkuste to znovu.',
    },
    join: {
      title: ({groupName}: GroupNameParams) => `Připojit se: ${groupName}?`,
      friendsInIt: ({names, otherCount}: GroupPeopleParams) => {
        if (otherCount > 0) {
          return `Z vašich přátel tu jsou ${names.join(', ')} a ${otherCount} ${pluralizeCzech('další', 'další', 'dalších', otherCount)}.`;
        }
        return names.length > 1
          ? `Vaši přátelé tady: ${names.join(', ')}.`
          : `Z vašich přátel je tu ${names.join('')}.`;
      },
      whatOthersSee: `Všichni v ${GROUP_NOUN.locative} uvidí vaše jméno a profilový obrázek. Vaše relace dál uvidí jen vaši přátelé.`,
      join: 'Připojit se',
      notNow: 'Teď ne',
      report: 'Nahlásit',
      signInToJoin: 'Přihlásit se a připojit',
      signInHint: 'Přihlaste se nebo si vytvořte účet a hned vás sem vrátíme.',
      goneTitle: 'Tento odkaz už nefunguje',
      gone: 'Požádejte o nový.',
      inviteGoneTitle: 'Pozvánka už neplatí',
      inviteGone: 'Možná už je vyřízená, nebo ji někdo zrušil.',
      fullTitle: `V ${GROUP_NOUN.locative} už není místo`,
      full: 'Připojit se půjde, až někdo odejde.',
      couldNotJoin: 'Připojení se nepovedlo. Zkuste to znovu.',
    },
    settings: {
      title: 'Nastavení',
      nameAndPicture: 'Jméno a obrázek',
      membersCanInvite: 'Zvát mohou všichni',
      membersCanInviteDescription:
        'Když je vypnuto, zvát mohou jen správci. Vypnutím zároveň přestane fungovat současný odkaz, protože už koluje mezi lidmi.',
      resetLink: 'Vytvořit nový odkaz',
      resetTitle: 'Vytvořit nový odkaz?',
      resetPrompt: `Současný odkaz a QR kód přestanou fungovat. Kdo už v ${GROUP_NOUN.locative} je, zůstane.`,
      resetConfirm: 'Vytvořit nový',
      resetDone: 'Starý odkaz už nefunguje',
      couldNotReset: 'Nový odkaz se nepodařilo vytvořit. Zkuste to znovu.',
      compare: 'Srovnávat můj měsíc',
      compareDescription:
        'Přátelé, kteří tu srovnávají teď nebo začnou později, uvidí, kolik dnů bez alkoholu máte tento a minulý měsíc a co pijete nejčastěji. Nikdy kolik, ani kde.',
      handOver: `Předat ${GROUP_NOUN.accusative}`,
      report: `Nahlásit ${GROUP_NOUN.accusative}`,
      leave: `Opustit ${GROUP_NOUN.accusative}`,
      leaveTitle: ({groupName}: GroupNameParams) => `Opustit: ${groupName}?`,
      leavePrompt:
        'Nikdo se to nedozví. Vrátit se můžete na pozvánku nebo přes odkaz.',
      leaveLastPrompt: `Kromě vás tu nikdo není, takže vaším odchodem ${GROUP_NOUN.nominative} skončí. Vaše relace zůstanou.`,
      leaveConfirm: 'Opustit',
      stay: 'Zůstat',
      couldNotLeave: `${GROUP_NOUN.Accusative} se nepodařilo opustit. Zkuste to znovu.`,
      delete: `Smazat ${GROUP_NOUN.accusative}`,
      deleteTitle: ({groupName}: GroupNameParams) => `Smazat: ${groupName}?`,
      deletePrompt:
        'Smaže se všem a odkaz i pozvánky přestanou fungovat. Relace zůstanou všem.',
      deleteConfirm: 'Smazat',
      couldNotDelete: `${GROUP_NOUN.Accusative} se nepodařilo smazat. Zkuste to znovu.`,
    },
    handOver: {
      title: 'Kdo to převezme?',
      explain: 'Vybraný člověk převezme vaši roli a z vás bude správce.',
      explainLeaving: 'Vybraný člověk převezme vaši roli, jakmile odejdete.',
      leavePrompt:
        'Nikdo další se to nedozví. Vrátit se můžete na pozvánku nebo přes odkaz.',
      submit: 'Předat',
      submitAndLeave: 'Předat a odejít',
      nobody: `V ${GROUP_NOUN.locative} zatím nikdo další není.`,
      couldNotHandOver: 'Předání se nepovedlo. Zkuste to znovu.',
    },
    start: {
      title: 'Kdo jde?',
      note: `Všichni v ${GROUP_NOUN.locative} uvidí, že relace běží, a mohou se připojit. Kdo ještě není váš přítel, připojením se jím stane.`,
      privateSession: `Vaše relace je soukromá. ${GROUP_NOUN.Nominative} přesto uvidí, že běží.`,
      privateByDefault: `Vaše nové relace jsou soukromé. ${GROUP_NOUN.Nominative} přesto uvidí, že tahle běží.`,
      noFriends: `V ${GROUP_NOUN.locative} zatím nejsou žádní vaši přátelé.`,
      select: ({displayName}: InviteDisplayNameParams) =>
        `Pozvat: ${displayName}`,
      start: 'Začít',
      bringIn: `Přizvat ${GROUP_NOUN.accusative}`,
      someNotInvited:
        'Relace je na stránce vidět, ale pozvánky se nepodařilo odeslat. Lidi můžete pozvat přímo z relace.',
      notReachedTitle: 'Ostatní se nepodařilo pozvat',
      notReached:
        'Vaše relace běží. Ostatní o ní zatím nevědí, ale můžete je pozvat přímo z ní.',
      chipsA11y: GROUP_NOUN.Nominative,
      chipA11y: ({groupName}: GroupNameParams) =>
        `Vybrat všechny: ${groupName}`,
    },
    report: {
      title: `Nahlásit ${GROUP_NOUN.accusative}`,
      prompt: `Proč ${GROUP_NOUN.thisAccusative} nahlašujete? Vaše hlášení je soukromé a bude předáno našemu moderátorskému týmu.`,
      successMessage: `Děkujeme za upozornění. Náš moderátorský tým ${GROUP_NOUN.thisAccusative} prověří.`,
    },
  },
  homeScreen: {
    welcomeToKiroku: 'Vítejte v Kiroku!',
    startNewSessionByClickingPlus:
      'Klepnutím na tlačítko plus dole na obrazovce spustíte novou relaci',
    offlineNoData: {
      title: 'Jste offline',
      message:
        'Nepodařilo se nám načíst vaše relace. Připojte se a zobrazí se tady.',
    },
    firstDrink: {
      title: 'Zaznamenejte svůj první drink',
      description: 'Klepněte na to, co si dáváte, a spustí se relace.',
      startWith: ({drink}: DrinkNameParams) =>
        `Spustit relaci a přidat: ${drink}`,
      somethingElse: 'Něco jiného',
      addPastNight: 'Přidat večer zpětně',
    },
    liveSessionCard: {
      label: 'Živá relace',
      open: 'Otevřít',
      units: ({unitCount}: UnitCountParams) =>
        `${unitCount} ${pluralizeCzech('jednotka', 'jednotky', 'jednotek', unitCount)}`,
      drinks: ({drinkCount}: DrinkCountParams) =>
        `${drinkCount} ${pluralizeCzech('drink', 'drinky', 'drinků', drinkCount)}`,
      a11y: ({unitCount}: UnitCountParams) =>
        `Otevřít živou relaci, zatím ${unitCount} ${pluralizeCzech('jednotka', 'jednotky', 'jednotek', unitCount)}`,
      addDrink: ({drinkName}: QuickAddDrinkParams) =>
        `Přidat jeden: ${drinkName}`,
      lockScreen: {
        status: 'Probíhá relace',
        hint: 'Podrobnosti uvidíte po odemčení',
        settingsHint:
          'Chcete-li je vidět vždy: Nastavení > Face ID a kód > Živé aktivity',
      },
    },
    feed: {
      live: 'Živě',
      onlyYou: 'Jen vy',
      more: 'více',
      newItemsFromFriends: ({count, isWholePage}: NewFeedItemsParams) =>
        `${count}${isWholePage ? '+' : ''} ${pluralizeCzech('nová', 'nové', 'nových', count)} od přátel`,
      end: 'To jsou všechny relace, vaše i vašich přátel.',
      backToTop: 'Zpět nahoru',
      menu: {
        openProfile: ({displayName}: InviteDisplayNameParams) =>
          `Otevřít profil (${displayName})`,
        report: 'Nahlásit tuto relaci',
      },
      joined: {
        people: ({names}: PeopleNamesParams) =>
          names.length > 1
            ? `${names.slice(0, -1).join(', ')} a ${names.at(-1)}`
            : names.join(''),
        others: ({count}: EntryCountParams) =>
          `a ${count} ${pluralizeCzech('další', 'další', 'dalších', count)}`,
        more: ({count}: EntryCountParams) =>
          `${count} ${pluralizeCzech('další', 'další', 'dalších', count)}`,
      },
    },
    banners: {
      lastSession: {
        label: 'Poslední relace',
        summary: ({when, units}: LastSessionSummaryParams) =>
          `${when} · ${units} jednotek`,
        a11y: ({when, units}: LastSessionSummaryParams) =>
          `Zobrazit poslední relaci, ${when}, ${units} jednotek`,
        today: 'Dnes',
        yesterday: 'Včera',
        daysAgo: ({count}: RelativeTimeAgoParams) => `před ${count} dny`,
        monthsAgo: ({count}: RelativeTimeAgoParams) => `před ${count} měsíci`,
        yearsAgo: ({count}: RelativeTimeAgoParams) => `před ${count} lety`,
      },
    },
    stats: {
      thisMonth: 'Tento měsíc',
      noChange: 'Beze změny',
      units: 'Jednotky',
      sessions: 'Relace',
      alcoholFree: 'Bez alkoholu',
      viewStatistics: 'Zobrazit statistiky',
      monthToDate: 'k dnešku',
      unitsByWeek: 'Jednotky podle týdne',
      unitsPerWeekA11y: 'Zkonzumované jednotky za týden v tomto měsíci',
    },
  },
  sessionsCalendar: {
    jumpToCurrentMonth: 'Přejít na aktuální měsíc',
  },
  liveSessionScreen: {
    saving: 'Ukládám vaši relaci…',
    ending: 'Ukončuji vaši relaci…',
    loading: 'Načítám vaši relaci…',
    drinksConsumed: 'Zkonzumované drinky',
    sessionFrom: 'Relace od',
    sessionOn: 'Relace dne',
    blackout: 'Blackout',
    blackoutSwitchLabel: 'Označuje, zda vaše relace skončila blackoutem.',
    caption: 'Popisek',
    note: 'Poznámka',
    private: 'Soukromá',
    privateDescription: 'Tuto relaci vidíte jen vy.',
    privateSwitchLabel: 'Když je zapnuto, relace zůstane skrytá před přáteli.',
    discardSessionPrompt: 'Zahodit tuto relaci?',
    discardSessionConfirm: 'Zahodit relaci',
    deleteSessionPrompt: 'Smazat tuto relaci?',
    discardSessionNote: ({name, day, units}: SessionDescriptionParams) =>
      `${name}, ${day}, ${units}. Nepůjde to vrátit.`,
    keepSession: 'Ponechat',
    unsavedChangesWarning: 'Máte neuložené změny. Opravdu chcete jít zpět?',
    tooManyUnits: {
      title: 'Příliš mnoho jednotek',
      message: ({maxUnits}: MaxUnitsParams) =>
        `Relace může mít nejvýše ${maxUnits} jednotek. Aby šla uložit, odeberte nebo upravte některý drink.`,
      messageWithPoured: ({maxUnits}: MaxUnitsParams) =>
        `Relace může mít nejvýše ${maxUnits} jednotek a počítají se i drinky, které vám zaznamenali ostatní. Aby šla uložit, odeberte nebo upravte některý drink.`,
    },
    sessionDetails: 'Podrobnosti o relaci',
    discardSession: ({discardWord}: DiscardSessionParams) =>
      `${discardWord} relaci`,
    saveSession: 'Uložit relaci',
    endSession: 'Ukončit relaci',
    endSessionPrompt: 'Ukončit tuto relaci?',
    endSessionNote: 'Upravit ji můžete i potom.',
    keepGoing: 'Pokračovat',
    tabAdd: 'Přidat',
    tabDetails: 'Podrobnosti',
    tabEveryone: 'Všichni',
    startedAt: ({time}: SessionStartedAtParams) => `od ${time}`,
    drinksAutoSaved: 'Drinky se ukládají průběžně, jak je přidáváte.',
    discardingSession: ({discardWord}: DiscardSessionParams) =>
      `${discardWord} tuto relaci…`,
    lastDrink: 'Poslední drink',
    drinksShowUpHere: 'Zatím nic. Vaše drinky se zobrazí tady.',
    showAllDrinks: ({count}: EntryCountParams) => `Vše (${count})`,
    showAllDrinksLabel: ({count}: EntryCountParams) =>
      `Zobrazit všechny drinky (${count})`,
    sessionDrinksTitle: 'Drinky v této relaci',
    entryMultiplier: ({count}: EntryCountParams) => `x${count}`,
    entryLabel: ({drink, time}: DrinkAtTimeParams) => `${drink} v ${time}`,
    removeDrink: 'Odebrat drink',
    drinkRemoved: ({drink}: DrinkNameParams) => `Odebráno: ${drink}`,
    asLogged: 'Jak zaznamenáno',
    minutesEarlier: ({minutes}: MinutesAgoParams) => `o ${minutes} min dřív`,
    hoursEarlier: ({hours}: HoursAgoParams) => `o ${hours} h dřív`,
    servingLabel: 'Porce',
    serving: ({ml, abv}: DrinkServingParams) => `${ml} ml, ${abv} %`,
    customServing: 'Vlastní',
    customServingUnits: 'ml · %',
    customServingLabel: 'Vlastní porce',
    customServingValueLabel: ({ml, abv}: DrinkServingParams) =>
      `Vlastní porce, ${ml} ml, ${abv} %`,
    whenLabel: 'Kdy',
    countLabel: 'Kolik',
    undo: 'Vrátit',
    sessionTimes: 'Čas začátku a konce',
    drinkWheelLabel: 'Výběr drinku',
    drinkWithCount: ({drink, count}: DrinkWithCountParams) =>
      `${drink}, ${count} v této relaci`,
    servingDetails: ({serving}: ServingDetailsParams) =>
      `Velikost a síla, ${serving}`,
    sizeLabel: 'Velikost',
    strengthLabel: 'Síla',
    smallerSize: 'Menší velikost',
    largerSize: 'Větší velikost',
    weakerStrength: 'Slabší',
    strongerStrength: 'Silnější',
    servingVolume: ({ml}: DrinkServingParams) => `${ml} ml`,
    servingStrength: ({abv}: DrinkServingParams) => `${abv} %`,
    servingFieldLabel: ({label, value}: ServingFieldParams) =>
      `${label} ${value}, zadat hodnotu`,
    sizeRange: ({min, max}: ServingRangeParams) => `${min} až ${max} ml`,
    strengthRange: ({min, max}: ServingRangeParams) => `${min} až ${max} %`,
    typedBefore: 'Dříve zadané',
    decimalPoint: 'Desetinná tečka',
    addDrinkNamed: ({drink}: DrinkNameParams) => `Přidat ${drink}`,
    addDrinkWithServing: ({drink, serving}: DrinkWithServingParams) =>
      `Přidat ${drink}, ${serving}`,
    source: {
      watch: 'Hodinky',
      liveActivity: 'Uzamčená obrazovka',
      web: 'Web',
    },
  },
  // Shared sessions (Sessions v2 W6a). Filled by the live screen pieces (P2a, P2b).
  sharedSessionLive: {
    invite: 'Pozvat',
    inviteLabel: 'Pozvat lidi do této relace',
    members: 'Lidé v této relaci',
    membersLabel: ({count, hostName}: SessionMembersLabelParams) =>
      `Lidé v této relaci: ${count}${hostName ? `. Hostinský: ${hostName}` : ''}`,
    drinkOwner: {
      you: 'Vy',
      unclaimed: 'Zatím nikdo',
      someone: 'Někdo',
    },
    membersScreen: {
      title: 'Lidé',
      inSession: ({count}: EntryCountParams) => `V relaci (${count})`,
      invited: ({count}: EntryCountParams) => `Pozvaní (${count})`,
      notAnswered: 'Zatím bez odpovědi',
      host: 'Hostinský',
      invite: 'Pozvat lidi',
      offline: 'Jste offline. Lidé se tu ukážou, až budete zase online.',
    },
    summary: {
      title: 'Všichni',
      drinkCount: ({count}: EntryCountParams) => `Drinky: ${count}`,
    },
    inviteScreen: {
      title: 'Pozvat do relace',
      scanToJoin: 'Naskenujte a připojte se',
      qrCodeLabel: 'QR kód s odkazem pro připojení k této relaci',
      codeLabel: 'Nebo zadejte kód',
      explain:
        'Přátelé kód naskenují fotoaparátem v telefonu. Zadat ho mohou i v Kiroku na kartě Přátelé.',
      shareLink: 'Sdílet odkaz',
      shareMessage: ({link}: InviteLinkParams) =>
        `Připoj se k mé relaci v Kiroku: ${link}`,
      linkCopied: 'Odkaz zkopírován',
      inviteFriends: 'Pozvat přátele',
      resetCode: 'Vytvořit nový kód',
      resetTitle: 'Vytvořit nový kód?',
      resetPrompt:
        'Současný kód, odkaz a QR kód přestanou fungovat. Kdo už v relaci je, v ní zůstane.',
      resetConfirm: 'Vytvořit nový',
      offline: 'Jste offline. Kód se tu ukáže, až budete zase online.',
      tryAgain: 'Zkusit znovu',
      error: {
        couldNotLoad: 'Kód se nepodařilo načíst.',
        couldNotReset:
          'Nový kód se nepodařilo vytvořit. Zkuste to prosím znovu.',
        ended: 'Tato relace skončila, takže se k ní už nikdo nepřipojí.',
        notAllowed: 'Lidi do této relace může zvát jen hostinský.',
      },
    },
  },
  sharedSessionOps: {
    claimTitle: 'Nerozebrané drinky',
    leaveCurrentRequired:
      'Už jste v jiné živé relaci. Nejdřív ji opusťte a pak to zkuste znovu.',
    rejected: {
      alreadyClaimed: ({displayName}: InviteDisplayNameParams) =>
        `Tenhle drink už má ${displayName}`,
      alreadyClaimedGeneric: 'Tenhle drink už si vzal někdo jiný',
      notAdmin: 'Tohle teď může jen hostinský',
      notMember: 'V této relaci už nejste',
      notAllowed: 'Tento drink nemůžete změnit',
      notTarget: 'Tento drink už není váš',
      entryGone: 'Tento drink už v relaci není',
      outsideWindow: 'Relace skončila a drinky z této doby už nepřijímá',
      sessionEnded: 'Tato relace už skončila',
      badTarget: 'Tento člověk už v relaci není',
      generic: 'Změnu se nepodařilo uložit',
    },
  },
  sharedSessionTable: {
    round: 'Runda',
    roundButtonLabel: ({drink, count}: DrinkWithCountParams) =>
      `Runda pro ${count}: ${drink}`,
    yourRound: 'Vaše runda',
    roundBy: ({displayName}: InviteDisplayNameParams) =>
      `Runda: ${displayName}`,
    unclaimedCount: ({count}: EntryCountParams) => `volné: ${count}`,
    ownDrinkNote: 'Změny níže platí jen pro váš drink.',
    yourDrinks: 'Vaše drinky',
    drinkNumber: ({count}: EntryCountParams) => `Drink ${count}`,
    removeRound: 'Odebrat rundu',
    removeMyDrink: 'Odebrat můj',
    loggedBy: ({displayName}: InviteDisplayNameParams) =>
      `Zaznamenal/a ${displayName}`,
    notMine: 'Není můj',
    giveToTable: 'Nechat na stole',
    giveToTableNote:
      'Pro někoho, kdo tu ještě není. Až se připojí, může si ho vzít.',
    roundAdded: ({drink, count}: DrinkWithCountParams) =>
      `Přidáno pro ${count}: ${drink}`,
    roundRemoved: 'Runda odebrána',
    roundOverLimit: ({count}: EntryCountParams) =>
      `Runda nepřidána. Do relace se vejde ${count} jednotek.`,
    drinkDeclined: ({drink}: DrinkNameParams) => `Vráceno na stůl: ${drink}`,
    drinkGiven: ({drink}: DrinkNameParams) => `Necháno na stole: ${drink}`,
  },
  sharedSessionClaims: {
    toClaim: ({count}: EntryCountParams) => `K rozebrání: ${count}`,
    toClaimLabel: ({count}: EntryCountParams) =>
      `Drinky, které si zatím nikdo nevzal: ${count}`,
    prompt: 'Tyto drinky si zatím nikdo nevzal. Které jsou vaše?',
    claim: 'Vzít si',
    claimCount: ({count}: EntryCountParams) => `Vzít si (${count})`,
    nothingLeft: 'Žádné drinky už k rozebrání nejsou.',
    offline: 'Jste offline. Drinky se tu ukážou, až budete zase online.',
    overLimit: ({count}: EntryCountParams) =>
      `Nepřidáno. Do relace se vejde ${count} jednotek.`,
    mine: 'Je můj',
    drinkFor: ({displayName}: InviteDisplayNameParams) =>
      `Komu: ${displayName}`,
    notClaimed: 'Tento drink si zatím nikdo nevzal.',
    tapName: 'Klepnutím na jméno zobrazíte drink daného člověka.',
    personDrinkNote: ({displayName}: InviteDisplayNameParams) =>
      `Změny níže platí jen pro drink, který má ${displayName}.`,
    personDrinks: ({displayName}: InviteDisplayNameParams) =>
      `Drinky: ${displayName}`,
  },
  lateDrinks: {
    title: 'Nevešlo se do sdílené relace',
    offer: ({count}: EntryCountParams) =>
      `${count} ${pluralizeCzech('drink', 'drinky', 'drinků', count)}. Uložit jako vlastní relaci?`,
    save: 'Uložit',
    discardLabel: 'Neukládat tyto drinky',
    discardTitle: 'Zahodit tyto drinky?',
    discardPrompt: 'Nikde jinde uložené nejsou.',
    discard: 'Zahodit',
    notice:
      'Relace drink z této doby nepřijme. Na domovské obrazovce ho můžete uložit zvlášť.',
  },
  sharedSessionAdmin: {
    leave: 'Opustit',
    leaveSession: 'Opustit relaci',
    leaveTitle: 'Opustit tuto relaci?',
    leavePrompt:
      'Vaše drinky v ní zůstanou a uvidíte je i ve své historii. Dokud relace běží, můžete se vrátit pomocí kódu.',
    leaveLastPrompt:
      'Jste tu poslední, takže vaším odchodem relace skončí. Vaše drinky zůstanou ve vaší historii.',
    newHostLabel: 'Kdo bude novým hostinským?',
    stay: 'Zůstat',
    leaveCurrent: ({displayName}: InviteDisplayNameParams) =>
      `Opustíte relaci, kde je hostinským ${displayName}. Vaše drinky v ní zůstanou.`,
    leaveCurrentGeneric:
      'Opustíte relaci, ve které teď jste. Vaše drinky v ní zůstanou.',
    leaveCurrentUnknown:
      'Opustíte relaci, ve které teď jste. Vaše drinky v ní zůstanou. Pokud jste hostinský, stane se jím někdo jiný, nebo relace skončí, pokud v ní nikdo další není.',
    leaveCurrentAsHost: ({displayName}: InviteDisplayNameParams) =>
      `Opustíte svou sdílenou relaci. Novým hostinským bude ${displayName}. Vaše drinky v ní zůstanou.`,
    leaveCurrentAsHostGeneric:
      'Opustíte svou sdílenou relaci. Hostinským se stane někdo jiný, nebo relace skončí, pokud v ní nikdo další není. Vaše drinky v ní zůstanou.',
    leaveCurrentLast:
      'Opustíte svou sdílenou relaci. Jste v ní poslední, takže tím skončí. Vaše drinky zůstanou ve vaší historii.',
    leaveAndJoin: 'Opustit a připojit se',
    leaveAndShare: 'Opustit a sdílet',
    leftAt: ({time}: SessionStartedAtParams) =>
      `Tuto relaci jste opustil/a v ${time}.`,
    removedAt: ({time}: SessionStartedAtParams) =>
      `Hostinský vás z této relace odebral v ${time}.`,
    notInSession: 'V této relaci už nejste.',
    deletePrompt:
      'Vaše drinky zmizí i ze sdílené relace, a to všem. Drinky, které jste zaznamenal/a ostatním, v ní zůstanou.',
    memberOptions: ({displayName}: InviteDisplayNameParams) =>
      `Možnosti: ${displayName}`,
    makeHost: 'Předat roli hostinského',
    makeHostTitle: ({displayName}: InviteDisplayNameParams) =>
      `Předat roli hostinského? Novým hostinským bude ${displayName}.`,
    makeHostPrompt:
      'Nový hostinský bude moct relaci ukončit, odebírat z ní lidi a měnit její název. Vy v ní zůstanete, ale hostinským už nebudete.',
    remove: 'Odebrat z relace',
    removeTitle: ({displayName}: InviteDisplayNameParams) =>
      `Odebrat z relace: ${displayName}?`,
    removePrompt:
      'Drinky tohoto člověka v relaci zůstanou. Znovu se k ní už nepřipojí.',
    removeConfirm: 'Odebrat',
    removing: 'Odebírám…',
    takeBackInvite: 'Zrušit pozvánku',
    inviting: 'Zvaní lidí',
    membersCanInvite: 'Zvát mohou všichni',
    membersCanInviteDescription:
      'Když je vypnuto, kód vidíte jen vy a jen vy můžete zvát další lidi.',
  },
  sessionTimesScreen: {
    title: 'Časy relace',
    prompt: 'Nastavte, kdy tato relace začala a skončila.',
    promptOngoing: 'Nastavte, kdy tato relace začala.',
    start: 'Začátek',
    end: 'Konec',
    dayFormat: 'EEEEEE d. MMMM',
    hours: 'Hodiny',
    minutes: 'Minuty',
    error: {
      load: 'Nepodařilo se načíst podrobnosti této relace.',
      endBeforeStart: 'Relace nemůže skončit dříve, než začala.',
    },
  },
  sessionDateScreen: {
    title: 'Datum relace',
    prompt: 'Vyberte prosím datum, kdy jste tuto relaci zahájili.',
    error: {
      load: 'Nepodařilo se načíst podrobnosti této relace.',
    },
  },
  sessionNameScreen: {
    title: 'Název relace',
    nameDescription:
      'Pojmenujte relaci, abyste ji později poznali. Přátelé, kteří na relaci vidí, uvidí i její název.',
    error: {
      nameRequired: 'Zadejte prosím název relace.',
    },
  },
  sessionNoteScreen: {
    title: 'Poznámka k relaci',
    noteDescription: 'Tato poznámka je soukromá a nebude sdílena s ostatními.',
    error: {
      noteTooLongError: 'Vaše poznámka je příliš dlouhá.',
    },
  },
  sessionCaptionScreen: {
    title: 'Popisek relace',
    label: 'Popisek',
    description: 'Přátelé ho uvidí u relace na své domovské obrazovce.',
    privateSession: 'Tato relace je soukromá, takže ho zatím vidíte jen vy.',
  },
  sessionVisibilityChoice: {
    question: 'Kdo uvidí vaše nové relace?',
    friends: {
      title: 'Přátelé',
      description: 'Každá nová relace se ukáže přátelům',
    },
    private: {
      title: 'Jen vy',
      description: 'Nové relace budou soukromé',
    },
  },
  feedIntro: {
    title: 'Přátelé uvidí vaše relace a vy zase jejich',
    text: 'Najdete je na domovské obrazovce hned pod kalendářem. Přátelé uvidí jednotky, drinky, fotografie a popisek, ve stejných barvách jako v kalendáři. Poznámky zůstanou jen vám.',
    footer:
      'Relace, které už máte, se nezmění. Volbu můžete upravit v Nastavení nebo u jednotlivé relace.',
    sample: {
      friendName: 'Marek',
      caption: 'Pokec po práci',
    },
  },
  whatsNew: {
    title: 'Co je nového',
    newIn: ({version}: WhatsNewVersionParams) => `Novinky ve verzi ${version}`,
  },
  sessionTimezoneScreen: {
    title: 'Časové pásmo relace',
    description:
      'Vyberte časové pásmo, ve kterém jste se nacházeli při zahájení relace.',
    note: 'Poznámka: Pokaždé, když zobrazíte podrobnosti o této relaci, budou její časová razítka zobrazena v zvoleném časovém pásmu.',
    confirmPrompt: ({newTimezone}: SessionConfirmTimezoneChangeParams) =>
      `Nastavení časového pásma na ${newTimezone} změní datum této relace. Opravdu chcete pokračovat?`,
    error: {
      errorSelectTimezone:
        'Nepodařilo se vybrat časové pásmo. Zkuste to znovu.',
    },
  },
  maintenance: {
    heading: 'Probíhá údržba',
    text: 'V současné době probíhá údržba v následujícím časovém rozmezí:',
  },
  testTools: {
    title: 'Testovací nástroje',
    intro: 'Vývojářský panel pro úpravy za běhu a ladění.',
    simulatePlus: 'Simulovat Plus',
    simulatePlusDescription:
      'Považovat tento účet za podporovatele Kiroku Plus, aby se uzamčené funkce odemkly.',
    featureOverridesTitle: 'Přepsání prémiových funkcí',
    override: {
      auto: 'Auto',
      locked: 'Zamčeno',
      unlocked: 'Odemčeno',
    },
    resetOverrides: 'Resetovat přepsání',
    tipJarPrompt: {
      title: 'Karta dýško koutku',
      description:
        'Jediná výzva na domovské obrazovce. Běžně vyžaduje 14 dní na tomto zařízení, 5 relací, žádný příspěvek z tohoto zařízení a nejdřív zavření souhrnu relace.',
      status: ({
        firstOpen,
        shownCount,
        tipsGiven,
      }: TipJarPromptDevStatusParams) =>
        `První otevření: ${firstOpen ?? 'zatím ne'} · Zobrazeno: ${shownCount} · Příspěvky z tohoto zařízení: ${tipsGiven}`,
      dismissedForever: 'Na tomto zařízení trvale zavřeno.',
      showNow: 'Zobrazit kartu hned',
      makeEligible: 'Splnit podmínky (pak zavřete souhrn relace)',
      reset: 'Resetovat stav karty',
    },
    whatsNew: {
      title: 'Obrazovka Co je nového',
      description:
        'Otevře obrazovku kterékoli verze, i když to není velké vydání. To, co už tento účet viděl, se nezmění.',
    },
    environmentLabel: 'Prostředí',
    howToOpen:
      'Otevřete přes ⌘D → Open Test Preferences nebo čtyřprstovým ťuknutím kdekoli v aplikaci.',
  },
  userList: {
    noFriendsFound: 'Žádní přátelé nenalezeni.',
    tryModifyingSearch: 'Zkuste upravit vyhledávaný text.',
  },
  userOverview: {
    inSessionSince: ({startTime}: SessionStartTimeParams) =>
      `V relaci od ${startTime}`,
    inSessionSinceWithUnits: ({
      startTime,
      unitCount,
    }: SessionStartUnitsParams) =>
      `V relaci od ${startTime} · ${unitCount} ${pluralizeCzech('jednotka', 'jednotky', 'jednotek', unitCount)}`,
    lastSessionAgo: ({age}: AgeParams) => `Poslední relace ${age}`,
    invitedYouTo: ({sessionName}: SessionNameParams) =>
      `Zve vás do relace ${sessionName}`,
    noSessionsYet: 'Zatím žádné relace',
    private: 'Soukromé',
  },
  forceUpdate: {
    heading: 'Je vyžadována aktualizace aplikace',
    text: 'Tato verze aplikace již není podporována. Aktualizujte ji na nejnovější verzi pomocí odkazu níže.',
    link: 'Aktualizovat nyní',
  },
  login: {
    hero: {
      header: 'Mějte přehled o svých alkoholových dobrodružstvích',
    },
    email: 'E-mail',
    existingAccount: 'Už máte účet?',
    noAccount: 'Ještě nemáte účet?',
    googleSignInUnavailable:
      'Přihlášení přes Google se nenačetlo. Zkontrolujte připojení nebo blokování reklam a obnovte stránku.',
  },
  password: {
    currentPassword: 'Aktuální heslo',
    newPassword: 'Nové heslo',
    reEnter: 'Zadejte heslo znovu',
    requirements:
      'Vaše heslo musí mít alespoň 8 znaků, 1 velké písmeno, 1 malé písmeno a 1 číslici.',
    pleaseFillPassword: 'Zadejte prosím své heslo',
    forgot: 'Zapomněli jste heslo?',
    changingPassword: 'Měním vaše heslo…',
    error: {
      samePassword: 'Toto heslo je stejné jako vaše aktuální',
      passwordsMustMatch: 'Zadaná hesla se neshodují.',
    },
  },
  baseUpdateAppModal: {
    updateApp: 'Aktualizovat aplikaci',
    updatePrompt:
      'Je dostupná nová verze této aplikace.\nChcete aktualizovat nyní?',
  },
  username: {
    error: {
      usernameRequired: 'Uživatelské jméno je povinné',
      usernameTooLong: 'Toto uživatelské jméno je příliš dlouhé',
      sameUsername: 'Toto je stejné uživatelské jméno jako vaše stávající',
    },
  },
  pickUsernameScreen: {
    heading: 'Zvolte si uživatelské jméno',
    explainer: 'Vyberte si uživatelské jméno. Pod ním vás uvidí ostatní.',
    saving: 'Ukládám…',
    error: {
      generic:
        'Uživatelské jméno se nepodařilo uložit. Zkuste to prosím znovu.',
    },
  },
  emailForm: {
    error: {
      invalidEmail: 'Neplatná e-mailová adresa',
      sameEmail: 'Toto je stejná e-mailová adresa jako vaše stávající',
      emailTooLong: 'Tato e-mailová adresa je příliš dlouhá',
      pleaseEnterEmail: 'Zadejte prosím e-mailovou adresu',
    },
  },
  logInScreen: {
    loggingIn: 'Přihlašuji…',
  },
  signUpScreen: {
    signingIn: 'Přihlašuji…',
    signingYouIn: 'Přihlašuji vás…',
  },
  forgotPasswordScreen: {
    title: 'Zapomenuté heslo',
    prompt:
      'Pošleme vám instrukce, jak resetovat heslo, na tuto e-mailovou adresu:',
    sending: 'Odesílám e-mail…',
    submit: 'Resetovat heslo',
    enterEmail: 'Zadejte sem svůj e-mail',
    success: ({email}: ForgotPasswordSuccessParams) =>
      `E-mail s pokyny pro reset hesla byl odeslán na adresu ${email}. Nevidíte ho? Podívejte se do složky spamu.`,
  },
  connectedAccounts: {
    title: 'Propojené účty',
    subtitle:
      'Vyberte si, jak se chcete přihlašovat. Můžete propojit více způsobů. Všechny vás přihlásí ke stejnému účtu.',
    providers: {
      password: 'E-mail a heslo',
      apple: 'Apple',
      google: 'Google',
    },
    status: {
      signedInWith: 'Aktuálně přihlášeni tímto způsobem',
      connected: 'Propojeno',
      notConnected: 'Nepropojeno',
    },
    actions: {
      connect: 'Propojit',
      disconnect: 'Odpojit',
      cancel: 'Zrušit',
    },
    unlinkConfirm: {
      title: ({provider}: {provider: string}) => `Odpojit ${provider}?`,
      prompt: ({remaining}: {remaining: string}) =>
        `Od této chvíle se budete moci přihlásit pouze pomocí: ${remaining}.`,
      confirm: 'Odpojit',
    },
    reauth: {
      title: 'Ověřte se',
      passwordPrompt:
        'Z bezpečnostních důvodů prosím znovu zadejte své heslo, než provedeme tuto změnu.',
      oauthPrompt: ({provider}: {provider: string}) =>
        `Z bezpečnostních důvodů se prosím znovu přihlaste pomocí ${provider}, než provedeme tuto změnu.`,
      submit: 'Potvrdit',
      reauthWith: ({provider}: {provider: string}) =>
        `Pokračovat pomocí ${provider}`,
      error: 'Nepodařilo se ověřit vaši identitu. Zkuste to prosím znovu.',
    },
    privateRelay:
      'Apple skrývá vaši skutečnou e-mailovou adresu pomocí přeposílací adresy. Pokud Apple odpojíte a později znovu propojíte, přeposílací adresa bude jiná.',
    useTheApp:
      'Pokud chcete propojit Apple nebo Google, otevřete Kiroku v telefonu.',
    success: {
      connected: ({provider}: {provider: string}) =>
        `${provider} byl propojen.`,
      disconnected: ({provider}: {provider: string}) =>
        `${provider} byl odpojen.`,
    },
  },
  oauthLinkModal: {
    appleTitle: 'Propojit účet Apple',
    googleTitle: 'Propojit účet Google',
    body: ({email}: ForgotPasswordSuccessParams) =>
      `Účet s adresou ${email} již existuje. Zadejte heslo pro propojení.`,
    appleSubmit: 'Propojit účet Apple',
    googleSubmit: 'Propojit účet Google',
    resetEmailSent: ({email}: ForgotPasswordSuccessParams) =>
      `Odkaz pro reset hesla byl odeslán na adresu ${email}. Zkontrolujte si schránku i složku spamu, pokud ho nevidíte.`,
  },
  passwordScreen: {
    title: 'Změnit heslo',
    prompt: 'Zadejte prosím své stávající heslo a poté nové heslo.',
    submit: 'Změnit heslo',
    success: 'Heslo bylo úspěšně změněno!',
  },
  closeAccount: {
    successMessage: 'Váš účet byl úspěšně smazán.',
  },
  genericErrorScreen: {
    title: 'Ups, něco se pokazilo!',
    body: {
      helpTextMobile: 'Prosím zavřete a znovu otevřete aplikaci.',
      helpTextEmail: 'Pokud problém přetrvává, kontaktujte',
    },
    refresh: 'Obnovit',
  },
  errors: {
    auth: {
      accountDeletionFailed: {
        title: 'Nepodařilo se smazat účet',
        message: 'Při mazání účtu došlo k problému. Zkuste to prosím později.',
      },
      missingEmail: {
        title: 'Chybějící e-mail',
        message: 'Zadejte prosím platnou e-mailovou adresu.',
      },
      invalidEmail: {
        title: 'Neplatný e-mail',
        message:
          'Zadaná e-mailová adresa není platná. Zkontrolujte ji a zkuste to znovu.',
      },
      verifyEmail: {
        title: 'Je vyžadováno ověření e-mailu',
        message: 'Nejprve ověřte svou e-mailovou adresu, než ji změníte.',
      },
      missingPassword: {
        title: 'Chybějící heslo',
        message: 'K pokračování je vyžadováno heslo. Zadejte prosím své heslo.',
      },
      invalidCredential: {
        title: 'Nesprávný e-mail nebo heslo',
        message:
          'Zkontrolujte e-mail a heslo. Pokud jste se zaregistrovali pomocí Apple nebo Google, přihlaste se tímto způsobem.',
      },
      weakPassword: {
        title: 'Slabé heslo',
        message:
          'Vaše heslo musí mít alespoň 6 znaků. Zvolte prosím silnější heslo.',
      },
      emailAlreadyInUse: {
        title: 'E-mail se již používá',
        message: 'Tato e-mailová adresa je již spojena s jiným účtem.',
      },
      accountExistsWithDifferentCredential: {
        title: 'Účet již existuje',
        message:
          'Účet s touto e-mailovou adresou již existuje. Přihlaste se prosím metodou, kterou jste použili při jeho vytvoření.',
      },
      userNotFound: {
        title: 'Uživatel nenalezen',
        message:
          'Nepodařilo se najít žádného uživatele s uvedenými údaji. Zkuste se zaregistrovat nebo to zkuste znovu.',
      },
      wrongPassword: {
        title: 'Nesprávné heslo',
        message: 'Zadané heslo je nesprávné. Zkuste to znovu.',
      },
      networkRequestFailed: {
        title: 'Offline',
        message:
          'Vypadá to, že jste offline. Zkontrolujte své připojení k internetu a zkuste to znovu.',
      },
      requiresRecentLogin: {
        title: 'Relace vypršela',
        message: 'Z bezpečnostních důvodů se prosím přihlaste znovu.',
      },
      apiKeyNotValid: {
        title: 'Chyba konfigurace',
        message:
          'Aplikace není správně nakonfigurována. Kontaktujte prosím vývojáře.',
      },
      tooManyRequests: {
        title: 'Příliš mnoho požadavků',
        message:
          'Odeslali jste příliš mnoho požadavků. Počkejte chvíli a zkuste to znovu.',
      },
      quotaExceeded: {
        title: 'Limit vyčerpán',
        message:
          'Na naší straně jsme narazili na limit. Zkuste to prosím později.',
      },
      internalError: {
        title: 'Chyba serveru',
        message:
          'Na naší straně se něco pokazilo. Zkuste to prosím za chvíli znovu.',
      },
      accountCreationLimitExceeded: {
        title: 'Překročen limit pro vytváření účtů',
        message:
          'Překročili jste limit pro vytváření účtů. Zkuste to znovu později.',
      },
      signOutFailed: {
        title: 'Odhlášení se nezdařilo',
        message: 'Při odhlašování nastal problém. Zkuste to prosím znovu.',
      },
      userIsNull: {
        title: 'Uživatel nenalezen',
        message: 'Nepodařilo se identifikovat váš účet. Restartujte aplikaci.',
      },
      credentialAlreadyInUse: {
        title: 'Již propojeno',
        message:
          'Tento účet je již propojen s jiným účtem Kiroku. Odhlaste se a přihlaste se prosím tím druhým účtem.',
      },
      noSuchProvider: {
        title: 'Není propojeno',
        message: 'Tento způsob přihlášení nemáte k účtu připojen.',
      },
      lastProvider: {
        title: 'Nelze odpojit',
        message:
          'Nelze odpojit poslední způsob přihlášení, jinak byste ztratili přístup k účtu. Nejprve přidejte jiný způsob.',
      },
      providerLinkFailed: {
        title: 'Účet se nepropojil',
        message:
          'Přihlášení proběhlo, ale účet Apple nebo Google se nepodařilo propojit. Chcete-li to zkusit znovu, odhlaste se a přihlaste se přes něj.',
      },
    },
    database: {
      dataFetchFailed: {
        title: 'Nepodařilo se načíst data',
        message: 'Při načítání dat došlo k chybě. Zkuste to prosím později.',
      },
      outdatedAppVersion: {
        title: 'Zastaralá verze aplikace',
        message:
          'Vaše verze aplikace je zastaralá. Aktualizujte prosím na nejnovější verzi.',
      },
      searchFailed: {
        title: 'Nepodařilo se vyhledat',
        message: 'Nepodařilo se vyhledat v databázi. Zkuste to prosím znovu.',
      },
      userCreationFailed: {
        title: 'Nepodařilo se vytvořit uživatele',
        message:
          'Během vytváření účtu došlo k problému. Zkuste to prosím znovu.',
      },
    },
    homeScreen: {
      title: {
        title: 'Chyba domovské obrazovky',
        message: 'Nepodařilo se načíst domovskou obrazovku.',
      },
      noLiveSession: {
        title: 'Žádná živá relace',
        message: 'Právě nejste v žádné relaci.',
      },
    },
    imageUpload: {
      uploadFailed: {
        title: 'Nahrání fotografie selhalo',
        message:
          'Při nahrávání vaší fotografie došlo k chybě. Zkuste to prosím znovu.',
      },
      choiceFailed: {
        title: 'Výběr fotografie selhal',
        message:
          'Při výběru vaší fotografie došlo k chybě. Zkuste to prosím znovu.',
      },
    },
    onyx: {
      generic: {
        title: 'Chyba databáze',
        message: 'Nepodařilo se připojit k lokální databázi',
      },
    },
    session: {
      changeFailed: {
        title: 'Změna nebyla uložena',
        message:
          'Vaši změnu relace se nepodařilo uložit, takže byla vrácena. Zkuste to prosím znovu.',
      },
      deleteFailed: {
        title: 'Relace nebyla smazána',
        message:
          'Relaci se nepodařilo smazat, takže je zpět ve vaší historii. Zkuste to prosím znovu.',
      },
      discardFailed: {
        title: 'Chyba při zahazování relace',
        message: 'Nepodařilo se zahodit relaci. Zkuste to prosím znovu.',
      },
      leaveJoinedFailed: {
        title: 'Odpojení se nezdařilo',
        message:
          'Vaše relace je pořád propojená s ostatními. Zkontrolujte připojení a zkuste to znovu.',
      },
      loadFailed: {
        title: 'Chyba při načítání relace',
        message: 'Nepodařilo se načíst relaci. Zkuste to prosím znovu.',
      },
      notSavedYet: {
        title: 'Relace zatím není uložena',
        message:
          'Tuto relaci se nepodařilo uložit do vašeho účtu. Zůstává v tomto zařízení a Kiroku to zkusí znovu, až aplikaci příště otevřete.',
      },
      photoRemovalFailed: {
        title: 'Fotografie nebyla odebrána',
        message:
          'Fotografii se nepodařilo odebrat, takže zůstává v relaci. Zkuste to prosím znovu.',
      },
      saveFailed: {
        title: 'Chyba při ukládání relace',
        message: 'Nepodařilo se uložit relaci. Zkuste to prosím znovu.',
      },
      startFailed: {
        title: 'Chyba při spuštění relace',
        message: 'Nepodařilo se spustit novou relaci.',
      },
    },
    user: {
      bugSubmissionFailed: {
        title: 'Nepodařilo se odeslat hlášení chyby',
        message:
          'Při odesílání chyby došlo k problému. Zkuste to prosím znovu.',
      },
      couldNotBlockUser: {
        title: 'Nepodařilo se zablokovat uživatele',
        message:
          'Při blokování tohoto uživatele došlo k problému. Zkuste to prosím znovu.',
      },
      couldNotReportUser: {
        title: 'Nepodařilo se nahlásit uživatele',
        message:
          'Při nahlašování uživatele došlo k problému. Zkuste to prosím znovu.',
      },
      couldNotUnfriend: {
        title: 'Nepodařilo se odebrat z přátel',
        message:
          'Při odebírání z přátel došlo k problému. Zkuste to prosím znovu.',
      },
      dataFetchFailed: {
        title: 'Nepodařilo se načíst data uživatele',
        message:
          'Nepodařilo se načíst uživatelská data. Zkuste znovu načíst stránku.',
      },
      feedbackRemovalFailed: {
        title: 'Nepodařilo se odstranit zpětnou vazbu',
        message:
          'Při odstraňování zpětné vazby došlo k problému. Zkuste to prosím znovu.',
      },
      feedbackSubmissionFailed: {
        title: 'Nepodařilo se odeslat zpětnou vazbu',
        message:
          'Při odesílání zpětné vazby došlo k problému. Zkuste to prosím znovu.',
      },
      friendRequestSendFailed: {
        title: 'Nepodařilo se odeslat žádost o přátelství',
        message:
          'Při odesílání žádosti došlo k problému. Zkuste to prosím znovu.',
      },
      friendRequestAcceptFailed: {
        title: 'Nepodařilo se přijmout žádost o přátelství',
        message:
          'Při přijímání žádosti došlo k problému. Zkuste to prosím znovu.',
      },
      friendRequestRejectFailed: {
        title: 'Nepodařilo se odstranit žádost o přátelství',
        message:
          'Při odstraňování žádosti došlo k problému. Zkuste to prosím znovu.',
      },
      nameUpdateFailed: {
        title: 'Jméno nebylo uloženo',
        message:
          'Vaše jméno se nepodařilo uložit, takže se vrátilo to původní. Zkuste to prosím znovu.',
      },
      nicknameUpdateFailed: {
        title: 'Nepodařilo se aktualizovat přezdívku',
        message:
          'Při aktualizaci přezdívky došlo k chybě. Zkuste to prosím znovu.',
      },
      preferencesUpdateFailed: {
        title: 'Nastavení nebylo uloženo',
        message:
          'Vaši změnu se nepodařilo uložit, takže se nastavení vrátilo do původního stavu. Zkuste to prosím znovu.',
      },
      statusUpdateFailed: {
        title: 'Nepodařilo se aktualizovat stav',
        message: 'Při aktualizaci stavu došlo k chybě. Zkuste to prosím znovu.',
      },
      timezoneUpdateFailed: {
        title: 'Nepodařilo se aktualizovat časové pásmo',
        message:
          'Při aktualizaci časového pásma došlo k chybě. Zkuste to prosím znovu.',
      },
      usernameUpdateFailed: {
        title: 'Nepodařilo se aktualizovat uživatelské jméno',
        message:
          'Při aktualizaci uživatelského jména došlo k chybě. Zkuste to prosím znovu.',
      },
    },
    changesNotSaved: {
      title: 'Některé změny nebyly uloženy',
      message:
        'Několik vašich změn se nepodařilo uložit. Zkontrolujte své poslední úpravy a zkuste to prosím znovu.',
    },
    generic: {
      title: 'Chyba',
      message: 'Došlo k chybě.',
    },
    permissionDenied: {
      title: 'Oprávnění zamítnuto',
      message: 'Nemáte potřebná oprávnění. Obraťte se prosím na správce.',
    },
    unknown: {
      title: 'Neznámá chyba',
      message: 'Došlo k neznámé chybě.',
    },
  },
} satisfies TranslationBase;
