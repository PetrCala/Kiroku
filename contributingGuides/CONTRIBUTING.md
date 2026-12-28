# Contributing to Kiroku

Thank you for your interest in contributing to Kiroku. Contributions of any size are welcome.

## Getting started

- Set up your environment with the [README](../README.md).
- Check the [technology stack](TECHNOLOGY.md) if parts of it are new to you.
- Read the [coding standards](STYLE.md).
- To see how merged code reaches testers and users, read the [deploying guide](philosophies/DEPLOYING.md).

## Join our Discord

Contributors talk in our [Discord](https://discord.gg/PjvUFkuwMv). You can also report bugs and suggest ideas there.

## Contribution workflow

All code changes go through a pull request.

1. Fork the repository and create a branch.
2. Make your change. If you add user-facing text, add the English strings to `src/languages/en.ts`, then fill the other locales with the `translate` skill. A unit test fails while a locale lacks a key.
3. Open a pull request against `master` and fill in the template, including the manual tests you ran. Don't target `staging` or `production`; those are handled by the [release process](philosophies/DEPLOYING.md).
4. GitHub requests a review from the code owner automatically.
5. These checks must pass before a merge:
   - ESLint
   - TypeScript
   - Unit tests
   - React Compiler compliance
6. A maintainer reviews the pull request, may ask for changes, and merges it.

Reviewers follow the [review guidelines](PR_REVIEW_GUIDELINES.md).

## Developer guides

- **Navigation:** [`NAVIGATION.md`](NAVIGATION.md)
- **Offline behavior:** [`philosophies/OFFLINE.md`](philosophies/OFFLINE.md)
- **App icons** (logo, badge colors, build variants): [`scripts/ICON_UPDATE.md`](../scripts/ICON_UPDATE.md)
- **iOS development** (`xUnique` setup for deterministic Xcode project diffs): [`IOS_DEVELOPMENT.md`](IOS_DEVELOPMENT.md)
