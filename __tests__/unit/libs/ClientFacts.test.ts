import {getClientHeader} from '@libs/ClientFacts';

// A version the server's pattern turns away.
jest.mock('../../../package.json', () => ({version: '1.0'}));

describe('getClientHeader', () => {
  it('sends nothing for a version the server would not take', () => {
    expect(getClientHeader('production')).toEqual({});
  });
});
