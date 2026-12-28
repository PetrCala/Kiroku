import React, {useState} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import PlusHero from '@components/Plus/PlusHero';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useResponsiveLayout from '@hooks/useResponsiveLayout';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import variables from '@styles/variables';
import type {SessionColorPalette} from '@src/types/onyx';
import PlusPageCorner from './PlusPageCorner';

/** Higher than this share of the window, the footer scrolls with the rest. */
const MAX_FOOTER_SHARE = 0.4;
/** The space under the last thing on a phone without a home bar. */
const BOTTOM_SPACE = 26;

type PlusPageLayoutProps = {
  title: string;

  isOffer: boolean;

  /** The palette the calendar wears. Without one it goes through all of them. */
  palette?: SessionColorPalette;

  /** What stays at the bottom while the rest scrolls. */
  footer?: ReactNode;

  children: ReactNode;

  testID: string;
};

/**
 * What the page of Kiroku Plus looks like for everybody: the calendar with the
 * coin, a headline, and a way out that's there from the first frame.
 */
function PlusPageLayout({
  title,
  isOffer,
  palette,
  footer,
  children,
  testID,
}: PlusPageLayoutProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {windowWidth, windowHeight} = useWindowDimensions();
  const {shouldUseNarrowLayout} = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const [footerHeight, setFooterHeight] = useState(0);

  const width = shouldUseNarrowLayout ? windowWidth : variables.sideBarWidth;
  const bottomSpace = Math.max(insets.bottom, BOTTOM_SPACE);
  // On a small phone with large text it would leave no room to read what is
  // sold.
  const isFooterFixed = footerHeight <= windowHeight * MAX_FOOTER_SHARE;

  // The hairline is outside of what's measured: it's there only while the footer
  // is fixed, and would decide about itself.
  const footerView = !!footer && (
    <View style={isFooterFixed ? styles.plusHairline : undefined}>
      <View
        onLayout={({nativeEvent}) => setFooterHeight(nativeEvent.layout.height)}
        style={[styles.plusFooter, StyleUtils.getPaddingBottom(bottomSpace)]}
        testID="plus-footer">
        {footer}
      </View>
    </View>
  );

  return (
    <ScreenWrapper
      includePaddingTop={false}
      includeSafeAreaPaddingBottom={false}
      shouldShowOfflineIndicator={false}
      testID={testID}>
      <ScrollView
        contentContainerStyle={
          footer && isFooterFixed
            ? styles.pb5
            : !footer && StyleUtils.getPaddingBottom(bottomSpace)
        }>
        <PlusHero width={width} topInset={insets.top} palette={palette} />
        <View style={styles.ph5}>
          <Text style={styles.plusTitle} accessibilityRole="header">
            {title}
          </Text>
          {children}
        </View>
        {!isFooterFixed && footerView}
      </ScrollView>
      {!!isFooterFixed && footerView}
      <PlusPageCorner isOffer={isOffer} />
    </ScreenWrapper>
  );
}

PlusPageLayout.displayName = 'PlusPageLayout';

export default PlusPageLayout;
