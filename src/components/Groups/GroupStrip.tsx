import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import FriendListSectionHeader from '@components/Social/FriendListSectionHeader';
import Text from '@components/Text';
import useGroupSessionsEnabled from '@hooks/useGroupSessionsEnabled';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {GroupListEntry} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import GroupTile from './GroupTile';
import useCrewLimitSheet from './useCrewLimitSheet';

const TILE_SIZE = 60;

type GroupStripProps = {
  /** The user's groups: those with a session on first, then by name */
  groups: GroupListEntry[];
};

/**
 * The user's groups on the Friends tab, as one strip that scrolls sideways, so
 * ten of them take the room of one (docs/groups.md, 9.2). A red dot means that a
 * session is on. The last tile starts a new group.
 */
function GroupStrip({groups}: GroupStripProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const areSessionsEnabled = useGroupSessionsEnabled();
  const {startGroup, gate} = useCrewLimitSheet();

  return (
    <View testID="groups-strip">
      <FriendListSectionHeader
        title={translate('groups.strip.heading', {count: groups.length})}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityLabel={translate('groups.strip.listA11y')}
        contentContainerStyle={styles.groupStrip}>
        {groups.map(({groupID, name, icon, has_session: hasSession}) => {
          const isSessionOn = areSessionsEnabled && !!hasSession;
          return (
            <PressableWithFeedback
              key={groupID}
              accessibilityLabel={translate(
                isSessionOn
                  ? 'groups.strip.openWithSession'
                  : 'groups.strip.open',
                {groupName: name},
              )}
              accessibilityRole={CONST.ROLE.BUTTON}
              onPress={() =>
                Navigation.navigate(ROUTES.GROUP.getRoute(groupID))
              }
              style={styles.groupStripItem}
              testID={`group-strip-${groupID}`}>
              <View>
                <GroupTile icon={icon} name={name} size={TILE_SIZE} />
                {isSessionOn ? (
                  <View
                    style={styles.groupStripSessionDot}
                    testID={`group-strip-session-${groupID}`}
                  />
                ) : null}
              </View>
              <Text style={styles.groupStripName} numberOfLines={1}>
                {name}
              </Text>
            </PressableWithFeedback>
          );
        })}
        <PressableWithFeedback
          accessibilityLabel={translate('groups.strip.newA11y')}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={startGroup}
          style={styles.groupStripItem}
          testID="group-strip-new">
          <View style={[styles.groupTile, styles.groupTileSize(TILE_SIZE)]}>
            <Icon
              src={KirokuIcons.Plus}
              width={variables.iconSizeNormal}
              height={variables.iconSizeNormal}
              fill={theme.icon}
            />
          </View>
          <Text
            style={[styles.groupStripName, styles.textSupporting]}
            numberOfLines={1}>
            {translate('groups.strip.new')}
          </Text>
        </PressableWithFeedback>
      </ScrollView>
      {gate}
    </View>
  );
}

GroupStrip.displayName = 'GroupStrip';

export default GroupStrip;
