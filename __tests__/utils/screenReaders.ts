import {fireEvent, screen} from '@testing-library/react-native';

/** An event of React Native's with nothing in it about a touch. */
const createEvent = () => ({nativeEvent: {target: 1}});

const press = (testID: string, eventName: string) =>
  fireEvent(
    screen.getByTestId(testID, {includeHiddenElements: true}),
    eventName,
    createEvent(),
  );

/**
 * What the screen reader of each phone does to a control, in React Native 0.81.
 * No touch comes before it, so no view around is asked about one.
 *
 * - TalkBack performs a click. `ReactViewManager` sends it on as `topClick`, and
 *   `Pressability` takes that for a press.
 * - VoiceOver activates the element. `RCTViewComponentView` sends that on as
 *   `onAccessibilityTap`, and tells VoiceOver that no touch is needed.
 */
const SCREEN_READERS: Array<[string, (testID: string) => void]> = [
  ['TalkBack', testID => press(testID, 'click')],
  ['VoiceOver', testID => press(testID, 'accessibilityTap')],
];

export default SCREEN_READERS;
