import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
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
import CONST from '@src/CONST';
import type {SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import RoundPeople from './RoundPeople';
import ServingStepper from './ServingStepper';

const ABSENT_ICON_SIZE = 18;
/** The sheet never covers more of the screen than this share of its height. */
const MAX_HEIGHT_RATIO = 0.88;

type AbsentDrinksStepProps = {
  /** Who at the table gets a drink, the user first */
  targetIDs: UserID[];

  /** How many more drinks a round logs, for people who aren't here yet */
  absentCount: number;

  /** Called with a new number of them */
  onAbsentCountChange: (count: number) => void;

  /** The drink's name, as the sheet's title has it */
  drinkName: string;

  /** Log the round, from the sheet */
  onLogRound: () => void;

  /** The shared session, for the people's names and faces */
  sharedSession: SharedSession | undefined;

  /** The signed-in user */
  userID: UserID | undefined;

  /** Whether the control continues the Round button, or stands alone */
  isAttached: boolean;
};

/**
 * The `'step'` way to log a drink for someone who hasn't joined yet (contract
 * 2.6): how many people the round is for on top of those at the table. Their
 * drinks go out with the round as nobody's, and wait to be claimed.
 *
 * The control only opens the sheet where the number is set, so a tap that
 * misses Round logs nothing. The number stays for the next rounds, in sight,
 * because someone who is late misses more than one.
 */
function AbsentDrinksStep({
  targetIDs,
  absentCount,
  onAbsentCountChange,
  drinkName,
  onLogRound,
  sharedSession,
  userID,
  isAttached,
}: AbsentDrinksStepProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const [isSheetVisible, setIsSheetVisible] = useState(false);

  const maxCount = CONST.SHARED_SESSION.MAX_MEMBERS - targetIDs.length;
  const closeSheet = () => setIsSheetVisible(false);

  return (
    <>
      <PressableWithFeedback
        accessibilityLabel={translate('sharedSessionTable.notHereYetLabel', {
          count: absentCount,
        })}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={() => setIsSheetVisible(true)}
        style={
          isAttached ? styles.absentStepAttached : styles.absentStepStandalone
        }
        testID="session-round-absent">
        {absentCount > 0 ? (
          <Text style={styles.roundButtonCount}>{`+${absentCount}`}</Text>
        ) : (
          <Icon
            src={KirokuIcons.AddUser}
            width={ABSENT_ICON_SIZE}
            height={ABSENT_ICON_SIZE}
            fill={theme.icon}
          />
        )}
      </PressableWithFeedback>
      <Modal
        isVisible={isSheetVisible}
        onClose={closeSheet}
        type={CONST.MODAL.MODAL_TYPE.BOTTOM_DOCKED}
        shouldUseGlassBackground>
        <View
          style={[
            styles.pt3,
            styles.pb5,
            {maxHeight: windowHeight * MAX_HEIGHT_RATIO},
          ]}
          testID="round-sheet">
          <View
            style={[
              styles.flexRow,
              styles.alignItemsCenter,
              styles.justifyContentBetween,
              styles.ph4,
            ]}>
            <Text style={[styles.textHeadline, styles.flex1, styles.mr2]}>
              {translate('sharedSessionTable.roundSheetTitle', {
                drink: drinkName,
              })}
            </Text>
            <PressableWithFeedback
              accessibilityLabel={translate('common.close')}
              accessibilityRole={CONST.ROLE.BUTTON}
              onPress={closeSheet}
              style={styles.p2}>
              <Icon src={KirokuIcons.Close} fill={theme.icon} />
            </PressableWithFeedback>
          </View>
          <ScrollView contentContainerStyle={styles.ph4}>
            <Text style={styles.captureSheetLabel}>
              {translate('sharedSessionTable.atTheTable', {
                count: targetIDs.length,
              })}
            </Text>
            <RoundPeople
              memberIDs={targetIDs}
              unclaimedCount={0}
              sharedSession={sharedSession}
              userID={userID}
            />
            <View style={[styles.flexRow, styles.mt4]}>
              <ServingStepper
                label={translate('sharedSessionTable.notHereYet')}
                value={String(absentCount)}
                decreaseLabel={translate('sharedSessionTable.oneFewer')}
                increaseLabel={translate('sharedSessionTable.oneMore')}
                onDecrease={
                  absentCount > 0
                    ? () => onAbsentCountChange(absentCount - 1)
                    : undefined
                }
                onIncrease={
                  absentCount < maxCount
                    ? () => onAbsentCountChange(absentCount + 1)
                    : undefined
                }
                testID="round-absent"
              />
            </View>
            <Text style={styles.sharedDrinkNote}>
              {translate('sharedSessionTable.notHereYetNote')}
            </Text>
            <Button
              large
              success
              style={styles.mt4}
              text={translate('sharedSessionTable.logRoundFor', {
                count: targetIDs.length + absentCount,
              })}
              onPress={() => {
                closeSheet();
                onLogRound();
              }}
              testID="round-sheet-log"
            />
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

AbsentDrinksStep.displayName = 'AbsentDrinksStep';

export default AbsentDrinksStep;
export type {AbsentDrinksStepProps};
