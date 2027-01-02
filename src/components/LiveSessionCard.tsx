import {useCallback, useEffect, useRef, useState} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import {useFocusEffect} from '@react-navigation/native';
import {useFirebase} from '@context/global/FirebaseContext';
import useAddDrinks from '@hooks/useAddDrinks';
import useAppFocusEvent from '@hooks/useAppFocusEvent';
import useDrinkProfile from '@hooks/useDrinkProfile';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useUsualDrinks from '@hooks/useUsualDrinks';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import {getSessionDisplayName} from '@libs/SessionName';
import {rankQuickAdd} from '@libs/DrinkRanking';
import {isSchemaV2Session} from '@libs/SessionEntries';
import {getLatestServings} from '@libs/ServingHistory';
import {getQuickAddServing, getServingOverrides} from '@libs/SessionCapture';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkKey} from '@src/types/onyx';
import Text from './Text';
import {PressableWithFeedback} from './Pressable';
import * as KirokuIcons from './Icon/KirokuIcons';
import Icon from './Icon';
import ElapsedTime from './ElapsedTime';
import ScrollView from './ScrollView';

const CHEVRON_SIZE = 16;
const QUICK_ADD_ICON_SIZE = 22;
const QUICK_ADD_PLUS_SIZE = 16;

/**
 * The top of Home while a session is live: how long it has been running, the
 * units so far, and one-tap adds for every drink type, the most likely first
 * (`rankQuickAdd`): the drink logged last in this session sits at the front and
 * the rest follow the user's habits for the time of day the session started.
 *
 * The row keeps its order while it is on screen, so a chip never moves from
 * under the user's finger; it is re-ranked only when Home comes back into view
 * (focus, the app returning to the foreground), when a new session starts and
 * when the user's pick of usual drinks has loaded. A pick changed on another
 * device waits for one of those.
 *
 * With `FIRST_RUN_SETUP` on, a tap logs the serving the session screen would
 * offer (`getQuickAddServing`), wherever that screen has servings. Otherwise
 * it names none, which reads as the type's default.
 *
 * Tapping the card opens the live session. It reads the live buffer itself, so
 * a quick-add re-renders this card, not Home, and the timer ticks inside
 * `ElapsedTime` only.
 */
