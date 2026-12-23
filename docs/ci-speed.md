# Faster CI

What slowed the pipelines down in December 2026, what changed, and why it was done this way. How to work with the workflows day to day is in [`.claude/rules/ci-workflows.md`](../.claude/rules/ci-workflows.md).

**Status: built, waiting for Petr's review.** The calls that are his are in section 7.

---

## 1. What was slow

Measured on the app's 4,700 workflow runs of 2026-12-05 to 12-23, 1,764 of them step by step.

| #   | Bottleneck                                         | Evidence                                                                                                                                                                                                                   |
| --- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | iOS test builds compile everything every time      | Median 29 min over 92 builds. About 22 of the 25 minutes in Fastlane are pods, which hardly ever change.                                                                                                                   |
| 2   | Android compiles all its C++ every time            | Median 28.5 min per staging deploy, 22 min 46 s of it in Fastlane. The last 13 minutes are only C++.                                                                                                                       |
| 3   | The Android cache never hits on a deploy           | Its key covered `versionCode`, which every release changes. Each deploy saved another 4 GB, so the repository went over GitHub's 10 GB limit and other caches were thrown out.                                             |
| 4   | An iOS upload that worked was treated as failed    | In 13 of the 15 slowest deploys the upload ended in an error although Apple had the build. In six, Apple took longer to list it than the 10 minutes the lane waited, so the lane uploaded it again or built the app again. |
| 5   | `pod install` ran on every iOS build               | The committed `Podfile.lock` and Xcode project differed from what `pod install` writes, so the check for "nothing to do" never passed. 58 s each time.                                                                     |
| 6   | A Mac started after every merge                    | It nearly always found the caches in place. An account gets five Macs at once.                                                                                                                                             |
| 7   | Pull request checks spent half their time on setup | 18 to 21 s of setup in each of seven jobs. A push waited 106 s, nearly all of it for the web build.                                                                                                                        |

## 2. What it does now

| What                                 | Before         | After                                          |
| ------------------------------------ | -------------- | ---------------------------------------------- |
| iOS test build, Fastlane step        | 25 min 21 s    | 8 min 46 s to 10 min 56 s, six runs            |
| iOS staging build, up to the upload  | 22 min 6 s     | 8 min 16 s                                     |
| Android staging build, Fastlane step | 22 min 46 s    | 6 min 20 s to 8 min 51 s                       |
| Android test build, Fastlane step    | 22 min 24 s    | 6 min 2 s to 8 min 29 s                        |
| Web build check                      | 101 s          | about 15 s, up to 50 s for a very large change |
| Lint                                 | 42 s           | 22 s                                           |
| Typecheck and React Compiler         | 27 s and 31 s  | 12 s, in one job                               |
| Unit tests                           | 3 jobs of 36 s | 2 jobs of 23 and 31 s                          |
| Jobs per push to a pull request      | 7              | 5                                              |
| Mac started after a merge            | always         | only when a cache is missing                   |

"Before" is the median of real runs, except the iOS staging build, which used to be one step with the upload; that one is a build without a cache on the same day. "After" comes from test workflows that ran the same steps with the caches filled. The first builds after a dependency changed take the old time (section 6).

## 3. Decisions

| #   | Decision                                                                               | Why                                                                                                                                                                                                                                                            |
| --- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | **Runs on `master` save the caches. Pull requests restore.**                           | GitHub lets a pull request read `master`'s caches and its own, nothing else. What it saves itself helps nobody and takes room. Exceptions: the iOS cache of the staging deploy (D5), and small or rarely used ones like the Ruby gems and the screenshot runs. |
| D2  | **Compiled C and C++ is reused through ccache, on both platforms.**                    | It hands back an object only if the compiler, the arguments, the source and every header it read are the same by content.                                                                                                                                      |
| D3  | **Compiled code is reused only for exactly the dependencies it came from.**            | ccache can't notice a header that wasn't there before. In a test, a file that asks for an optional header kept its old object after the header arrived. So there's no falling back to an older cache, and a new one starts from nothing.                       |
| D4  | **Not Xcode's own compile cache.**                                                     | 881 MB packed against 169 MB, and it doesn't cover the pods' Swift as the project stands. With that forced on, it's 1,351 MB, and we'd need two.                                                                                                               |
| D5  | **The staging deploy keeps an iOS cache of its own.**                                  | The production scheme compiles in other folders, and the folder is part of every compile command. It found 0 of 2,103 files in the test builds' cache.                                                                                                         |
| D6  | **Cache keys never contain the app version.**                                          | See bottleneck 3. With the version left out, the Android key changed 5 times in 397 commits.                                                                                                                                                                   |
| D7  | **The jobs that fill caches on `master` get no secrets.**                              | The repository is public, and any pull request can read `master`'s caches, forks included. Neither job signs anything, and the iOS one builds with a stand-in `.env` file.                                                                                     |
| D8  | **They're workflows of their own, not jobs in `preDeploy.yml`.**                       | The next version bump, the deploy lock and the failure notice all wait until a `preDeploy.yml` run is over. Filling a cache takes 26 to 42 minutes.                                                                                                            |
| D9  | **iOS deploys build in one step and upload in another.**                               | A failed upload now repeats the upload alone. Before, the retry could build a second binary, and Crashlytics got the symbols of that one while Apple had the first.                                                                                            |
| D10 | **`pod install` runs only when the cached pods don't match.**                          | The lock file and project now hold what `pod install` writes, and the cache key holds what it reads ([`podsCacheInputs.sh`](../.github/scripts/podsCacheInputs.sh)). In return, whoever changes a pod has to commit both files.                                |
| D11 | **ccache in local iOS builds needs `USE_CCACHE=1`.**                                   | Having it installed used to be enough. Then a Mac with ccache and CI wrote different Xcode projects, which caused bottleneck 5.                                                                                                                                |
| D12 | **Bun installs `node_modules` from scratch into memory.**                              | Setup takes 4 s, against 21 s for restoring a 439 MB cache, because writing to the runner's disk was the slow part. It also frees that room.                                                                                                                   |
| D13 | **Pull requests that touch only docs skip lint, typecheck and tests inside the jobs.** | A required check that never reports blocks the merge. So the jobs still start, look at the changed files and stop.                                                                                                                                             |
| D14 | **`test (job 3)` and `React Compiler Compliance` stay as names.**                      | The ruleset on `master` asks for them. They're skipped, which GitHub counts as passed, and they start only to report a failure.                                                                                                                                |
| D15 | **The native builds still install with npm.**                                          | Moving them to Bun touches the Pods key and postinstall scripts, and it needs Petr's go. The slow part of their setup was unpacking Skia's unused libraries, and those are now left out.                                                                       |

