import type {FeedPhoto} from '@components/SessionFeed/useFeedPhotos';
import type {SessionPhotoViewerPhoto} from '@components/SessionPhotoViewer';

/**
 * The photos on top of a session page as the viewer takes them, in the same
 * order, so the photo that was tapped is the one it opens at.
 */
function getViewerPhotos(photos: FeedPhoto[]): SessionPhotoViewerPhoto[] {
  return photos.map(({id, photo, signed}) => ({
    id,
    path: photo.path,
    w: photo.w,
    h: photo.h,
    url: signed?.url,
  }));
}

export default getViewerPhotos;
