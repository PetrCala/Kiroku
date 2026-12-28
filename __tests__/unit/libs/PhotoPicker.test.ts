/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Picking and preparing photos on a phone. What this pins down: the library
 * opens without asking for access to the user's photos, while the camera still
 * asks; the system's square cropper stays out of it, so a photo arrives as it
 * was shot; and a photo is cropped to the part the user chose before it's
 * resized, never enlarged, with its native memory freed.
 */
import * as ImagePicker from 'expo-image-picker';
import checkPermission from '@libs/Permissions/checkPermission';
import requestPermission from '@libs/Permissions/requestPermission';
import * as PhotoPicker from '@libs/PhotoPicker';
import CONST from '@src/CONST';

const {AVATAR, SESSION} = CONST.IMAGE_UPLOAD_KIND;
const AVATAR_WIDTH = CONST.IMAGE_UPLOAD_PROFILE.avatar.OUTPUT_WIDTH;

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  CameraType: {front: 'front', back: 'back'},
}));

const mockCalls: string[] = [];
const mockSaveAsync = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: {JPEG: 'jpeg'},
  ImageManipulator: {
    manipulate: (uri: string) => {
      mockCalls.push(`open ${uri}`);
      return {
        crop: (rect: unknown) => mockCalls.push(`crop ${JSON.stringify(rect)}`),
        resize: (size: unknown) =>
          mockCalls.push(`resize ${JSON.stringify(size)}`),
        renderAsync: () =>
          Promise.resolve({
            saveAsync: mockSaveAsync,
            release: () => mockCalls.push('free image'),
          }),
        release: () => mockCalls.push('free context'),
      };
    },
  },
}));

jest.mock('@libs/Permissions/checkPermission', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@libs/Permissions/requestPermission', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockedLibrary = jest.mocked(ImagePicker.launchImageLibraryAsync);
const mockedCamera = jest.mocked(ImagePicker.launchCameraAsync);

const asset = (uri: string) => ({uri, width: 4000, height: 3000});

beforeEach(() => {
  jest.clearAllMocks();
  mockCalls.length = 0;
  jest.mocked(checkPermission).mockResolvedValue(false);
  jest.mocked(requestPermission).mockResolvedValue(false);
  mockedLibrary.mockResolvedValue({
    canceled: false,
    assets: [asset('a'), asset('b'), asset('c')],
  });
  mockedCamera.mockResolvedValue({canceled: false, assets: [asset('a')]});
  mockSaveAsync.mockResolvedValue({uri: 'out', width: 640, height: 640});
});

describe('pickFromLibrary', () => {
  it('needs no access to the photos, even when that was refused', async () => {
    const {photos} = await PhotoPicker.pickFromLibrary({limit: 1});
    expect(photos.map(({uri}) => uri)).toEqual(['a']);
    expect(checkPermission).not.toHaveBeenCalled();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('takes a single photo without the system cropper', async () => {
    await PhotoPicker.pickFromLibrary({limit: 1});
    const options = mockedLibrary.mock.calls[0][0];
    expect(options).toMatchObject({allowsMultipleSelection: false});
    expect(options?.allowsEditing).toBeUndefined();
  });

  it('takes several photos as shot, and counts those over the limit', async () => {
    const result = await PhotoPicker.pickFromLibrary({limit: 2});
    const options = mockedLibrary.mock.calls[0][0];
    expect(options).toMatchObject({
      allowsMultipleSelection: true,
      selectionLimit: 2,
      orderedSelection: true,
    });
    expect(options?.allowsEditing).toBeUndefined();
    expect(result.photos).toHaveLength(2);
    expect(result.skippedCount).toBe(1);
  });

  it('returns nothing when the user closes it', async () => {
    mockedLibrary.mockResolvedValue({canceled: true, assets: null});
    const result = await PhotoPicker.pickFromLibrary({limit: 1});
    expect(result.photos).toEqual([]);
  });
});

describe('takePhoto', () => {
  it('asks for the camera, and stays closed without it', async () => {
    const result = await PhotoPicker.takePhoto(AVATAR);
    expect(requestPermission).toHaveBeenCalledWith('camera');
    expect(mockedCamera).not.toHaveBeenCalled();
    expect(result.photos).toEqual([]);
  });

  it('starts a profile photo on the front camera and a session photo on the back', async () => {
    jest.mocked(checkPermission).mockResolvedValue(true);
    await PhotoPicker.takePhoto(AVATAR);
    await PhotoPicker.takePhoto(SESSION);
    expect(mockedCamera.mock.calls[0][0]).toMatchObject({cameraType: 'front'});
    expect(mockedCamera.mock.calls[0][0]?.allowsEditing).toBeUndefined();
    expect(mockedCamera.mock.calls[1][0]).toMatchObject({cameraType: 'back'});
  });
});

describe('preparePhoto', () => {
  it('crops a profile photo square, then resizes it, then frees the memory', async () => {
    await PhotoPicker.preparePhoto(asset('a'), AVATAR);
    expect(mockCalls).toEqual([
      'open a',
      'crop {"originX":500,"originY":0,"width":3000,"height":3000}',
      `resize {"width":${AVATAR_WIDTH}}`,
      'free context',
      'free image',
    ]);
    expect(mockSaveAsync).toHaveBeenCalledWith({
      compress: CONST.IMAGE_UPLOAD_PROFILE.avatar.QUALITY,
      format: 'jpeg',
    });
  });

  it('keeps the part the user chose', async () => {
    const crop = {x: 0.5, y: 0.25, width: 0.375, height: 0.5};
    await PhotoPicker.preparePhoto({...asset('a'), crop}, AVATAR);
    expect(mockCalls).toContain(
      'crop {"originX":2000,"originY":750,"width":1500,"height":1500}',
    );
    expect(mockCalls).toContain(`resize {"width":${AVATAR_WIDTH}}`);
  });

  it('keeps a session photo as shot', async () => {
    await PhotoPicker.preparePhoto(asset('a'), SESSION);
    expect(mockCalls.some(call => call.startsWith('crop'))).toBe(false);
  });

  it('never enlarges a small photo', async () => {
    await PhotoPicker.preparePhoto({uri: 'a', width: 200, height: 200}, AVATAR);
    expect(mockCalls).toContain('resize {"width":200}');
  });
});
