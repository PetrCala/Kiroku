import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import JoinSessionLayout from '@components/SharedSession/JoinSessionLayout';
import Skeleton from '@components/Skeleton';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import type {GroupPreview} from '@src/types/onyx';
import type IconAsset from '@src/types/utils/IconAsset';
import GroupTile from './GroupTile';

const TILE_SIZE = 72;

type GroupJoinFrameProps = {
  /** Test ID of the screen */
  screenTestID: string;

  onBack: () => void;

  /** The group, whose picture is on the tile */
  group?: Pick<GroupPreview, 'name' | 'icon'>;

  /** What's on the tile when there's no group to show */
  icon?: IconAsset;

  /** The headline. Without one the group is still on its way */
  title?: string;

  /** Lines of text under the headline, or whatever else belongs there */
  children?: ReactNode;

  /** The actions, at the bottom of the screen */
  footer?: ReactNode;

  /** Whether the footer says it itself when there's no connection */
  footerSaysOffline?: boolean;

  /** Test ID of the state the screen is in */
  testID?: string;
};

/**
 * The frame of every state of joining a group (docs/groups.md, 4.5): the tile
 * and the headline at the same place under the header, the text below them, and
 * the actions at the bottom. Whether it's loading, dead, full or ready to join,
 * only what's said changes.
 */
function GroupJoinFrame({
  screenTestID,
  onBack,
  group,
  icon,
  title,
  children,
  footer,
  footerSaysOffline = false,
  testID,
}: GroupJoinFrameProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  const renderTile = () => {
    if (group) {
      return <GroupTile icon={group.icon} name={group.name} size={TILE_SIZE} />;
    }
    return (
      <View style={[styles.groupTile, styles.groupTileSize(TILE_SIZE)]}>
        {!!icon && (
          <Icon
            src={icon}
            width={variables.iconSizeXLarge}
            height={variables.iconSizeXLarge}
            fill={theme.icon}
          />
        )}
      </View>
    );
  };

  return (
    <JoinSessionLayout
      testID={screenTestID}
      title={translate('groups.screenTitle')}
      onBack={onBack}
      footer={footer}
      isBodyAtTop
      shouldShowOfflineIndicator={!footerSaysOffline}>
      {title ? (
        <View
          style={[styles.w100, styles.flexGrow1, styles.alignItemsCenter]}
          testID={testID}>
          {renderTile()}
          <Text
            accessibilityRole="header"
            style={[
              styles.textHeadlineH1,
              styles.textAlignCenter,
              // The name in it can be one long word.
              styles.breakWord,
              styles.mt5,
            ]}
            testID="group-join-title">
            {title}
          </Text>
          {children}
        </View>
      ) : (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={translate('groups.loading')}
          style={[styles.w100, styles.flexGrow1, styles.alignItemsCenter]}
          testID={testID}>
          <Skeleton
            width={TILE_SIZE}
            height={TILE_SIZE}
            radius={TILE_SIZE * variables.groupTileRadiusRatio}
          />
          <Skeleton
            width={208}
            height={variables.lineHeightSizeh1}
            style={styles.mt5}
          />
          <Skeleton
            width={264}
            height={variables.fontSizeNormal}
            style={styles.mt4}
          />
        </View>
      )}
    </JoinSessionLayout>
  );
}

GroupJoinFrame.displayName = 'GroupJoinFrame';

export default GroupJoinFrame;
