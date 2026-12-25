import React, {useRef} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import GroupNotice from '@components/Groups/GroupNotice';
import GroupQuietLink from '@components/Groups/GroupQuietLink';
import type {LoadedGroupState} from '@components/Groups/GroupScreenLayout';
import ScrollView from '@components/ScrollView';
import PeriodBar from '@components/Statistics/period/PeriodBar';
import PeriodTabs from '@components/Statistics/period/PeriodTabs';
import StatCard from '@components/Statistics/period/StatCard';
import Text from '@components/Text';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useGroupComparison from '@hooks/useGroupComparison';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import {getCard, getPairCards} from '@libs/GroupStatistics';
import {getFriendsInGroup} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import createStatisticsWords from '@screens/Statistics/period/words';
import {setGroupStatisticsView} from '@userActions/GroupStatistics';
import * as ModalActions from '@userActions/Modal';
import type {Route} from '@src/ROUTES';
import ROUTES from '@src/ROUTES';
import type {GroupID, GroupStatisticsView} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import FigureCard from './FigureCard';
import FigureTabs from './FigureTabs';
import PairFigures from './PairFigures';
import PairSheet from './PairSheet';
import type {PairSheetRef} from './PairSheet';
import StatisticsNote from './StatisticsNote';
import StatisticsSkeleton, {
  PairSkeleton,
  StatisticsScreenSkeleton,
} from './StatisticsSkeleton';
import createGroupStatisticsWords from './words';
import type {RowText} from './words';

/** Without all of a history, because everybody's began at another time. */
const PERIOD_KINDS = [
  'week',
  'month',
  'halfYear',
  'year',
] as const satisfies ReadonlyArray<NonNullable<GroupStatisticsView['kind']>>;

/** The period stays on top while the rows scroll under it. */
const STICKY_INDICES = [1];

/** How many rows to hold a place for: no use in more than fit the screen. */
const MAX_EXPECTED_ROWS = 6;

type ComparisonProps = {
  groupID: GroupID;

  /** The group, for whoever compares statistics in it */
  state: LoadedGroupState;

  /** What the screen ends with, whatever comes of the figures */
  footer: ReactNode;
};

/**
 * Everybody's figures for one period (docs/group-statistics.md, 4). Three people
 * and more are a list, one figure at a time. Two are side by side with all of
 * them, and a row of the list opens the same for the user and that person.
 *
 * The tabs, the period and the choice of a figure stay where they are whatever
 * comes under them, so that neither a finger nor a screen reader loses its place.
 */
