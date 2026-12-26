import React, {useState} from 'react';
import {View} from 'react-native';
import useSteadyPress from '@hooks/useSteadyPress';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import Button from './Button';
import Icon from './Icon';
import * as KirokuIcons from './Icon/KirokuIcons';
import {PressableWithFeedback} from './Pressable';
import ProfileImage from './ProfileImage';
import StackedAvatars from './StackedAvatars';
import Text from './Text';

/** How many people the collapsed card shows as overlapping avatars. */
const MAX_STACKED_AVATARS = 3;
/** How far each stacked avatar tucks under the one before it. */
const STACKED_AVATAR_OVERLAP = 14;

/** Something a friend asks for, or offers, that waits for the user's answer. */
type HomeRequest = {
  /** Tells the rows apart, and ends their test ids */
  id: string;

  /** In place of the card's `rowTestID`, where it has more than one kind */
  rowTestID?: string;

  /** Who it's from, so that somebody with two of them is one avatar */
  userID?: string;

  /** Their name in the list of names, once several are folded together */
  name: string;
  photoUrl?: string;

  /** The first line */
  title: string;

  /** How many lines it may take before it's cut off. One if left out. */
  titleLines?: number;

  /** The second line */
  line: string;

  /** Both lines, for screen readers */
  accessibilityLabel: string;

  /** The yellow button */
  acceptText: string;
  acceptAccessibilityLabel: string;
  declineAccessibilityLabel: string;
  onAccept: () => void;
  onDecline: () => void;
};

type HomeRequestCardProps = {
  requests: HomeRequest[];

  /**
   * The rows of the card above this one, if there is one, as one string. When
   * one of those goes, this card comes up under the finger that answered it.
   */
  orderAbove?: string;

  /** "2 session invites", over the names when there is more than one */
  countText: string;

  /** What a screen reader calls opening and folding the card */
  showLabel: string;
  hideLabel: string;

  /** Answering needs the server, so the round button is off while offline */
  isOffline: boolean;

  /** The last answer failed */
  errorText?: string;

  /** The test id of the card. The ids of what is in a row start with
   *  `rowTestID`. */
  testID: string;
  rowTestID: string;
};

type RequestRowProps = Pick<HomeRequestCardProps, 'isOffline' | 'rowTestID'> & {
  request: HomeRequest;

  /** Gives the answer, unless the rows have only just moved */
  onAnswer: (giveAnswer: () => void) => void;
};

/**
 * One request: who it's from, what it is, a round button to turn it down and
 * the yellow one that opens it. As tall as the last-session banner, so a single
 * request costs Home one compact row.
 */
function RequestRow({
  request,
  isOffline,
  rowTestID,
  onAnswer,
}: RequestRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {id} = request;

  return (
    <View
      style={[styles.p3, styles.flexRow, styles.alignItemsCenter]}
      testID={`${rowTestID}-${id}`}>
      <ProfileImage photoUrl={request.photoUrl} style={styles.avatarNormal} />
      <View
        accessible
        accessibilityLabel={request.accessibilityLabel}
        style={[styles.flex1, styles.ml3, styles.mr2]}>
        <Text
          style={[styles.textLabelSupporting, styles.textStrong, styles.mb1]}
          numberOfLines={request.titleLines ?? 1}>
          {request.title}
        </Text>
        <Text numberOfLines={1} testID={`${rowTestID}-name-${id}`}>
          {request.line}
        </Text>
      </View>
      <PressableWithFeedback
        accessibilityLabel={request.declineAccessibilityLabel}
        accessibilityRole={CONST.ROLE.BUTTON}
        // Needs the server; offline, the request stays put.
        disabled={isOffline}
        onPress={() => onAnswer(request.onDecline)}
        // The round button is smaller than a finger; pad its touch area to 44.
        shouldUseAutoHitSlop
        testID={`${rowTestID}-decline-${id}`}
        style={[
          styles.roundDeclineButton,
          styles.alignItemsCenter,
          styles.justifyContentCenter,
          isOffline && styles.opacitySemiTransparent,
        ]}>
        <Icon
          src={KirokuIcons.Close}
          width={variables.iconSizeExtraSmall}
          height={variables.iconSizeExtraSmall}
          fill={theme.icon}
        />
      </PressableWithFeedback>
      <Button
        success
        small
        text={request.acceptText}
        accessibilityLabel={request.acceptAccessibilityLabel}
        onPress={() => onAnswer(request.onAccept)}
        style={styles.ml2}
        testID={`${rowTestID}-accept-${id}`}
      />
    </View>
  );
}

