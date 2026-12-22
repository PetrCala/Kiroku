/**
 * Tests for the web alert (src/components/Alert/index.tsx). Jest resolves
 * `@components/Alert` to the native file, so the web one is required by its
 * full name.
 */
import type Alert from '@components/Alert/types';

const showAlert = jest.requireActual<{default: Alert}>(
  '@components/Alert/index.tsx',
).default;

const mockAlert = jest.fn();
const mockConfirm = jest.fn<boolean, [string?]>();

describe('web alert', () => {
  const originalAlert = window.alert.bind(window);
  const originalConfirm = window.confirm.bind(window);

  beforeAll(() => {
    window.alert = mockAlert;
    window.confirm = mockConfirm;
  });

  afterAll(() => {
    window.alert = originalAlert;
    window.confirm = originalConfirm;
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the title and the message in a plain alert', () => {
    showAlert('Title', 'Message');

    expect(mockAlert).toHaveBeenCalledWith('Title\nMessage');
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it('shows the title alone when there is no message', () => {
    showAlert('Title');
    showAlert('Title', '');

    expect(mockAlert.mock.calls).toEqual([['Title'], ['Title']]);
  });

  it.each(['default', 'cancel'] as const)(
    'presses a single %s button once the alert closes',
    style => {
      const onPress = jest.fn();

      showAlert('Title', undefined, [{text: 'OK', style, onPress}]);

      expect(mockAlert).toHaveBeenCalledTimes(1);
      expect(mockConfirm).not.toHaveBeenCalled();
      expect(onPress).toHaveBeenCalledTimes(1);
    },
  );

  describe('with two buttons', () => {
    const onCancel = jest.fn();
    const onAccept = jest.fn();
    const cancel = {
      text: 'Cancel',
      style: 'cancel' as const,
      onPress: onCancel,
    };
    const accept = {text: 'Open settings', onPress: onAccept};

    it.each([
      ['cancel first', [cancel, accept]],
      ['cancel last', [accept, cancel]],
      ['neither styled as cancel', [{...cancel, style: undefined}, accept]],
    ])('maps OK and Cancel to the buttons (%s)', (_, buttons) => {
      mockConfirm.mockReturnValueOnce(true);
      showAlert('Title', 'Message', buttons);

      expect(mockConfirm).toHaveBeenCalledWith('Title\nMessage');
      expect(mockAlert).not.toHaveBeenCalled();
      expect(onAccept).toHaveBeenCalledTimes(1);
      expect(onCancel).not.toHaveBeenCalled();

      jest.clearAllMocks();
      mockConfirm.mockReturnValueOnce(false);
      showAlert('Title', 'Message', buttons);

      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onAccept).not.toHaveBeenCalled();
    });
  });
});