function LiveSessionCard() {
  const styles = useThemeStyles();
  const dayStartHour = useOwnDayStartHour();
  const theme = useTheme();
  const {translate} = useLocalize();
  const [session] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const preferences = useCurrentUserPreferences();
  const addDrinks = useAddDrinks(session);
  const drinkProfile = useDrinkProfile();
  const usualDrinks = useUsualDrinks();
  const drinkingSessions = useCurrentUserDrinkingSessions();
  const {auth} = useFirebase();
  const isFirstRunSetupEnabled = useFeatureFlag('FIRST_RUN_SETUP');
  // Only a schema 2 session has entries, which is where a serving is kept.
  const hasServings = isSchemaV2Session(session);

  // The re-rank triggers read the latest inputs through a ref, so they don't
  // re-run on every tap (each tap changes `session`).
  const rankInputs = useRef({drinkProfile, session});
  useEffect(() => {
    rankInputs.current = {drinkProfile, session};
  });
  const [quickAddKeys, setQuickAddKeys] = useState<DrinkKey[]>(() =>
    rankQuickAdd(drinkProfile, session),
  );
  const reRank = useCallback(() => {
    const inputs = rankInputs.current;
    setQuickAddKeys(rankQuickAdd(inputs.drinkProfile, inputs.session));
  }, []);
  useFocusEffect(reRank);
  useAppFocusEvent(reRank);
  const sessionID = session?.id;
  const hasPick = usualDrinks !== undefined;
  useEffect(() => {
    reRank();
  }, [sessionID, hasPick, reRank]);

  if (!session?.ongoing) {
    return null;
  }

  const quickAdd = (drinkKey: DrinkKey) => {
    if (!isFirstRunSetupEnabled || !hasServings) {
      addDrinks(drinkKey, 1);
      return;
    }
    // Read on the tap and not on every render: it walks the whole list.
    const latestElsewhere = getLatestServings(
      drinkingSessions,
      auth?.currentUser?.uid,
      session.id,
    );
    const serving = getQuickAddServing(
      session,
      drinkKey,
      latestElsewhere[drinkKey],
      usualDrinks,
    );
    addDrinks(drinkKey, 1, getServingOverrides(drinkKey, serving));
  };

  const totalUnits = DSUtils.calculateTotalUnits(
    session,
    preferences?.drinks_to_units,
    true,
  );

  return (
    <View style={[styles.mt2, styles.cardSoftBG, styles.br3]}>
      <PressableWithFeedback
        accessibilityLabel={translate('homeScreen.liveSessionCard.a11y', {
          unitCount: totalUnits,
        })}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={() => DS.navigateToOngoingSessionScreen()}
        testID="live-session-card"
        style={[
          styles.p3,
          styles.flexRow,
          styles.alignItemsCenter,
          styles.justifyContentBetween,
        ]}>
        <View style={styles.flexShrink1}>
          <View style={[styles.flexRow, styles.alignItemsCenter, styles.mb1]}>
            <View style={[styles.mr2, styles.liveDot]} />
            <Text
              style={[
                styles.textLabelSupporting,
                styles.textStrong,
                styles.textDanger,
              ]}
              numberOfLines={1}>
              {translate('homeScreen.liveSessionCard.label')}
            </Text>
            {/* The session's name (RFC §9), after the live badge. */}
            <Text
              style={[
                styles.textLabelSupporting,
                styles.ml2,
                styles.flexShrink1,
              ]}
              numberOfLines={1}
              testID="live-session-card-name">
              {getSessionDisplayName(session, dayStartHour)}
            </Text>
          </View>
          <View style={[styles.flexRow, styles.alignItemsBaseline]}>
            <ElapsedTime
              startTime={session.start_time}
              style={styles.textHeadlineH2}
              testID="live-session-card-elapsed"
            />
            <Text
              style={[styles.textSupporting, styles.ml3]}
              numberOfLines={1}
              testID="live-session-card-units">
              {translate('homeScreen.liveSessionCard.units', {
                unitCount: totalUnits,
              })}
            </Text>
          </View>
        </View>
        <View style={[styles.flexRow, styles.alignItemsCenter, styles.ml2]}>
          <Text style={[styles.textStrong, styles.mr1, styles.textDanger]}>
            {translate('homeScreen.liveSessionCard.open')}
          </Text>
          <Icon
            src={KirokuIcons.ArrowRight}
            width={CHEVRON_SIZE}
            height={CHEVRON_SIZE}
            fill={theme.danger}
          />
        </View>
      </PressableWithFeedback>
      <View style={[styles.flexRow, styles.alignItemsCenter, styles.pb3]}>
        {/* Said once for the whole row instead of on every chip: a tap adds. */}
        <View style={[styles.pl3, styles.pr2]}>
          <Icon
            src={KirokuIcons.Plus}
            width={QUICK_ADD_PLUS_SIZE}
            height={QUICK_ADD_PLUS_SIZE}
            fill={theme.textSupporting}
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.flex1}
          contentContainerStyle={[styles.gap2, styles.pr3]}
          testID="live-session-card-quick-add">
          {quickAddKeys.map(drinkKey => {
            const drinkName = translate(findDrinkNameTranslationKey(drinkKey));
            const icon = DrinkData.find(drink => drink.key === drinkKey)?.icon;
            return (
              <PressableWithFeedback
                key={drinkKey}
                accessibilityLabel={translate(
                  'homeScreen.liveSessionCard.addDrink',
                  {drinkName},
                )}
                accessibilityRole={CONST.ROLE.BUTTON}
                onPress={() => quickAdd(drinkKey)}
                testID={`live-session-card-add-${drinkKey}`}
                wrapperStyle={styles.liveSessionCardQuickAddWrapper}
                style={[
                  styles.alignItemsCenter,
                  styles.justifyContentCenter,
                  styles.pv2,
                  styles.ph1,
                  styles.liveSessionCardQuickAdd,
                ]}>
                {!!icon && (
                  <Icon
                    src={icon}
                    width={QUICK_ADD_ICON_SIZE}
                    height={QUICK_ADD_ICON_SIZE}
                    fill={theme.text}
                  />
                )}
                {/* Small beer and beer share an icon, so the name disambiguates. */}
                <Text style={[styles.textMicro, styles.mt1]} numberOfLines={1}>
                  {drinkName}
                </Text>
              </PressableWithFeedback>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

LiveSessionCard.displayName = 'LiveSessionCard';

export default LiveSessionCard;
