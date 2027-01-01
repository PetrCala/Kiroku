import type {DrinkKey} from '@src/types/onyx';

type CommonFriendsLabelParams = {
  hasCommonFriends: boolean;
};

type ConfirmWithProviderPromptParams = {
  provider: string;
};

/** A drink serving: a volume in millilitres and a strength in whole percent. */
type DrinkServingParams = {
  ml: number;
  abv: number;
};

/** How long ago a retro-added drink happened. */
type MinutesAgoParams = {
  minutes: number;
};

/** How many whole hours ago a retro-added drink happened. */
type HoursAgoParams = {
  hours: number;
};

/** The drink type a capture action is about, already localized. */
type DrinkNameParams = {
  drink: string;
};

/** A drink, already localized, and how many of it the session holds. */
type DrinkWithCountParams = {
  drink: string;
  count: number;
};

/** Drinks somebody else logged for the user: one, by its name, or several. */
type PouredDrinkParams = {
  displayName: string;
  drink: string;
};

type PouredDrinkCountParams = {
  displayName: string;
  count: number;
};

/** The serving the add button logs, already localized. */
type ServingDetailsParams = {
  serving: string;
};

/** A drink and the serving one tap adds, both already localized. */
type DrinkWithServingParams = {
  drink: string;
  serving: string;
};

/** The least and the most a typed size or strength may be. */
type ServingRangeParams = {
  min: number;
  max: number;
};

/** A stepper's value as a field: what it sets, and what it is on now. */
type ServingFieldParams = {
  label: string;
  value: string;
};

/** A drink and the time of day it was logged at, for an accessible label. */
type DrinkAtTimeParams = {
  drink: string;
  time: string;
};

/** How many drinks one entry stands for. */
type EntryCountParams = {
  count: number;
};

/** A shared session's people, for a screen reader: how many, and who hosts. */
type SessionMembersLabelParams = {
  count: number;

  /** Left out when the host's name isn't known */
  hostName?: string;
};

/** How many drinks a whole session holds, for a counted noun. */
type DrinkCountParams = {
  drinkCount: number;
};

/** What somebody typed into a search field. */
type SearchQueryParams = {
  query: string;
};

type DiscardSessionParams = {
  discardWord: string;
};

/** The time of day a live session started at, already localized. */
type SessionStartedAtParams = {
  time: string;
};

type ForgotPasswordSuccessParams = {
  email: string;
};

type InviteDisplayNameParams = {
  displayName: string;
};

type InviteLinkParams = {
  link: string;
};

type SeenTogetherParams = {
  /** The one other person, when there's just one and their name is known */
  displayName: string | undefined;
};

type SessionInviteFromParams = {
  displayName: string;
  sessionName: string;
};

type FriendsInCommonParams = {
  count: number;
};

type SuggestedPersonParams = {
  displayName: string;

  /** "3 friends in common" */
  reason: string;
};

type FriendCountParams = {
  friendCount: number;
};

type FriendRequestsCountParams = {
  requestsCount: number;
};

type GroupNameParams = {
  /** What the group calls itself */
  groupName: string;
};

type GroupInviteLinkParams = {
  groupName: string;
  link: string;
};

/** The people somebody knows in a group or a session, and how many more. */
type GroupPeopleParams = {
  names: string[];
  otherCount: number;
};

type GroupFreeDaysParams = {
  /** Alcohol-free days */
  freeDays: number;
  /** Days of the month that are over */
  days: number;
};

type LastSessionSummaryParams = {
  when: string;
  units: string;
};

type OnboardingStepCounterParams = {
  currentStep: number;
  totalSteps: number;
};

type QuickAddDrinkParams = {
  drinkName: string;
};

type RelativeTimeAgoParams = {
  count: number;
};

/** How many friends' sessions are new to the user. */
type NewFeedItemsParams = {
  count: number;

  /** Whether all of the first page is new, so there may be more of them. */
  isWholePage: boolean;
};

type SessionConfirmTimezoneChangeParams = {
  newTimezone: string;
};

/** Which photo of how many, for a gallery tile's spoken label. */
type SessionPhotoParams = {
  /** 1-based position in the gallery */
  index: number;

  /** How many photos the session has */
  count: number;
};

