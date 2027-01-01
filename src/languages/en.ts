import Str from '@libs/common/str';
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
 * change of these forms (docs/groups.md, section 2). Code says "group".
 */
const GROUP_NOUN = {
  /** In a sentence */
  one: 'crew',
  many: 'crews',
  /** On a label, or first in a sentence */
  One: 'Crew',
  Many: 'Crews',
};

/** "Kuba", "Kuba and Jana", "Kuba and 2 more", "3 people". */
function listPeople({names, otherCount}: GroupPeopleParams): string {
  if (names.length === 0) {
    return `${otherCount} ${Str.pluralize('person', 'people', otherCount)}`;
  }
  const parts = otherCount > 0 ? [...names, `${otherCount} more`] : names;
  return parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
    : parts.join('');
}

/** The drinks of the morning recap in a sentence: one of them, and more. */
const RECAP_DRINKS: Record<DrinkKey, {one: string; many: string}> = {
  small_beer: {one: 'small beer', many: 'small beers'},
  beer: {one: 'beer', many: 'beers'},
  wine: {one: 'wine', many: 'wines'},
  weak_shot: {one: 'weak shot', many: 'weak shots'},
  strong_shot: {one: 'strong shot', many: 'strong shots'},
  cocktail: {one: 'cocktail', many: 'cocktails'},
  other: {one: 'drink', many: 'drinks'},
};

function startSentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "19:35", "19:35 and 20:10", "19:35, 20:10 and 21:00" */
function joinWithAnd(parts: string[]): string {
  return parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
    : parts.join('');
}

/** "3 beers and a wine". The drink without a type comes last: "another drink". */
function listRecapDrinks(drinks: RecapDrinkCount[]): string {
  const isOther = ({key}: RecapDrinkCount) => key === 'other';
  const hasTypes = drinks.some(drink => !isOther(drink));
  return joinWithAnd([
    ...drinks
      .filter(drink => !isOther(drink))
      .map(({key, count}) =>
        count === 1
          ? `a ${RECAP_DRINKS[key].one}`
          : `${count} ${RECAP_DRINKS[key].many}`,
      ),
    ...drinks.filter(isOther).map(({count}) => {
      if (count === 1) {
        return hasTypes ? 'another drink' : 'a drink';
      }
      return hasTypes ? `${count} other drinks` : `${count} drinks`;
    }),
  ]);
}

/** "2 beers, 1 wine", for a list rather than a sentence. */
function tallyRecapDrinks(drinks: RecapDrinkCount[]): string {
  return drinks
    .map(
      ({key, count}) =>
        `${count} ${key === 'other' ? 'other ' : ''}${Str.pluralize(RECAP_DRINKS[key].one, RECAP_DRINKS[key].many, count)}`,
    )
    .join(', ');
}

/** A rough end is "about 01:20". An exact one is only the time. */
function sayRecapEnd({time, isAbout}: RecapEndParams): string {
  return isAbout ? `about ${time}` : time;
}

