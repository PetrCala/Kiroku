import React, {useLayoutEffect, useRef, useState} from 'react';
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  // eslint-disable-next-line no-restricted-imports
  ScrollView as RNScrollView,
} from 'react-native';
import {View} from 'react-native';
import {useReducedMotion} from 'react-native-reanimated';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {
  PressableWithFeedback,
  PressableWithoutFeedback,
} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import type {FriendSuggestionsState} from '@hooks/useFriendSuggestions';
import useLocalize from '@hooks/useLocalize';
import useMissingProfiles from '@hooks/useMissingProfiles';
import useSteadyPress from '@hooks/useSteadyPress';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {hasHoverSupport} from '@libs/DeviceCapabilities';
import type {SuggestedPerson} from '@libs/FriendSuggestions';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import * as Friends from '@userActions/Friends';
import * as FriendSuggestions from '@userActions/FriendSuggestions';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import FindFriendsCard from './FindFriendsCard';
import FriendSuggestionCard from './FriendSuggestionCard';
import FriendSuggestionsMenu from './FriendSuggestionsMenu';

/** From one card's edge to the next one's. */
const CARD_STEP =
  variables.friendSuggestionsCardWidth + variables.friendSuggestionsCardGap;

/** How many cards an arrow moves the row by. */
const CARDS_PER_ARROW = 2;

const SCROLL_EVENT_THROTTLE = 16;

/** As on the cards of the feed. */
const MENU_ICON_SIZE = 16;

type FriendSuggestionsRowProps = Omit<FriendSuggestionsState, 'people'> & {
  /** At least one */
  people: FriendSuggestionsState['people'];
};

/**
 * "People you may know": a heading and a strip of cards that scrolls sideways
 * to both edges of the screen (docs/friend-suggestions.md, 5). Whoever draws it
 * holds what has to outlive it (`useFriendSuggestions`), as a list unmounts what
 * scrolls away.
 */