/** The per-session photo cap (RFC §9). */
type SessionPhotoLimitParams = {
  /** Max photos on one session */
  limit: number;
};

type SessionPhotoUploadParams = {
  /** How much of the photo has uploaded, as a whole percent */
  percent: number;
};

type SessionPhotoCountParams = {
  /** How many photos the line is about */
  count: number;
};

type SessionDefaultNameParams = {
  /** The localized weekday name, e.g. "Friday" */
  weekday: string;
  /** The weekday as a number, 0 for Sunday through 6 for Saturday */
  weekdayIndex: number;
  /** The localized part of the day, e.g. "evening" */
  partOfDay: string;
};

type SessionStartTimeParams = {
  startTime: string;
};

/** A day in words, e.g. "Sunday, Dec 27" */
type DayInWordsParams = {
  day: string;
};

/** When the last drink of a running session was, e.g. "23:40" */
type LastDrinkTimeParams = {
  time: string;
};

/** A live session's start time and how many units it holds so far. */
type SessionStartUnitsParams = {
  startTime: string;
  unitCount: number;
};

/** How long ago something happened, already localized ("3 days ago"). */
type AgeParams = {
  age: string;
};

/** A session in a few words, each already localized. */
type SessionDescriptionParams = {
  name: string;
  day: string;
  units: string;
};

type SessionNameParams = {
  sessionName: string;
};

type StatsThresholdParams = {
  threshold: number;
};

type StatsDrillDownTitleParams = {
  label: string;
};

type WeekOfParams = {
  date: string;
};

type UnitCountParams = {
  unitCount: number;
};

/** How long a session has run, already formatted ("1h 10m"). */
type PeopleNamesParams = {
  /** Their names in order, "You" included */
  names: string[];
};

type SessionDurationParams = {
  duration: string;
};

/** The whole hours a timed night's line runs between: "20:00", "02:00". */
type SessionNightSpanParams = {
  from: string;
  to: string;
};

/** How many drinks a timed night had between two whole hours. */
type SessionNightHourParams = {
  from: string;
  to: string;
  drinkCount: number;
};

/** How many photos stand on a timed night's line. */
type SessionNightPhotosParams = {
  photoCount: number;
};

type BreakdownCenterUnitsParams = {
  count: number;
};

type BreakdownTileSubtitleParams = {
  units: number;
};

type BreakdownSliceCaptionParams = {
  label: string;
  units: number;
  share: number;
};

type BreakdownDrinkLabelParams = {
  label: string;
};

type BreakdownPeriodParams = {
  period: string;
};

type UpdateEmailSentEmailParams = {
  email: string;
};

type VerifyEmailScreenEmailParmas = {
  email: string;
};

/** A version of the app without its build number, as "1.0.8". */
type WhatsNewVersionParams = {
  version: string;
};

type SupporterPriceParams = {
  price: string;
};

type SupporterTipCountParams = {
  count: number;
};

/** How many of something Kiroku Plus gives. */
type PlusCountParams = {
  count: number;
};

/** What the app has of the things that never cost anything. */
type PlusFreeParams = {
  hasSharedSessions: boolean;
  hasCrews: boolean;
};

/** A length of time, already written out ("14 days"). */
type PlusTrialParams = {
  length: string;
};

/** The store's name as it stands after "in" ("the App Store"). */
type PlusStoreParams = {
  store: string;
};

type PlusTermsTrialParams = {
  length: string;
  price: string;
  date: string;
  store: string;
};

type PlusDateParams = {
  date: string;
};

type PlusRenewalParams = {
  date: string;
  store: string;
  /** Only when it was bought in this phone's store, which knows it. */
  price?: string;
};

type PlusPaletteNameParams = {
  name: string;
};

type TipJarPromptTitleParams = {
  sessionCount: number;
};

type TipJarPromptDevStatusParams = {
  /** Formatted date the card's clock started; null when it has not. */
  firstOpen: string | null;
  shownCount: number;
  tipsGiven: number;
};

type MaxUnitsParams = {
  maxUnits: number;
};

type SupporterPurchaseErrorParams = {
  message: string;
};

type SupporterCancelledStatusParams = {
  date: string;
};

type SupporterRenewalDateParams = {
  date: string;
};

/** A count with its number written out in the person's language. */
type StatsCountParams = {count: number; text: string};

