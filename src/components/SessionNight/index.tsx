import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import Section from '@components/Section';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionReplayDrive} from '@libs/SessionReplay';
import type {SessionNight} from '@libs/SessionReplay/night';
import SessionNightLine from './SessionNightLine';

type SessionNightSectionProps = {
  /** The session's timed night, from `getSessionNight` */
  night: SessionNight;

  /** The page's play of the night, the one its number block has */
  replay?: SessionReplayDrive;

  /** Whether the hours are told on a 24-hour clock. The app's are. */
  is24Hour?: boolean;

  containerStyles?: StyleProp<ViewStyle>;
};

/**
 * "The night" on the page of a timed night (docs/session-replay.md, 5.3): a
 * section above the drinks with the night's line. It's there whether or not
 * the night plays, and stays after a play.
 */
function SessionNightSection({
  night,
  replay,
  is24Hour,
  containerStyles,
}: SessionNightSectionProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <Section
      title={translate('sessionNight.title')}
      titleStyles={styles.sectionTitleSimple}
      containerStyles={containerStyles}
      childrenStyles={styles.pt3}>
      <SessionNightLine night={night} replay={replay} is24Hour={is24Hour} />
    </Section>
  );
}

SessionNightSection.displayName = 'SessionNightSection';

export default SessionNightSection;
export type {SessionNightSectionProps};
