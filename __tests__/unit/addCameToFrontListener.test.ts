import type addCameToFrontListenerType from '@libs/addCameToFrontListener';

type Module = {default: typeof addCameToFrontListenerType};

const SECOND = 1000;

describe('coming to the front on web', () => {
  let now = 1_000_000;
  let visibility: DocumentVisibilityState = 'visible';
  const onCameToFront = jest.fn();
  let stop: () => void;

  const focus = () => window.dispatchEvent(new Event('focus'));
  const show = (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    jest.resetModules();
    onCameToFront.mockReset();
    visibility = 'visible';
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    jest
      .spyOn(document, 'visibilityState', 'get')
      .mockImplementation(() => visibility);
    // eslint-disable-next-line import/extensions -- without it the tests get the native file
    stop = require<Module>('@libs/addCameToFrontListener/index.ts').default(
      onCameToFront,
    );
  });

  afterEach(() => {
    stop();
    jest.restoreAllMocks();
  });

  it('is the tab getting focus', () => {
    now += 60 * SECOND;
    focus();
    expect(onCameToFront).toHaveBeenCalledTimes(1);
  });

  it('is the tab becoming visible too, and the two together count once', () => {
    now += 60 * SECOND;
    show('hidden');
    expect(onCameToFront).not.toHaveBeenCalled();

    show('visible');
    focus();
    expect(onCameToFront).toHaveBeenCalledTimes(1);
  });

  it('is not the focus the page gets as it loads', () => {
    now += SECOND;
    focus();
    expect(onCameToFront).not.toHaveBeenCalled();
  });

  it('does not count again within half a minute', () => {
    now += 60 * SECOND;
    focus();
    now += 29 * SECOND;
    focus();
    expect(onCameToFront).toHaveBeenCalledTimes(1);

    now += SECOND;
    focus();
    expect(onCameToFront).toHaveBeenCalledTimes(2);
  });

  it('still counts after the clock was set back', () => {
    now -= 3600 * SECOND;
    focus();
    expect(onCameToFront).toHaveBeenCalledTimes(1);
  });

  it('stops when told to', () => {
    stop();
    now += 60 * SECOND;
    focus();
    show('visible');
    expect(onCameToFront).not.toHaveBeenCalled();
  });
});
