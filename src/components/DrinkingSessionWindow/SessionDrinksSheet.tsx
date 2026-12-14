import React, {useRef} from 'react';
import type {ComponentRef} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Modal from '@components/Modal';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import SessionDrinkRow from './SessionDrinkRow';

/** The sheet never covers more of the screen than this share of its height. */
const MAX_HEIGHT_RATIO = 0.88;

type SessionDrinksSheetProps = {
  /** Whether the sheet is open */
  isVisible: boolean;

  /** Every drink of the session, oldest first */
  entries: SessionEntryWithId[];

  /** The timezone the drinks' times are shown in: the session's */
  timezone: SelectedTimezone;

  /** Close the sheet */
  onClose: () => void;

  /** Called with the drink whose row was tapped */
  onDrinkPress: (entry: SessionEntryWithId) => void;

  /** Called once the sheet has finished closing */
  onModalHide?: () => void;
};

/**
 * Every drink of the session, in the order it happened. The session screen
 * only keeps the newest few in sight; this is where the rest are.
 *
 * A tap on a drink is the one thing a row does here. Whoever opens the sheet
 * decides where that leads (the drink's own sheet, once this one is gone).
 * There is no swipe to remove: the offer to undo lives on the screen under
 * this sheet, where it could not be seen.
 */
function SessionDrinksSheet({
  isVisible,
  entries,
  timezone,
  onClose,
  onDrinkPress,
  onModalHide,
}: SessionDrinksSheetProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const listRef = useRef<ComponentRef<typeof ScrollView>>(null);

  return (
    <Modal
      isVisible={isVisible}
      onClose={onClose}
      onModalHide={onModalHide}
      type={CONST.MODAL.MODAL_TYPE.BOTTOM_DOCKED}
      shouldUseGlassBackground>
      <View
        style={[
          styles.pt3,
          styles.pb5,
          {maxHeight: windowHeight * MAX_HEIGHT_RATIO},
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
        {/* Oldest first, as on the screen, so a long night opens at its
            newest end: the drinks just past the ones the screen shows. */}
        <ScrollView
          ref={listRef}
          onContentSizeChange={() =>
            listRef.current?.scrollToEnd({animated: false})
          }>
          {entries.map(entry => (
            <SessionDrinkRow
              key={entry.id}
              entry={entry}
              timezone={timezone}
              onPress={() => onDrinkPress(entry)}
              testID={`session-drinks-entry-${entry.id}`}
            />
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

SessionDrinksSheet.displayName = 'SessionDrinksSheet';

export default SessionDrinksSheet;
export type {SessionDrinksSheetProps};
