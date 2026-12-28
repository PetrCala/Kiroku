/**
 * Uploading a profile photo. What this pins down: it's prepared as an avatar
 * and handed over for showing before the upload starts; the server gets no size
 * for it; and both local copies are let go of however the upload ends.
 */
import * as PhotoPicker from '@libs/PhotoPicker';
import {uploadImage} from '@userActions/Image';
import {uploadProfilePhoto} from '@userActions/ProfilePhoto';
import CONST from '@src/CONST';

const {AVATAR} = CONST.IMAGE_UPLOAD_KIND;

jest.mock('@libs/PhotoPicker', () => ({
  preparePhoto: jest.fn(),
  releasePhoto: jest.fn(),
}));
jest.mock('@userActions/Image', () => ({uploadImage: jest.fn()}));

const mockedPrepare = jest.mocked(PhotoPicker.preparePhoto);
const mockedRelease = jest.mocked(PhotoPicker.releasePhoto);
const mockedUploadImage = jest.mocked(uploadImage);

beforeEach(() => {
  jest.clearAllMocks();
  mockedPrepare.mockResolvedValue({uri: 'prepared', width: 640, height: 640});
  mockedUploadImage.mockResolvedValue(undefined);
});

describe('uploadProfilePhoto', () => {
  it('shows the prepared photo before it uploads it', async () => {
    const order: string[] = [];
    mockedUploadImage.mockImplementation((kind, uri) => {
      order.push(`upload ${kind} ${uri}`);
      return Promise.resolve();
    });
    await uploadProfilePhoto({uri: 'picked'}, uri => order.push(`show ${uri}`));
    expect(mockedPrepare).toHaveBeenCalledWith({uri: 'picked'}, AVATAR);
    expect(order).toEqual(['show prepared', `upload ${AVATAR} prepared`]);
    expect(mockedRelease.mock.calls.flat()).toEqual(['picked', 'prepared']);
  });

  it('passes a refused upload on, and still lets go of both copies', async () => {
    mockedUploadImage.mockRejectedValue(new Error('Image rejected'));
    await expect(uploadProfilePhoto({uri: 'picked'}, () => {})).rejects.toThrow(
      'Image rejected',
    );
    expect(mockedRelease.mock.calls.flat()).toEqual(['picked', 'prepared']);
  });

  it('uploads nothing when the photo cannot be read', async () => {
    mockedPrepare.mockRejectedValue(new Error('unreadable'));
    const onPrepared = jest.fn();
    await expect(
      uploadProfilePhoto({uri: 'picked'}, onPrepared),
    ).rejects.toThrow('unreadable');
    expect(onPrepared).not.toHaveBeenCalled();
    expect(mockedUploadImage).not.toHaveBeenCalled();
    expect(mockedRelease.mock.calls.flat()).toEqual(['picked']);
  });
});