## 4. Who fills which cache

| Cache                                       | Packed size        | Filled by                                                    | Used by                        |
| ------------------------------------------- | ------------------ | ------------------------------------------------------------ | ------------------------------ |
| Android: Gradle outputs and downloads       | 2.0 GB             | `warmAndroidCache.yml`, started by `preDeploy.yml` on a miss | test builds, staging deploys   |
| Android: compiled C++                       | 0.3 GB, three kept | the same                                                     | the same                       |
| iOS: compiled C, C++ and Objective-C        | 0.17 GB            | `seedIosCompileCache.yml`, when the pods or patches changed  | test builds                    |
| iOS: the same for the production scheme     | 0.25 GB            | the first staging deploy after such a change                 | later staging deploys          |
| Pods, gems, `node_modules` for both systems | about 0.8 GB       | the two warm-up jobs in `preDeploy.yml`                      | every native build             |
| Web build                                   | 0.1 GB, two kept   | `webBuild.yml` on `master`                                   | the web check on pull requests |

With the browser and Bun downloads that's up to 5 GB of the 10 GB GitHub allows. Before, three copies of the Android cache alone took 12.

## 5. Is it the same app?

- **Android:** every compiled library, `classes.dex` and the JS bundle were byte-identical in a build with the caches and one without, for all four processor types. Of 1,350 files, five differed: three signature files, a report of the code shrinker and a resource table of the same size.
- **iOS:** all 3,132 object files of a cached and an uncached build hold the same code. File lists, bundle ids, signing, entitlements and dSYMs match too.
- **iOS builds of the same commit can have different UUIDs, with or without a cache.** Apple's linker picks one of two results: 14 links of the same objects gave each one 7 times. So compare the objects and not the finished app.
- **Changed headers are noticed.** Two widely used React Native headers were changed, one of them without a change in size or date. The cached build came out equal to the uncached one.
- **New headers are why the caches need an exact match** (D3).
- **Damaged caches:** ccache treats a damaged entry as missing and compiles again. Gradle stops with an error instead, so the deploy's retry starts without its build outputs. A test build fails until the damaged cache is deleted and filled again.

## 6. What to expect

- **After a dependency, a patch or a pod changed,** builds take the old time until the caches are filled again: about 26 minutes for iOS and 40 for Android, counted from the merge. So does the pull request that makes the change. If a workflow that fills a compile cache fails, it posts to Discord.
- **The first staging deploy after such a change** compiles iOS in full and saves the cache for the next one.
- **A branch without that change** keeps its compiled code: the last three Android caches stay, and the iOS ones until GitHub drops them.
- **Branches from before all of this** still build. They do it without the compile caches.
- **What's left in an iOS build:** RevenueCat's Swift code (5.5 minutes) and the JS bundle (2 min 40 s). ccache doesn't cover Swift.

## 7. Decisions for Petr to confirm

1. **The iOS deploy waits up to 40 minutes, not 10, for App Store Connect to list a build.** Six of 13 accepted uploads took longer than 10 minutes, the slowest 37. In the worst case a Mac sits waiting for half an hour longer. The commit stands alone, so it can be dropped.
2. **ccache in local iOS builds is now opt-in** (D11).
3. **The ruleset on `master`** can drop `test (job 3)`, and `React Compiler Compliance` if a failure in `typecheck` is enough. Then the two stand-in jobs can go (D14).
4. **npm to Bun for the native builds** (D15): not done and not measured.
5. **Several browser tests at once** need a second test account on the dev database. With one account they'd overwrite each other's sessions.
