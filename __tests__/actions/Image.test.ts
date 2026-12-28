/**
 * @jest-environment node
 */

/**
 * The upload of one image. What this pins down: progress arrives as a number
 * from 0 to 1, and a missing upload url or a refused PUT rejects before the
 * server is asked to finalize anything.
 */
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import {uploadImage} from '@userActions/Image';
import CONST from '@src/CONST';

const mockRequest = jest.fn<Promise<unknown>, [string]>();
jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: (command: string) => mockRequest(command),
}));

const {AVATAR} = CONST.IMAGE_UPLOAD_KIND;
const mockSend = jest.fn();
let bucketStatus = 200;

/** A bucket that takes a quarter of the photo, then answers. */
class BucketRequest {
  status = 0;

  upload: {onprogress?: (event: Record<string, unknown>) => void} = {};

  onload?: () => void;

  open = jest.fn();

  setRequestHeader = jest.fn();

  send() {
    mockSend();
    this.upload.onprogress?.({lengthComputable: true, loaded: 1, total: 4});
    this.status = bucketStatus;
    this.onload?.();
  }
}

const realXMLHttpRequest = global.XMLHttpRequest;
let fetchSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  bucketStatus = 200;
  mockRequest.mockResolvedValue({
    uploadUrl: 'https://bucket.test/put',
    objectPath: 'photo.jpg',
  });
  global.XMLHttpRequest = BucketRequest as unknown as typeof XMLHttpRequest;
  fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
    blob: () => Promise.resolve({}),
  } as Awaited<ReturnType<typeof fetch>>);
});

afterEach(() => {
  global.XMLHttpRequest = realXMLHttpRequest;
  fetchSpy.mockRestore();
});

const commands = () => mockRequest.mock.calls.map(([command]) => command);

it('reports progress from 0 to 1, then finalizes', async () => {
  const onProgress = jest.fn();

  await uploadImage(AVATAR, 'file:///photo.jpg', onProgress);

  expect(onProgress.mock.calls).toEqual([[0.25], [1]]);
  expect(commands()).toEqual([
    READ_COMMANDS.GET_IMAGE_UPLOAD_URL,
    WRITE_COMMANDS.FINALIZE_IMAGE,
  ]);
});

it('finalizes nothing when the bucket refuses the photo', async () => {
  bucketStatus = 500;

  await expect(
    uploadImage(AVATAR, 'file:///photo.jpg', () => {}),
  ).rejects.toThrow('Image upload failed with status 500');
  expect(commands()).toEqual([READ_COMMANDS.GET_IMAGE_UPLOAD_URL]);
});

it('sends nothing when there is no upload url', async () => {
  mockRequest.mockResolvedValue({});

  await expect(
    uploadImage(AVATAR, 'file:///photo.jpg', () => {}),
  ).rejects.toThrow('did not return an upload URL');
  expect(mockSend).not.toHaveBeenCalled();
  expect(commands()).toEqual([READ_COMMANDS.GET_IMAGE_UPLOAD_URL]);
});