function FriendSuggestionsRow({
  people,
  getOffset,
  onScrolled,
  onUse,
}: FriendSuggestionsRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const isReducedMotion = useReducedMotion();
  const scrollRef = useRef<RNScrollView>(null);
  // The arrows are for a mouse, which can't drag the row. They need to know
  // whether there's more than fits, and which end it's at. That changes with the
  // people too, not only when it's scrolled.
  const hasMouse = hasHoverSupport();
  const [offset, setOffset] = useState(getOffset);
  const [visibleWidth, setVisibleWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const hasArrows = hasMouse && contentWidth > visibleWidth;
  const isAtStart = offset < 1;
  const isAtEnd = offset + visibleWidth > contentWidth - 1;
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const pressIfSteady = useSteadyPress(
    people.map(({userID}) => userID).join(','),
  );
  useMissingProfiles(people.flatMap(({friendIDs}) => friendIDs));

  // Back to where it was before the list unmounted it.
  const getOffsetRef = useRef(getOffset);
  useLayoutEffect(() => {
    const x = getOffsetRef.current();
    if (x === 0) {
      return;
    }
    scrollRef.current?.scrollTo({x, animated: false});
  }, []);

  const onScroll = ({nativeEvent}: NativeSyntheticEvent<NativeScrollEvent>) => {
    const {x} = nativeEvent.contentOffset;
    // Without a mouse nothing here is drawn from it.
    if (hasMouse) {
      setOffset(x);
    }
    onScrolled(x);
  };

  const scrollByCards = (count: number) => {
    const cards = Math.round(getOffset() / CARD_STEP) + count;
    scrollRef.current?.scrollTo({
      x: Math.max(0, cards * CARD_STEP),
      animated: !isReducedMotion,
    });
  };

  const open = (userID: UserID) =>
    pressIfSteady(() => {
      onUse();
      Navigation.navigate(ROUTES.PROFILE.getRoute(userID));
    });
  const add = ({userID, suggestion}: SuggestedPerson) =>
    pressIfSteady(() => {
      onUse();
      FriendSuggestions.askSuggestedPerson(userID, suggestion);
    });
  const dismiss = (userID: UserID, hasFailed: boolean) =>
    pressIfSteady(() => {
      onUse();
      FriendSuggestions.dismissSuggestedPerson(userID);
      if (hasFailed) {
        // The request that never got there goes with the card.
        Friends.clearFriendActionError(
          userID,
          CONST.RED_BRICK_ROAD_PENDING_ACTION.ADD,
        );
      }
    });

  return (
    <View testID="friend-suggestions">
      <View style={styles.friendSuggestionsHeading}>
        <Text style={styles.friendSuggestionsTitle} accessibilityRole="header">
          {translate('friendSuggestions.title')}
        </Text>
        {hasArrows ? (
          <>
            <PressableWithFeedback
              accessibilityLabel={translate('friendSuggestions.showPrevious')}
              accessibilityRole={CONST.ROLE.BUTTON}
              style={styles.friendSuggestionsArrow}
              disabled={isAtStart}
              fullDisabled={isAtStart}
              disabledStyle={styles.buttonOpacityDisabled}
              onPress={() => scrollByCards(-CARDS_PER_ARROW)}
              testID="friend-suggestions-previous">
              <Icon
                src={KirokuIcons.BackArrow}
                width={variables.iconSizeSmall}
                height={variables.iconSizeSmall}
                fill={theme.icon}
              />
            </PressableWithFeedback>
            <PressableWithFeedback
              accessibilityLabel={translate('friendSuggestions.showNext')}
              accessibilityRole={CONST.ROLE.BUTTON}
              style={styles.friendSuggestionsArrow}
              disabled={isAtEnd}
              fullDisabled={isAtEnd}
              disabledStyle={styles.buttonOpacityDisabled}
              onPress={() => scrollByCards(CARDS_PER_ARROW)}
              testID="friend-suggestions-next">
              <Icon
                src={KirokuIcons.ArrowRight}
                width={variables.iconSizeSmall}
                height={variables.iconSizeSmall}
                fill={theme.icon}
              />
            </PressableWithFeedback>
          </>
        ) : null}
        <PressableWithoutFeedback
          accessibilityLabel={translate('friendSuggestions.menu.open')}
          accessibilityRole={CONST.ROLE.BUTTON}
          style={styles.iconTouchTarget}
          onPress={() => setIsMenuVisible(true)}
          testID="friend-suggestions-menu">
          <Icon
            src={KirokuIcons.ThreeDots}
            width={MENU_ICON_SIZE}
            height={MENU_ICON_SIZE}
            fill={theme.icon}
          />
        </PressableWithoutFeedback>
      </View>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={CARD_STEP}
        decelerationRate="fast"
        onLayout={({nativeEvent}) => setVisibleWidth(nativeEvent.layout.width)}
        onContentSizeChange={setContentWidth}
        onScroll={onScroll}
        scrollEventThrottle={SCROLL_EVENT_THROTTLE}
        contentContainerStyle={styles.friendSuggestionsCards}
        testID="friend-suggestions-scroll">
        {people.map(person => (
          <FriendSuggestionCard
            key={person.userID}
            person={person}
            onOpen={open}
            onAdd={add}
            onDismiss={dismiss}
          />
        ))}
        <FindFriendsCard
          onPress={() => {
            onUse();
            Navigation.navigate(
              ROUTES.SOCIAL_ADD_FRIENDS.getRoute(CONST.ADD_FRIENDS_TAB.SEARCH),
            );
          }}
        />
      </ScrollView>
      <FriendSuggestionsMenu
        isVisible={isMenuVisible}
        onClose={() => setIsMenuVisible(false)}
        onHide={() => {
          onUse();
          FriendSuggestions.snoozeFriendSuggestions();
        }}
        onOpenSettings={() => {
          onUse();
          Navigation.navigate(ROUTES.SETTINGS_PRIVACY);
        }}
      />
    </View>
  );
}

FriendSuggestionsRow.displayName = 'FriendSuggestionsRow';

export default FriendSuggestionsRow;
