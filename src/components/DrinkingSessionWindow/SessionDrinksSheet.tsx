import React, {useEffect, useRef} from 'react';
import type {ComponentRef} from 'react';
import {View} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Modal from '@components/Modal';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import type {RoundProfiles} from '@hooks/useRoundProfiles';
import {getItemTime} from '@libs/SessionRounds';
import type {SessionListItem} from '@libs/SessionRounds';
import CONST from '@src/CONST';
import type {SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import SessionListRow from './SessionListRow';
import SessionUndoToast from './SessionUndoToast';
import type {UndoOffer} from './useSessionUndo';

/** The sheet never covers more of the screen than this share of its height. */
const MAX_HEIGHT_RATIO = 0.88;

/** When the drink or round an undo puts back was, if it puts one back. */
function getRestoredTime(offer: UndoOffer): number | undefined {
  if (offer.kind === 'drinkRemoved' || offer.kind === 'joinedRoundRemoved') {
    return offer.entry.ts;
  }
  return offer.kind === 'roundRemoved' ? offer.round.drink.ts : undefined;
}

type SessionDrinksSheetProps = {
  /** Whether the sheet is open */
  isVisible: boolean;

  /** Every drink and round of the session, oldest first */
  items: SessionListItem[];

  /** The timezone the drinks' times are shown in: the session's */
  timezone: SelectedTimezone;

  /** Close the sheet */
  onClose: () => void;

  /** Called with the row that was tapped */
  onItemPress: (item: SessionListItem) => void;

  /** Called with the row that was swiped away */
  onItemRemove: (item: SessionListItem) => void;

  /** What the user can take back now, or `null` when there is nothing to */
  undoOffer: UndoOffer | null;

  /** Take it back */
  onUndo: (offer: UndoOffer) => void;

  /** Called once the sheet has finished closing */
  onModalHide?: () => void;

  /**
   * The whole shared session, when the session is shared. A drink that isn't
   * the user's own is only shown: it can't be opened or swiped away.
   */
  sharedSession?: SharedSession;

  /** The signed-in user */
  userID?: UserID;

  /** Whether the session is running */
  isLive?: boolean;

  /** The people behind the rounds of a joined session */
  roundProfiles?: RoundProfiles;
};

/**
 * Every drink of the session, in the order it happened. The session screen
 * only keeps the newest few in sight; this is where the rest are.
 *
 * A row does here what it does on the screen. A tap leads wherever whoever
 * opens the sheet decides (the drink's own sheet, once this one is gone), and a
 * swipe left removes the drink at once. The offer to undo that shows here, over
 * the bottom of the list: the screen under the sheet could not be seen.
 */
function SessionDrinksSheet({
  isVisible,
  items,
  timezone,
  onClose,
  onItemPress,
  onItemRemove,
  undoOffer,
  onUndo,
  onModalHide,
  sharedSession,
  userID,
  isLive = false,
  roundProfiles,
}: SessionDrinksSheetProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const listRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // The list opens at its newest end, and stays where the user has it from the
  // first removal on: taking a drink out, or putting an older one back, must
  // not move the rest out from under them.
  const keepsPlaceRef = useRef(false);

  useEffect(() => {
    if (isVisible) {
      return;
    }
    keepsPlaceRef.current = false;
  }, [isVisible]);

  return (
    <Modal
      isVisible={isVisible}
      onClose={onClose}
      onModalHide={onModalHide}
      type={CONST.MODAL.MODAL_TYPE.BOTTOM_DOCKED}
      shouldUseGlassBackground>
      {/* On Android a modal is a window of its own, outside the app's gesture
          root, so the rows' swipe needs one in here. */}
      <GestureHandlerRootView
        style={[
          styles.pt3,
          styles.pb5,
          StyleUtils.getMaximumHeight(windowHeight * MAX_HEIGHT_RATIO),
        ]}
        testID="session-drinks-sheet">
        <View
          style={[
            styles.flexRow,
            styles.alignItemsCenter,
            styles.justifyContentBetween,
            styles.ph4,
          ]}>
          <Text style={[styles.textHeadline, styles.flex1, styles.mr2]}>
            {translate('liveSessionScreen.sessionDrinksTitle')}
          </Text>
          <PressableWithFeedback
            accessibilityLabel={translate('common.close')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={onClose}
            style={styles.p2}>
            <Icon src={KirokuIcons.Close} fill={theme.icon} />
          </PressableWithFeedback>
        </View>
        <View style={styles.flexShrink1}>
          {/* Oldest first, as on the screen, so a long night opens at its
              newest end: the drinks just past the ones the screen shows. */}
          <ScrollView
            ref={listRef}
            onContentSizeChange={() => {
              if (keepsPlaceRef.current) {
                return;
              }
              listRef.current?.scrollToEnd({animated: false});
            }}>
            {items.map(item => (
              <SessionListRow
                key={item.id}
                item={item}
                timezone={timezone}
                onItemPress={onItemPress}
                onItemRemove={removed => {
                  keepsPlaceRef.current = true;
                  onItemRemove(removed);
                }}
                sharedSession={sharedSession}
                userID={userID}
                isLive={isLive}
                roundProfiles={roundProfiles}
                testIDPrefix="session-drinks-entry"
              />
            ))}
          </ScrollView>
          {/* The offer goes as the sheet does: the screen has it from then
              on. */}
          <SessionUndoToast
            offer={isVisible ? undoOffer : null}
            onUndo={offer => {
              // A drink that comes back as the newest is shown where it lands.
              const restoredTime = getRestoredTime(offer);
              keepsPlaceRef.current =
                restoredTime === undefined ||
                items.some(item => getItemTime(item) > restoredTime);
              onUndo(offer);
            }}
          />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

SessionDrinksSheet.displayName = 'SessionDrinksSheet';

export default SessionDrinksSheet;
export type {SessionDrinksSheetProps};