export default {
  common: {
    cancel: 'Cancel',
    yes: 'Yes',
    no: 'No',
    ok: 'OK',
    askMeLater: 'Ask Me Later',
    name: 'Name',
    or: 'Or',
    ago: 'Ago',
    search: 'Search',
    next: 'Next',
    previous: 'Previous',
    logIn: 'Log in',
    logInHere: 'Log in',
    signUpHere: 'Sign up',
    save: 'Save',
    password: 'Password',
    profile: 'Profile',
    account: 'Account',
    username: 'Username',
    clear: 'Clear',
    preferences: 'Preferences',
    unknown: 'Unknown',
    authentication: 'Authentication',
    google: 'Google',
    apple: 'Apple',
    signInWithGoogle: 'Sign in with Google',
    signInWithApple: 'Sign in with Apple',
    signInWith: 'Sign in with',
    continue: 'Continue',
    skip: 'Skip',
    createAccount: 'Create account',
    firstName: 'First name',
    lastName: 'Last name',
    displayName: 'Display name',
    nickname: 'Nickname',
    email: 'Email',
    privacy: 'Privacy',
    hidden: 'Hidden',
    visible: 'Visible',
    delete: 'Delete',
    discard: 'Discard',
    close: 'Close',
    loading: 'Loading',
    download: 'Download',
    warning: 'Warning',
    manage: 'Manage',
    back: 'Back',
    yesIKnowWhatIAmDoing: 'Yes, I know what I am doing',
    termsOfService: 'Terms of Service',
    privacyPolicy: 'Privacy Policy',
    subscriptionTerms: 'Subscription Terms',
    date: 'Date',
    dob: 'Date of birth',
    gender: 'Gender',
    weight: 'Weight',
    remove: 'Remove',
    great: 'Great!',
    notifications: 'Notifications',
    noResultsFound: 'No results found',
    units: 'Units',
    todayAt: 'Today at',
    tomorrowAt: 'Tomorrow at',
    yesterdayAt: 'Yesterday at',
    success: 'Success',
    copiedToClipboard: 'Copied to clipboard',
    conjunctionAt: 'at',
    error: {
      fieldRequired: 'This field is required.',
      characterLimitExceedCounter: ({length, limit}) =>
        `Character limit exceeded (${length}/${limit})`,
      invalidCharacter: 'Invalid character',
      userNull: 'We could not find your user. Please log in again.',
      reauthenticationFailed: 'Reauthentication failed',
    },
    please: 'Please',
    fixTheErrors: 'fix the errors',
    inTheFormBeforeContinuing: 'in the form before continuing',
    confirm: 'Confirm',
    done: 'Done',
    more: 'More',
    you: 'You',
    youAppearToBeOffline: 'You appear to be offline.',
    thisFeatureRequiresInternet:
      'This feature requires an active internet connection to be used.',
    areYouSure: 'Are you sure?',
    yesContinue: 'Yes, continue',
    edit: 'Edit',
    showMore: 'Show more',
    showing: 'Showing',
    of: 'of',
    note: 'Note',
    blackout: 'Blackout',
    timezone: 'Timezone',
  },
  modal: {
    backdropLabel: 'Close',
  },
  calendar: {
    monthNames: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
    monthNamesShort: [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ],
    dayNames: [
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ],
    dayNamesShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    today: 'Today',
    fullscreenTitle: 'Drinking sessions',
    loadingOlderMonths: 'Loading older months…',
    monthTotalUnits: ({unitCount}: UnitCountParams) =>
      `${unitCount} ${Str.pluralize('unit', 'units', unitCount)}`,
    dayTotalUnits: ({unitCount}: UnitCountParams) =>
      `${unitCount} ${Str.pluralize('unit', 'units', unitCount)}`,
  },
  textInput: {
    accessibilityLabel: 'Text input',
  },
  bottomTabBar: {
    home: 'Home',
    friends: 'Friends',
    settings: 'Settings',
    statistics: 'Statistics',
  },
  drinks: {
    // The keys are in snake_case to match the API
    smallBeer: 'Small Beer',
    beer: 'Beer',
    wine: 'Wine',
    weakShot: 'Weak Shot',
    strongShot: 'Strong Shot',
    cocktail: 'Cocktail',
    other: 'Other',
  },
  units: {
    light: 'Light',
    moderate: 'Moderate',
  },
  timePeriods: {
    fullSingle: {
      second: 'second',
      minute: 'minute',
      hour: 'hour',
      day: 'day',
      week: 'week',
      month: 'month',
      year: 'year',
    },
    fullPlural: {
      second: 'seconds',
      minute: 'minutes',
      hour: 'hours',
      day: 'days',
      week: 'weeks',
      month: 'months',
      year: 'years',
    },
    abbreviated: {
      second: 's',
      minute: 'm',
      hour: 'h',
      day: 'd',
      week: 'w',
      month: 'M',
      year: 'Y',
    },
  },
  session: {
    people: {
      selectAll: 'Select all',
    },
  },
  agreeToTerms: {
    title: "We've updated our terms of service",
    description:
      'We encourage you to read the updated terms of service and privacy policy in full.',
    iHaveRead:
      'I have read and agree to the terms of service and privacy policy',
    mustAgree:
      'You must agree to the terms of service and privacy policy before continuing.',
  },
  imageUpload: {
    chooseProfilePicture: 'Choose a profile photo',
    moveAndZoom: 'Move and zoom',
  },
  sessionPhotos: {
    title: 'Photos',
    addPhoto: 'Add a photo',
    photo: ({index, count}: SessionPhotoParams) => `Photo ${index} of ${count}`,
    limitReached: ({limit}: SessionPhotoLimitParams) =>
      `A session can hold ${limit} photos.`,
    takePhoto: 'Take photo',
    chooseFromLibrary: 'Choose from library',
    uploadingPhoto: ({percent}: SessionPhotoUploadParams) =>
      `Uploading photo, ${percent}%`,
    waitingPhoto: 'Photo waiting to upload',
    retryUpload: 'Try uploading this photo again',
    discardUpload: "Don't upload this photo",
    uploadFailed: ({count}: SessionPhotoCountParams) =>
      count === 1
        ? "A photo didn't upload. Tap it to try again."
        : "Some photos didn't upload. Tap one to try again.",
    skipped: ({limit}: SessionPhotoLimitParams) =>
      `Some photos didn't fit. A session can hold ${limit} photos.`,
    offline: "You're offline. Photos need a connection.",
    remove: 'Remove this photo',
    removePrompt: 'Remove this photo from the session? This cannot be undone.',
    report: 'Report this photo',
    viewer: {
      count: ({index, count}: SessionPhotoParams) => `${index} of ${count}`,
    },
    error: {
      load: 'We could not load the photos for this session.',
    },
  },
  permissions: {
    permissionDenied: 'Permission Denied',
    youNeedToGrantPermission:
      'You need to grant permission for this functionality to work.',
    appNeedsAccess:
      'Kiroku needs this permission to continue. Open app settings and grant access.',
    openSettings: 'Open Settings',
    camera: {
      title: 'Camera Access Required',
      message: 'Kiroku needs access to your camera to take photos.',
    },
    notifications: {
      title: 'Notification Access Required',
      message: 'This app needs access to send notifications to your device.',
    },
    location: {
      title: 'Location Access Required',
      message:
        'Kiroku can tag drinks in live sessions with your current location. Capture only happens while a live session is open and this preference is enabled.',
    },
  },
  personalDetails: {
    error: {
      hasInvalidCharacter: 'Invalid character',
      containsReservedWord: 'This name contains a reserved word.',
      containsProfanity:
        'This name contains inappropriate language. Please choose another.',
      requiredFirstName: 'First name cannot be empty',
    },
  },
  searchResult: {
    self: 'You',
    friend: 'Already a friend',
    sent: 'Awaiting a response',
    accept: 'Accept friend request',
    add: 'Send a request',
    blocked: 'Blocked',
  },
  socialScreen: {
    title: 'Friends',
    friendRequests: 'Friend requests',
    noFriendsYet: 'No friends yet',
    noFriendsYetDetail: 'Invite friends with your code, or find them by name.',
    inviteFriends: 'Invite friends',
    searchByName: 'Search by name',
    addFriends: 'Add friends',
  },
  friendsFriendsScreen: {
    title: 'Find Friends of Friends',
    seeProfile: 'See profile',
    searchUsersFriends: "Search for the user's friends",
    commonFriends: 'Common Friends',
    otherFriends: 'Other Friends',
    noFriendsFound: 'No friends found.',
    trySearching: 'Try searching for other users.',
    hasNoFriends: 'This user has not added any friends yet.',
    noCommonFriends: 'You have no friends in common.',
  },
  friendSearchScreen: {
    noUsersFound: 'There are no users with this nickname.',
    searchWindow: "Search for a user's nickname",
  },
  friendRequestScreen: {
    requestsReceived: ({requestsCount}: FriendRequestsCountParams) =>
      `Requests Received (${requestsCount})`,
    requestsSent: ({requestsCount}: FriendRequestsCountParams) =>
      `Requests Sent (${requestsCount})`,
    lookingForNewFriends: 'Looking for new friends?',
    accept: 'Accept',
    remove: 'Remove',
  },
  friendListScreen: {
    searchYourFriendList: 'Search your friend list',
    drinkingNow: ({count}: EntryCountParams) => `Drinking now · ${count}`,
    friendsCount: ({count}: EntryCountParams) => `Friends · ${count}`,
    friendRequestsA11y: ({count}: EntryCountParams) =>
      `${count} ${Str.pluralize('friend request', 'friend requests', count)}`,
    haveSessionCode: 'Have a session code?',
    joinWithCode: 'Join with a code',
    userList: 'The list of your friends',
    offlineNoData:
      "You're offline. We couldn't load your friends. Reconnect and they'll show up here.",
  },
  friendAction: {
    error: {
      couldNotSendRequest:
        'Could not send the friend request. Please try again.',
      couldNotAcceptRequest:
        'Could not accept the friend request. Please try again.',
      couldNotRemoveRequest:
        'Could not remove the friend request. Please try again.',
      couldNotUnfriend: 'Could not remove this friend. Please try again.',
      couldNotBlockUser: 'Could not block this user. Please try again.',
      couldNotUnblockUser: 'Could not unblock this user. Please try again.',
    },
  },
  friendSuggestions: {
    title: 'People you may know',
    friendsInCommon: ({count}: FriendsInCommonParams) =>
      `${count} ${Str.pluralize('friend', 'friends', count)} in common`,
    addFriend: 'Add friend',
    requestSent: 'Request sent',
    requestFailed: "Couldn't send the request. Try again.",
    findFriendsPrompt: 'Looking for someone else?',
    findFriends: 'Find friends',
    showPrevious: 'Show previous people',
    showNext: 'Show more people',
    person: ({displayName, reason}: SuggestedPersonParams) =>
      `${displayName}, ${reason}`,
    addPerson: ({displayName}: InviteDisplayNameParams) =>
      `Add friend, ${displayName}`,
    dismissPerson: ({displayName}: InviteDisplayNameParams) =>
      `Don't suggest ${displayName}`,
    menu: {
      open: 'Suggestion options',
      hide: 'Hide for 30 days',
      settings: 'Suggestion settings',
    },
    showMe: {
      label: 'Show me friend suggestions',
      description: 'On Home, picked from the friends of your friends.',
    },
    suggestMe: {
      label: 'Suggest me to friends of my friends',
      description: 'They see your name, your photo and the friends you share.',
    },
  },
  addFriendsScreen: {
    title: 'Add friends',
    yourCode: 'Your code',
    search: 'Search',
    friendNotOnKiroku: 'A friend does not have Kiroku yet?',
    inviteThemHere: 'Invite them here',
    sentRequests: ({count}: EntryCountParams) => `Sent requests · ${count}`,
  },
  inviteCode: {
    cardCta: 'Scan to add me on Kiroku',
    friendCount: ({friendCount}: FriendCountParams) =>
      `${friendCount} ${Str.pluralize('friend', 'friends', friendCount)}`,
    explain:
      "Friends scan it with their phone camera and tap Add friend. After that, you'll see each other on the Friends tab.",
    qrCodeLabel: 'QR code with your invite link',
    share: 'Share invite link',
    shareMessage: ({link}: InviteLinkParams) =>
      `Add me as a friend on Kiroku: ${link}`,
    copyLink: 'Copy invite link',
    linkCopied: 'Link copied',
    resetLink: 'Reset invite link',
    resetDescription: 'Your current link and QR code will stop working.',
    resetTitle: 'Reset your invite link?',
    resetPrompt:
      "Your current link and QR code will stop working. Anyone who hasn't used it yet will need the new one.",
    resetConfirm: 'Reset',
    tryAgain: 'Try again',
    error: {
      couldNotLoad: "Couldn't load your invite link.",
      couldNotReset: "Couldn't reset your invite link. Please try again.",
    },
  },
  addFriendScreen: {
    title: 'Add friend',
    invitedYou: ({displayName}: InviteDisplayNameParams) =>
      `${displayName} invited you to be friends on Kiroku.`,
    addFriend: 'Add friend',
    addedTitle: 'Friend added',
    added: ({displayName}: InviteDisplayNameParams) =>
      `You and ${displayName} are now friends.`,
    alreadyFriends: ({displayName}: InviteDisplayNameParams) =>
      `You and ${displayName} are already friends.`,
    viewProfile: 'View profile',
    ownInvite: 'This is your own invite link. Share it so friends can add you.',
    showMyQrCode: 'Show my QR code',
    blocked: "You've blocked this user. Unblock them to add them as a friend.",
    manageBlockedUsers: 'Manage blocked users',
    signInToAdd: 'Sign in to add friend',
    signInHint:
      "Sign in or create an account and we'll bring you right back here.",
    getTheApp: 'Get the Kiroku app',
    availableOn: 'Available for iPhone and Android.',
    forYourIphone: 'For your iPhone, use the App Store.',
    forYourAndroid: 'For your Android phone, use Google Play.',
    appStoreBadge: 'Download on the App Store',
    googlePlayBadge: 'Get it on Google Play',
    invalidTitle: "This link doesn't work",
    invalid:
      'It may have been reset or mistyped. Ask your friend for a new one.',
    tryAgain: 'Try again',
    error: {
      couldNotLoad: "Couldn't load this invite.",
      couldNotAdd: "Couldn't add this friend.",
      generic: 'Something went wrong. Please try again.',
    },
  },
  // Shared sessions (Sessions v2 W6a). Filled by the join piece (P1a and P1b).
  sharedSessionJoin: {
    title: 'Join a session',
    hostedBy: ({displayName}: InviteDisplayNameParams) =>
      `Hosted by ${displayName}`,
    people: ({count}: EntryCountParams) =>
      `${count} ${Str.pluralize('person', 'people', count)}`,
    liveFor: ({duration}: SessionDurationParams) => `live for ${duration}`,
    confirmTitle: ({sessionName}: SessionNameParams) => `Join ${sessionName}?`,
    becomeFriends: ({displayName}: InviteDisplayNameParams) =>
      `You and ${displayName} will become friends. You'll see each other's sessions and stats, the way friends do.`,
    becomeFriendsWithHost:
      "You and the host will become friends. You'll see each other's sessions and stats, the way friends do.",
    everyoneSeesDrinks:
      'Everyone in this session will see the drinks you log in it.',
    privacySettings: 'Choose what friends can see',
    join: 'Join',
    joinAndAdd: ({displayName}: InviteDisplayNameParams) =>
      `Join and add ${displayName}`,
    joinAndAddHost: 'Join and add the host',
    ownSession: {
      label: 'Your live session',
      move: ({drinkCount}: DrinkCountParams) =>
        `Move your ${drinkCount} ${Str.pluralize('drink', 'drinks', drinkCount)} into this session`,
      moveDescription: 'They count here, and your own session is removed.',
      keep: 'Keep separate',
      keepDescription:
        'Your own session keeps running. End it from your calendar.',
      keepPhotos:
        'Your session has photos, so it stays separate for now. End it from your calendar.',
      keepLegacy:
        "Your session can't be moved in, so it stays separate. End it from your calendar.",
    },
    opening: 'Opening the session…',
    notFoundTitle: "Can't find this session",
    notFound:
      'It may have ended, or the code is wrong. Ask for the code again.',
    enterCode: 'Enter a code',
    tryAgain: 'Try again',
    error: {
      couldNotLoad: "Couldn't load this session.",
      unable: "You can't join this session.",
      conflict: "Couldn't join. The session may be full, or it just ended.",
      moveRefused:
        "Your drinks couldn't be moved in. Keep your session separate to join.",
      rateLimited: 'Too many tries. Wait a minute and try again.',
      stillSaving: 'Your drinks are still saving. Try again in a moment.',
      generic: 'Something went wrong. Try again.',
    },
    code: {
      hint: "Type the code shown under the session's QR code.",
      label: 'Session code',
      invalid: "That's not a session code. Codes have 6 letters and numbers.",
    },
    signInToJoin: 'Sign in to join',
    signInHint:
      "Sign in or create an account and we'll bring you right back here.",
    unavailableTitle: 'Not available yet',
    unavailable: "Joining someone's session isn't in Kiroku yet.",
    invite: {
      title: 'Session invite',
      invitedYou: ({displayName}: InviteDisplayNameParams) =>
        `${displayName} invited you to a session`,
      invitedYouGeneric: 'You have an invite to a session',
      decline: 'Decline',
      goneTitle: 'This invite is closed',
      gone: 'The session may have ended, or you already answered the invite.',
    },
  },
  notFoundScreen: {
    title: 'Not Found',
  },
  preferencesScreen: {
    title: 'Preferences',
    generalSection: {
      title: 'General',
      firstDayOfWeek: 'First day of the week',
    },
    sessionReplay: {
      label: 'Replay sessions when I open them',
      description:
        'The first time you open a session, its night plays back drink by drink. Saved on this device only.',
    },
    drinksAndUnitsSection: {
      title: 'Drinks and Units',
      description:
        "Set how many units each drink is worth and when the session's color changes",
      drinksToUnits: 'Drinks to units',
      unitsToColors: 'Units to colors',
      colorPalette: 'Color palette',
    },
    saving: 'Saving your preferences...',
    unsavedChanges:
      'You have unsaved changes. Are you sure you want to go back?',
  },
  locationPrompt: {
    title: 'Tag your drinks with a location',
    prompt:
      'Kiroku can tag each drink you log during a live session with your current location, so you can look back and see where each session happened. Your device will ask for location access next. You can change this anytime in Settings → Privacy.',
  },
  privacyScreen: {
    title: 'Privacy',
    friendsVisibilitySection: {
      title: 'Friends',
    },
    hideFromAllFriends: {
      label: 'Hide my data from all friends',
      description: 'When on, no friend can see your drinking sessions.',
    },
    newSessionVisibility: {
      description:
        'Sessions you already have stay as they are. You can still change who sees a single session in its details.',
    },
    diagnosticsSection: {
      title: 'Diagnostics',
    },
    crashReporting: {
      label: 'Send crash reports',
      description: 'Send crash reports so we can fix bugs faster.',
    },
    usageData: {
      label: 'Share how you use Kiroku',
      description:
        'Sends which parts of the app you open, when you log a session and how long that takes. Never what or how much you drink, where you are, or anything you write.',
    },
    communicationsSection: {
      title: 'Communications',
    },
    emailMarketing: {
      label: 'Product news by email',
      description:
        'Get occasional news and tips about Kiroku by email. You can turn this off at any time.',
    },
    locationSection: {
      title: 'Location',
    },
    trackLocationDuringSessions: {
      label: 'Tag drinks with location',
      description: 'Tag each drink with where you logged it.',
      permissionBlocked:
        "Couldn't get your location. Allow location access for this site in your browser, then try again.",
    },
    nearbyFriends: {
      description: 'Find out when a friend might be close by.',
      on: 'On',
      off: 'Off',
    },
    clearLocationHistory: {
      label: 'Clear location history',
      description: 'Delete all saved locations. Your sessions and drinks stay.',
      confirmPrompt:
        "This permanently deletes the location saved with every drink, in all your sessions. Your sessions and drinks stay, and location tagging isn't turned off.",
      acknowledge: "I understand this can't be undone",
      success: 'Your location history has been cleared.',
      pending: 'Clearing your location history…',
      queued: "Your location history will be cleared when you're back online.",
      error: "Your location history couldn't be cleared. Please try again.",
    },
    blockingSection: {
      title: 'Blocking',
    },
    blockedUsers: {
      label: 'Blocked users',
      description: 'Review and manage the people you have blocked.',
    },
    accountSection: {
      title: 'Account',
    },
    manageAccount: {
      label: 'Manage account',
      description: 'Account options, including deleting your account.',
    },
    error: {
      save: "We couldn't save your privacy preferences. Please try again.",
    },
  },
  notificationsScreen: {
    title: 'Notifications',
    pushSection: {
      title: 'Push notifications',
    },
    pushNotifications: {
      label: 'Push notifications',
      description: 'Get notified on your phone about activity from friends.',
    },
    friendRequests: {
      label: 'Friend requests',
      description: 'When someone sends you a friend request or accepts yours.',
    },
    sessionInvites: {
      label: 'Session invites',
      description: 'When a friend invites you to a session.',
    },
    friendNearby: {
      label: 'Nearby friends',
      description:
        "When a friend might be nearby while you both have a session running. It doesn't say who.",
    },
    groupInvites: {
      label: `${GROUP_NOUN.One} invites`,
      description: `When a friend invites you to a ${GROUP_NOUN.one}.`,
    },
    blockedBySystem:
      'Notifications for Kiroku are turned off in your phone settings.',
    openSettings: 'Open settings',
    mobileOnly: 'Notifications are sent to the Kiroku mobile app.',
  },
  pushNotificationPrompt: {
    title: 'Turn on notifications?',
    prompt:
      "We'll let you know when someone accepts your friend request or sends you one. You can change this in Settings at any time.",
    confirm: 'Turn on',
    cancel: 'Not now',
  },
  blockedUsersScreen: {
    title: 'Blocked users',
    unblockNote:
      'Unblocking does not add someone back as a friend. To be friends again, one of you needs to send a new friend request.',
    unblock: 'Unblock',
    unknownUser: 'Blocked user',
    emptyList: {
      title: "You haven't blocked anyone yet",
      subtitle:
        'When you block someone, they show up here so you can unblock them later.',
    },
  },
  unitsToColorsScreen: {
    title: 'Units to Colors',
    description:
      'Set the maximum units for a Light and a Moderate session. Anything above becomes Heavy.',
  },
  colorPaletteScreen: {
    title: 'Session colors',
    description:
      'Choose a color palette for your session indicators across the calendar and session screens.',
    palettes: {
      classic: 'Classic',
      sunset: 'Sunset',
      ocean: 'Ocean',
      mono: 'Monochrome',
      colorblindSafe: 'Colorblind-safe',
      brand: 'Brand',
      pink: 'Pink',
    },
    descriptions: {
      classic: 'Traffic-light hues',
      sunset: 'Warm earth tones',
      ocean: 'Calm blues and teals',
      mono: 'Shades of grey only',
      colorblindSafe: 'Distinguishable for colorblind users',
      brand: "Kiroku's brand colors",
      pink: 'Soft pinks to red',
    },
    useOwnPaletteForOthers: {
      label: 'Use my palette for everyone',
      description:
        "Friends' sessions will appear in your selected palette instead of theirs.",
    },
    custom: {
      label: 'Custom',
      description: 'Pick your own color for each session level.',
      createYourOwn: 'Create your own',
      select: 'Use custom palette',
      edit: 'Edit custom palette',
    },
    editor: {
      title: 'Custom palette',
      selectBand: 'Pick a level, then choose its color.',
      save: 'Save palette',
    },
    bands: {
      green: 'No drinks',
      yellow: 'Light',
      orange: 'Moderate',
      red: 'Heavy',
      black: 'Blackout',
    },
    hex: {
      label: 'Hex color',
      placeholder: '#RRGGBB',
      invalid: 'Enter a valid hex color, like #1A2B3C.',
    },
  },
  drinksToUnitsScreen: {
    title: 'Drinks to Units',
    description: 'Choose how many units each drink is worth',
  },
  languageScreen: {
    language: 'Language',
    languages: {
      en: {
        label: 'English',
      },
      cs_cz: {
        label: 'Czech',
      },
    },
  },
  themeScreen: {
    theme: 'Theme',
    themes: {
      dark: {
        label: 'Dark',
      },
      light: {
        label: 'Light',
      },
      system: {
        label: 'System',
      },
    },
    loading: 'Setting your theme. Please wait...',
    chooseThemeBelowOrSync:
      'Choose a theme below, or sync with your device settings.',
  },
  adminScreen: {
    title: 'Admin Tools',
    generalSection: 'General',
    seeFeedback: 'See feedback',
    seeBugReports: 'See bug reports',
    feedback: 'Feedback',
    bugReports: 'Bug reports',
  },
  sessionSummaryScreen: {
    // A friend's session, read-only (docs/session-feed.md, 8.7).
    friend: {
      report: 'Report this session',
      unavailable: "This session isn't available.",
    },
    generalSection: {
      sessionColor: 'Session color',
      name: 'Name',
      units: 'Units',
      type: 'Session type',
      startTime: 'Start time',
      lastDrinkAdded: 'Last drink added',
      endTime: 'End time',
    },
    statsSection: {
      duration: 'Duration',
      drinks: 'Drinks',
    },
    drinksSection: {
      title: 'Drinks consumed',
    },
    detailsSection: {
      title: 'Details',
    },
  },
  appShareScreen: {
    title: 'Share the App',
    sectionTitle: 'Everyone, get in here!',
    prompt:
      'Help us grow by sharing Kiroku with your friends! You do so through a link or by scanning a QR code.',
    link: 'Copy share link to clipboard',
    linkCopied: 'Share link copied to clipboard!',
    qrCode: 'Show QR Code',
    error: {
      copy: 'Error copying to clipboard. Please try again.',
    },
  },
  settingsScreen: {
    title: 'Settings',
    general: 'General',
    reportBug: 'Report a bug',
    giveFeedback: 'Give us feedback',
    help: 'Help & support',
    signOut: 'Sign out',
    shareTheApp: 'Share the app',
    adminTools: 'Admin tools',
    about: 'About',
    signOutConfirmationText: 'Do you really want to sign out?',
    signOutUnsentSessionsText:
      "Some changes to your drinks and sessions haven't been sent yet. If you sign out now, they'll be lost.",
    signOutUnsentChangesText:
      "Some of your changes haven't been sent yet. If you sign out now, they'll be lost.",
    signingOut: 'Signing out...',
    aboutScreen: {
      viewTheCode: 'View the code',
      aboutKiroku: 'About Kiroku',
      description:
        'Kiroku is a mobile app that helps you track your alcohol consumption.',
      joinDiscord: 'Join our Discord server',
      versionLetter: 'v',
    },
    termsOfServiceScreen: {
      loading: 'Loading Terms of Service...',
    },
    subscriptionTermsScreen: {
      loading: 'Loading Subscription Terms...',
    },
    helpScreen: {
      loading: 'Loading support...',
    },
    error: {},
  },
  supporter: {
    badgeAccessibilityLabel: 'Kiroku Supporter',
    menuEntry: 'Support Kiroku',
    tipJar: {
      title: 'Tip jar',
      subtitle:
        'Kiroku is free and has no ads. To support the app development, you can buy us a beer.',
      heroTitle: 'Buy us a beer',
      tierSmallBeerShort: 'Small beer',
      tierBeerShort: 'Beer',
      tierRoundShort: 'A round',
      mostPopular: 'Popular',
      ctaSmallBeer: ({price}: SupporterPriceParams) =>
        `Buy a small beer · ${price}`,
      ctaBeer: ({price}: SupporterPriceParams) => `Buy a beer · ${price}`,
      ctaRound: ({price}: SupporterPriceParams) => `Buy a round · ${price}`,
      thanksCount: ({count}: SupporterTipCountParams) =>
        count === 1 ? 'You bought us a beer' : `You bought us ${count} beers`,
      unlocksNothing:
        'Tips are optional and unlock nothing. The app stays the same for everyone.',
      thanks: 'Thank you for the beer. Now go and have one yourself!',
      cheersTitle: 'Cheers.',
      receiptNote: 'More beers for us, more features for you!',
      loading: 'Reaching the tip jar...',
      unavailable:
        "The tip jar can't be reached right now. Check your connection and try again.",
      webUnavailable: 'Tips are available in the mobile app.',
      purchaseError: ({message}: SupporterPurchaseErrorParams) =>
        `Purchase failed: ${message}. Please try again.`,
    },
    tipJarPrompt: {
      title: ({sessionCount}: TipJarPromptTitleParams) =>
        `${sessionCount} sessions logged. Fancy buying us a beer?`,
      body: 'Kiroku is free and has no ads. Tips unlock nothing.',
      accept: 'Buy us a beer',
      notNow: 'Not now',
      never: "Don't ask again",
    },
    paywallScreen: {
      title: 'Support Kiroku',
      heroPill: 'Supporter badge',
      heroTitle: 'Become a Kiroku Supporter',
      heroSubtitle:
        'Show your support and wear the exclusive supporter badge on your profile.',
      featureBadgeTitle: 'Supporter Badge',
      featureBadgeDescription:
        'Exclusive badge displayed on your public profile',
      featureSupportTitle: 'Support Development',
      featureSupportDescription: 'Help keep Kiroku free and actively developed',
      featureEarlyAccessTitle: 'Early Access',
      featureEarlyAccessDescription:
        'First to know about new features and updates',
      planAnnualTitle: 'Annual',
      planMonthlyTitle: 'Monthly',
      planMonthlyBilling: 'Billed every month',
      bestValue: 'Best value',
      pricePerYearShort: ({price}: SupporterPriceParams) => `${price} / yr`,
      pricePerMonthShort: ({price}: SupporterPriceParams) => `${price} / mo`,
      pricePerYear: ({price}: SupporterPriceParams) => `${price} / year`,
      pricePerMonth: ({price}: SupporterPriceParams) => `${price} / month`,
      startSupportingCta: ({price}: SupporterPriceParams) =>
        `Start supporting for ${price}`,
      loading: 'Loading subscription details...',
      thanksTitle: "You're a Kiroku Supporter",
      thanksSubtitle:
        'Thanks for backing the app. Your supporter badge is live on your profile.',
      unavailableTitle: 'Subscription unavailable',
      unavailableSubtitle:
        "We couldn't load the supporter subscription right now. Check your connection and try again.",
      purchaseError: ({message}: SupporterPurchaseErrorParams) =>
        `Purchase failed: ${message}. Please try again.`,
      restoreError: ({message}: SupporterPurchaseErrorParams) =>
        `Restore failed: ${message}. Please try again.`,
      restorePurchases: 'Restore purchases',
      restoreEmpty:
        'No prior supporter subscription found on this account. If you purchased on another device, sign in with the same account and try again.',
      autoRenewalNotice:
        'Subscription auto-renews monthly until cancelled. Manage or cancel anytime in the App Store or Google Play at least 24 hours before the renewal date.',
      retry: 'Try again',
      manageSubscriptionLink: 'Manage subscription',
    },
    manageSubscription: {
      title: 'Manage Subscription',
      statusHeader: 'Subscription status',
      status: {
        active: 'Active',
        cancelled: ({date}: SupporterCancelledStatusParams) =>
          `Cancelled, active until ${date}`,
        gracePeriod: 'Payment issue',
        expired: 'Expired',
      },
      renewsOn: ({date}: SupporterRenewalDateParams) => `Renews on ${date}`,
      expiredOn: ({date}: SupporterRenewalDateParams) => `Expired on ${date}`,
      manageInAppStore: 'Manage in App Store',
      manageInGooglePlay: 'Manage in Google Play',
      restorePurchases: 'Restore purchases',
      restoreSuccess: 'Purchases restored. Your supporter status is active.',
      restoreError: ({message}: SupporterPurchaseErrorParams) =>
        `Restore failed: ${message}. Please try again.`,
      restoreEmpty:
        'No active supporter subscription was found on this account.',
      billingIssueCopy:
        "Your payment couldn't be processed. Update your payment method to keep your supporter status.",
      expiredCopy:
        'Your supporter subscription has expired. Subscribe again from the Support Kiroku screen.',
    },
  },
  // Kiroku Plus, the paid plan (docs/premium.md). Prices, dates and the names of
  // the stores always come in as parameters.
  plus: {
    name: 'Kiroku Plus',
    coinAccessibilityLabel: 'Has Kiroku Plus',
    appStore: 'the App Store',
    googlePlay: 'Google Play',
    page: {
      title: 'Put Kiroku on your tab',
      subtitle: 'A few extras for you and your crew, paid by the month.',
      perks: {
        adFree: {title: 'No ads', text: 'Not even ours.'},
        extraPalettes: {
          title: ({count}: PlusCountParams) =>
            `${count} more ${Str.pluralize('palette', 'palettes', count)}`,
          text: 'Named for drinks. Friends see your nights in them too.',
        },
        customPalette: {
          title: 'Your own palette',
          text: 'Mix five colors nobody else has.',
        },
        coin: {
          title: 'A coin next to your name',
          text: 'On the feed, in lists and on your profile.',
        },
        crews: {
          title: ({count}: PlusCountParams) =>
            `Up to ${count} ${count === 1 ? GROUP_NOUN.one : GROUP_NOUN.many}`,
          text: 'Start one for work and one for everybody else.',
        },
        people: {
          title: ({count}: PlusCountParams) => `${count} people in a session`,
          text: ({count}: PlusCountParams) => `Without Plus it's ${count}.`,
        },
        photos: {
          title: ({count}: PlusCountParams) => `${count} photos on a session`,
          text: ({count}: PlusCountParams) => `Without Plus it's ${count}.`,
        },
      },
      freeTitle: 'Always free',
      freeText: ({hasSharedSessions, hasCrews}: PlusFreeParams) =>
        `${[
          'Logging',
          'your whole history',
          'friends',
          ...(hasSharedSessions ? ['sessions together'] : []),
          ...(hasCrews ? [`joining a ${GROUP_NOUN.one}`] : []),
        ].join(', ')} and statistics.`,
      perMonth: 'a month',
      getPlus: 'Get Kiroku Plus',
      startTrial: ({length}: PlusTrialParams) => `Try ${length} free`,
      trialDays: ({count}: PlusCountParams) =>
        `${count} ${Str.pluralize('day', 'days', count)}`,
      trialMonths: ({count}: PlusCountParams) =>
        `${count} ${Str.pluralize('month', 'months', count)}`,
      renewal: ({store}: PlusStoreParams) =>
        `Renews every month until you cancel. Cancel any time in ${store}.`,
      renewalAfterTrial: ({length, price, date, store}: PlusTermsTrialParams) =>
        `${length} free, then ${price} a month from ${date} until you cancel. Cancel any time in ${store}.`,
      restore: 'Restore purchases',
      loading: 'Reaching the bar...',
      unavailable:
        "Plus can't be reached right now. Check your connection and try again.",
      web: 'Plus is sold in the mobile app. If you have it, it works here too.',
      pending:
        'Your purchase is waiting for approval. Plus starts when it goes through.',
      alreadyOwned:
        'This store account already has Kiroku Plus. Restore it to use it here.',
      stillReaching:
        "You're on the tab. Some of it can take a minute to arrive.",
      purchaseError: "The purchase didn't go through. Try again.",
      restoreEmpty:
        'We found no Kiroku Plus on this store account. If you bought it with another one, sign in to that one first.',
      restored: 'Welcome back. Plus is on again.',
      otherAccount:
        'This subscription belongs to another Kiroku account. Sign in to that one to use it.',
    },
    member: {
      title: 'Kiroku has you on the tab',
      renews: ({date, store, price}: PlusRenewalParams) =>
        price
          ? `Renews on ${date} for ${price}, in ${store}.`
          : `Renews on ${date}, in ${store}.`,
      ends: ({date}: PlusDateParams) => `Yours until ${date}. It won't renew.`,
      neverEnds: "It's on us, for good.",
      giftUntil: ({date}: PlusDateParams) => `It's on us until ${date}.`,
      paymentFailed: ({store}: PlusStoreParams) =>
        `The last payment didn't go through. Check your payment details in ${store} to keep Plus.`,
      paused: ({store}: PlusStoreParams) => `Paused in ${store}.`,
      ended: ({date}: PlusDateParams) =>
        `Plus ended on ${date}. Everything you logged is still here.`,
      otherStore: ({store}: PlusStoreParams) =>
        `You bought it in ${store}, so that's where you manage it.`,
      manage: 'Manage or cancel',
      wearPalette: 'Wear another palette',
      mixPalette: 'Mix your own',
      startCrew: `Start another ${GROUP_NOUN.one}`,
      deleteNote: ({store}: PlusStoreParams) =>
        `Deleting Kiroku or your account doesn't end the subscription. Only ${store} can.`,
    },
    settings: {
      text: 'No ads, more palettes and a coin by your name',
      renews: ({date}: PlusDateParams) => `Renews on ${date}`,
      ends: ({date}: PlusDateParams) => `Yours until ${date}`,
      paymentFailed: "The last payment didn't go through",
      tipJar:
        'Plus is one way to support Kiroku. A beer is another, and it unlocks nothing.',
    },
    ads: {
      label: 'Our own ad',
      seePlus: 'See what Plus adds',
      notNow: 'Not now',
      adFree: {
        title: 'We put this ad here ourselves.',
        text: 'Kiroku Plus takes it away, along with all the others.',
        button: 'Get rid of me',
      },
      palette: {
        title: 'Your calendar comes in any color you mix.',
        text: 'Friends see your nights in it too.',
        button: 'Mix one',
      },
      spritz: {
        title: 'Your calendar would look good in a Spritz.',
        text: 'Try on six palettes named for drinks, and keep any of them with Plus.',
        button: 'Try one on',
      },
      coin: {
        title: 'Get a coin next to your name.',
        text: "It won't buy you a beer, but your friends will see it.",
        button: 'Show me',
      },
      crews: {
        title: `Your work ${GROUP_NOUN.one} doesn't have to meet the other one.`,
        text: ({count}: PlusCountParams) => `Start up to ${count} with Plus.`,
        button: 'Show me',
      },
      photos: {
        title: ({count}: PlusCountParams) => `${count} photos not enough?`,
        text: ({count}: PlusCountParams) =>
          `Plus makes room for ${count} on one session.`,
        button: 'Make room',
      },
    },
    limits: {
      seePlus: 'See Kiroku Plus',
      notNow: 'Not now',
      crews: {
        title: ({count}: PlusCountParams) =>
          count === 1
            ? `One ${GROUP_NOUN.one} is free. This would be one more.`
            : `${count} ${GROUP_NOUN.many} are free. This would be one more.`,
        lockedTitle: `Starting a ${GROUP_NOUN.one} is part of Kiroku Plus.`,
        text: ({count}: PlusCountParams) =>
          `With Kiroku Plus you can start up to ${count}. Joining somebody else's ${GROUP_NOUN.one} never costs anything.`,
      },
      photos: {
        title: ({count}: PlusCountParams) =>
          `That's ${count} ${Str.pluralize('photo', 'photos', count)}, all that fit without Plus.`,
        text: ({count}: PlusCountParams) =>
          `Plus makes room for ${count}. The ones you have stay either way.`,
      },
      customPalette: {
        title: 'Mixing your own palette is part of Kiroku Plus.',
        text: 'Five colors, and your friends see your nights in them.',
        keepsOwn: 'The palette you have stays yours.',
      },
      people: {
        title: ({count}: PlusCountParams) =>
          `${count} people fit at your table without Plus.`,
        text: ({count}: PlusCountParams) =>
          `Plus makes room for ${count}, and it's enough if one of you has it.`,
      },
    },
    palettes: {
      section: 'With Plus',
      suitsYou: ({name}: PlusPaletteNameParams) => `${name} suits you.`,
      wearIt: 'Wear it with Kiroku Plus',
      keepIt: 'Keep it',
    },
  },
  premiumFeatures: {
    plusBadge: 'Plus',
    upsellAccessibilityLabel: 'Kiroku Plus feature. Tap to learn more.',
  },
  accountScreen: {
    title: 'Profile Details',
    generalOptions: {
      title: 'General',
    },
    personalDetails: {
      title: 'Personal Details',
      subtitle:
        'These details help us provide you with the best user experience.',
    },
  },
  drinkingSession: {
    type: {
      live: 'Live',
      edit: 'Edit',
    },
    live: {
      title: 'Live',
      description: 'Track drinks as you go',
    },
    edit: {
      title: 'Edit',
      description: 'Log past sessions',
    },
    error: {
      missingId: 'Missing session ID',
    },
    // The name a session shows until the user gives it one: the weekday and
    // the part of the day it started in, e.g. "Friday evening". A session
    // entered for a day with no time is named after the weekday alone
    // ("Friday"), which needs no string.
    defaultName: ({weekday, partOfDay}: SessionDefaultNameParams) =>
      `${weekday} ${partOfDay}`,
    partOfDay: {
      morning: 'morning',
      lunchtime: 'lunchtime',
      afternoon: 'afternoon',
      evening: 'evening',
      night: 'night',
    },
  },
  startSession: {
    ongoingSessions: 'Ongoing sessions',
    startNewSession: 'Start a new session',
    newSessionExplained: 'Start a session (Floating action)',
    // The start button opens the running session straight away.
    openRunningSession: 'Open the running session',
    // The menu that asks which day it was (docs/home-day-menu.md).
    dayMenu: {
      title: 'When was it?',
      today: 'Today',
      yesterday: 'Yesterday',
      anotherDay: 'Another day',
      // "Monday, Dec 28" and "Dec 27", as date-fns patterns.
      dayFormat: 'EEEE, MMM d',
      shortDayFormat: 'MMM d',
      todayDescription: ({day}: DayInWordsParams) =>
        `${day}. Add drinks as you go`,
      yesterdayDescription: ({day}: DayInWordsParams) =>
        `${day}. Add what you had`,
      // Something is logged on that day already, and this adds to it.
      yesterdayLoggedDescription: ({day}: DayInWordsParams) =>
        `${day}. Add to what you logged`,
      anotherDayDescription: 'Pick the date, then add what you had',
      // A session from an earlier evening was never ended.
      endFirst: ({day}: DayInWordsParams) =>
        `First end the session from ${day}`,
      stillRunning: ({time}: LastDrinkTimeParams) =>
        `Still running, last drink: ${time}`,
      stillRunningNoDrinks: 'Still running, no drinks yet',
    },
    sessionFrom: ({startTime}: SessionStartTimeParams) =>
      `A session from ${startTime}`,
    unavailableTitle: 'Sessions not loaded',
    unavailableMessage:
      'We could not load your sessions. Reconnect to the internet, then try again.',
  },
  userNameScreen: {
    headerTitle: 'User name',
    explanation:
      'Displaying your name helps your friends easily find and recognize you on your profile.',
    note: "Note: Your name will not show up elsewhere in the app just yet. We're working on it!",
  },
  displayNameScreen: {
    headerTitle: 'Nickname',
    isShownOnProfile: 'Your nickname is shown on your profile.',
  },
  onboarding: {
    title: 'Onboarding',
    stepCounter: ({currentStep, totalSteps}: OnboardingStepCounterParams) =>
      `Step ${currentStep} of ${totalSteps}`,
    terms: {
      heading: 'Please read our terms of service',
      description:
        'Please read the terms of service and privacy policy before continuing.',
    },
    usualDrinks: {
      heading: 'What do you usually drink?',
      changeLater: 'You can change this in Settings.',
    },
  },
  // The picker of usual drinks, in onboarding and in Settings. A screen reader
  // hears what a tap on a drink's serving does.
  usualDrinks: {
    title: 'Your usual drinks',
    description:
      "Start with the one you have most. They'll be first when you add a drink.",
    serving: ({ml, abv}: DrinkServingParams) => `${ml} ml · ${abv}%`,
    changeServing: ({drink, serving}: DrinkWithServingParams) =>
      `Change size and strength: ${drink}, ${serving}`,
  },
  timezoneScreen: {
    timezone: 'Timezone',
    isShownOnProfile: 'Your timezone is shown on your profile.',
    getLocationAutomatically: 'Automatically determine your location',
  },
  emailScreen: {
    title: 'Update Email',
    prompt: 'Your email is used to log in and receive important notifications.',
    note: "Note: Upon confirmation, we will send a verification email to your new address. You'll need to verify it to complete the change, and restart the app afterwards to see changes.",
    enterEmail: 'Your email address',
    submit: 'Update email',
    sending: 'Updating email...',
    success: ({email}: UpdateEmailSentEmailParams) =>
      `An email with instructions to change your email address has been sent to ${email}. Please reload the app after changing your email.`,
    enterPasswordToConfirm:
      'Please enter your password to confirm your identity.',
    enterPassword: 'Enter your password',
  },
  verifyEmailScreen: {
    title: 'Verify your email',
    body: ({email}: VerifyEmailScreenEmailParmas) =>
      `We sent a verification link to ${email ?? 'your email'}. Open it to confirm your address, then come back here. Don't see it? Check your spam folder.`,
    sendFailed: ({email}: VerifyEmailScreenEmailParmas) =>
      `We couldn't send the verification email to ${email ?? 'your email'}. Tap Resend email to try again.`,
    resendEmail: 'Resend email',
    emailSent: 'Verification email sent.',
    emailVerified: 'Email verified!',
    iHaveVerified: 'I have verified my email',
    useADifferentEmail: 'Wrong email? Use a different one',
    skipVerificationDevOnly: 'Skip verification (dev only)',
    changeEmail: {
      title: 'Use a different email',
      prompt:
        "Enter a new address and your password. We'll send the verification link there instead.",
      newEmailLabel: 'New email address',
      passwordLabel: 'Your password',
      submit: 'Send verification link',
      sent: ({email}: VerifyEmailScreenEmailParmas) =>
        `Verification link sent to ${email}. Open it, then tap 'I have verified my email'.`,
      back: 'Back',
      error: {
        passwordRequired: 'Please enter your password.',
      },
    },
    error: {
      generic: 'Error verifying your email',
      sending: 'Error sending verification email',
      emailSentRecently:
        'Please wait before sending another verification email.',
      emailNotVerified: 'Your email has not been verified yet.',
    },
  },
  reportBugScreen: {
    title: 'Report a bug',
    prompt: 'What happened? Please describe the bug in detail.',
    describeBug: 'Describe the bug here',
    submit: 'Submit bug report',
    sent: 'Bug report sent!',
  },
  feedbackScreen: {
    title: 'Feedback',
    prompt: 'What would you like us to improve?',
    enterFeedback: 'Enter your feedback here',
    submit: 'Submit feedback',
    sent: 'Feedback sent!',
  },
  accountSuspendedScreen: {
    title: 'Account suspended',
    body: 'Your account has been suspended for violating our community guidelines. If you think this is a mistake, contact support.',
    contactSupport: 'Contact support',
  },
  reportUserScreen: {
    title: 'Report',
    prompt:
      'Why are you reporting this user? Your report is private and goes to our moderation team.',
    photoPrompt:
      'Why are you reporting this photo? Your report is private and goes to our moderation team.',
    sessionPrompt:
      'Why are you reporting this session? Your report is private and goes to our moderation team.',
    reasons: {
      session: 'Inappropriate session',
      inappropriateName: 'Inappropriate name',
      inappropriatePhoto: 'Inappropriate profile photo',
      sessionPhoto: 'Inappropriate session photo',
      harassment: 'Harassment or bullying',
      other: 'Something else',
    },
    descriptionLabel: 'Add details (optional)',
    alsoBlock: 'Also block this user',
    submit: 'Submit report',
    successTitle: 'Report received',
    successMessage:
      'Thanks for letting us know. Our moderation team will review this user.',
    queuedTitle: 'Report saved',
    queuedMessage: "We'll send it when you're back online.",
  },
  manageAccountScreen: {
    title: 'Manage account',
    dangerZone: {
      title: 'Danger zone',
      subtitle: 'These actions are permanent and cannot be undone.',
    },
    deleteAccount: {
      title: 'Delete account',
    },
  },
  deleteAccountScreen: {
    deleteAccount: 'Delete account',
    reasonForLeavingPrompt:
      'We’d hate to see you go! Would you kindly tell us why, so we can improve?',
    enterMessageHere: 'Enter message here',
    deleteAccountWarning: 'Deleting your account cannot be undone.',
    deleteAccountPermanentlyDeleteData:
      'Are you sure you want to delete your account? This will permanently delete all of your data.',
    enterPasswordToConfirm: 'Please enter your password to confirm deletion.',
    enterPassword: 'Enter your password',
    deletingAccount: 'Deleting account...',
    confirmWithProviderPrompt: ({provider}: ConfirmWithProviderPromptParams) =>
      `To confirm deletion, you'll be asked to sign in with ${provider}.`,
    error: {
      unsupportedProvider:
        'To delete an account that signs in with Apple or Google, open Kiroku on your phone.',
    },
  },
  profileScreen: {
    title: 'Profile',
    titleNotSelf: 'Friend Overview',
    seeAllFriends: 'See all friends',
    seeCommonFriends: 'See common friends',
    manageFriend: 'Manage Friend',
    report: 'Report',
    unfriendPrompt: 'Do you really want to unfriend this user?',
    unfriend: 'Unfriend',
    blockUser: 'Block user',
    blockUserTitle: 'Block this user?',
    blockUserPrompt:
      'Blocking removes your friendship and hides each of you from the other. They will not be able to find you or send you a friend request. You can unblock them later.',
    hideDataFromFriend: 'Hide my data from this friend',
    showDataToFriend: 'Show my data to this friend',
    hiddenFromFriend: "This friend can't see your drinking sessions.",
    hideFromFriendPending:
      "Your drinking sessions will be hidden from this friend when you're back online.",
    showToFriendPending:
      "Your drinking sessions will be shown to this friend when you're back online.",
    commonFriendsLabel: ({hasCommonFriends}: CommonFriendsLabelParams) =>
      `${hasCommonFriends ? 'Common friends:' : 'Friends:'}`,
    profileImage: 'Profile photo',
    photoLoadError: "We couldn't load this photo.",
    offlineUnavailableTitle: "Couldn't load this profile",
    offlineUnavailableMessage:
      "We couldn't load this profile while offline. Reconnect to view it.",
    sessionsUnavailableTitle: "Couldn't load the sessions",
    // Under the last of somebody else's sessions on their profile. It doesn't
    // say "every session": the ones they keep private aren't here.
    sessionsEnd: 'No older sessions.',
    privateTitle: 'Private profile',
    privateMessage: 'This person keeps their drinking sessions private.',
  },
  statistics: {
    title: 'Statistics',
    period: {
      weekOf: ({date}: WeekOfParams) => `Week of ${date}`,
    },
    tabs: {
      overview: {
        label: 'Overview',
        hero: {
          label: 'Units this period',
          unit: 'units',
        },
        delta: {
          vsPrevious: 'vs previous',
        },
        sections: {
          highlights: 'Highlights',
          consumption: 'Consumption',
          heavyDays: 'Heavy days',
        },
        kpi: {
          afDays: {label: 'Alcohol-free days'},
          dryStreak: {label: 'Longest dry streak', unit: 'days'},
          sessions: {label: 'Sessions'},
          heaviestDay: {label: 'Heaviest day', unit: 'units'},
          avgPerDrinkingDay: {label: 'Avg / drinking day', unit: 'units'},
          monthlyAvg: {label: 'Avg / month', unit: 'units'},
          daysOverYellow: {
            label: ({threshold}: StatsThresholdParams) =>
              `Days over ${threshold}`,
          },
          daysOverOrange: {
            label: ({threshold}: StatsThresholdParams) =>
              `Days over ${threshold}`,
          },
          pctOver: {
            label: ({threshold}: StatsThresholdParams) =>
              `% days over ${threshold}`,
          },
        },
        texture: {
          series: {
            title: 'Units by period',
            a11y: 'Units per sub-period',
          },
          distribution: {
            title: 'Days by intensity',
            a11y: 'Distribution of days by drinking intensity',
            af: 'AF',
            light: 'Light',
            moderate: 'Moderate',
            heavy: 'Heavy',
          },
        },
        empty: {
          neverLogged: {
            title: 'Nothing to log yet',
            body: 'When you log a session, your period scorecard will show up here.',
          },
          noDataInRange:
            'No sessions in this period. Every elapsed day was alcohol-free.',
        },
        sparseFooter:
          'Only a little history so far. These numbers will sharpen as you log more.',
      },
      trends: {
        label: 'Trends',
        weeklyTrend: {
          title: 'Weekly units',
          emptyLabel: 'Your trend will show as data builds.',
          legend: {
            perWeek: 'Per week',
            trend: 'Trend',
          },
          captions: {
            trendingDown: 'Your weekly units are trending down.',
            trendingUp: 'Your weekly units are trending up.',
            neutral: 'Your weeks vary as usual.',
            notEnoughData:
              'Keep logging. Your trend will surface as data builds.',
          },
        },
        afRate: {
          title: 'Alcohol-free rate',
          emptyLabel: 'Your alcohol-free rate will show as data builds.',
        },
        drinkTypeStack: {
          title: 'Drink mix over time',
          emptyLabel: 'Your drink mix will appear as you log more.',
        },
        comparison: {
          legend: 'Previous period',
        },
      },
      patterns: {
        label: 'Patterns',
      },
      breakdown: {
        label: 'Breakdown',
        donut: {
          title: 'Units by drink type',
          subtitle: 'Composition over the current range.',
          centerUnits: ({count}: BreakdownCenterUnitsParams) => `${count}`,
          centerCaption: 'units',
          empty: 'Nothing to break down yet.',
          sliceCaption: ({label, units, share}: BreakdownSliceCaptionParams) =>
            `${label}: ${units} units (${share}%)`,
          a11y: 'Drink-type composition donut',
          current: 'Current',
          previous: 'Previous',
        },
        multiples: {
          title: 'Weekly trend by type',
          subtitle: 'One mini chart per drink type with data in this range.',
          empty: 'No per-type trends yet. Try a wider range.',
          tileSubtitle: ({units}: BreakdownTileSubtitleParams) =>
            `${units} units this range`,
          a11yTile: ({label}: BreakdownDrinkLabelParams) =>
            `Weekly trend for ${label}`,
        },
        concentration: {
          moreVaried: ({period}: BreakdownPeriodParams) =>
            `You've been more varied this ${period} than last.`,
          moreFocused: ({period}: BreakdownPeriodParams) =>
            `You've been more focused this ${period} than last.`,
          aboutTheSame: ({period}: BreakdownPeriodParams) =>
            `Your mix of drinks is about the same as last ${period}.`,
          period: {
            week: 'week',
            month: 'month',
            sixMonths: '6 months',
            year: 'year',
            window: 'window',
          },
        },
      },
    },
    legend: {
      drinkTypeA11y: 'Drink type legend',
    },
    charts: {
      hourOfDay: {
        title: 'Hour of day',
        empty: 'Nothing to plot here.',
      },
      dowHour: {
        title: 'Day of week × hour',
        empty: 'Nothing to plot here.',
      },
      drinksPerSession: {
        title: 'Drinks per session',
        empty: 'No sessions to count.',
        p75Copy: ({value}: {value: number}) =>
          `75% of your sessions are ${value} drinks or fewer.`,
      },
      sessionDuration: {
        title: 'Session length',
        empty: 'No sessions to measure.',
        p75Copy: ({value}: {value: string}) =>
          `75% of your sessions are ${value} or shorter.`,
      },
    },
    drilldown: {
      empty: 'No sessions match this view.',
      close: 'Close',
      title: {
        day: ({label}: StatsDrillDownTitleParams) => `Sessions on ${label}`,
        isoWeek: ({label}: StatsDrillDownTitleParams) => `Week ${label}`,
        month: ({label}: StatsDrillDownTitleParams) => `Sessions in ${label}`,
        hour: ({label}: StatsDrillDownTitleParams) =>
          `Sessions around ${label}`,
        dow: ({label}: StatsDrillDownTitleParams) => `${label} sessions`,
        dowHour: ({label}: StatsDrillDownTitleParams) => label,
        drinkType: ({label}: StatsDrillDownTitleParams) => `${label} sessions`,
        isoWeekDrinkType: ({label}: StatsDrillDownTitleParams) => label,
        sessionDrinkCountBin: ({label}: StatsDrillDownTitleParams) =>
          `Sessions with ${label}`,
        sessionDurationBin: ({label}: StatsDrillDownTitleParams) =>
          `Sessions lasting ${label}`,
      },
    },
    filters: {
      range: {
        W: 'W',
        M: 'M',
        sixM: '6M',
        Y: 'Y',
        all: 'All',
        custom: 'Custom',
      },
      drinkType: {
        all: 'All drinks',
      },
      sessionType: {
        liveOnly: 'Live only',
      },
      comparison: {
        none: 'Compare',
        previousPeriod: 'vs last period',
        previousYear: 'vs last year',
      },
      label: {
        thisWeek: 'This Week',
        thisMonth: 'This Month',
        thisYear: 'This Year',
        allTime: 'All time',
      },
      customRange: {
        title: 'Pick a date range',
        apply: 'Apply',
        cancel: 'Cancel',
      },
      a11y: {
        rangeSegmentedControl: 'Date range selector',
        drinkTypeChipRow: 'Drink type filter',
        sessionTypeToggle: 'Show live sessions only',
        comparisonToggle: 'Comparison mode',
        previousPeriod: 'Previous period',
        nextPeriod: 'Next period',
        rangeLabel: 'Selected date range, double-tap to change',
        jumpToLatest: 'Jump to the latest period',
        revertToPreset: 'Revert to the previous range',
      },
    },
  },
  dayOverviewScreen: {
    noDrinkingSessions: 'No drinking sessions',
    addSessionExplained: 'Add a session (Floating action)',
    selectSessionDate: 'Select a date for the new session',
    ongoing: 'Ongoing',
  },
  // All of your own sessions in one list. A day in your calendar opens it.
  ownSessions: {
    title: 'Your sessions',
    search: 'Search by name, drink or date',
    noMatches: ({query}: SearchQueryParams) => `No sessions match “${query}”.`,
    noMatchesDetail: 'Try a name, a drink or a month.',
    // Under the results, when the device doesn't have all sessions yet.
    incomplete:
      "Your older sessions didn't load, so they're missing here. Check your connection and try again.",
    end: "That's every session you've logged.",
  },
  // What stands beside a session's number on its feed card, its page and in the
  // photo viewer.
  periodStatistics: {
    kinds: {
      label: 'Time range',
      week: 'Week',
      month: 'Month',
      halfYear: '6 months',
      year: 'Year',
      all: 'All',
    },
    // Patterns for date-fns, in the order this language writes a date.
    dateFormats: {
      dayOfMonth: 'd',
      dayInRange: 'd MMM',
      lastDayInRange: 'd MMM',
      weekdayAndDay: 'EEE d MMM',
      dayAndMonth: 'd MMMM',
      monthInRange: 'MMM',
      weekdayInitial: 'EEEEE',
    },
    range: ({from, to}: StatsRangeParams) => `${from} to ${to}`,
    since: ({date}: StatsDateParams) => `Since ${date}`,
    // What a chart reads as while none of its bars is picked.
    nothingSelected: 'Nothing selected',
    comparison: {
      versus: ({name}: StatsNameParams) => `vs ${name}`,
      switchTo: ({name}: StatsNameParams) => `Compare with ${name}`,
    },
    showAllPeriods: ({name}: StatsNameParams) => `${name}, show all`,
    // When something was, as a part of a sentence.
    when: {
      inMonth: ({month, year}: StatsMonthParams) =>
        year ? `in ${month} ${year}` : `in ${month}`,
      inYear: ({year}: StatsYearParams) => `in ${year}`,
      thisWeek: 'this week',
      thatWeek: 'that week',
      theseSixMonths: 'in these 6 months',
      fromMonthToMonth: ({from, to}: StatsRangeParams) =>
        `from ${from} to ${to}`,
      since: ({date}: StatsDateParams) => `since ${date}`,
      weekBefore: 'the week before',
      weekYearBefore: 'in the same week a year earlier',
      sixMonthsBefore: 'in the 6 months before',
      sixMonthsYearBefore: 'in the same 6 months a year earlier',
      // The same, for as many days of it as have passed of the running period.
      atThisPoint: {
        inMonth: ({month, year}: StatsMonthParams) =>
          year
            ? `at this point in ${month} ${year}`
            : `at this point in ${month}`,
        inYear: ({year}: StatsYearParams) => `at this point in ${year}`,
        weekBefore: 'at this point the week before',
        sixMonthsBefore: 'at this point in the 6 months before',
        yearBefore: 'at this point a year earlier',
      },
    },
    units: ({count, text}: StatsCountParams) =>
      `${text} ${count === 1 ? 'unit' : 'units'}`,
    unitsLabel: ({count}: StatsPlainCountParams) =>
      count === 1 ? 'unit' : 'units',
    drinks: ({count, text}: StatsCountParams) =>
      `${text} ${count === 1 ? 'drink' : 'drinks'}`,
    days: ({count, text}: StatsCountParams) =>
      `${text} ${count === 1 ? 'day' : 'days'}`,
    sessions: ({count, text}: StatsCountParams) =>
      `${text} ${count === 1 ? 'session' : 'sessions'}`,
    daysWithDrinks: ({count, text}: StatsCountParams) =>
      `${text} ${count === 1 ? 'day' : 'days'} with drinks`,
    change: {
      more: ({amount}: StatsAmountParams) => `${amount} more`,
      fewer: ({amount}: StatsAmountParams) => `${amount} fewer`,
      same: 'about the same',
      none: 'the same',
    },
    unitsCard: {
      title: 'Total',
      more: ({amount, when, before}: StatsUnitsChangeParams) =>
        `${amount} more than ${when} (${before})`,
      fewer: ({amount, when, before}: StatsUnitsChangeParams) =>
        `${amount} fewer than ${when} (${before})`,
      same: ({when, before}: StatsUnitsSameParams) =>
        `About the same as ${when} (${before})`,
      sessionsOnDays: ({sessions, days}: StatsSessionsOnDaysParams) =>
        `${sessions} on ${days}`,
      startedLogging: ({date}: StatsDateParams) =>
        `You started logging on ${date}.`,
      average: {
        week: ({amount}: StatsAmountParams) => `Average ${amount} a week`,
        month: ({amount}: StatsAmountParams) => `Average ${amount} a month`,
        quarter: ({amount}: StatsAmountParams) => `Average ${amount} a quarter`,
        year: ({amount}: StatsAmountParams) => `Average ${amount} a year`,
      },
    },
    addsUp: {
      title: 'How it adds up',
      daysWithDrinks: ({count}: StatsPlainCountParams) =>
        count === 1 ? 'day with drinks' : 'days with drinks',
      unitsADay: ({count}: StatsPlainCountParams) =>
        count === 1 ? 'unit a day' : 'units a day',
      times: 'times',
      moreDays: ({when}: StatsWhenParams) =>
        `More units than ${when}, mostly because you drank on more days.`,
      fewerDays: ({when}: StatsWhenParams) =>
        `Fewer units than ${when}, mostly because you drank on fewer days.`,
      moreEachTime: ({when}: StatsWhenParams) =>
        `More units than ${when}, mostly because you drank more each time.`,
      fewerEachTime: ({when}: StatsWhenParams) =>
        `Fewer units than ${when}, mostly because you drank less each time.`,
      moreOfBoth: ({when}: StatsWhenParams) =>
        `More units than ${when}: you drank on more days, and more each time.`,
      fewerOfBoth: ({when}: StatsWhenParams) =>
        `Fewer units than ${when}: you drank on fewer days, and less each time.`,
      moreDaysLessEachTime: 'You drank on more days, but less each time.',
      fewerDaysMoreEachTime: 'You drank on fewer days, but more each time.',
      same: ({when}: StatsWhenParams) => `About as many units as ${when}.`,
    },
    running: {
      title: 'Running total',
      until: ({date}: StatsDateParams) => `By ${date}`,
      wholePeriod: 'In the whole period',
    },
    daysCard: {
      title: 'Your days',
      alcoholFree: ({count, text, total, totalText}: StatsAlcoholFreeParams) =>
        `${text} of ${totalText} ${total === 1 ? 'day' : 'days'} ${count === 1 || total === 1 ? 'was' : 'were'} alcohol-free`,
      biggest: 'Biggest day',
      longestRun: 'Longest alcohol-free run',
      footnote: 'Days with nothing logged count as alcohol-free.',
    },
    // What a colour stands for. The limits are the person's own.
    steps: {
      alcoholFree: 'Alcohol-free',
      upTo: ({text, count}: StatsCountParams) =>
        `Up to ${text} ${count === 1 ? 'unit' : 'units'}`,
      between: ({from, to}: StatsLimitRangeParams) => `${from} to ${to} units`,
      over: ({text, count}: StatsCountParams) =>
        `Over ${text} ${count === 1 ? 'unit' : 'units'}`,
    },
    // Units by what kind of day they're from, in columns under one caption that
    // each name finishes: "Units from days with", "up to 5", "a blackout".
    split: {
      caption: 'Units from days with',
      upTo: ({text}: StatsTextParams) => `up to ${text}`,
      between: ({from, to}: StatsRangeParams) => `${from} to ${to}`,
      over: ({text}: StatsTextParams) => `over ${text}`,
      blackout: 'a blackout',
    },
    weekdays: {
      title: 'Days of the week',
      one: ({names, share}: StatsWeekdayShareParams) =>
        `${names.join(' and ')} makes up ${share} of your units.`,
      two: ({names, share}: StatsWeekdayShareParams) =>
        `${names.join(' and ')} make up ${share} of your units.`,
      even: 'No day of the week stands out.',
      footnote: 'Average units a day, alcohol-free days included.',
      onAverage: 'on average',
    },
    drinksCard: {
      title: 'What you drink',
      share: ({name, share}: StatsDrinkShareParams) =>
        `${name} makes up ${share} of your units.`,
      open: ({name, drinks, units}: StatsDrinkRowParams) =>
        `${name}, ${drinks}, ${units}`,
    },
    hours: {
      title: 'Time of day',
      busiest: ({from, to, share}: StatsBusiestHoursParams) =>
        `${share} of the units you logged live fall between ${from} and ${to}.`,
      footnote: ({sessions}: StatsLiveSessionsParams) =>
        `From ${sessions}, the first twelve hours of each.`,
      // Over a list of whole sessions, which hold more than the hour does.
      inThisHour: ({units, sessions}: StatsHourParams) =>
        `${units} in this hour, from ${sessions}`,
    },
    toCome: {
      weekdays:
        'Days of the week show up after two weeks with at least three days with drinks.',
      hours: 'Time of day shows up after five live sessions.',
    },
    nothingLogged: ({when}: StatsWhenParams) => `Nothing logged ${when}.`,
    neverLogged: {
      message:
        'Once you log a session, this is where you see how much you drank, when, and how it compares with before.',
      button: 'Start a session',
    },
    history: {
      offline: {
        since: ({date}: StatsDateParams) =>
          `Showing sessions since ${date}. Connect to load older ones.`,
        missing:
          "Sessions from this time aren't on this device yet. Connect to load them.",
        unavailable:
          "Your sessions aren't on this device yet. Connect to load them.",
      },
      // Online, but the read failed. It's made again when the screen opens.
      failed: {
        since: ({date}: StatsDateParams) =>
          `Showing sessions since ${date}. Older ones couldn't be loaded. Reopen Statistics to try again.`,
        missing:
          "Couldn't load your sessions from this time. Reopen Statistics to try again.",
        unavailable:
          "Couldn't load your sessions. Reopen Statistics to try again.",
      },
      loading: 'Loading older sessions',
    },
    // On the web, when the download of the screen itself fails.
    notLoaded: {
      offline: "This screen isn't on this device yet. Connect to load it.",
      failed: "Couldn't load this screen.",
      tryAgain: 'Try again',
    },
    periodList: {
      week: 'All weeks',
      month: 'All months',
      halfYear: 'All 6-month periods',
      year: 'All years',
    },
  },
  sessionNumbers: {
    // Units can be fractional ("0.5 units"), so only exactly 1 is singular.
    units: ({unitCount}: UnitCountParams) =>
      unitCount === 1 ? 'unit' : 'units',
    soFar: ({duration}: SessionDurationParams) => `${duration} so far`,
  },
  // The line of a timed night on its session page: whole hours, the drinks
  // between them, never a time for a single drink (docs/session-replay.md, 8).
  sessionNight: {
    title: 'The night',
    // A screen reader hears the line as these, one after another.
    span: ({from, to}: SessionNightSpanParams) => `From ${from} to ${to}`,
    hour: ({from, to, drinkCount}: SessionNightHourParams) =>
      `${from} to ${to}: ${drinkCount} ${drinkCount === 1 ? 'drink' : 'drinks'}`,
    photos: ({photoCount}: SessionNightPhotosParams) =>
      `${photoCount} ${photoCount === 1 ? 'photo' : 'photos'}`,
  },
  // What can be done to one of your own sessions, wherever it's listed.
  sessionMenu: {
    open: 'Session options',
    // One button among many in a list, so it says whose it is.
    openFor: ({sessionName}: SessionNameParams) => `Options for ${sessionName}`,
    edit: 'Edit session',
    addPhotos: 'Add photos',
    makePrivate: 'Make private',
    makePrivateDescription: 'Only you will see this session',
    showToFriends: 'Show to friends',
    delete: 'Delete session',
    // The day in "Friday · Dec 11, 6 units", as date-fns patterns. The second
    // one is for a session from another year.
    dayFormat: 'MMM d',
    dayWithYearFormat: 'MMM d, yyyy',
    // Stands beside "Undo" for a few seconds.
    deleted: ({sessionName}: SessionNameParams) => `${sessionName} deleted`,
  },
  // Sessions people had together, each with their own (docs/joined-sessions.md).
  joinedSessionPage: {
    title: 'Joined sessions',
    // Over the people who were there and whose session isn't shown.
    alsoThere: 'Also there',
    alone: "Nobody else's session is joined with yours.",
    gone: "These sessions aren't shown together any more.",
    offline: "You're offline. The sessions show up here once you're back.",
    couldNotLoad: "Couldn't load the sessions.",
    tryAgain: 'Try again',
    leave: 'Leave',
    leaveDescription: 'You keep your session and its drinks',
    leaveTitle: 'Leave the others?',
    leavePrompt:
      "You keep your session and its drinks. It won't be shown together with theirs any more.",
    stay: 'Stay',
  },
  // Joined sessions: everybody keeps their own, and friends see them together
  // (docs/joined-sessions.md).
  joinedSession: {
    rounds: {
      // On the user's own drink of a round: who else got one.
      roundFor: (people: GroupPeopleParams) =>
        `Round for ${listPeople(people)}`,
      // On a drink somebody else logged for the user.
      from: ({displayName}: InviteDisplayNameParams) => `from ${displayName}`,
      fromSomeone: 'from someone',
      removeForAll: 'Take it back for everybody',
      // Said for a few seconds, next to "Undo".
      removedForAll: 'Round taken back for everybody',
      // Said as drinks from others arrive. "drink" is lowercase.
      someone: 'Someone',
      loggedDrink: ({displayName, drink}: PouredDrinkParams) =>
        `${displayName} logged a ${drink} for you`,
      loggedDrinks: ({displayName, count}: PouredDrinkCountParams) =>
        `${displayName} logged ${count === 1 ? 'a drink' : `${count} drinks`} for you`,
      othersLoggedDrinks: ({count}: EntryCountParams) =>
        `Others logged ${count} drinks for you`,
      show: 'Show',
    },
    // The code, the link and the friends to invite.
    invite: {
      explain: 'Everyone keeps their own session. Friends see them together.',
      qrCodeLabel: 'QR code with the link to join you',
      shareMessage: ({link}: InviteLinkParams) => `Join me on Kiroku: ${link}`,
      resetPrompt:
        'The current code, link and QR code stop working. Everyone who has joined already stays.',
      ended:
        "Your session has ended, so there's no code any more. You can still invite friends.",
      // Picking friends, during the evening or after it.
      afterwardsTitle: 'Who were you with?',
      afterwardsExplain:
        'They add their own session from that evening, and friends see you together.',
      withYou: 'With you',
      roomLeft: ({count}: EntryCountParams) =>
        `There's room for ${count} more.`,
    },
    // Joining by a code, a link or an invite.
    join: {
      keepsYours: ({displayName}: SeenTogetherParams) =>
        `You keep your own session. Friends see yours and ${displayName ? `${displayName}'s` : 'theirs'} together.`,
      startsYours: "You don't have a session running, so joining starts one.",
      leaveCurrent: (people: GroupPeopleParams) =>
        `You'll leave ${listPeople(people)}. Your session keeps every drink in it.`,
      leaveCurrentUnknown:
        "You'll leave the people you're with now. Your session keeps every drink in it.",
      leaveAndJoin: 'Leave and join',
      // An invite to an evening that is over.
      which: 'Which of these was it?',
      running: 'Running now',
      addEvening: 'Add this evening',
      addEveningDescription:
        'A new session with the same times. You add the drinks.',
      noSession:
        "You don't have a session from around then. Add one with the same times and put your drinks in it.",
      inviteGone: 'It may have run out, or you already answered it.',
    },
    // Who is there.
    people: {
      invite: 'Invite people',
      count: ({count}: EntryCountParams) =>
        `People with joined sessions: ${count}`,
      endedAt: ({time}: SessionStartedAtParams) => `Ended at ${time}`,
      // In place of "Live" while the device can't get newer numbers.
      asOf: ({time}: SessionStartedAtParams) => `as of ${time}`,
      showEverybody: "See everybody's entries",
      // Opens the same page from the tab that has everybody's numbers already.
      seePhotosAndCaptions: 'See photos and captions',
      takeBack: 'Take back',
      takeBackLabel: ({displayName}: InviteDisplayNameParams) =>
        `Take back the invite to ${displayName}`,
      takeBackFailed: "Couldn't take back the invite. Try again.",
      // On the user's own session, once the evening is over.
      add: 'Add people you were with',
      with: (people: GroupPeopleParams) => `With ${listPeople(people)}`,
    },
    // Why something didn't work, one line per reason.
    error: {
      leaveToShare:
        "This session is joined with other people's. Leave them first, then share it.",
      leaveJoined:
        'Your session is joined with others. Leave them first, then try again.',
      leaveShared:
        "You're in a shared session. Leave it first, then try again.",
      tooFarApart:
        "These sessions are more than a day apart, so they can't be joined.",
      sessionEnded: 'Your session ended in the meantime. Try again.',
      stillLive:
        "Someone is still out, so the evening can't be added yet. Join them now instead.",
      full: "There's no room for one more.",
      gone: "That isn't available any more.",
      unable: "You can't join them.",
      unableToInvite: "You can't invite people right now.",
      stillSaving: 'Your drinks are still saving. Try again in a moment.',
      rateLimited: 'Too many tries. Wait a minute and try again.',
      offline: "You're offline. Connect and try again.",
      generic: 'Something went wrong. Try again.',
    },
  },
  // The morning recap (docs/morning-recap.md): the day after a night whose
  // session was left running, the user goes through it once more, adds what
  // they forgot and ends it. Times are "HH:mm" in the session's timezone. The
  // added drinks have rough ones, always said as "about".
  morningRecap: {
    // Above the session's name. The second one is for a session that started in
    // the daytime.
    lastNight: 'Last night',
    yesterday: 'Yesterday',
    lastNightTest: 'Last night (test, saves nothing)',
    close: 'Close the recap',
    // "Fri 25 Dec", as a date-fns pattern.
    dayFormat: 'EEE d MMM',
    stillRunning: ({day, time}: RecapStartParams) =>
      `${day} · from ${time} · still running`,
    // "Fri 25 Dec · 19:35 to about 00:35". The end is set in bold, so it's a
    // text of its own.
    startedAt: ({day, time}: RecapStartParams) => `${day} · ${time} to`,
    endedAt: ({time, isAbout}: RecapEndParams) => sayRecapEnd({time, isAbout}),
    startsAndEnds: ({time}: RecapTimeParams) => `starts and ends ${time}`,
    // What the opening says over the morning sky, by the time of day.
    opening: {
      morning: 'This morning',
      afternoon: 'This afternoon',
      evening: 'This evening',
    },
    // Under the clock: the drinks logged at that time, and where in the night
    // they are.
    cue: {
      single: ({drinkKey}: RecapDrinkParams) =>
        `One ${RECAP_DRINKS[drinkKey].one}`,
      onlyDrink: 'The only drink you logged.',
      drinks: ({drinks}: RecapDrinksParams) =>
        startSentence(listRecapDrinks(drinks)),
      allLogged: 'All you logged.',
      first: ({drinkKey}: RecapDrinkParams) =>
        `Your first ${RECAP_DRINKS[drinkKey].one}`,
      logged: ({drinkCount, addedCount}: RecapLoggedParams) =>
        `${drinkCount} ${Str.pluralize('drink', 'drinks', drinkCount)} logged${addedCount > 0 ? `, ${addedCount} added` : ''}`,
      position: ({from, to, drinkCount}: RecapPositionParams) =>
        from === to
          ? `Drink ${from} of ${drinkCount} you logged.`
          : `Drinks ${from} to ${to} of ${drinkCount} you logged.`,
    },
    goThrough: 'Go through the night',
    // The same button when there is only one moment to go through.
    goOn: 'Go on',
    nothingMissing: "Nothing's missing",
    // The same button once something was added.
    nothingMore: 'Nothing more',
    question: {
      // The two times stay on one line.
      gap: ({from, to}: RecapGapParams) =>
        `Anything between ${from}\u00A0and\u00A0${to}?`,
      after: ({time}: RecapTimeParams) => `And after ${time}?`,
      // When everything was logged at one moment.
      afterOnly: ({time}: RecapTimeParams) => `What came after ${time}?`,
      hint: 'Tap what you had. Each tap adds one.',
      // Takes the hint's place when a tapped drink doesn't fit.
      full: ({maxUnits}: MaxUnitsParams) =>
        `A session can hold up to ${maxUnits} units.`,
      // The same, when the drink can't be added at all right now.
      unavailable: "Couldn't add it. Try again in a moment.",
      somethingElse: 'Something else',
      add: ({drinkKey, count}: RecapDrinkWithCountParams) =>
        `Add one ${drinkKey === 'other' ? 'other ' : ''}${RECAP_DRINKS[drinkKey].one}${count > 0 ? `, ${count} added` : ''}`,
      takeBack: ({drinkKey, count}: RecapDrinkWithCountParams) =>
        `Take back one ${drinkKey === 'other' ? 'other ' : ''}${RECAP_DRINKS[drinkKey].one}, ${count} added`,
      nothingAdded: 'Nothing added here.',
      nothingRemembered: 'Nothing I remember',
      // Read out after every tap.
      added: ({drinkKey, time = '', count, end}: RecapAnnouncementParams) =>
        `${startSentence(RECAP_DRINKS[drinkKey].one)} added, about ${time}. ${count} ${Str.pluralize('drink', 'drinks', count)} added here.${end ? ` The night now ends ${sayRecapEnd(end)}.` : ''}`,
      takenBack: ({drinkKey, count, end}: RecapAnnouncementParams) =>
        `${startSentence(RECAP_DRINKS[drinkKey].one)} taken back. ${count} ${Str.pluralize('drink', 'drinks', count)} added here.${end ? ` The night now ends ${sayRecapEnd(end)}.` : ''}`,
    },
    summary: {
      title: 'The night as it stands',
      total: ({drinkCount, unitCount}: RecapNightTotalParams) =>
        `${drinkCount} ${Str.pluralize('drink', 'drinks', drinkCount)} · ${unitCount} ${Str.pluralize('unit', 'units', unitCount)}`,
      loggedLastNight: 'Logged last night',
      loggedYesterday: 'Logged yesterday',
      logged: ({drinks}: RecapDrinksParams) => tallyRecapDrinks(drinks),
      addedToday: 'Added today',
      // "1 beer, 1 wine about 00:35 and 01:20"
      added: ({drinks, times}: RecapAddedParams) =>
        `${tallyRecapDrinks(drinks)} about ${times.length > 3 ? `${times[0]} to ${times[times.length - 1]}` : joinWithAnd(times)}`,
      nothing: 'Nothing',
      ends: 'Ends',
      endsAt: ({time, isAbout}: RecapEndParams) =>
        `${sayRecapEnd({time, isAbout})}, with your last drink`,
      saving: ({time, isAbout}: RecapEndParams) =>
        `Saving ends the session ${isAbout ? 'about' : 'at'} ${time}, not now.`,
      save: 'Save and end the session',
    },
    // In place of the night, when it couldn't be saved, or kept with the cross.
    // The session is still running and nothing the user added is lost.
    refused: {
      // Which added drinks don't fit. Under it, why.
      misfits: ({drinks}: RecapDrinksParams) =>
        `Can't add ${listRecapDrinks(drinks)}`,
      noUnits:
        "A drink that counts as 0 units in your settings can't be added.",
      takeBack: ({count}: RecapCountParams) =>
        count === 1 ? 'Take it back' : 'Take them back',
      unavailable: "Couldn't save it right now",
      tryLater: 'The session is still running. Try again in a moment.',
      tryAgain: 'Try again',
      leave: 'Leave without adding anything',
      // The server didn't answer, so nothing was ended.
      unconfirmed: "Couldn't check the session",
      mayHaveEnded: 'It may have ended on another device.',
      isKept: 'What you added is kept.',
      // Leaves the recap, which comes back another time.
      finishLater: 'Finish later',
    },
    // The session stopped running while the recap was open.
    ended: {
      title: 'This session has already ended',
      // It was shared meanwhile, and a shared one isn't ended from here.
      shared: 'This session is shared now',
      // It was joined with others' meanwhile. It still runs, and a round can put
      // drinks in it that the user never had, so the recap leaves it alone.
      joined: 'Others can add drinks to this session now',
      stillRunning:
        'The session is still running. You can add drinks and end it there.',
      notSaved: 'Nothing you added here was saved.',
      // Another tab saved the rest.
      someNotSaved: "Some drinks you added here weren't saved.",
      canEdit: 'You can still change the drinks and times in the session.',
      open: 'Open the session',
      deleted: 'This session was deleted',
      // Every logged drink was removed on another device. It still runs.
      emptied: 'This session has no drinks now',
    },
    // The bar on Home after a save: "Friday evening ended about 00:35". The
    // name in front of this is cut when it's long, so the time is on its own.
    justEnded: ({time, isAbout}: RecapEndParams) =>
      `ended ${isAbout ? 'about' : 'at'} ${time}`,
    // The line of the evening, as a screen reader hears it.
    line: {
      label: ({marks, end}: RecapLineLabelParams) =>
        `The evening: ${marks.join(', ')}${end ? `. Ends ${sayRecapEnd(end)}` : ''}`,
      logged: ({time, drinks}: RecapLineMarkParams) =>
        `${time} ${drinks.length === 1 && drinks[0].count === 1 ? RECAP_DRINKS[drinks[0].key].one : listRecapDrinks(drinks)}`,
      later: ({time, drinkCount}: RecapLineLaterParams) =>
        `${time} ${drinkCount === 1 ? 'a logged drink' : `${drinkCount} logged drinks`}`,
      added: ({time, drinkKey}: RecapTimeParams & RecapDrinkParams) =>
        `about ${time} ${RECAP_DRINKS[drinkKey].one}, added today`,
    },
    // In a session's menu, on test builds only: the recap of any session.
    test: 'Recap (test)',
  },
  // Shared sessions (Sessions v2 W6a). Filled by the friend invites piece (P3).
  sharedSessionInvites: {
    // Picking friends to invite into the session you're in.
    picker: {
      title: 'Invite friends',
      search: 'Search your friends',
      friendList: 'Your friends',
      select: ({displayName}: InviteDisplayNameParams) =>
        `Invite ${displayName}`,
      // Where a friend stands, beside their name.
      inSession: 'In the session',
      invited: 'Invited',
      alreadyInvited: 'Already invited',
      // One answer for every refusal, so it never says why.
      unable: "Can't be invited",
      send: ({friendCount}: FriendCountParams) =>
        friendCount > 0
          ? `Invite ${friendCount} ${Str.pluralize('friend', 'friends', friendCount)}`
          : 'Invite friends',
      sent: ({count}: EntryCountParams) =>
        `${count} ${Str.pluralize('invite', 'invites', count)} sent`,
      done: 'Done',
      roomLeft: ({count}: EntryCountParams) =>
        `The session has room for ${count} more.`,
      full: 'The session is full.',
      onlyHost: 'Only the host can invite people to this session.',
      error: {
        conflict: 'The session is full or has ended.',
        unable: "You can't invite people to this session.",
        rateLimited: 'Too many invites at once. Wait a minute and try again.',
        offline: "You're offline. Connect and try again.",
        generic: "Couldn't send the invites. Try again.",
      },
    },
    // Invites waiting for an answer, on Home.
    homeCard: {
      invitedYou: ({displayName}: InviteDisplayNameParams) =>
        `${displayName} invited you`,
      someoneInvitedYou: 'Someone invited you',
      someone: 'Someone',
      count: ({count}: EntryCountParams) =>
        `${count} ${Str.pluralize('session invite', 'session invites', count)}`,
      join: 'Join',
      inviteA11y: ({displayName, sessionName}: SessionInviteFromParams) =>
        `${displayName} invited you to ${sessionName}`,
      joinA11y: ({sessionName}: SessionNameParams) => `Join ${sessionName}`,
      declineA11y: ({sessionName}: SessionNameParams) =>
        `Decline the invite to ${sessionName}`,
      showInvites: 'Show invites',
      hideInvites: 'Hide invites',
      declineFailed: "Couldn't decline the invite. Try again.",
    },
  },
  // Nearby friends (docs/nearby-join.md). Never says that anybody is drinking,
  // and never where anybody is.
  nearbyFriends: {
    title: 'Nearby friends',
    settings: {
      intro:
        'When you and a friend both have a session running in the same part of town, Kiroku tells you both. Then either of you can start a shared session.',
      // Read before the switch is flipped, so it says what is sent, to whom and
      // for how long.
      switchDescription:
        "Your phone sends Kiroku a square of the map about 800\u00A0m wide, never your exact spot. It's deleted when your session ends. Works on one device at a time.",
      onOtherDevice:
        'Another device has it on. Turning it on here moves it to this one.',
      permissionOff:
        "Kiroku can't use your location, so nobody can match with you.",
      preciseOff:
        'Kiroku only gets your approximate location, so nobody can match with you. Turn on precise location in the settings.',
      noPosition:
        "Kiroku can't find your location right now, so nobody can match with you. It keeps trying while your session runs.",
      openSettings: 'Open settings',
      allowInBrowser:
        "Kiroku can't use your location. Allow it for this site in your browser, then try again.",
      // Some browsers forget to say after a reload that it was allowed.
      allowAgain:
        'Your browser needs you to allow location again. Until then, nobody can match with you.',
      allowLocation: 'Allow location',
      friends: 'Friends',
      friendsDescription:
        "Pick who you want to match with. They have to pick you too. We won't tell them.",
      friendsOff: 'Turn on nearby friends to pick who you want to match with.',
      noFriends: 'Your friends will show up here once you add some.',
      turnOnForAll: 'Turn on for all',
      friendSwitchA11y: ({displayName}: InviteDisplayNameParams) =>
        `Match with ${displayName}`,
      howItWorks: 'How it works',
      howItWorksRunning:
        'It works only while your session is running and Kiroku is open.',
      howItWorksBoth: 'You and your friend both have to pick each other.',
      howItWorksSquare:
        "The square goes to Kiroku's server. It can match with your friends' squares for 30 minutes.",
      howItWorksDeleted:
        "It's deleted when your session ends, or after 3 hours without a new one.",
      howItWorksSilent:
        "Friends never see where you are, and they aren't told when you turn this off.",
      saveFailed: "Couldn't save the change. Try again.",
    },
    // Under the live session on Home, while squares are being sent.
    homeLine: {
      status: ({count}: EntryCountParams) =>
        `Nearby friends is on · ${count} ${Str.pluralize('friend', 'friends', count)}`,
      turnOff: 'Turn off',
      turnOffA11y: 'Turn off nearby friends',
    },
    // A match, on Home, in the banner and in the list behind the bell.
    match: {
      title: ({displayName}: InviteDisplayNameParams) =>
        `${displayName} might be nearby`,
      titleGeneric: 'A friend might be nearby',
      askedTitle: ({displayName}: InviteDisplayNameParams) =>
        `${displayName} would like to join`,
      askedTitleGeneric: 'A friend would like to join',
      count: ({count}: EntryCountParams) =>
        `${count} ${Str.pluralize('friend', 'friends', count)} might be nearby`,
      startShared: 'Start a shared session?',
      inviteToShared: 'Send them an invite?',
      askToJoin: 'Join their session?',
      // The name is the line above.
      wantsToJoin: 'Would like to join',
      ended: 'Their session is over',
      someone: 'A friend',
      join: 'Join',
      // In place of Join where there's nothing for the user to join.
      open: 'Open',
      notNow: 'Not now',
      // In place of Not now once their session is over.
      dismiss: 'Dismiss',
      showAll: 'Show friends',
      hideAll: 'Hide friends',
      dismissFailed: "Couldn't put this away. Try again.",
      listText: 'Might be nearby',
      listTextAsked: 'Would like to join your session',
    },
    screen: {
      invite: ({displayName}: InviteDisplayNameParams) =>
        `Invite ${displayName}`,
      inviteGeneric: 'Invite',
      ask: 'Ask to join',
      letIn: ({displayName}: InviteDisplayNameParams) =>
        `Let ${displayName} in`,
      letInGeneric: 'Let them in',
      stopMatching: ({displayName}: InviteDisplayNameParams) =>
        `Stop matching with ${displayName}`,
      stopMatchingGeneric: 'Stop matching with this friend',
      done: 'Done',
      inviteBody:
        "You both have a session running. If your friend accepts the invite, you'll be in one session and see each other's drinks.",
      askBody:
        "Your friend is in a shared session. If they let you in, you'll get an invite. Everyone in a shared session sees each other's drinks.",
      letInBody:
        "Your friend gets an invite to your session. Once they join, you'll see each other's drinks.",
      endedBody: "Their session is over, so there's nothing to join.",
      sent: "Invite sent. You'll be in one session once your friend accepts.",
      asked: "You asked to join. If they let you in, you'll get an invite.",
      goneTitle: 'This notice is gone',
      gone: 'These notices go away after an hour, or when your session ends.',
      cannotInvite: "You can't invite this friend to your session.",
      failed: "That didn't work. Try again.",
    },
    menu: {
      turnOn: 'Turn on nearby matching',
      turnOff: 'Turn off nearby matching',
      failed: "Couldn't turn on matching with this friend. Try again.",
    },
  },
  // The bell on Home and the list behind it (docs/notifications.md).
  notificationCenter: {
    title: 'Notifications',
    // The bell, for screen readers.
    bellA11y: ({count}: EntryCountParams) =>
      count > 0 ? `Notifications, ${count} new` : 'Notifications',
    waiting: ({count}: EntryCountParams) => `Waiting for you · ${count}`,
    new: ({count}: EntryCountParams) => `New · ${count}`,
    earlier: 'Earlier',
    accept: 'Accept',
    acceptFriendRequestA11y: 'Accept the friend request',
    declineFriendRequestA11y: 'Decline the friend request',
    // The second line of a row. The first is who it's from.
    text: {
      friendRequestReceived: 'Wants to be friends',
      friendRequestAccepted: 'Accepted your friend request',
      friendViaInviteLink: 'Became your friend through your invite link',
      sessionInvite: ({sessionName}: SessionNameParams) =>
        `Invited you to ${sessionName}`,
      sessionAutoClosed: ({sessionName}: SessionNameParams) =>
        `Your session ${sessionName} was still open, so we closed it.`,
      groupInvite: ({groupName}: GroupNameParams) =>
        `Invited you to ${groupName}`,
      groupMemberJoined: ({groupName}: GroupNameParams) =>
        `Joined ${groupName}`,
      groupAdmin: ({groupName}: GroupNameParams) =>
        `You're an admin of ${groupName} now.`,
      groupOwner: ({groupName}: GroupNameParams) =>
        `You're the owner of ${groupName} now.`,
    },
    empty: {
      title: 'Nothing here yet',
      message:
        'Friend requests, session invites and news from Kiroku will show up here.',
    },
  },
  // Groups, shown to people as crews (docs/groups.md). The word itself comes
  // from GROUP_NOUN, never spelled out here.
  groups: {
    // Shared by the screens.
    screenTitle: GROUP_NOUN.One,
    peopleCount: ({count}: EntryCountParams) =>
      `${count} ${Str.pluralize('person', 'people', count)}`,
    you: 'You',
    someone: 'Someone',
    tryAgain: 'Try again',
    loading: 'Loading…',
    goneTitle: `This ${GROUP_NOUN.one} isn't here any more`,
    gone: "It may have been deleted, or you're no longer in it.",
    couldNotLoadTitle: `Couldn't load this ${GROUP_NOUN.one}`,
    offlineNoData: "You're offline. It shows up here once you're back.",
    unavailableTitle: 'Not available yet',
    unavailable: `${GROUP_NOUN.Many} aren't in Kiroku yet.`,
    roles: {
      owner: 'Owner',
      admin: 'Admin',
    },
    // What went wrong, one line per kind of refusal.
    error: {
      notFound: "That isn't available any more.",
      notAllowed: `Your role in the ${GROUP_NOUN.one} doesn't allow that.`,
      full: `The ${GROUP_NOUN.one} is full.`,
      tooManyGroups: `You can't be in any more ${GROUP_NOUN.many}. Leave one first.`,
      notSharing: 'Compare your month to see everyone else.',
      sessionNotLive: 'This session has ended.',
      conflict: 'Something changed in the meantime. Try again.',
      profanity: 'This name contains inappropriate language. Choose another.',
      invalid: "That didn't work. Check it and try again.",
      rateLimited: 'Too many tries. Wait a minute and try again.',
      offline: "You're offline. Connect and try again.",
      stillSaving: 'Your drinks are still saving. Try again in a moment.',
      generic: 'Something went wrong. Try again.',
    },
    // The pictures to pick from, for screen readers.
    icons: {
      fox: 'Fox',
      bear: 'Bear',
      owl: 'Owl',
      cat: 'Cat',
      dog: 'Dog',
      octopus: 'Octopus',
      pizza: 'Pizza',
      burger: 'Burger',
      taco: 'Taco',
      avocado: 'Avocado',
      football: 'Football',
      basketball: 'Basketball',
      bike: 'Bike',
      ski: 'Skis',
      guitar: 'Guitar',
      headphones: 'Headphones',
      microphone: 'Microphone',
      sun: 'Sun',
      moon: 'Moon',
      lightning: 'Lightning',
      snowflake: 'Snowflake',
      beer: 'Beer',
      wine: 'Wine',
      coffee: 'Coffee',
    },
    // On the Friends tab: the strip, or the line that offers to start one.
    strip: {
      heading: ({count}: EntryCountParams) => `${GROUP_NOUN.Many} · ${count}`,
      listA11y: `Your ${GROUP_NOUN.many}`,
      open: ({groupName}: GroupNameParams) => `Open ${groupName}`,
      openWithSession: ({groupName}: GroupNameParams) =>
        `Open ${groupName}, a session is on`,
      new: 'New',
      newA11y: `Start a new ${GROUP_NOUN.one}`,
      question: 'Going out with the same people?',
      start: `Start a ${GROUP_NOUN.one}`,
    },
    // Invites waiting for an answer, on the Friends tab.
    invites: {
      invitedYou: ({displayName}: InviteDisplayNameParams) =>
        `${displayName} invited you`,
      someoneInvitedYou: 'Someone invited you',
      join: 'Join',
      joinA11y: ({groupName}: GroupNameParams) => `Join ${groupName}`,
      declineA11y: ({groupName}: GroupNameParams) =>
        `Decline the invite to ${groupName}`,
      more: ({count}: EntryCountParams) => `and ${count} more`,
      moreA11y: 'Show all invites',
      less: 'Show fewer',
      declineFailed: "Couldn't decline the invite. Try again.",
    },
    // Making one, and changing its name and picture later.
    create: {
      title: `New ${GROUP_NOUN.one}`,
      nameLabel: 'Name',
      pictureLabel: 'Picture',
      submit: 'Create',
      couldNotCreate: `Couldn't create the ${GROUP_NOUN.one}. Try again.`,
      nameError: {
        empty: `Give the ${GROUP_NOUN.one} a name.`,
        tooLong: ({count}: EntryCountParams) =>
          `The name can have up to ${count} characters.`,
        profanity: 'This name contains inappropriate language. Choose another.',
      },
    },
    edit: {
      title: 'Name and picture',
      save: 'Save',
      couldNotSave: "Couldn't save the change. Try again.",
    },
    page: {
      membersA11y: ({count}: EntryCountParams) =>
        `${count} ${Str.pluralize('person', 'people', count)}. Open the list`,
      settingsA11y: `Settings of the ${GROUP_NOUN.one}`,
      startSession: 'Start a session',
      bringIn: `Bring the ${GROUP_NOUN.one} in`,
      openYours: 'Open your session',
      invite: 'Invite',
      inviteA11y: `Invite people to the ${GROUP_NOUN.one}`,
      onlyYou: "It's just you so far. Invite the people you go out with.",
      nonFriends: ({count}: EntryCountParams) =>
        `You're not friends with ${count} ${Str.pluralize('person', 'people', count)} here, so you don't see their sessions or their month`,
      sessions: 'Sessions',
      noSessions: 'No sessions yet',
      noSessionsDetail:
        'When a friend here logs a session, it shows up in this list.',
      sessionsFailed: "Couldn't load the sessions.",
      sessionsEnd: "That's every session from your friends here.",
    },
    // A session that's on, on the page.
    session: {
      host: ({displayName}: InviteDisplayNameParams) =>
        `Hosted by ${displayName}`,
      yours: 'You host it',
      people: ({names, otherCount}: GroupPeopleParams) =>
        otherCount > 0
          ? `${names.join(', ')} and ${otherCount} more`
          : names.join(', '),
      since: ({time}: SessionStartedAtParams) => `since ${time}`,
      join: 'Join',
      joinA11y: ({sessionName}: SessionNameParams) => `Join ${sessionName}`,
      open: 'Open',
      openA11y: ({sessionName}: SessionNameParams) => `Open ${sessionName}`,
      couldNotJoin: "Couldn't open the session. Try again.",
    },
    // Comparing: the section on the page, and the month's own screen.
    month: {
      title: 'This month',
      lastMonth: 'Last month',
      count: ({freeDays, days}: GroupFreeDaysParams) =>
        `${freeDays} of ${days} alcohol-free ${Str.pluralize('day', 'days', days)}`,
      nothingLogged: 'Nothing logged',
      // What somebody drinks most: a word on the row, and for screen readers a
      // part of the sentence that reads the whole row.
      usual: {
        beer: 'Beer',
        wine: 'Wine',
        cocktail: 'Cocktails',
        shot: 'Shots',
      },
      usualA11y: {
        beer: 'mostly beer',
        wine: 'mostly wine',
        cocktail: 'mostly cocktails',
        shot: 'mostly shots',
      },
      ownBefore: ({count}: EntryCountParams) =>
        `By this day last month: ${count}`,
      ownBeforeA11y: ({count}: EntryCountParams) =>
        `${count} by this day last month`,
      seeEveryone: 'See everyone',
      onlyYou:
        'Nobody else here compares yet. Friends who do will show up below you.',
      drinks: `What the ${GROUP_NOUN.one} drinks`,
      // How many people drink mostly that. A bare number would read as drinks.
      drink: {
        beer: ({count}: EntryCountParams) =>
          `Beer: ${count} ${Str.pluralize('person', 'people', count)}`,
        wine: ({count}: EntryCountParams) =>
          `Wine: ${count} ${Str.pluralize('person', 'people', count)}`,
        cocktail: ({count}: EntryCountParams) =>
          `Cocktails: ${count} ${Str.pluralize('person', 'people', count)}`,
        shot: ({count}: EntryCountParams) =>
          `Shots: ${count} ${Str.pluralize('person', 'people', count)}`,
      },
      drinkA11y: {
        beer: ({count}: EntryCountParams) =>
          `Mostly beer: ${count} ${Str.pluralize('person', 'people', count)}`,
        wine: ({count}: EntryCountParams) =>
          `Mostly wine: ${count} ${Str.pluralize('person', 'people', count)}`,
        cocktail: ({count}: EntryCountParams) =>
          `Mostly cocktails: ${count} ${Str.pluralize('person', 'people', count)}`,
        shot: ({count}: EntryCountParams) =>
          `Mostly shots: ${count} ${Str.pluralize('person', 'people', count)}`,
      },
      note: "Days with nothing logged. Private sessions aren't counted.",
      noDaysYet: 'The month starts counting tomorrow.',
      failed: "Couldn't load the month.",
      offline: "You're offline. The month shows up here once you're back.",
      // Asking first. Nothing is shown before "Compare my month".
      offer: {
        title: "How's everyone's month?",
        text: `Compare alcohol-free days and everyone's usual drink with your friends in the ${GROUP_NOUN.one}.`,
        terms:
          'Friends here who compare, now or later, will see how many alcohol-free days you had this month and last, and what you drink most. Never how much, or where.',
        accept: 'Compare my month',
        notNow: 'Not now',
        // The offer once it's been put away.
        folded: 'Compare months with friends',
      },
      stop: 'Stop comparing',
      couldNotStart: "Couldn't start comparing. Try again.",
      couldNotStop: "Couldn't stop comparing. Try again.",
      hiddenFromAll:
        "You hide your data from all friends, so you're not in the comparison.",
      openPrivacy: 'Open privacy settings',
    },
    members: {
      title: 'People',
      addFriend: 'Add friend',
      addFriendA11y: ({displayName}: InviteDisplayNameParams) =>
        `Add ${displayName} as a friend`,
      requestSent: 'Request sent',
      acceptRequest: 'Accept request',
      optionsA11y: ({displayName}: InviteDisplayNameParams) =>
        `Options for ${displayName}`,
      block: 'Block',
      // Added to the question about blocking when the user may also remove them.
      blockAlsoRemoves: `This also removes them from the ${GROUP_NOUN.one}.`,
      report: 'Report',
      makeAdmin: 'Make admin',
      makeAdminTitle: ({displayName}: InviteDisplayNameParams) =>
        `Make ${displayName} an admin?`,
      makeAdminPrompt: `Admins can invite people, remove members, reset the link and change the ${GROUP_NOUN.one}'s name and picture.`,
      unmakeAdmin: 'Remove as admin',
      remove: `Remove from the ${GROUP_NOUN.one}`,
      removeTitle: ({displayName}: InviteDisplayNameParams) =>
        `Remove ${displayName}?`,
      removePrompt:
        "They aren't told. The link won't let them back in, only an invite from an admin will.",
      removeConfirm: 'Remove',
      couldNotRemove: "Couldn't remove them. Try again.",
      couldNotChangeRole: "Couldn't change the role. Try again.",
      invited: ({count}: EntryCountParams) => `Invited · ${count}`,
      invitedBy: ({displayName}: InviteDisplayNameParams) =>
        `Invited by ${displayName}`,
      invitedByYou: 'Invited by you',
      takeBack: 'Take back',
      takeBackA11y: ({displayName}: InviteDisplayNameParams) =>
        `Take back the invite to ${displayName}`,
      couldNotTakeBack: "Couldn't take the invite back. Try again.",
    },
    // The QR code and the link.
    invite: {
      title: 'Invite',
      scanToJoin: 'Scan to join',
      qrCodeLabel: `QR code with the link to this ${GROUP_NOUN.one}`,
      explain:
        'Friends scan it with their phone camera, or open the link. It works until somebody resets it.',
      shareLink: 'Share link',
      shareMessage: ({groupName, link}: GroupInviteLinkParams) =>
        `Join ${groupName} on Kiroku: ${link}`,
      copyLink: 'Copy link',
      linkCopied: 'Link copied',
      pickFriends: 'Pick friends',
      couldNotLoad: "Couldn't load the link.",
      offline: "You're offline. The link shows up here once you're back.",
      onlyAdmins: `Only admins can invite people to this ${GROUP_NOUN.one}.`,
    },
    inviteFriends: {
      title: 'Invite friends',
      // Where a friend stands, beside their name.
      inGroup: `In the ${GROUP_NOUN.one}`,
      invited: 'Invited',
      alreadyInvited: 'Already invited',
      // One answer for every refusal, so it never says why.
      unable: "Can't be invited",
      roomLeft: ({count}: EntryCountParams) =>
        `The ${GROUP_NOUN.one} has room for ${count} more.`,
      full: `The ${GROUP_NOUN.one} is full.`,
      couldNotSend: "Couldn't send the invites. Try again.",
    },
    // One screen for the link and for an invite.
    join: {
      title: ({groupName}: GroupNameParams) => `Join ${groupName}?`,
      friendsInIt: ({names, otherCount}: GroupPeopleParams) => {
        if (otherCount > 0) {
          return `${names.join(', ')} and ${otherCount} other ${Str.pluralize('friend', 'friends', otherCount)} of yours are in it.`;
        }
        return names.length > 1
          ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} are in it.`
          : `${names.join('')} is in it.`;
      },
      whatOthersSee: `Everyone in the ${GROUP_NOUN.one} will see your name and photo. Your sessions stay with your friends.`,
      join: 'Join',
      notNow: 'Not now',
      // For an invite: a group can be reported without joining it.
      report: 'Report',
      signInToJoin: 'Sign in to join',
      signInHint:
        "Sign in or create an account and we'll bring you right back here.",
      goneTitle: "This link doesn't work any more",
      gone: 'Ask for a new one.',
      inviteGoneTitle: 'This invite is closed',
      inviteGone: 'You may have answered it already, or it was taken back.',
      fullTitle: `This ${GROUP_NOUN.one} is full`,
      full: 'Somebody has to leave before you can join.',
      couldNotJoin: "Couldn't join. Try again.",
    },
    settings: {
      title: 'Settings',
      nameAndPicture: 'Name and picture',
      membersCanInvite: 'Everyone can invite',
      membersCanInviteDescription:
        'When this is off, only admins can invite people. Turning it off also resets the link, since the old one has been shared around.',
      resetLink: 'Reset the link',
      resetTitle: 'Reset the link?',
      resetPrompt: `The current link and QR code stop working. Everyone already in the ${GROUP_NOUN.one} stays.`,
      resetConfirm: 'Reset',
      resetDone: 'The old link no longer works',
      couldNotReset: "Couldn't reset the link. Try again.",
      compare: 'Compare my month',
      // The switch says yes just like the offer does, so it says as much.
      compareDescription:
        'Friends here who compare, now or later, see how many alcohol-free days you had this month and last, and what you drink most. Never how much, or where.',
      handOver: `Hand over the ${GROUP_NOUN.one}`,
      report: `Report this ${GROUP_NOUN.one}`,
      leave: `Leave the ${GROUP_NOUN.one}`,
      leaveTitle: ({groupName}: GroupNameParams) => `Leave ${groupName}?`,
      leavePrompt:
        "Nobody is told. You'll need an invite or the link to come back.",
      leaveLastPrompt: `You're the last one here, so the ${GROUP_NOUN.one} ends when you leave. Your sessions stay.`,
      leaveConfirm: 'Leave',
      stay: 'Stay',
      couldNotLeave: `Couldn't leave the ${GROUP_NOUN.one}. Try again.`,
      delete: `Delete the ${GROUP_NOUN.one}`,
      deleteTitle: ({groupName}: GroupNameParams) => `Delete ${groupName}?`,
      deletePrompt:
        "It ends for everyone, and the link and the invites stop working. Everyone's sessions stay.",
      deleteConfirm: 'Delete',
      couldNotDelete: `Couldn't delete the ${GROUP_NOUN.one}. Try again.`,
    },
    // The owner picks who takes over.
    handOver: {
      title: 'Who takes over?',
      explain: "They become the owner, and you'll be an admin.",
      explainLeaving: 'They become the owner once you leave.',
      // They get a notification, so "Nobody is told" would be wrong here.
      leavePrompt:
        "Only the new owner is told. You'll need an invite or the link to come back.",
      submit: 'Hand over',
      submitAndLeave: 'Hand over and leave',
      nobody: `There's nobody else in the ${GROUP_NOUN.one} yet.`,
      couldNotHandOver: `Couldn't hand over the ${GROUP_NOUN.one}. Try again.`,
    },
    // Starting a session with the group, or bringing it into one that's on.
    start: {
      title: "Who's coming?",
      note: `Everyone in the ${GROUP_NOUN.one} can see that it's on and join. Somebody who isn't your friend becomes one when they join.`,
      privateSession: `Your session is private. The ${GROUP_NOUN.one} will still see that it's on.`,
      privateByDefault: `Your new sessions are private. The ${GROUP_NOUN.one} will still see that this one is on.`,
      noFriends: `None of your friends are in the ${GROUP_NOUN.one} yet.`,
      select: ({displayName}: InviteDisplayNameParams) =>
        `Invite ${displayName}`,
      start: 'Start',
      bringIn: `Bring the ${GROUP_NOUN.one} in`,
      someNotInvited:
        "The session is on the page, but the invites didn't go out. You can invite people from the session.",
      notReachedTitle: "We couldn't reach the others",
      notReached:
        "Your session is on. The others don't know about it yet, but you can invite them from there.",
      // The chips over the friend list when inviting to any shared session.
      chipsA11y: `Your ${GROUP_NOUN.many}`,
      chipA11y: ({groupName}: GroupNameParams) =>
        `Pick everyone from ${groupName}`,
    },
    report: {
      title: `Report this ${GROUP_NOUN.one}`,
      prompt: `Why are you reporting this ${GROUP_NOUN.one}? Your report is private and goes to our moderation team.`,
      successMessage: `Thanks for letting us know. Our moderation team will review this ${GROUP_NOUN.one}.`,
    },
  },
  homeScreen: {
    welcomeToKiroku: 'Welcome to Kiroku!',
    startNewSessionByClickingPlus:
      'Start a new session by clicking the plus button at the bottom of your screen',
    offlineNoData: {
      title: "You're offline",
      message:
        "We couldn't load your sessions. Reconnect and they'll show up here.",
    },
    // Home before the first session: a row per drink, each starting a session
    // with that drink in it. `startWith` is what a screen reader hears.
    firstDrink: {
      title: 'Log your first drink',
      description: "Tap what you're having to start a session.",
      startWith: ({drink}: DrinkNameParams) =>
        `Start a session and add: ${drink}`,
      somethingElse: 'Something else',
      addPastNight: 'Add a past night',
    },
    liveSessionCard: {
      label: 'Live session',
      open: 'Open',
      // Units can be fractional ("0.5 units"), so only exactly 1 is singular.
      units: ({unitCount}: UnitCountParams) =>
        `${unitCount} ${unitCount === 1 ? 'unit' : 'units'}`,
      // The drink total beside the units on the lock screen. A whole number,
      // so every count but 1 (0 included) takes the plural.
      drinks: ({drinkCount}: DrinkCountParams) =>
        `${drinkCount} ${drinkCount === 1 ? 'drink' : 'drinks'}`,
      a11y: ({unitCount}: UnitCountParams) =>
        `Open your live session, ${unitCount} ${unitCount === 1 ? 'unit' : 'units'} so far`,
      addDrink: ({drinkName}: QuickAddDrinkParams) => `Add one: ${drinkName}`,
      // Anyone holding the locked phone can read these, so they name nothing
      // about the session. The settings path uses Apple's own names.
      lockScreen: {
        status: 'Session in progress',
        hint: 'Unlock to see details',
        settingsHint:
          'To always show them: Settings > Face ID & Passcode > Live Activities',
      },
    },
    feed: {
      live: 'Live',
      onlyYou: 'Only you',
      // The end of a caption that's cut off. Tapping it shows the rest.
      more: 'more',
      newItemsFromFriends: ({count, isWholePage}: NewFeedItemsParams) =>
        `${count}${isWholePage ? '+' : ''} new from friends`,
      end: "That's every session from you and your friends.",
      backToTop: 'Back to the top',
      menu: {
        openProfile: ({displayName}: InviteDisplayNameParams) =>
          `Open ${displayName}'s profile`,
        report: 'Report this session',
      },
      // Sessions had together, on one card.
      joined: {
        people: ({names}: PeopleNamesParams) =>
          names.length > 1
            ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
            : names.join(''),
        // Closes a list of names that would be too long: "You, Kuba" "and 3 others".
        others: ({count}: EntryCountParams) =>
          `and ${count} ${Str.pluralize('other', 'others', count)}`,
        // The people a card has no row for.
        more: ({count}: EntryCountParams) => `${count} more`,
      },
    },
    banners: {
      lastSession: {
        label: 'Last session',
        summary: ({when, units}: LastSessionSummaryParams) =>
          `${when} · ${units} units`,
        a11y: ({when, units}: LastSessionSummaryParams) =>
          `View your last session, ${when}, ${units} units`,
        today: 'Today',
        yesterday: 'Yesterday',
        daysAgo: ({count}: RelativeTimeAgoParams) =>
          `${count} ${Str.pluralize('day', 'days', count)} ago`,
        monthsAgo: ({count}: RelativeTimeAgoParams) =>
          `${count} ${Str.pluralize('month', 'months', count)} ago`,
        yearsAgo: ({count}: RelativeTimeAgoParams) =>
          `${count} ${Str.pluralize('year', 'years', count)} ago`,
      },
    },
    stats: {
      thisMonth: 'This month',
      noChange: 'No change',
      units: 'Units',
      sessions: 'Sessions',
      alcoholFree: 'Alcohol-free',
      viewStatistics: 'View statistics',
      monthToDate: 'to date',
      unitsByWeek: 'Units by week',
      unitsPerWeekA11y: 'Units consumed per week this month',
    },
  },
  sessionsCalendar: {
    jumpToCurrentMonth: 'Jump to the current month',
  },
  liveSessionScreen: {
    saving: 'Saving your session...',
    ending: 'Ending your session...',
    loading: 'Loading your session...',
    drinksConsumed: 'Drinks consumed',
    sessionFrom: 'Session from',
    sessionOn: 'Session on',
    blackout: 'Blackout',
    blackoutSwitchLabel:
      'This indicates whether your session ended in a blackout.',
    caption: 'Caption',
    note: 'Note',
    private: 'Private',
    privateDescription: 'Only you can see this session.',
    privateSwitchLabel:
      'When this is on, the session stays hidden from your friends.',
    // Asked only where there's no undo: a running session, or one that was
    // never saved.
    discardSessionPrompt: 'Discard this session?',
    discardSessionConfirm: 'Discard session',
    deleteSessionPrompt: 'Delete this session?',
    discardSessionNote: ({name, day, units}: SessionDescriptionParams) =>
      `${name}, ${day}, ${units}. You can't get it back.`,
    keepSession: 'Keep it',
    unsavedChangesWarning:
      'You have unsaved changes. Are you sure you want to go back?',
    tooManyUnits: {
      title: 'Too Many Units',
      message: ({maxUnits}: MaxUnitsParams) =>
        `A session can hold up to ${maxUnits} units. Remove or change a drink to save it.`,
      // With drinks in it that other people logged for the user.
      messageWithPoured: ({maxUnits}: MaxUnitsParams) =>
        `A session can hold up to ${maxUnits} units, and drinks others logged for you count too. Remove or change a drink to save it.`,
    },
    sessionDetails: 'Session details',
    discardSession: ({discardWord}: DiscardSessionParams) =>
      `${discardWord} Session`,
    saveSession: 'Save Session',
    endSession: 'End session',
    // Ending asks once: the button sits in the header, a stray tap away.
    endSessionPrompt: 'End this session?',
    endSessionNote: 'You can still edit it afterwards.',
    keepGoing: 'Keep going',
    // The tabs under the capture screen's header. The last is there while the
    // user is out with somebody.
    tabAdd: 'Add',
    tabDetails: 'Details',
    tabEveryone: 'Everyone',
    startedAt: ({time}: SessionStartedAtParams) => `from ${time}`,
    // Live sessions persist every drink as it's logged, so "End session" only
    // stamps the end time. This line pre-empts "do I need to save?".
    drinksAutoSaved: 'Drinks are saved as you add them.',
    discardingSession: ({discardWord}: DiscardSessionParams) =>
      `${discardWord} this session...`,
    // Capture (Sessions v2 W2). A drink is one entry with its own time and
    // serving, so the UI can talk about a single drink rather than a count.
    // The strip with the last drink on the session screen: its label, what it
    // says before the first drink, and the way into the whole session.
    lastDrink: 'Last drink',
    drinksShowUpHere: 'Nothing yet. Your drinks show up here.',
    showAllDrinks: ({count}: EntryCountParams) => `All ${count}`,
    showAllDrinksLabel: ({count}: EntryCountParams) =>
      `Show all ${count} drinks`,
    sessionDrinksTitle: 'Drinks in this session',
    entryMultiplier: ({count}: EntryCountParams) => `x${count}`,
    entryLabel: ({drink, time}: DrinkAtTimeParams) => `${drink} at ${time}`,
    // The sheet a logged drink opens. Every choice applies as it is tapped.
    removeDrink: 'Remove drink',
    drinkRemoved: ({drink}: DrinkNameParams) => `${drink} removed`,
    asLogged: 'As logged',
    minutesEarlier: ({minutes}: MinutesAgoParams) => `${minutes} min earlier`,
    hoursEarlier: ({hours}: HoursAgoParams) => `${hours} h earlier`,
    servingLabel: 'Serving',
    serving: ({ml, abv}: DrinkServingParams) => `${ml} ml, ${abv}%`,
    // The last choice of the row, for a serving that isn't one of the presets.
    // "Custom" and not "Other", which is the name of a drink type.
    customServing: 'Custom',
    customServingUnits: 'ml · %',
    customServingLabel: 'Custom serving',
    customServingValueLabel: ({ml, abv}: DrinkServingParams) =>
      `Custom serving, ${ml} ml, ${abv}%`,
    whenLabel: 'When',
    countLabel: 'How many',
    undo: 'Undo',
    sessionTimes: 'Start and end time',
    // Where drinks are logged on the session screen: a wheel that picks the
    // drink, a stepper each for its size and strength, and one button that
    // logs it. The button names the drink in lower case ("Add beer"); a
    // screen reader hears the serving too.
    drinkWheelLabel: 'Drink',
    drinkWithCount: ({drink, count}: DrinkWithCountParams) =>
      `${drink}, ${count} in this session`,
    // The bar the two steppers are behind, as a screen reader says it. On
    // screen it shows the serving alone.
    servingDetails: ({serving}: ServingDetailsParams) =>
      `Size and strength, ${serving}`,
    sizeLabel: 'Size',
    strengthLabel: 'Strength',
    smallerSize: 'Smaller size',
    largerSize: 'Larger size',
    weakerStrength: 'Weaker',
    strongerStrength: 'Stronger',
    servingVolume: ({ml}: DrinkServingParams) => `${ml} ml`,
    servingStrength: ({abv}: DrinkServingParams) => `${abv}%`,
    // The number pad a stepper's value opens. The ranges take the dimension's
    // place in its header while what is typed is past a limit.
    servingFieldLabel: ({label, value}: ServingFieldParams) =>
      `${label} ${value}, type a value`,
    sizeRange: ({min, max}: ServingRangeParams) => `${min} to ${max} ml`,
    strengthRange: ({min, max}: ServingRangeParams) => `${min} to ${max}%`,
    typedBefore: 'Typed before',
    decimalPoint: 'Decimal point',
    addDrinkNamed: ({drink}: DrinkNameParams) => `Add ${drink}`,
    addDrinkWithServing: ({drink, serving}: DrinkWithServingParams) =>
      `Add ${drink}, ${serving}`,
    // Watch and Live Activity drinks are worth pointing out in the timeline;
    // a drink logged on the phone is the unremarkable case.
    source: {
      watch: 'Watch',
      liveActivity: 'Lock screen',
      web: 'Web',
    },
  },
  // Shared sessions (Sessions v2 W6a). Filled by the live screen pieces (P2a, P2b).
  sharedSessionLive: {
    invite: 'Invite',
    inviteLabel: 'Invite people to this session',
    members: 'People in this session',
    membersLabel: ({count, hostName}: SessionMembersLabelParams) =>
      `People in this session: ${count}${hostName ? `. Host: ${hostName}` : ''}`,
    drinkOwner: {
      you: 'You',
      unclaimed: 'Nobody yet',
      someone: 'Someone',
    },
    membersScreen: {
      title: 'People',
      inSession: ({count}: EntryCountParams) => `In the session (${count})`,
      invited: ({count}: EntryCountParams) => `Invited (${count})`,
      notAnswered: "Hasn't answered yet",
      host: 'Host',
      invite: 'Invite people',
      offline: "You're offline. The people show up here once you're back.",
    },
    summary: {
      title: 'Everyone',
      drinkCount: ({count}: EntryCountParams) => `Drinks: ${count}`,
    },
    inviteScreen: {
      title: 'Invite to session',
      scanToJoin: 'Scan to join',
      qrCodeLabel: 'QR code with the link to join this session',
      codeLabel: 'Or type the code',
      explain:
        'Friends scan it with their phone camera. They can also type the code in Kiroku, on the Friends tab.',
      shareLink: 'Share link',
      shareMessage: ({link}: InviteLinkParams) =>
        `Join my session on Kiroku: ${link}`,
      linkCopied: 'Link copied',
      inviteFriends: 'Invite friends',
      resetCode: 'Reset code',
      resetTitle: 'Reset the code?',
      resetPrompt:
        'The current code, link and QR code stop working. Everyone already in the session stays.',
      resetConfirm: 'Reset',
      offline: "You're offline. The code shows up here once you're back.",
      tryAgain: 'Try again',
      error: {
        couldNotLoad: "Couldn't load the code.",
        couldNotReset: "Couldn't reset the code. Please try again.",
        ended: 'This session has ended, so nobody can join it now.',
        notAllowed: 'Only the host can invite people to this session.',
      },
    },
  },
  // Shared sessions (Sessions v2 W6b): what every piece of it says. The toast
  // for a change the server refused, one line per reason.
  sharedSessionOps: {
    claimTitle: 'Unclaimed drinks',
    leaveCurrentRequired:
      "You're already in another live session. Leave it first, then try again.",
    rejected: {
      alreadyClaimed: ({displayName}: InviteDisplayNameParams) =>
        `${displayName} already claimed it`,
      alreadyClaimedGeneric: 'Someone else already claimed it',
      notAdmin: 'Only the host can do that now',
      notMember: "You're no longer in this session",
      notAllowed: "You can't change this drink",
      notTarget: 'This drink is no longer yours',
      entryGone: 'This drink is no longer in the session',
      outsideWindow:
        "The session has ended and doesn't take drinks from that time",
      sessionEnded: 'This session has already ended',
      badTarget: 'This person is no longer in the session',
      generic: "That change couldn't be saved",
    },
  },
  // Rounds and unclaimed drinks (W6b). Filled by the table pieces.
  sharedSessionTable: {
    // Logging a round: the button beside Add.
    round: 'Round',
    roundButtonLabel: ({drink, count}: DrinkWithCountParams) =>
      `Round for ${count}: ${drink}`,
    // A round in the list and in its sheet.
    yourRound: 'Your round',
    roundBy: ({displayName}: InviteDisplayNameParams) =>
      `Round by ${displayName}`,
    unclaimedCount: ({count}: EntryCountParams) => `${count} unclaimed`,
    ownDrinkNote: 'Changes below are only for your drink.',
    // The user's own drinks in a round, when there is more than one to pick from.
    yourDrinks: 'Your drinks',
    drinkNumber: ({count}: EntryCountParams) => `Drink ${count}`,
    removeRound: 'Remove round',
    removeMyDrink: 'Remove mine',
    // One drink someone else logged for the user, or one for someone else.
    loggedBy: ({displayName}: InviteDisplayNameParams) =>
      `Logged by ${displayName}`,
    notMine: 'Not mine',
    giveToTable: 'Give to the table',
    giveToTableNote:
      "For someone who isn't here yet. They can claim it once they join.",
    // Said for a few seconds, next to "Undo".
    roundAdded: ({drink, count}: DrinkWithCountParams) =>
      `${drink} for ${count} added`,
    roundRemoved: 'Round removed',
    roundOverLimit: ({count}: EntryCountParams) =>
      `Round not added. A session can hold ${count} units.`,
    drinkDeclined: ({drink}: DrinkNameParams) => `${drink} handed back`,
    drinkGiven: ({drink}: DrinkNameParams) => `${drink} given to the table`,
  },
  // Drinks nobody has claimed, and drinks that belong to someone else (W6b).
  sharedSessionClaims: {
    // The way to the unclaimed drinks, from the session and its summary.
    toClaim: ({count}: EntryCountParams) => `${count} to claim`,
    toClaimLabel: ({count}: EntryCountParams) =>
      `Drinks nobody has claimed: ${count}`,
    // The screen where the user picks theirs.
    prompt: 'Nobody has claimed these yet. Which are yours?',
    claim: 'Claim',
    claimCount: ({count}: EntryCountParams) => `Claim ${count}`,
    nothingLeft: 'There are no drinks left to claim.',
    offline: "You're offline. The drinks show up here once you're back online.",
    overLimit: ({count}: EntryCountParams) =>
      `Not claimed. A session can hold ${count} units.`,
    // The sheet of a drink that isn't the user's.
    mine: "It's mine",
    drinkFor: ({displayName}: InviteDisplayNameParams) => `For ${displayName}`,
    notClaimed: 'Nobody has claimed this drink yet.',
    // In a round, once a person in it was tapped.
    tapName: "Tap a name for that person's drink.",
    personDrinkNote: ({displayName}: InviteDisplayNameParams) =>
      `Changes below are only for ${displayName}'s drink.`,
    personDrinks: ({displayName}: InviteDisplayNameParams) =>
      `${displayName}'s drinks`,
  },
  // Drinks a shared session refused because it ended too long before (W6b).
  lateDrinks: {
    title: "Didn't fit the shared session",
    offer: ({count}: EntryCountParams) =>
      count === 1
        ? '1 drink. Save it as your own session?'
        : `${count} drinks. Save them as your own session?`,
    save: 'Save',
    discardLabel: "Don't save these drinks",
    discardTitle: 'Discard these drinks?',
    discardPrompt: "They aren't saved anywhere else.",
    discard: 'Discard',
    // Said in the session itself, where the drink has just disappeared.
    notice:
      "The session doesn't take drinks from that time. You can save it on its own from Home.",
  },
  // Leaving, members and the host's controls (W6b).
  sharedSessionAdmin: {
    // On the button in the header, where the host has "End session".
    leave: 'Leave',
    leaveSession: 'Leave session',
    leaveTitle: 'Leave this session?',
    leavePrompt:
      'Your drinks stay in it and in your history. You can come back with the code while the session is running.',
    leaveLastPrompt:
      "You're the last one here, so the session ends when you leave. Your drinks stay in your history.",
    newHostLabel: 'Who takes over as host?',
    stay: 'Stay',
    // Joining or sharing another session takes the user out of this one.
    leaveCurrent: ({displayName}: InviteDisplayNameParams) =>
      `You'll leave ${displayName}'s session. Your drinks stay there.`,
    leaveCurrentGeneric:
      "You'll leave the session you're in now. Your drinks stay there.",
    // Until the app knows whether the user is its host.
    leaveCurrentUnknown:
      "You'll leave the session you're in now. Your drinks stay there. If you're the host, someone else there takes over, or it ends if you're the only one.",
    leaveCurrentAsHost: ({displayName}: InviteDisplayNameParams) =>
      `You'll leave the session you host, and ${displayName} becomes its host. Your drinks stay there.`,
    leaveCurrentAsHostGeneric:
      "You'll leave the session you host. Someone else there becomes its host, or it ends if you're the only one. Your drinks stay there.",
    leaveCurrentLast:
      "You'll leave the session you host. You're the last one there, so it ends. Your drinks stay in your history.",
    leaveAndJoin: 'Leave and join',
    leaveAndShare: 'Leave and share',
    // The user's own copy, once they are out of the session.
    leftAt: ({time}: SessionStartedAtParams) =>
      `You left this session at ${time}.`,
    removedAt: ({time}: SessionStartedAtParams) =>
      `The host removed you from this session at ${time}.`,
    notInSession: "You're not in this session any more.",
    // The question before "Delete session" on a shared one. The undo that
    // follows is the same as for any session.
    deletePrompt:
      'Your drinks disappear from the shared session too, for everyone. Drinks you logged for others stay.',
    // The host's actions on a person.
    memberOptions: ({displayName}: InviteDisplayNameParams) =>
      `Options for ${displayName}`,
    makeHost: 'Make host',
    makeHostTitle: ({displayName}: InviteDisplayNameParams) =>
      `Make ${displayName} the host?`,
    makeHostPrompt:
      "They get to end the session, remove people and change its name. You stay in it, but you won't be the host any more.",
    remove: 'Remove from session',
    removeTitle: ({displayName}: InviteDisplayNameParams) =>
      `Remove ${displayName}?`,
    removePrompt: "Their drinks stay in the session. They can't join it again.",
    removeConfirm: 'Remove',
    removing: 'Removing...',
    takeBackInvite: 'Take back the invite',
    // The switch that lets everyone invite, for the host.
    inviting: 'Inviting',
    membersCanInvite: 'Everyone can invite',
    membersCanInviteDescription:
      'When this is off, only you see the code and can invite people.',
  },
  sessionTimesScreen: {
    title: 'Session times',
    prompt: 'Set when this session started and ended.',
    promptOngoing: 'Set when this session started.',
    start: 'Start',
    end: 'End',
    // The day next to a time that isn't on the session's own day, as in "End ·
    // Sat, Dec 26". A date-fns pattern.
    dayFormat: 'EEE, MMM d',
    hours: 'Hours',
    minutes: 'Minutes',
    error: {
      load: 'Failed to fetch details of this session.',
      endBeforeStart: 'A session cannot end before it starts.',
    },
  },
  sessionDateScreen: {
    title: 'Session date',
    prompt: 'Please choose a date when you started this session.',
    error: {
      load: 'Failed to fetch details of this session.',
    },
  },
  sessionNameScreen: {
    title: 'Session name',
    nameDescription:
      'Name this session so you can tell it apart later. Friends who can see the session see the name too.',
    error: {
      nameRequired: 'Please give the session a name.',
    },
  },
  sessionNoteScreen: {
    title: 'Session note',
    noteDescription: "This note is private and won't be shared with others.",
    error: {
      noteTooLongError: 'Your note is too long.',
    },
  },
  sessionCaptionScreen: {
    title: 'Session caption',
    label: 'Caption',
    description: 'Friends see this with the session on their Home screen.',
    privateSession: 'This session is private, so only you see it for now.',
  },
  // Who sees new sessions: the one-time screen before the feed, and Settings.
  sessionVisibilityChoice: {
    question: 'Who sees your new sessions?',
    friends: {
      title: 'Friends',
      description: 'Each new session shows up for your friends',
    },
    private: {
      title: 'Only you',
      description: 'New sessions start out private',
    },
  },
  // The one-time screen before the Home feed first shows.
  feedIntro: {
    title: 'Your friends see your sessions, and you see theirs',
    text: 'They show up on Home, right under your calendar. Friends see your units, drinks, photos and caption, in the same colors as your calendar. Your notes stay with you.',
    footer:
      'Sessions you already have stay as they are. You can change this in Settings, or on a single session.',
    // A made-up friend's card in the preview at the top of the screen.
    sample: {
      friendName: 'Alex',
      caption: 'Catching up after work',
    },
  },
  // The notes of every release, and the screen a big one opens by itself.
  whatsNew: {
    title: "What's new",
    newIn: ({version}: WhatsNewVersionParams) => `New in ${version}`,
  },
  sessionTimezoneScreen: {
    title: 'Session timezone',
    description:
      'Please choose the timezone you were in when you started the session.',
    note: 'Note: Each time the details of this session are viewed, its timestamps will be displayed in the selected timezone.',
    confirmPrompt: ({newTimezone}: SessionConfirmTimezoneChangeParams) =>
      `Setting the timezone to ${newTimezone} will change the date of this session. Are you sure you'd like to proceed?`,
    error: {
      errorSelectTimezone: 'Failed to select a timezone. Please try again.',
    },
  },
  maintenance: {
    heading: 'Under Maintenance',
    text: 'We are currently under maintenance for the following time frame:',
  },
  testTools: {
    title: 'Test Tools',
    intro: 'Developer-only panel for runtime tweaks and debugging.',
    simulatePlus: 'Simulate Plus',
    simulatePlusDescription:
      'Treat this account as a Kiroku Plus supporter so gated features unlock.',
    featureOverridesTitle: 'Premium feature overrides',
    override: {
      auto: 'Auto',
      locked: 'Locked',
      unlocked: 'Unlocked',
    },
    resetOverrides: 'Reset overrides',
    tipJarPrompt: {
      title: 'Tip jar card',
      description:
        'The one ask on Home. Normally it needs 14 days on this device, 5 sessions, no tip given here, and a session summary closing first.',
      status: ({
        firstOpen,
        shownCount,
        tipsGiven,
      }: TipJarPromptDevStatusParams) =>
        `First open: ${firstOpen ?? 'not yet'} · Shown: ${shownCount} · Tips on this device: ${tipsGiven}`,
      dismissedForever: 'Dismissed for good on this device.',
      showNow: 'Show the card now',
      makeEligible: 'Make eligible (then close a session summary)',
      reset: 'Reset card state',
    },
    whatsNew: {
      title: "What's new screen",
      description:
        "Opens a version's screen, big release or not. What this account has seen stays as it is.",
    },
    environmentLabel: 'Environment',
    howToOpen:
      'Open via ⌘D → Open Test Preferences, or a four-finger tap anywhere in the app.',
  },
  userList: {
    noFriendsFound: 'No friends found.',
    tryModifyingSearch: 'Try modifying the search text.',
  },
  userOverview: {
    // These describe the logged data ("last session 3 days ago"), never the
    // person's bodily state. Wording that reads as a sobriety readout about a
    // user is a App Store Guideline 1.4 hook for an alcohol app; keep it
    // data-facing.
    inSessionSince: ({startTime}: SessionStartTimeParams) =>
      `In session since ${startTime}`,
    // Units can be fractional ("0.5 units"), so only exactly 1 is singular.
    inSessionSinceWithUnits: ({
      startTime,
      unitCount,
    }: SessionStartUnitsParams) =>
      `In session since ${startTime} · ${unitCount} ${unitCount === 1 ? 'unit' : 'units'}`,
    // `age` is a finished phrase such as "3 days ago".
    lastSessionAgo: ({age}: AgeParams) => `Last session ${age}`,
    invitedYouTo: ({sessionName}: SessionNameParams) =>
      `Invited you to ${sessionName}`,
    noSessionsYet: 'No sessions yet',
    private: 'Private',
  },
  forceUpdate: {
    heading: 'App Update Required',
    text: 'This version of the app is no longer supported. Update to the latest version using the link below.',
    link: 'Update Now',
  },
  login: {
    hero: {
      header: 'Keep track of your alcohol adventures',
    },
    email: 'Email',
    existingAccount: 'Already have an account?',
    noAccount: 'Don’t have an account yet?',
    googleSignInUnavailable:
      "Google sign-in didn't load. Check your connection or ad blocker, then reload the page.",
  },
  password: {
    currentPassword: 'Current password',
    newPassword: 'New password',
    reEnter: 'Re-enter your password',
    requirements:
      'Your password must contain at least 8 characters, 1 capital letter, 1 lowercase letter, and 1 number.',
    pleaseFillPassword: 'Please enter your password',
    forgot: 'Forgot password?',
    changingPassword: 'Changing your password...',
    error: {
      samePassword: 'This is the same password as your current one',
      passwordsMustMatch: 'The passwords do not match.',
    },
  },
  baseUpdateAppModal: {
    updateApp: 'Update app',
    updatePrompt:
      'A new version of this app is available.\nWould you like to update now?',
  },
  username: {
    error: {
      usernameRequired: 'A username is required',
      usernameTooLong: 'This username is too long',
      sameUsername: 'This is the same username as your current one',
    },
  },
  pickUsernameScreen: {
    heading: 'Choose a username',
    explainer: 'Pick a username. This is how others will see you.',
    saving: 'Saving...',
    error: {
      generic: 'Could not save your username. Please try again.',
    },
  },
  emailForm: {
    error: {
      invalidEmail: 'Invalid email address',
      sameEmail: 'This is the same email address as your current one',
      emailTooLong: 'The email address is too long',
      pleaseEnterEmail: 'Please enter an email address',
    },
  },
  logInScreen: {
    loggingIn: 'Logging in...',
  },
  signUpScreen: {
    signingIn: 'Signing in...',
    signingYouIn: 'Signing you in...',
  },
  forgotPasswordScreen: {
    title: 'Forgotten password',
    prompt:
      'We will send you instructions on how to reset your password using the following email:',
    sending: 'Sending you an email...',
    submit: 'Reset your password',
    enterEmail: 'Enter your email here',
    success: ({email}: ForgotPasswordSuccessParams) =>
      `An email with password reset instructions has been sent to ${email}. Don't see it? Check your spam folder.`,
  },
  connectedAccounts: {
    title: 'Connected accounts',
    subtitle:
      'Choose how you want to sign in. You can connect more than one. Any of them will sign you into the same account.',
    providers: {
      password: 'Email & password',
      apple: 'Apple',
      google: 'Google',
    },
    status: {
      signedInWith: 'Signed in with this',
      connected: 'Connected',
      notConnected: 'Not connected',
    },
    actions: {
      connect: 'Connect',
      disconnect: 'Disconnect',
      cancel: 'Cancel',
    },
    unlinkConfirm: {
      title: ({provider}: {provider: string}) => `Disconnect ${provider}?`,
      prompt: ({remaining}: {remaining: string}) =>
        `You'll only be able to sign in with ${remaining} from now on.`,
      confirm: 'Disconnect',
    },
    reauth: {
      title: "Confirm it's you",
      passwordPrompt:
        'For your security, please re-enter your password to make this change.',
      oauthPrompt: ({provider}: {provider: string}) =>
        `For your security, please sign in again with ${provider} to make this change.`,
      submit: 'Confirm',
      reauthWith: ({provider}: {provider: string}) =>
        `Continue with ${provider}`,
      error: "We couldn't confirm your identity. Please try again.",
    },
    privateRelay:
      'Apple is hiding your real email with a relay address. If you disconnect and reconnect Apple later, the relay address will be different.',
    useTheApp: 'To connect Apple or Google, open Kiroku on your phone.',
    success: {
      connected: ({provider}: {provider: string}) =>
        `${provider} is now connected.`,
      disconnected: ({provider}: {provider: string}) =>
        `${provider} has been disconnected.`,
    },
  },
  oauthLinkModal: {
    appleTitle: 'Connect your Apple account',
    googleTitle: 'Connect your Google account',
    body: ({email}: ForgotPasswordSuccessParams) =>
      `An account with ${email} already exists. Enter your password to connect.`,
    appleSubmit: 'Connect Apple account',
    googleSubmit: 'Connect Google account',
    resetEmailSent: ({email}: ForgotPasswordSuccessParams) =>
      `We sent a reset link to ${email}. Check your inbox, and your spam folder if you don't see it.`,
  },
  passwordScreen: {
    title: 'Change your password',
    prompt: 'Please enter your current password and then your new password.',
    submit: 'Change password',
    success: 'Password changed successfully!',
  },
  closeAccount: {
    successMessage: 'Your account has been successfully deleted.',
  },
  genericErrorScreen: {
    title: 'Oops, something went wrong!',
    body: {
      helpTextMobile: 'Please close and reopen the app.',
      // helpTextMobile: 'Please close and reopen the app, or switch to',
      // helpTextWeb: 'web.',
      helpTextEmail: 'If the problem persists, reach out to',
    },
    refresh: 'Refresh',
  },
  errors: {
    auth: {
      accountDeletionFailed: {
        title: 'Account Deletion Failed',
        message:
          'There was an issue deleting your account. Please try again later.',
      },
      missingEmail: {
        title: 'Missing Email',
        message: 'Please provide a valid email address to continue.',
      },
      invalidEmail: {
        title: 'Invalid Email',
        message:
          'The email address provided is not valid. Please check and try again.',
      },
      verifyEmail: {
        title: 'Email Verification Required',
        message:
          'Please verify your email address before making changes to it.',
      },
      missingPassword: {
        title: 'Missing Password',
        message:
          'A password is required to proceed. Please enter your password.',
      },
      invalidCredential: {
        title: 'Wrong email or password',
        message:
          'Check your email and password. If you originally signed up with Apple or Google, sign in with those instead.',
      },
      weakPassword: {
        title: 'Weak Password',
        message:
          'Your password must be at least 6 characters long. Please choose a stronger password.',
      },
      emailAlreadyInUse: {
        title: 'Email Already in Use',
        message:
          'The email address is already associated with another account.',
      },
      accountExistsWithDifferentCredential: {
        title: 'Account Already Exists',
        message:
          'An account with this email already exists. Please sign in with the method you originally used to create your account.',
      },
      userNotFound: {
        title: 'User Not Found',
        message:
          'No user account matches the provided details. Please sign up or try again.',
      },
      wrongPassword: {
        title: 'Incorrect Password',
        message: 'The password entered is incorrect. Please try again.',
      },
      networkRequestFailed: {
        title: 'Offline',
        message:
          'You appear to be offline. Please check your internet connection and try again.',
      },
      requiresRecentLogin: {
        title: 'Session Expired',
        message: 'For security reasons, please log in again to proceed.',
      },
      apiKeyNotValid: {
        title: 'Configuration Error',
        message:
          'The app is not configured correctly. Please contact the developer for assistance.',
      },
      tooManyRequests: {
        title: 'Too Many Requests',
        message:
          'You have made too many requests. Please wait a while before trying again.',
      },
      quotaExceeded: {
        title: 'Limit Reached',
        message: "We've hit a limit on our side. Please try again later.",
      },
      internalError: {
        title: 'Server Error',
        message:
          'Something went wrong on our side. Please try again in a moment.',
      },
      accountCreationLimitExceeded: {
        title: 'Rate Limit Exceeded',
        message:
          'You have exceeded the rate limit for account creation. Please try again later.',
      },
      signOutFailed: {
        title: 'Sign Out Failed',
        message: 'There was an issue signing you out. Please try again.',
      },
      userIsNull: {
        title: 'User Not Found',
        message:
          'Your account could not be identified. Please restart the app.',
      },
      credentialAlreadyInUse: {
        title: 'Already Connected',
        message:
          'This account is already linked to another Kiroku account. Sign out and sign in with that account instead.',
      },
      noSuchProvider: {
        title: 'Not Connected',
        message: "That sign-in method isn't connected to your account.",
      },
      lastProvider: {
        title: "Can't Remove",
        message:
          "You can't disconnect your last sign-in method, or you'd be locked out. Connect another method first.",
      },
      providerLinkFailed: {
        title: 'Account Not Connected',
        message:
          "You're signed in, but your Apple or Google account couldn't be connected. To try again, sign out and sign in with it.",
      },
    },
    database: {
      dataFetchFailed: {
        title: 'Data Fetch Failed',
        message:
          'An error occurred while fetching data. Please try again later.',
      },
      outdatedAppVersion: {
        title: 'Outdated App Version',
        message:
          'Your app version is outdated. Please update to the latest version.',
      },
      searchFailed: {
        title: 'Search Failed',
        message: 'Failed to search the database. Please try again.',
      },
      userCreationFailed: {
        title: 'User Creation Failed',
        message:
          'There was an issue creating the user account. Please try again.',
      },
    },
    homeScreen: {
      title: {
        title: 'Home Screen Error',
        message: 'Failed to load the home screen.',
      },
      noLiveSession: {
        title: 'No Live Session',
        message: "You're not currently in a session.",
      },
    },
    imageUpload: {
      uploadFailed: {
        title: 'Photo Upload Failed',
        message: 'There was an error uploading your photo. Please try again.',
      },
      choiceFailed: {
        title: 'Photo Choice Failed',
        message:
          'There was an error when selecting your photo. Please try again.',
      },
    },
    onyx: {
      generic: {
        title: 'Database error',
        message: 'Failed to reach the local database',
      },
    },
    session: {
      changeFailed: {
        title: 'Change Not Saved',
        message:
          "Your change to the session couldn't be saved, so it was undone. Please try again.",
      },
      deleteFailed: {
        title: 'Session Not Deleted',
        message:
          "The session couldn't be deleted, so it's back in your history. Please try again.",
      },
      discardFailed: {
        title: 'Session Discard Error',
        message: 'Failed to discard the session. Please try again.',
      },
      leaveJoinedFailed: {
        title: "You're Still In",
        message:
          "Your session couldn't be taken out. Check your connection and try again.",
      },
      loadFailed: {
        title: 'Session Load Error',
        message: 'Failed to load the session. Please try again.',
      },
      notSavedYet: {
        title: 'Session Not Saved Yet',
        message:
          "We couldn't save this session to your account. It's still on this device, and Kiroku will try again the next time you open the app.",
      },
      photoRemovalFailed: {
        title: 'Photo Not Removed',
        message:
          "The photo couldn't be removed, so it's still in the session. Please try again.",
      },
      saveFailed: {
        title: 'Session Save Error',
        message: 'Failed to save the session. Please try again.',
      },
      startFailed: {
        title: 'Session Start Error',
        message: 'Failed to start a new session.',
      },
    },
    user: {
      bugSubmissionFailed: {
        title: 'Bug Submission Failed',
        message: 'There was an issue submitting the bug. Please try again.',
      },
      couldNotBlockUser: {
        title: 'Could Not Block User',
        message:
          'There was an issue trying to block this user. Please try again.',
      },
      couldNotReportUser: {
        title: 'Could Not Report User',
        message:
          'There was an issue trying to report this user. Please try again.',
      },
      couldNotUnfriend: {
        title: 'Could Not Unfriend',
        message:
          'There was an issue trying to unfriend this user. Please try again.',
      },
      dataFetchFailed: {
        title: 'Data Fetch Failed',
        message: 'Failed to fetch user data. Please try reloading the page.',
      },
      feedbackRemovalFailed: {
        title: 'Feedback Removal Failed',
        message: 'There was an issue removing the feedback. Please try again.',
      },
      feedbackSubmissionFailed: {
        title: 'Feedback Submission Failed',
        message:
          'There was an issue submitting the feedback. Please try again.',
      },
      friendRequestSendFailed: {
        title: 'Friend Request Failed',
        message:
          'There was an issue sending the friend request. Please try again.',
      },
      friendRequestAcceptFailed: {
        title: 'Friend Request Failed',
        message:
          'There was an issue accepting the friend request. Please try again.',
      },
      friendRequestRejectFailed: {
        title: 'Friend Request Failed',
        message:
          'There was an issue removing the friend request. Please try again.',
      },
      nameUpdateFailed: {
        title: 'Name Not Saved',
        message:
          "Your name couldn't be saved, so it's back to what it was. Please try again.",
      },
      nicknameUpdateFailed: {
        title: 'Nickname Update Failed',
        message: 'There was an error updating your nickname. Please try again.',
      },
      preferencesUpdateFailed: {
        title: 'Setting Not Saved',
        message:
          "Your change couldn't be saved, so the setting is back to what it was. Please try again.",
      },
      statusUpdateFailed: {
        title: 'Status Update Failed',
        message: 'There was an error updating your status. Please try again.',
      },
      timezoneUpdateFailed: {
        title: 'Timezone Update Failed',
        message: 'There was an error updating your timezone. Please try again.',
      },
      usernameUpdateFailed: {
        title: 'Username Update Failed',
        message: 'There was an error updating your username. Please try again.',
      },
    },
    changesNotSaved: {
      title: 'Some Changes Not Saved',
      message:
        "A few of your changes couldn't be saved. Check what you changed last and try again.",
    },
    generic: {
      title: 'Error',
      message: 'An error occurred.',
    },
    permissionDenied: {
      title: 'Permission Denied',
      message:
        'You do not have the necessary permissions. Contact the administrator for help.',
    },
    unknown: {
      title: 'Unknown Error',
      message: 'An unknown error occurred.',
    },
  },
} satisfies TranslationBase;
