/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {renderHook} from '@testing-library/react-native';
import useSeenCatchUp from '@hooks/useSeenCatchUp';
import {reportNotificationsSeen} from '@userActions/NotificationCenter';

let mockIsOffline = false;

jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@userActions/NotificationCenter', () => ({
  __esModule: true,
  reportNotificationsSeen: jest.fn(() => Promise.resolve()),
}));

type Props = Parameters<typeof useSeenCatchUp>[0];

/** The device has seen up to 500, and the server knows of 100. */
const behind: Props = {data: {seen_at: 100}, isLoaded: true, seenAt: 500};
const sent = () =>
  jest.mocked(reportNotificationsSeen).mock.calls.map(([seenAt]) => seenAt);
const render = (initialProps: Props) =>
  renderHook((props: Props) => useSeenCatchUp(props), {initialProps});

beforeEach(() => {
  jest.clearAllMocks();
  mockIsOffline = false;
});

it('tells the server once what it missed, whatever comes of it', () => {
  const {rerender} = render({...behind, isLoaded: false});
  expect(sent()).toEqual([]);
  rerender(behind);
  expect(sent()).toEqual([500]);
  // Still behind: it failed. And later the list is seen again.
  rerender({...behind});
  rerender({...behind, seenAt: 600});
  expect(sent()).toEqual([500]);
});

it('says nothing when the server knows, or knows better', () => {
  render({...behind, data: {seen_at: 500}});
  render({...behind, data: undefined, seenAt: 0});
  expect(sent()).toEqual([]);
});

it('does so once more each time the connection comes back', () => {
  mockIsOffline = true;
  const {rerender} = render(behind);
  expect(sent()).toEqual([]);
  mockIsOffline = false;
  rerender({...behind});
  rerender({...behind});
  expect(sent()).toEqual([500]);

  mockIsOffline = true;
  rerender({...behind});
  mockIsOffline = false;
  rerender({...behind});
  expect(sent()).toEqual([500, 500]);

  mockIsOffline = true;
  rerender({...behind});
  mockIsOffline = false;
  rerender({...behind, data: {seen_at: 500}});
  expect(sent()).toEqual([500, 500]);
});
