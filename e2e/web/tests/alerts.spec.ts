import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {ONYX_KEYS, readOnyx} from '../fixtures/reconnect';
import {HomePage} from '../pages/HomePage';
import {TabNav} from '../pages/TabNav';

/**
 * The app's popups reach the browser. react-native-web ships `Alert.alert` as an
 * empty method, so a call that bypasses `@components/Alert` shows nothing at all
 * and only a real browser dialog proves otherwise.
 *
 * None of these writes to the test account: copying a link is local, the
 * broken file fails to decode before any upload, and offline the picker never
 * opens.
 */

/**
 * Run `action`, record the browser dialog it raises and accept it. A dialog
 * blocks the page, so `action` can't be awaited before the dialog is answered.
 */
async function acceptDialog(page: Page, action: () => Promise<unknown>) {
  const dialogPromise = page.waitForEvent('dialog', {timeout: 15_000});
  const actionPromise = action();
  const dialog = await dialogPromise;
  const seen = {type: dialog.type(), message: dialog.message()};
  await dialog.accept();
  await actionPromise;
  return seen;
}

/** The camera button on the signed-in user's own Profile. */
async function openAvatarPicker(page: Page) {
  const homePage = new HomePage(page);
  await homePage.goto();
  await homePage.openOwnProfile();
  // By id: a profile with no photo yet gives the empty circle the same name.
  const button = page.getByTestId('profile-photo-change');
  await expect(button).toHaveAccessibleName('Choose a profile photo');
  return button;
}

test.describe('browser popups', () => {
  test('confirms that the share link was copied', async ({authedPage}) => {
    await authedPage
      .context()
      .grantPermissions(['clipboard-read', 'clipboard-write']);
    await new HomePage(authedPage).goto();
    await new TabNav(authedPage).open('Settings');
    await authedPage.getByText('Share the app', {exact: true}).click();

    const copyLink = authedPage.getByText('Copy share link to clipboard');
    await expect(copyLink).toBeVisible();

    expect(await acceptDialog(authedPage, () => copyLink.click())).toEqual({
      type: 'alert',
      message: 'Success\nShare link copied to clipboard!',
    });
  });

  test('reports an image that cannot be read', async ({authedPage}) => {
    const button = await openAvatarPicker(authedPage);

    const fileChooserPromise = authedPage.waitForEvent('filechooser');
    await button.click();
    const fileChooser = await fileChooserPromise;

    const seen = await acceptDialog(authedPage, () =>
      fileChooser.setFiles({
        name: 'broken.png',
        mimeType: 'image/png',
        buffer: Buffer.from('not an image'),
      }),
    );
    expect(seen).toEqual({
      type: 'alert',
      message:
        'Photo Choice Failed\nThere was an error when selecting your photo. Please try again.',
    });
  });

  test('says an upload needs a connection while offline', async ({
    authedPage,
  }) => {
    const button = await openAvatarPicker(authedPage);

    await authedPage.context().setOffline(true);
    await expect
      .poll(
        async () =>
          (await readOnyx<{isOffline?: boolean}>(authedPage, ONYX_KEYS.NETWORK))
            ?.isOffline,
      )
      .toBe(true);

    expect(await acceptDialog(authedPage, () => button.click())).toEqual({
      type: 'alert',
      message:
        'You appear to be offline.\nThis feature requires an active internet connection to be used.',
    });

    await authedPage.context().setOffline(false);
  });
});
