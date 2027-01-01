import React, {useRef} from 'react';
import {StyleSheet, View} from 'react-native';
import type {LayoutChangeEvent, StyleProp, ViewStyle} from 'react-native';
import Icon from '@components/Icon';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import type {SessionNumbers} from '@libs/SessionNumbers';
import CONST from '@src/CONST';

const DRINK_ICON_SIZE = 16;
// Small beer and beer share an icon; the smaller glass tells them apart.
const DRINK_ICON_SIZE_SMALL = 13;

type SessionNumberDrinksProps = {
  /** The counts by type, from `getSessionNumbers`. */
  drinkCounts: SessionNumbers['drinkCounts'];

  /**
   * What each count reads during a session replay (docs/session-replay.md,
   * 4.4), in the order of `drinkCounts`. A type at 0 keeps its place and isn't
   * seen. Left out, every count is its own.
   */
  shownCounts?: number[];

  /**
   * Told the left edge of the leftmost count, in what the counts lie in, when
   * they are laid out. The counts are laid out from the right, so that is
   * where the free room before them ends. Counts on more than one line are
   * taken to begin where their room begins.
   */
  onLeftEdgeLayout?: (left: number) => void;

  /**
   * Whether they stay on one line however many kinds there are, as wide as
   * they are, so that what they're in keeps its height: a row of several
   * people's (docs/joined-sessions.md, 8.1). The room between them gives way
   * when the line is full. Not for a replay, which counts on the fixed gap.
   */
  isOneLine?: boolean;

  /** Whether they lie on a photo, where they're white in both themes. */
  isOnPhoto?: boolean;

  style?: StyleProp<ViewStyle>;
};

/**
 * A session's drinks by type (docs/session-feed.md, 8.5): an icon and a count
 * for each, on the right of what they're in, wrapping when they don't fit
 * unless they're to stay on one line.
 */
function SessionNumberDrinks({
  drinkCounts,
  shownCounts,
  onLeftEdgeLayout,
  isOneLine = false,
  isOnPhoto = false,
  style,
}: SessionNumberDrinksProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const color = isOnPhoto ? theme.white : theme.textSupporting;
  const countStyle = [
    styles.mutedTextLabel,
    styles.sessionSummaryTallyText,
    StyleUtils.getTextColorStyle(color),
  ];

  // The left edge of the leftmost count, from sizes alone: how wide the
  // counts' room is and how wide the counts are. Where each count lies isn't
  // asked, because a browser tells of a view's layout only when its size
  // changes, and a count that moves when the window is resized keeps its size.
  const ownRef = useRef<{left: number; width: number} | undefined>(undefined);
  const countWidthsRef = useRef<Record<string, number>>({});
  const {columnGap} = StyleSheet.flatten([styles.sessionNumberDrinks, style]);
  const reportLeftEdge = () => {
    const own = ownRef.current;
    const widths = drinkCounts.flatMap(
      ({key}) => countWidthsRef.current[key] ?? [],
    );
    if (!own || widths.length < drinkCounts.length) {
      return;
    }
    const gaps =
      (typeof columnGap === 'number' ? columnGap : 0) *
      Math.max(0, widths.length - 1);
    const content = widths.reduce((sum, width) => sum + width, gaps);
    // On one line the counts end at the right and leave the rest free. Counts
    // that don't fit on one line are taken to fill their room.
    onLeftEdgeLayout?.(own.left + Math.max(0, own.width - content));
  };
  const onOwnLayout = (event: LayoutChangeEvent) => {
    const {x, width} = event.nativeEvent.layout;
    ownRef.current = {left: x, width};
    reportLeftEdge();
  };
  const onCountLayout = (key: string, event: LayoutChangeEvent) => {
    countWidthsRef.current[key] = event.nativeEvent.layout.width;
    reportLeftEdge();
  };

  return (
    <View
      style={[
        styles.sessionNumberDrinks,
        isOneLine && styles.sessionNumberDrinksOneLine,
        style,
      ]}
      onLayout={onLeftEdgeLayout ? onOwnLayout : undefined}
      testID="session-number-drinks">
      {drinkCounts.map(({key, count}, index) => {
        const shownCount = shownCounts ? (shownCounts.at(index) ?? 0) : count;
        const icon = DrinkData.find(drink => drink.key === key)?.icon;
        const iconSize =
          key === CONST.DRINKS.KEYS.SMALL_BEER
            ? DRINK_ICON_SIZE_SMALL
            : DRINK_ICON_SIZE;
        return (
          <React.Fragment key={key}>
            {isOneLine && index > 0 ? (
              <View style={styles.sessionNumberDrinkGap} />
            ) : null}
            <View
              accessible
              accessibilityLabel={`${translate(
                findDrinkNameTranslationKey(key),
              )} ${translate('liveSessionScreen.entryMultiplier', {count})}`}
              style={[
                styles.sessionNumberDrink,
                shownCount === 0 && styles.opacity0,
              ]}
              onLayout={
                onLeftEdgeLayout
                  ? event => onCountLayout(key, event)
                  : undefined
              }
              testID={`session-number-drink-${key}`}>
              {!!icon && (
                <Icon
                  src={icon}
                  width={iconSize}
                  height={iconSize}
                  fill={color}
                />
              )}
              {shownCounts ? (
                // The settled count holds the place, unseen, and the count on
                // the way lies over it. A row, so that half a drink on the way
                // to a whole one is written out whole and not cut to the place.
                <View style={styles.flexRow}>
                  <Text
                    style={[countStyle, styles.opacity0]}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                    aria-hidden
                    testID={`session-number-drink-${key}-hold`}>
                    {count}
                  </Text>
                  <Text
                    style={[countStyle, styles.sessionNumberStepped]}
                    testID={`session-number-drink-${key}-count`}>
                    {shownCount}
                  </Text>
                </View>
              ) : (
                <Text style={countStyle}>{count}</Text>
              )}
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

SessionNumberDrinks.displayName = 'SessionNumberDrinks';

export default SessionNumberDrinks;