type StatsPlainCountParams = {count: number};

type StatsTextParams = {text: string};

type StatsRangeParams = {from: string; to: string};

type StatsDateParams = {date: string};

type StatsNameParams = {name: string};

type StatsYearParams = {year: string};

/** The month by its name and by its number from 0, for languages that decline it. */
type StatsMonthParams = {month: string; monthIndex: number; year?: string};

type StatsAmountParams = {amount: string};

/** `when` is one of the phrases in `periodStatistics.when`. */
type StatsWhenParams = {when: string};

type StatsUnitsSameParams = {when: string; before: string};

type StatsUnitsChangeParams = StatsUnitsSameParams & {amount: string};

type StatsSessionsOnDaysParams = {sessions: string; days: string};

/** How many of how many days, each as a number and as it's written. */
type StatsAlcoholFreeParams = StatsCountParams & {
  total: number;
  totalText: string;
};

/** `count` is the upper limit as a number. */
type StatsLimitRangeParams = {from: string; to: string; count: number};

/** Weekdays by name and by number from Sunday, for languages that decline them. */
type StatsWeekdayShareParams = {
  names: string[];
  weekdays: number[];
  share: string;
};

type StatsDrinkShareParams = {name: string; share: string};

type StatsDrinkRowParams = {name: string; drinks: string; units: string};

type StatsBusiestHoursParams = {from: string; to: string; share: string};

type StatsLiveSessionsParams = {sessions: string; count: number};

type StatsHourParams = {units: string; sessions: string};

/** Drinks of one type, for the texts of the morning recap. */
type RecapDrinkCount = {
  key: DrinkKey;
  count: number;
};

/** A drink type whose words the sentence has to agree with. */
type RecapDrinkParams = {
  drinkKey: DrinkKey;
};

/** At least one drink, each type once. */
type RecapDrinksParams = {
  drinks: RecapDrinkCount[];
};

type RecapCountParams = {
  count: number;
};

/** A drink type and how many of it were added. */
type RecapDrinkWithCountParams = {
  drinkKey: DrinkKey;
  count: number;
};

/** A time of day, already localized. */
type RecapTimeParams = {
  time: string;
};

/** The day of the night and when it started, both already localized. */
type RecapStartParams = {
  day: string;
  time: string;
};

/** When the night ends. A rough time is said as "about". */
type RecapEndParams = {
  time: string;
  isAbout: boolean;
};

/** Two logged drinks with nothing between them. */
type RecapGapParams = {
  from: string;
  to: string;
};

/** How many drinks were logged that night, and how many the recap added. */
type RecapLoggedParams = {
  drinkCount: number;
  addedCount: number;
};

/** Which of the logged drinks are on screen: the first and the last one. */
type RecapPositionParams = {
  from: number;
  to: number;
  drinkCount: number;
};

type RecapNightTotalParams = {
  drinkCount: number;
  unitCount: number;
};

/** What was added in one stretch of the night, and at what rough times. */
type RecapAddedParams = {
  drinks: RecapDrinkCount[];

  /** By time, one for every drink */
  times: string[];
};

/** What a screen reader hears after a drink was added or taken back. */
type RecapAnnouncementParams = {
  drinkKey: DrinkKey;

  /** The rough time of an added drink */
  time?: string;

  /** How many are now added in this stretch */
  count: number;

  /** The night's new end, where the change moved it */
  end?: RecapEndParams;
};

/** A mark on the line of the evening, for a screen reader. */
type RecapLineMarkParams = {
  time: string;
  drinks: RecapDrinkCount[];
};

/** A mark the night hasn't got to yet, so it isn't told what it is. */
type RecapLineLaterParams = {
  time: string;
  drinkCount: number;
};

type RecapLineLabelParams = {
  marks: string[];
  end?: RecapEndParams;
};

export type {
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
  InviteDisplayNameParams,
  FriendsInCommonParams,
  SuggestedPersonParams,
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
  RecapCountParams,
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
  WeekOfParams,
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
  SessionDurationParams,
  SessionNightHourParams,
  SessionNightPhotosParams,
  SessionNightSpanParams,
  UpdateEmailSentEmailParams,
  VerifyEmailScreenEmailParmas,
  WhatsNewVersionParams,
};
