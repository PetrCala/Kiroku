import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import ProfileImage from '@components/ProfileImage';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

/**
 * Where the photo stands, which settles its size, the crown's, and the surface
 * the crown is cut out of: the live header's button, the summary, the people
 * list, or the top of the join screens.
 */
type SessionMemberAvatarPlace = 'header' | 'summary' | 'list' | 'join';

type CrownLayout = {
  /** The crown's width and height */
  size: number;

  /** From the top of the photo to the top of the crown's box */
  top: number;

  /** From the left of the photo to the left of the crown's box */
  left: number;
};

const CROWN_LAYOUT: Record<SessionMemberAvatarPlace, CrownLayout> = {
  header: {size: 15, top: -6, left: -4},
  summary: {size: 18, top: -9, left: -5},
  list: {size: 22, top: -10, left: -5},
  join: {size: 44, top: -20, left: -6},
};

/**
 * The cut-out is the crown's outline grown on every side, drawn on a 24-unit
 * grid around the crown's 20, so at this ratio the two line up.
 */
const CUTOUT_RATIO = 24 / 20;

type HostCrownProps = {
  /** Where the photo it sits on stands */
  place: SessionMemberAvatarPlace;

  /** What the crown is read as */
  label: string;
};

/**
 * The host's crown, tilted on the top left of their photo. The larger outline
 * under it, in the colour of the surface behind the photo, keeps the crown
 * clear of whatever the photo shows.
 */
function HostCrown({place, label}: HostCrownProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {size, top, left} = CROWN_LAYOUT[place];
  const cutoutSize = size * CUTOUT_RATIO;

  return (
    <View
      accessible
      role={CONST.ROLE.IMG}
      accessibilityLabel={label}
      style={[
        styles.sessionHostCrown,
        StyleUtils.getAbsolutePositionStyle(left, top, cutoutSize, cutoutSize),
      ]}
      testID="session-host-crown">
      <View style={styles.pAbsolute}>
        <Icon
          src={KirokuIcons.CrownCutout}
          width={cutoutSize}
          height={cutoutSize}
          fill={place === 'join' ? theme.appBG : theme.cardBG}
        />
      </View>
      <Icon
        src={KirokuIcons.Crown}
        width={size}
        height={size}
        fill={theme.success}
      />
    </View>
  );
}

type SessionMemberAvatarProps = {
  /** The person's photo; empty for the default picture */
  photoUrl: string | null | undefined;

  /** Whether they host the session, which puts the crown on them */
  isHost: boolean;

  /** Where the photo stands */
  place: SessionMemberAvatarPlace;

  /** What the crown is read as, when it doesn't mark a session's host */
  crownLabel?: string;
};

/**
 * A person of a shared session, wherever the session's people show: their
 * photo, wearing a crown while they are the host. The host is whoever
 * `admin_uid` names now (`isSessionAdmin`), so the crown moves with a handover.
 */
function SessionMemberAvatar({
  photoUrl,
  isHost,
  place,
  crownLabel,
}: SessionMemberAvatarProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const photoStyle = {
    header: styles.sessionPeopleAvatar,
    summary: styles.avatarSmall,
    list: styles.avatarNormal,
    join: styles.avatarXLarge,
  }[place];

  return (
    <View>
      <ProfileImage photoUrl={photoUrl} style={photoStyle} />
      {isHost ? (
        <HostCrown
          place={place}
          label={
            crownLabel ?? translate('sharedSessionLive.membersScreen.host')
          }
        />
      ) : null}
    </View>
  );
}

SessionMemberAvatar.displayName = 'SessionMemberAvatar';

export default SessionMemberAvatar;
export type {SessionMemberAvatarPlace, SessionMemberAvatarProps};
