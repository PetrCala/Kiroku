import React from 'react';
import type {ReactNode} from 'react';
import ScrollView from '@components/ScrollView';
import useThemeStyles from '@hooks/useThemeStyles';

type DrinkSheetBodyProps = {
  /** The editor to show in place of everything else, while one is open */
  editor: ReactNode;

  /** Everything about the drink */
  children: ReactNode;
};

/**
 * What a drink's sheet has under its title: everything about the drink, or the
 * editor of one part of it. An editor has the sheet to itself, so that Cancel
 * and Save can only mean what is on screen.
 */
function DrinkSheetBody({editor, children}: DrinkSheetBodyProps) {
  const styles = useThemeStyles();

  return (
    editor ?? (
      <ScrollView contentContainerStyle={styles.ph4}>{children}</ScrollView>
    )
  );
}

DrinkSheetBody.displayName = 'DrinkSheetBody';

export default DrinkSheetBody;
