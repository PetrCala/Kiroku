import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import PersonFigures from './PersonFigures';
import SpokenRow from './SpokenRow';
import type {RowText} from './words';

/** What a tap on a row opens, for a screen reader. */
const OPENS_TEXT_PATHS = {
  pair: 'groups.statistics.rowA11y.opensPair',
  month: 'groups.statistics.rowA11y.opensMonth',
} as const satisfies Record<NonNullable<RowText['opens']>, TranslationPaths>;

type PersonRowProps = {
  row: RowText;

  /** Open the two side by side, or the month where somebody compares only that */
  onOpen: (row: RowText) => void;

  /** The text that says what a tap opens, for the web (`FigureCard`) */
  hintID: string;
};

/**
 * Somebody on the card of a group's statistics (docs/group-statistics.md, 4.2).
 * The user's own row opens nothing and has no arrow.
 */
function PersonRow({row, onOpen, hintID}: PersonRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {userID, photoUrl, spoken, opens} = row;
  const testID = `group-statistics-row-${userID}`;

  const content = (
    <>
      <ProfileImage photoUrl={photoUrl} style={styles.groupFigurePhoto} />
      <View style={styles.flex1}>
        <PersonFigures row={row} />
      </View>
      <View style={styles.groupFigureRowEnd}>
        {!!opens && (
          <Icon
            src={KirokuIcons.ArrowRight}
            width={variables.iconSizeExtraSmall}
            height={variables.iconSizeExtraSmall}
            fill={theme.icon}
          />
        )}
      </View>
    </>
  );

  if (!opens) {
    return (
      <SpokenRow spoken={spoken} style={styles.groupFigureRow} testID={testID}>
        {content}
      </SpokenRow>
    );
  }
  return (
    <PressableWithFeedback
      accessibilityLabel={spoken}
      accessibilityHint={translate(OPENS_TEXT_PATHS[opens])}
      aria-describedby={hintID}
      role={CONST.ROLE.BUTTON}
      onPress={() => onOpen(row)}
      style={styles.groupFigureRow}
      testID={testID}>
      {content}
    </PressableWithFeedback>
  );
}

PersonRow.displayName = 'PersonRow';

export default PersonRow;
export {OPENS_TEXT_PATHS};