/**
 * The people to stack, in the order of their requests, each once: somebody with
 * two requests is one avatar, and so are all the unknown ones.
 */
function getStackedPeople(requests: HomeRequest[]): HomeRequest[] {
  const seen = new Set<string>();
  return requests.filter(request => {
    const key = request.userID ?? '';
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/**
 * Requests from friends that wait for an answer, on Home under the live card
 * and above the calendar. One is one compact row. Several fold into one row of
 * the same height, the avatars stacked, that opens into a row each. Adding a
 * drink keeps the top of Home: this never takes more than one row unless the
 * user opens it.
 */
function HomeRequestCard({
  requests,
  orderAbove = '',
  countText,
  showLabel,
  hideLabel,
  isOffline,
  errorText,
  testID,
  rowTestID,
}: HomeRequestCardProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const [isExpanded, setIsExpanded] = useState(false);
  const answerIfSteady = useSteadyPress(
    [orderAbove, ...requests.map(({id}) => id)].join(),
  );

  if (requests.length === 0) {
    return null;
  }

  const renderRow = (request: HomeRequest) => (
    <RequestRow
      key={request.id}
      request={request}
      isOffline={isOffline}
      rowTestID={request.rowTestID ?? rowTestID}
      onAnswer={answerIfSteady}
    />
  );

  const renderStack = () => {
    const names = [...new Set(requests.map(request => request.name))];
    return (
      <>
        <PressableWithFeedback
          accessibilityLabel={`${countText}, ${isExpanded ? hideLabel : showLabel}`}
          accessibilityRole={CONST.ROLE.BUTTON}
          accessibilityState={{expanded: isExpanded}}
          onPress={() => setIsExpanded(expanded => !expanded)}
          testID={`${testID}-toggle`}
          style={[styles.p3, styles.flexRow, styles.alignItemsCenter]}>
          <StackedAvatars
            avatars={getStackedPeople(requests)
              .slice(0, MAX_STACKED_AVATARS)
              .map(({userID, photoUrl}) => ({id: userID ?? '', photoUrl}))}
            size={variables.avatarSizeNormal}
            overlap={STACKED_AVATAR_OVERLAP}
            ringColor={theme.cardSoftBG}
          />
          <View style={[styles.flex1, styles.ml3, styles.mr2]}>
            <Text
              style={[
                styles.textLabelSupporting,
                styles.textStrong,
                styles.mb1,
              ]}
              numberOfLines={1}>
              {countText}
            </Text>
            <Text numberOfLines={1}>{names.join(', ')}</Text>
          </View>
          <Icon
            src={isExpanded ? KirokuIcons.ArrowUp : KirokuIcons.DownArrow}
            width={variables.iconSizeSmall}
            height={variables.iconSizeSmall}
            fill={theme.icon}
          />
        </PressableWithFeedback>
        {isExpanded
          ? requests.map(request => (
              <React.Fragment key={request.id}>
                <View style={[styles.mh3, styles.borderTop]} />
                {renderRow(request)}
              </React.Fragment>
            ))
          : null}
      </>
    );
  };

  return (
    <View style={[styles.mt2, styles.cardSoftBG, styles.br3]} testID={testID}>
      {requests.length === 1 ? renderRow(requests[0]) : renderStack()}
      {errorText ? (
        <Text
          style={[
            styles.textLabelSupporting,
            styles.textDanger,
            styles.ph3,
            styles.pb3,
          ]}
          testID={`${testID}-error`}>
          {errorText}
        </Text>
      ) : null}
    </View>
  );
}

HomeRequestCard.displayName = 'HomeRequestCard';

export default HomeRequestCard;
export type {HomeRequest};
