import {act} from '@testing-library/react-native';

/**
 * Lets a chain of Onyx writes, mocked answers and renders run to its end.
 *
 * It counts turns of the event loop, never milliseconds. Onyx tells its
 * subscribers from a `setTimeout(0)`, and such a timer always runs before the
 * ones set after it, however slow the machine is. A wait of 20 ms doesn't have
 * that: when the machine stalls for longer before Onyx sets its timer, the wait
 * is over first.
 *
 * Every turn has an `act` of its own, because React only draws at the end of
 * one, and the next step of the chain may start with an effect.
 *
 * Only for chains without a delay of their own: mock a debounce.
 */
async function settleTurns(turns = 20): Promise<void> {
  for (let i = 0; i < turns; i++) {
    // eslint-disable-next-line no-await-in-loop -- one turn after another
    await act(
      () =>
        new Promise<void>(resolve => {
          setTimeout(resolve, 0);
        }),
    );
  }
}

export default settleTurns;
