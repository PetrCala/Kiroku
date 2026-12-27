import React, {useState} from 'react';
import type {LayoutChangeEvent} from 'react-native';
import {View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {formatDayStartHour} from '@libs/DayBoundaryPreview';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {DrinkingSessionList, Preferences} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import DayBoundaryEffect from './DayBoundaryEffect';
import DayBoundaryPicker from './DayBoundaryPicker';
import DayBoundaryPreview from './DayBoundaryPreview';

type DayBoundaryIntroContentProps = {
  /** The signed-in user */
  userID: UserID;

  /** Their preferences */
  preferences: Preferences;

  /** Their own sessions */
  sessions: DrinkingSessionList | undefined;

  /** They chose this hour */
  onConfirm: (hour: DayStartHour) => void;

  /** They closed it without a choice */
  onClose: () => void;
};

/** The smallest space under the button on a phone without a home bar. */
const MIN_BOTTOM_SPACE = 20;

/** The picture takes the height that's left, and it needs this much of it. */
const MIN_PREVIEW_HEIGHT = 200;
const MAX_PREVIEW_HEIGHT = 320;

const CLOSE_ICON_SIZE = 20;

const {MIDNIGHT, SUGGESTED_HOUR} = CONST.DAY_BOUNDARY;

/**
 * What's in `DayBoundaryIntro`. It's a component of its own because the popup is
 * a new one each time it opens: at the proposed hour, with the line sliding to it
 * from midnight, which is the hour that counts for somebody who hasn't chosen.
 */
function DayBoundaryIntroContent({
  userID,
  preferences,
  sessions,
  onConfirm,
  onClose,
}: DayBoundaryIntroContentProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const insets = useSafeAreaInsets();
  // On a desktop browser this is the width of the app's frame, not the window.
  const {windowWidth: appWidth} = useWindowDimensions();
  const [hour, setHour] = useState<DayStartHour>(SUGGESTED_HOUR);
  const [heightOverFooter, setHeightOverFooter] = useState<number | null>(null);
  const [body, setBody] = useState({width: 0, height: 0});

  const heightLeft =
    heightOverFooter === null
      ? MAX_PREVIEW_HEIGHT
      : heightOverFooter - insets.top - body.height;
  const isPreviewShown = heightLeft >= MIN_PREVIEW_HEIGHT;

  // The tallest it has been, because some hours take a line more than others and
  // the picture would jump with them.
  const onBodyLayout = (event: LayoutChangeEvent) => {
    const {width, height} = event.nativeEvent.layout;
    setBody(before =>
      before.width === width && before.height >= height
        ? before
        : {width, height},
    );
  };

  return (
    <View style={[styles.introScreen, StyleUtils.getMaximumWidth(appWidth)]}>
      <PressableWithFeedback
        accessibilityLabel={translate('common.close')}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={onClose}
        wrapperStyle={[
          styles.dayBoundaryIntroClose,
          StyleUtils.getTop(insets.top),
        ]}
        style={styles.iconTouchTarget}
        testID="day-boundary-intro-close">
        <Icon
          src={KirokuIcons.Close}
          width={CLOSE_ICON_SIZE}
          height={CLOSE_ICON_SIZE}
          fill={theme.icon}
        />
      </PressableWithFeedback>
      <View
        style={styles.flex1}
        onLayout={(event: LayoutChangeEvent) =>
          setHeightOverFooter(event.nativeEvent.layout.height)
        }
        testID="day-boundary-intro-over-footer">
        {isPreviewShown ? (
          <DayBoundaryPreview
            sessions={sessions}
            preferences={preferences}
            hour={hour}
            openFrom={MIDNIGHT}
            height={Math.min(heightLeft, MAX_PREVIEW_HEIGHT)}
            topInset={insets.top}
            clearance={variables.touchTargetSize}
          />
        ) : (
          <View
            style={StyleUtils.getHeight(insets.top + variables.touchTargetSize)}
          />
        )}
        <ScrollView style={styles.flex1}>
          <View
            style={[styles.ph5, styles.pt5, styles.pb2]}
            onLayout={onBodyLayout}
            testID="day-boundary-intro-body">
            <Text role={CONST.ROLE.HEADING} style={styles.textHeadlineH1}>
              {translate('dayBoundary.title')}
            </Text>
            <Text style={[styles.introText, styles.mt2, styles.mb4]}>
              {translate('dayBoundary.text')}
            </Text>
            <DayBoundaryPicker hour={hour} onChange={setHour} />
            <View style={styles.mt3}>
              <DayBoundaryEffect
                userID={userID}
                sessions={sessions}
                from={MIDNIGHT}
                to={hour}
              />
            </View>
          </View>
        </ScrollView>
      </View>
      <View
        style={[
          styles.ph5,
          styles.pt4,
          styles.gap3,
          StyleUtils.getPaddingBottom(
            Math.max(insets.bottom, MIN_BOTTOM_SPACE),
          ),
        ]}>
        <Text style={styles.mutedTextLabel}>
          {translate('dayBoundary.footnote')}
        </Text>
        <Button
          large
          success
          pressOnEnter
          text={
            hour === MIDNIGHT
              ? translate('dayBoundary.keepMidnight')
              : translate('dayBoundary.confirm', {
                  hour: formatDayStartHour(hour),
                })
          }
          onPress={() => onConfirm(hour)}
          testID="day-boundary-intro-confirm"
        />
      </View>
    </View>
  );
}

DayBoundaryIntroContent.displayName = 'DayBoundaryIntroContent';

export default DayBoundaryIntroContent;
