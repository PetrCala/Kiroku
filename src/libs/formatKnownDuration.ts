import type {LocaleContextProps} from '@components/LocaleContextProvider';
import formatSessionDuration from './formatSessionDuration';
import type {SessionNumbers} from './SessionNumbers';

/**
 * How long a session ran, in words: "3h 20m", or "1h 10m so far" while it does.
 * `undefined` when nobody knows, as for one entered afterwards.
 */
function formatKnownDuration(
  {durationMs, isLive}: Pick<SessionNumbers, 'durationMs' | 'isLive'>,
  translate: LocaleContextProps['translate'],
): string | undefined {
  if (durationMs === undefined) {
    return undefined;
  }
  const duration = formatSessionDuration(durationMs);
  return isLive ? translate('sessionNumbers.soFar', {duration}) : duration;
}

export default formatKnownDuration;
