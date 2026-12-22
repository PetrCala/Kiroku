// Jest is the fallback (`npm run test:jest`) and runs the Reassure perf tests.
// The suite itself runs on `bun test`, set up in bunfig.toml and jest/bun/; a
// change here usually needs its counterpart there.
//
// Several date tests (session day-bucketing, statistics filters) encode UTC
// expectations. Pin TZ here so `npx jest` / IDE runs behave the same on any
// machine, while still honoring an explicitly exported TZ.
process.env.TZ = process.env.TZ ?? 'utc';

const testFileExtension = '[jt]s?(x)';
module.exports = {
  preset: 'jest-expo',
  testMatch: [
    `<rootDir>/__tests__/ui/**/*.${testFileExtension}`,
    `<rootDir>/__tests__/unit/**/*.${testFileExtension}`,
    `<rootDir>/__tests__/actions/**/*.${testFileExtension}`,
    `<rootDir>/?(*.)+(spec|test).${testFileExtension}`,
  ],
  transform: {
    '^.+\\.[jt]sx?$': 'babel-jest',
    '^.+\\.svg?$': 'jest-transformer-svg',
  },
  transformIgnorePatterns: [
    'node_modules/(?!(react-native|@react-native|@react-navigation|expo-modules-core|react-native-gesture-handler|react-native-reanimated|react-native-worklets|react-native-nitro-sqlite|react-native-nitro-modules))',
  ],
  // `e2e/` holds the Playwright web suite, which has its own runner/config and
  // must never be picked up by Jest.
  testPathIgnorePatterns: [
    '<rootDir>/node_modules',
    '<rootDir>/.claude/',
    '<rootDir>/e2e/',
  ],
  watchPathIgnorePatterns: ['<rootDir>/.claude/'],
  modulePathIgnorePatterns: ['<rootDir>/.claude/'],
  globals: {
    __DEV__: true,
    WebSocket: {},
  },
  fakeTimers: {
    enableGlobally: true,
    doNotFake: ['nextTick'],
  },
  testEnvironment: 'jsdom',
  setupFiles: [
    '<rootDir>/jest/setup.ts',
    // './node_modules/@react-native-google-signin/google-signin/jest/build/setup.js',
  ],
  setupFilesAfterEnv: ['<rootDir>/jest/setupAfterEnv.ts'],
  cacheDirectory: '<rootDir>/.jest-cache',
  moduleNameMapper: {
    '\\.(lottie)$': '<rootDir>/__mocks__/fileMock.ts',
    '^expo/src/winter': '<rootDir>/__mocks__/emptyMock.ts',
  },
};