function Comparison({groupID, state, footer}: ComparisonProps) {
  const {group, userID, isOffline} = state;
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const {friends, blocked} = useCurrentUserData();
  const {
    people,
    today,
    isCovered,
    isLoading,
    errorKind,
    refresh,
    kind,
    figure,
    figures,
    isViewLoaded,
    period,
    reference,
    otherReference,
    context,
    goBy,
    switchReference,
  } = useGroupComparison(groupID, group, userID);
  const sheetRef = useRef<PairSheetRef>(null);

  // As many as there can be, until it's known who of them compares.
  const count =
    people?.length ??
    getFriendsInGroup(group, userID, friends, blocked).length + 1;
  const expectedRowCount = Math.min(count, MAX_EXPECTED_ROWS);
  const isPair = count === 2 && people?.at(0)?.isMe !== false;

  if (!isViewLoaded) {
    return (
      <ScrollView contentContainerStyle={styles.pb5}>
        <StatisticsScreenSkeleton rowCount={expectedRowCount} />
        {footer}
      </ScrollView>
    );
  }

  const words = createStatisticsWords({translate, preferredLocale, today});
  const {describeCard} = createGroupStatisticsWords({
    translate,
    preferredLocale,
    words,
    today,
    period,
    reference,
  });
  const periodName = words.periodName(period);
  const comparison =
    reference &&
    translate('periodStatistics.comparison.versus', {
      name: words.windowName(kind, reference.window),
    });
  const canSwitch = !!comparison && !!otherReference;
  const hasFigureTabs = figures.length > 1 && !isPair;

  const openSharing = () =>
    Navigation.navigate(ROUTES.GROUP_SHARING.getRoute(groupID));
  // From the sheet as well, which has to be gone before the next screen comes.
  const openFromPair = (route: Route) =>
    ModalActions.close(() => Navigation.navigate(route));
  const openMonth = () => openFromPair(ROUTES.GROUP_MONTH.getRoute(groupID));
  const openRow = ({userID: otherID, opens}: RowText) => {
    if (opens === 'month') {
      openMonth();
      return;
    }
    sheetRef.current?.open(otherID);
  };

  // The server can know of a choice this device hasn't heard of ("not sharing").
  // Only the group says that, so it's read again as well.
  const tryAgain = () => {
    state.refresh();
    refresh();
  };

  // Whoever compares only days has nothing to choose from, and this instead.
  const compareMore =
    figures.length > 1 ? null : (
      <GroupQuietLink
        text={translate('groups.statistics.compareMore')}
        onPress={openSharing}
        testID="group-statistics-compare-more"
      />
    );

  /** The two side by side. Whoever is gone has no cards, and so nothing here. */
  const renderPair = (otherID: UserID) => {
    const cards =
      people && isCovered ? getPairCards(people, otherID, context) : [];
    const other = people?.find(person => person.userID === otherID);
    return cards.length > 0 ? (
      <PairFigures
        otherID={otherID}
        cards={cards}
        describeCard={describeCard}
        isOtherDaysOnly={figures.length > 1 && other?.level === 'days'}
        onOpenMonth={openMonth}
        onOpen={openFromPair}
      />
    ) : null;
  };

  const renderPeople = () => {
    const otherID = people?.at(1)?.userID;
    if (!people || !isCovered) {
      return null;
    }
    if (isPair && otherID) {
      return (
        <>
          {renderPair(otherID)}
          {compareMore}
        </>
      );
    }
    return (
      <>
        <FigureCard
          card={describeCard(getCard(figure, people, context))}
          onOpenRow={openRow}
        />
        {people.length < 2 && (
          <Text
            style={[styles.statsText, styles.statsAfterword]}
            testID="group-statistics-only-you">
            {translate('groups.statistics.onlyYou')}
          </Text>
        )}
        <StatisticsNote hasUnits={figure === 'units'} />
        {compareMore}
      </>
    );
  };

  const renderContent = () => {
    if (isLoading) {
      return isPair ? (
        <PairSkeleton />
      ) : (
        <StatisticsSkeleton figure={figure} rowCount={expectedRowCount} />
      );
    }
    const title = isPair
      ? undefined
      : translate(`groups.statistics.cards.${figure}`);
    // By the connection and not by the error, which is "offline" as well for a
    // request that got nowhere with one. That can be tried again.
    if (!isCovered && isOffline) {
      return (
        <StatCard title={title} testID="group-statistics-offline">
          <Text style={styles.statsText}>
            {translate('groups.statistics.offline')}
          </Text>
        </StatCard>
      );
    }
    if (!isCovered) {
      return (
        <StatCard title={title} testID="group-statistics-failed">
          <Text style={styles.statsText}>
            {translate(
              // The text for "not sharing" is about the month, and the one for
              // "offline" would send somebody to look for a connection they have.
              !errorKind ||
                errorKind === 'not_sharing' ||
                errorKind === 'offline'
                ? 'groups.statistics.failed'
                : getGroupErrorTextPath(errorKind, 'groups.statistics.failed'),
            )}
          </Text>
          <Button
            medium
            text={translate('groups.tryAgain')}
            onPress={tryAgain}
            style={[styles.alignSelfStart, styles.mt2]}
            innerStyles={styles.groupCardButton}
            testID="group-statistics-retry"
          />
        </StatCard>
      );
    }
    return (
      <>
        {renderPeople()}
        {!!errorKind && !isOffline && (
          <GroupNotice
            text={translate('groups.statistics.failedToRefresh')}
            style={styles.groupStatisticsNotice}
            action={{
              text: translate('groups.tryAgain'),
              onPress: tryAgain,
              testID: 'group-statistics-retry',
            }}
            testID="group-statistics-failed-to-refresh"
          />
        )}
      </>
    );
  };

  return (
    <>
      <ScrollView
        stickyHeaderIndices={STICKY_INDICES}
        contentContainerStyle={styles.pb5}
        testID="group-statistics-scroll">
        <PeriodTabs
          tabs={PERIOD_KINDS.map(one => ({
            kind: one,
            text: translate(`periodStatistics.kinds.${one}`),
          }))}
          selected={kind}
          onSelect={next => setGroupStatisticsView({kind: next})}
          accessibilityLabel={translate('periodStatistics.kinds.label')}
        />
        <PeriodBar
          name={periodName}
          listAccessibilityLabel={periodName}
          comparison={comparison}
          onSwitchComparison={otherReference ? switchReference : undefined}
          switchAccessibilityLabel={
            otherReference
              ? translate('periodStatistics.comparison.switchTo', {
                  name: words.windowName(kind, otherReference.window),
                })
              : undefined
          }
          onPrevious={() => goBy(-1)}
          onNext={() => goBy(1)}
          canGoPrevious={period.hasPrevious}
          canGoNext={period.hasNext}
          hasArrows
        />
        <View
          // The cards may reach under the lower part of the switch: nothing on
          // top of them can be pressed. The choice of a figure can.
          style={
            canSwitch && !hasFigureTabs ? styles.statsCardsUnderSwitch : null
          }>
          {!!hasFigureTabs && (
            <FigureTabs
              figures={figures}
              selected={figure}
              onSelect={next => setGroupStatisticsView({figure: next})}
              isUnderSwitch={canSwitch}
            />
          )}
          {renderContent()}
          {footer}
        </View>
      </ScrollView>
      <PairSheet
        ref={sheetRef}
        periodName={periodName}
        comparison={comparison}
        // On the screen itself where there are only two.
        renderPair={otherID => (isPair ? null : renderPair(otherID))}
      />
    </>
  );
}

Comparison.displayName = 'Comparison';

export default Comparison;
