/**
 * The native module behind expo-location doesn't exist under test. Nobody has
 * granted anything and there is no position, until a test says otherwise.
 */
const Accuracy = {
  Lowest: 1,
  Low: 2,
  Balanced: 3,
  High: 4,
  Highest: 5,
  BestForNavigation: 6,
} as const;

const getForegroundPermissionsAsync = jest.fn(() =>
  Promise.resolve({granted: false, status: 'undetermined', canAskAgain: true}),
);
const getCurrentPositionAsync = jest.fn(() =>
  Promise.reject(new Error('No position under test')),
);

export {Accuracy, getCurrentPositionAsync, getForegroundPermissionsAsync};
