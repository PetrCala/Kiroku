import React, {useState} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {RecapDensity} from './recapDensity';
import RecapHeading from './RecapHeading';

/** Less than this out of sight isn't worth a fade. */
const FADE_THRESHOLD = 2;

type RecapSummaryProps = {
  /** "8 drinks · 8 units" */
  total: string;

  /** What was there before the recap */
  logged: {label: string; value: string};

  /** What the recap added, a line for every stretch. Empty for nothing. */
  added: string[];

  /** "about 01:20, with your last drink" */
  end: string;

  /** "Saving ends the session about 01:20, not now." */
  saving: string;

  density: RecapDensity;
};

type SummaryRowProps = {
  label: string;
  children: ReactNode;
  hasBorder?: boolean;
  density: RecapDensity;
  testID: string;
};

function SummaryRow({
  label,
  children,
  hasBorder = false,
  density: {isNarrow, isShort},
  testID,
}: SummaryRowProps) {
  const styles = useThemeStyles();
  return (
    <View
      style={[
        styles.recapSummaryRow,
        isShort && styles.recapSummaryRowShort,
        hasBorder && styles.recapSummaryRowBorder,
      ]}
      testID={testID}>
      <Text
        style={[
          styles.recapNote,
          styles.recapSummaryRowLabel,
          isNarrow && styles.recapSummaryRowLabelNarrow,
        ]}>
        {label}
      </Text>
      <View style={styles.flex1}>{children}</View>
    </View>
  );
}

/**
 * The night before it's saved. The two lists scroll when they have to. What
 * saving does and when the night ends is always in sight.
 */
function RecapSummary({
  total,
  logged,
  added,
  end,
  saving,
  density,
}: RecapSummaryProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {isShort} = density;
  const valueStyle = [styles.recapNote, styles.recapNoteStrong];

  const [scroll, setScroll] = useState({offset: 0, height: 0, content: 0});
  const hasMore =
    scroll.height > 0 &&
    scroll.content - scroll.offset - scroll.height > FADE_THRESHOLD;

  return (
    <View
      style={[styles.recapSummary, isShort && styles.recapSummaryShort]}
      testID="recap-summary">
      <RecapHeading shouldTakeFocus style={styles.microCapsLabel}>
        {translate('morningRecap.summary.title')}
      </RecapHeading>
      <Text
        style={[
          styles.recapSummaryTotal,
          isShort && styles.recapSummaryTotalShort,
        ]}
        testID="recap-summary-total">
        {total}
      </Text>
      <View
        style={[
          styles.recapSummaryCard,
          isShort && styles.recapSummaryCardShort,
        ]}>
        <View style={styles.recapSummaryLists}>
          <ScrollView
            nestedScrollEnabled
            alwaysBounceVertical={false}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            style={styles.recapSummaryListsScroll}
            onLayout={({nativeEvent}) => {
              const {height} = nativeEvent.layout;
              setScroll(current => ({...current, height}));
            }}
            onContentSizeChange={(_, content) =>
              setScroll(current => ({...current, content}))
            }
            onScroll={({nativeEvent}) => {
              const offset = nativeEvent.contentOffset.y;
              setScroll(current => ({...current, offset}));
            }}>
            <SummaryRow
              label={logged.label}
              density={density}
              testID="recap-summary-logged">
              <Text style={valueStyle}>{logged.value}</Text>
            </SummaryRow>
            <SummaryRow
              label={translate('morningRecap.summary.addedToday')}
              hasBorder
              density={density}
              testID="recap-summary-added">
              {added.length === 0 && (
                <Text style={valueStyle}>
                  {translate('morningRecap.summary.nothing')}
                </Text>
              )}
              {added.map(line => (
                <Text key={line} style={valueStyle}>
                  {line}
                </Text>
              ))}
            </SummaryRow>
          </ScrollView>
          {!!hasMore && (
            <LinearGradient
              colors={[
                StyleUtils.getColorWithOpacity(theme.cardSoftBG, 0),
                theme.cardSoftBG,
              ]}
              style={[styles.recapSummaryFade, styles.pointerEventsNone]}
              testID="recap-summary-fade"
            />
          )}
        </View>
        <SummaryRow
          label={translate('morningRecap.summary.ends')}
          hasBorder
          density={density}
          testID="recap-summary-ends">
          <Text style={valueStyle}>{end}</Text>
        </SummaryRow>
      </View>
      <Text
        style={[
          styles.recapNote,
          styles.recapSummarySaving,
          isShort && styles.recapSummarySavingShort,
        ]}
        testID="recap-summary-saving">
        {saving}
      </Text>
    </View>
  );
}

RecapSummary.displayName = 'RecapSummary';

export default RecapSummary;
export type {RecapSummaryProps};
