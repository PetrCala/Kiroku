import React, {useEffect, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import SessionBarPlace from '@components/DeletedSessionBar/SessionBarPlace';
import useFloatingBarPlace from '@components/DeletedSessionBar/useFloatingBarPlace';
import {useIsHomeInFront} from '@hooks/useHomeLook';
import useThemeStyles from '@hooks/useThemeStyles';
import {clearRecapEndedNight} from '@userActions/MorningRecap';
import ONYXKEYS from '@src/ONYXKEYS';
import RecapEndedNote from './RecapEndedNote';

/**
 * "Friday evening ended about 00:35. Edit", on Home for a few seconds after the
 * morning recap was saved (docs/morning-recap.md, 7).
 *
 * Mounted once, above the navigator, beside the bar for a deleted session. The
 * note is written while the recap is still there, and waits for Home. Without
 * one this listens to nothing else, so no drink that's logged renders it.
 */
function RecapEndedBar() {
  const styles = useThemeStyles();
  const place = useFloatingBarPlace();
  const [note] = useOnyx(ONYXKEYS.MORNING_RECAP_ENDED);
  const isHomeInFront = useIsHomeInFront(!!note);

  // The note Home was last in front with. It's over once Home is left.
  const [seenAt, setSeenAt] = useState<number>();
  if (note && isHomeInFront && seenAt !== note.saved_at) {
    setSeenAt(note.saved_at);
  }
  const isLeft = !!note && !isHomeInFront && seenAt === note.saved_at;
  useEffect(() => {
    if (!isLeft) {
      return;
    }
    clearRecapEndedNight();
  }, [isLeft]);

  return (
    // Also where no bar may be: the recap itself is such a place, and a region
    // that only came up together with its bar wouldn't be read out.
    <SessionBarPlace style={[styles.deletedSessionBarFloating, place]}>
      {note && isHomeInFront && place ? (
        <RecapEndedNote key={note.saved_at} note={note} />
      ) : null}
    </SessionBarPlace>
  );
}

RecapEndedBar.displayName = 'RecapEndedBar';

export default RecapEndedBar;
