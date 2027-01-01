import {parseISO} from 'date-fns';
import React from 'react';
import {View} from 'react-native';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import ReleaseNotesItems from '@components/WhatsNew/ReleaseNotesItems';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {dayAndMonth} from '@libs/dateLabels';
import DateUtils from '@libs/DateUtils';
import Navigation from '@libs/Navigation/Navigation';
import {getLocalizedText, RELEASE_NOTES} from '@libs/WhatsNew';
import type {ReleaseNotes} from '@libs/WhatsNew';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';

type ReleaseNotesCardProps = {
  notes: ReleaseNotes;
};

/** One version: its number, its day, the headline and the lines. */
function ReleaseNotesCard({notes}: ReleaseNotesCardProps) {
  const styles = useThemeStyles();
  const {preferredLocale} = useLocalize();
  const {version, date, headline} = notes;

  return (
    <View style={styles.releaseNotesCard}>
      <View style={[styles.flexRow, styles.justifyContentBetween, styles.gap2]}>
        <Text
          style={[styles.textLabel, styles.textStrong, styles.textIconColor]}>
          {version}
        </Text>
        <Text style={[styles.textLabel, styles.textIconColor]}>
          {dayAndMonth(
            // Noon exists on every day on every device. Midnight doesn't.
            parseISO(`${date}T12:00`),
            DateUtils.getDateFnsLocale(preferredLocale),
            true,
          )}
        </Text>
      </View>
      <Text role={CONST.ROLE.HEADING} style={styles.releaseNotesCardHeadline}>
        {getLocalizedText(headline, preferredLocale)}
      </Text>
      <ReleaseNotesItems notes={notes} />
    </View>
  );
}

ReleaseNotesCard.displayName = 'ReleaseNotesCard';

/**
 * Settings > About > What's new (docs/whats-new.md, 7): the notes of the newest
 * versions, newest first. They're in the build, so it works offline, and reading
 * them changes nothing that's remembered. Behind `WHATS_NEW`: with it off, the
 * route shows the not-found view.
 */
function ReleaseNotesScreen() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isEnabled = useFeatureFlag('WHATS_NEW');

  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  return (
    <ScreenWrapper testID={ReleaseNotesScreen.displayName}>
      <HeaderWithBackButton
        title={translate('whatsNew.title')}
        onBackButtonPress={() => Navigation.goBack(ROUTES.SETTINGS_ABOUT)}
      />
      <ScrollView
        contentContainerStyle={[
          styles.ph4,
          styles.pt1,
          styles.pb5,
          styles.gap3,
        ]}>
        {RELEASE_NOTES.slice(0, CONST.WHATS_NEW.PAGE_LIMIT).map(notes => (
          <ReleaseNotesCard key={notes.version} notes={notes} />
        ))}
      </ScrollView>
    </ScreenWrapper>
  );
}

ReleaseNotesScreen.displayName = 'ReleaseNotesScreen';

export default ReleaseNotesScreen;
