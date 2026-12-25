import React, {useState} from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import TextInput from '@components/TextInput';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {clampTimeField} from '@libs/TimeOfDayUtils';
import {getTimeOfDay} from '@libs/ZonedTime';
import type {TimeOfDay} from '@libs/ZonedTime';
import CONST from '@src/CONST';

const MAX: TimeOfDay = {hours: 23, minutes: 59};

type TimeOfDayInputProps = {
  /** The timestamp being edited (ms) */
  value: number;

  /** The timezone the time is read and written in */
  timezone: string;

  /**
   * The timestamp a typed time stands for. It picks the day, and has to go by
   * the value from before the edit (see `TimeOfDayUtils`).
   */
  placeTime: (time: TimeOfDay) => number;

  /**
   * Called with the new timestamp whenever the hour or minute changes. When a
   * field is emptied, `isTakenBack` is true and the value is the one from before
   * the typing.
   */
  onChange: (value: number, isTakenBack?: boolean) => void;

  /** Label above the pair of fields. Leave it out where the caller labels
   *  the fields itself. */
  label?: string;

  /** Test id prefix; the fields are `<prefix>-hours` and `<prefix>-minutes` */
  testIDPrefix: string;
};

/**
 * Edit the time of day of a timestamp.
 *
 * Two small numeric fields rather than a platform picker: the value being
 * changed here is only ever an hour and a minute, and a wheel picker on one
 * platform and a dialog on another would need two implementations to say the
 * same thing.
 *
 * The hour and minute are read and written **in `timezone`**, not the
 * device's, so editing a session logged in Tokyo from Prague moves the time
 * the user actually sees on the session rather than a converted one.
 */
function TimeOfDayInput({
  value,
  timezone,
  placeTime,
  onChange,
  label,
  testIDPrefix,
}: TimeOfDayInputProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  // What's in the field being typed in, until it's left, and the value from
  // before. Two digits at once would fill the field after the first key and
  // leave no room for the second.
  const [typed, setTyped] = useState<{
    field: keyof TimeOfDay;
    text: string;
    valueBefore: number;
  } | null>(null);
  const time = getTimeOfDay(value, timezone);

  const changeField = (field: keyof TimeOfDay, text: string) => {
    const valueBefore = typed?.field === field ? typed.valueBefore : value;
    // An empty field isn't midnight. It takes the typing back, also the digits
    // that were left on the way to empty.
    if (!/\d/.test(text)) {
      setTyped({field, text: '', valueBefore});
      onChange(valueBefore, true);
      return;
    }
    const number = clampTimeField(text, MAX[field]);
    setTyped({
      field,
      text: Number(text) === number ? text : String(number),
      valueBefore,
    });
    onChange(placeTime({...time, [field]: number}));
  };

  const renderField = (field: keyof TimeOfDay) => (
    <View style={styles.flex1}>
      <TextInput
        value={
          typed?.field === field
            ? typed.text
            : String(time[field]).padStart(2, '0')
        }
        onChangeText={text => changeField(field, text)}
        onBlur={() => setTyped(null)}
        keyboardType={CONST.KEYBOARD_TYPE.NUMBER_PAD}
        maxLength={2}
        selectTextOnFocus
        accessibilityLabel={translate(`sessionTimesScreen.${field}`)}
        testID={`${testIDPrefix}-${field}`}
      />
    </View>
  );

  return (
    <View style={styles.mt2}>
      {!!label && (
        <Text style={[styles.textLabelSupporting, styles.mb1]}>{label}</Text>
      )}
      <View style={[styles.flexRow, styles.alignItemsCenter, styles.gap1]}>
        {renderField('hours')}
        <Text style={styles.textHeadlineH2}>:</Text>
        {renderField('minutes')}
      </View>
    </View>
  );
}

export default TimeOfDayInput;
export type {TimeOfDayInputProps};
