import React, {useDeferredValue} from 'react';
import StatCard from '@components/Statistics/period/StatCard';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import LowerCards from './LowerCards';
import type {PeriodCardsProps} from './sections/types';
import UnitsSection from './sections/UnitsSection';

/**
 * The cards of one period. The first one changes together with the period's
 * name. The ones below follow in a second pass that gives way to a touch, so
 * going through periods quickly only draws them once it's over.
 *
 * What's deferred is all of them as one element. Whatever they show and open
 * until the second pass is then still about one and the same period.
 */
function PeriodCards(props: PeriodCardsProps) {
  const {
    ledger,
    period,
    summary,
    options,
    compared,
    isComparisonPending,
    tones,
    words,
    chartKey,
    onOpenSessions,
  } = props;
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  /* eslint-disable react/jsx-props-no-spreading -- the same props, a pass later */
  const lowerCards = useDeferredValue(
    <LowerCards {...props} isFirstFrame={false} />,
    // Only what is above the edge of a phone when the screen opens.
    <LowerCards {...props} isFirstFrame />,
  );
  /* eslint-enable react/jsx-props-no-spreading */

  return (
    <>
      {summary.sessions === 0 ? (
        <StatCard testID="statistics-nothing-logged">
          <Text style={styles.statsText}>
            {translate('periodStatistics.nothingLogged', {
              when: words.whenPeriod(period),
            })}
          </Text>
        </StatCard>
      ) : (
        <UnitsSection
          ledger={ledger}
          period={period}
          summary={summary}
          options={options}
          words={words}
          chartKey={chartKey}
          compared={compared}
          tones={tones}
          isComparisonPending={isComparisonPending}
          onOpenSessions={onOpenSessions}
        />
      )}
      {lowerCards}
    </>
  );
}

PeriodCards.displayName = 'PeriodCards';

export default PeriodCards;
