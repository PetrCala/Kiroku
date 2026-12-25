/** When a list that opens somewhere down its rows scrolls there, and says so. */
import type {FlashListRef} from '@shopify/flash-list';
import {act, renderHook} from '@testing-library/react-native';
import useInitialListScroll from '@hooks/useInitialListScroll';
import type {ListLanding} from '@hooks/useInitialListScroll';

const scrollToIndex = jest.fn(() => Promise.resolve());
const onReady = jest.fn();
const listRef = {
  current: {scrollToIndex} as unknown as FlashListRef<string>,
};

const renderLanding = (landing: ListLanding) =>
  renderHook(
    (props: {landing: ListLanding}) =>
      useInitialListScroll({listRef, landing: props.landing, onReady}),
    {initialProps: {landing}},
  );
const settle = () => act(async () => Promise.resolve());

beforeEach(() => {
  jest.clearAllMocks();
  scrollToIndex.mockImplementation(() => Promise.resolve());
});

describe('useInitialListScroll', () => {
  it('scrolls once the rows are measured, and is ready once it is there', async () => {
    let arrive = () => {};
    scrollToIndex.mockImplementation(
      () =>
        new Promise<void>(resolve => {
          arrive = resolve;
        }),
    );
    const {result} = renderLanding({index: 4, viewPosition: 0.5});
    expect(scrollToIndex).not.toHaveBeenCalled();

    act(() => result.current());
    expect(scrollToIndex).toHaveBeenCalledWith({
      index: 4,
      animated: false,
      viewPosition: 0.5,
    });
    expect(onReady).not.toHaveBeenCalled();

    arrive();
    await settle();
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('shows the list even when the scroll fails', async () => {
    scrollToIndex.mockImplementation(() => Promise.reject(new Error('gone')));
    const {result} = renderLanding({index: 4});
    act(() => result.current());
    await settle();
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('waits for the row to load', async () => {
    const {result, rerender} = renderLanding('waiting');
    act(() => result.current());
    await settle();
    expect(scrollToIndex).not.toHaveBeenCalled();
    expect(onReady).not.toHaveBeenCalled();

    rerender({landing: {index: 40}});
    await settle();
    expect(scrollToIndex).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('is ready at once without rows, which never load', () => {
    renderLanding('empty');
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(scrollToIndex).not.toHaveBeenCalled();
  });

  it('lands only once', async () => {
    const {result, rerender} = renderLanding({index: 1});
    act(() => result.current());
    await settle();
    rerender({landing: {index: 2}});
    act(() => result.current());
    await settle();
    expect(scrollToIndex).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledTimes(1);
  });
});
