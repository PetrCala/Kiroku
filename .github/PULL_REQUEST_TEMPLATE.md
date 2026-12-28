### Details

<!-- Explanation of the change or anything fishy that is going on -->

<!--
Link the issue with its full URL. Don't use closing keywords like `fixes`: issues are closed by the release flow.
-->

### Tests

<!-- Numbered manual steps a reviewer can repeat in development, with the expected outcomes. -->

- [ ] Verify that no errors appear in the JS console

### Offline tests

<!-- Steps for offline, slow or spotty connections. -->

### QA Steps

<!-- Numbered steps to verify on staging. -->

- [ ] Verify that no errors appear in the JS console

### PR Author Checklist

- [ ] The `Tests`, `Offline tests` and `QA Steps` sections cover the change, including failure cases
- [ ] I tested on iOS, Android and web, with no new console errors
- [ ] I tested the other places that use any shared component or utility I changed
- [ ] If a screen can be opened by a deeplink, I tested the link signed in and signed out
- [ ] New copy is in `src/languages` and follows [COPY_VOICE](https://github.com/PetrCala/Kiroku/blob/master/contributingGuides/COPY_VOICE.md); numbers and dates go through the locale helpers
- [ ] UI changes: form inputs line up and new screens scroll
- [ ] The code follows the [Review Guidelines](https://github.com/PetrCala/Kiroku/blob/master/contributingGuides/PR_REVIEW_GUIDELINES.md) and [STYLE](https://github.com/PetrCala/Kiroku/blob/master/contributingGuides/STYLE.md)

### Screenshots/Videos

<details>
<summary>Android</summary>

<!-- add screenshots or videos here -->

</details>

<details>
<summary>iOS</summary>

<!-- add screenshots or videos here -->

</details>

<details>
<summary>Web</summary>

<!-- add screenshots or videos here -->

</details>
