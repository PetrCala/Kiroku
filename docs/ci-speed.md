# CI speed

Why the pipelines cache and split work the way they do. How to work with the workflows day to day is in [`.claude/rules/ci-workflows.md`](../.claude/rules/ci-workflows.md).

---

## 3. Decisions

| #   | Decision                                                                               | Why                                                                                                                                                                                                                                                            |
| --- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | **Runs on `master` save the caches. Pull requests restore.**                           | GitHub lets a pull request read `master`'s caches and its own, nothing else. What it saves itself helps nobody and takes room. Exceptions: the iOS cache of the staging deploy (D5), and small or rarely used ones like the Ruby gems and the screenshot runs. |
| D2  | **Compiled C and C++ is reused through ccache, on both platforms.**                    | It hands back an object only if the compiler, the arguments, the source and every header it read are the same by content.                                                                                                                                      |
| D3  | **Compiled code is reused only for exactly the dependencies it came from.**            | ccache can't notice a header that wasn't there before. In a test, a file that asks for an optional header kept its old object after the header arrived. So there's no falling back to an older cache, and a new one starts from nothing.                       |
| D4  | **Not Xcode's own compile cache.**                                                     | 881 MB packed against 169 MB, and it doesn't cover the pods' Swift as the project stands. With that forced on, it's 1,351 MB, and we'd need two.                                                                                                               |
| D5  | **The staging deploy keeps an iOS cache of its own.**                                  | The production scheme compiles in other folders, and the folder is part of every compile command. It found 0 of 2,103 files in the test builds' cache.                                                                                                         |
| D6  | **Cache keys never contain the app version.**                                          | Every release changes `versionCode`. With it in the key, no deploy ever hit its cache, and each saved another 4 GB, over GitHub's 10 GB limit.                                                                                                                 |
| D7  | **The jobs that fill caches on `master` get no secrets.**                              | The repository is public, and any pull request can read `master`'s caches, forks included. Neither job signs anything, and the iOS one builds with a stand-in `.env` file.                                                                                     |
| D8  | **They're workflows of their own, not jobs in `preDeploy.yml`.**                       | The next version bump, the deploy lock and the failure notice all wait until a `preDeploy.yml` run is over. Filling a cache takes a long time.                                                                                                                 |
| D9  | **iOS deploys build in one step and upload in another.**                               | A failed upload now repeats the upload alone. Before, the retry could build a second binary, and Crashlytics got the symbols of that one while Apple had the first.                                                                                            |
| D10 | **`pod install` runs only when the cached pods don't match.**                          | The lock file and project now hold what `pod install` writes, and the cache key holds what it reads ([`podsCacheInputs.sh`](../.github/scripts/podsCacheInputs.sh)). In return, whoever changes a pod has to commit both files.                                |
| D11 | **ccache in local iOS builds needs `USE_CCACHE=1`.**                                   | Having it installed used to be enough. Then a Mac with ccache and CI wrote different Xcode projects, and CI ran `pod install` on every build.                                                                                                                  |
| D12 | **Bun installs `node_modules` from scratch into memory.**                              | It beats restoring a cache, because writing to the runner's disk is the slow part. It also frees that room.                                                                                                                                                    |
| D13 | **Pull requests that touch only docs skip lint, typecheck and tests inside the jobs.** | A required check that never reports blocks the merge. So the jobs still start, look at the changed files and stop.                                                                                                                                             |
| D14 | **`test (job 3)` and `React Compiler Compliance` stay as names.**                      | The ruleset on `master` asks for them. They're skipped, which GitHub counts as passed, and they start only to report a failure.                                                                                                                                |
| D15 | **The native builds still install with npm.**                                          | Moving them to Bun touches the Pods key and postinstall scripts, and it needs Petr's go. The slow part of their setup was unpacking Skia's unused libraries, and those are now left out.                                                                       |

## 4. Who fills which cache

| Cache                                       | Filled by                                                    | Used by                        |
| ------------------------------------------- | ------------------------------------------------------------ | ------------------------------ |
| Android: Gradle outputs and downloads       | `warmAndroidCache.yml`, started by `preDeploy.yml` on a miss | test builds, staging deploys   |
| Android: compiled C++ (three kept)          | the same                                                     | the same                       |
| iOS: compiled C, C++ and Objective-C        | `seedIosCompileCache.yml`, when the pods or patches changed  | test builds                    |
| iOS: the same for the production scheme     | the first staging deploy after such a change                 | later staging deploys          |
| Pods, gems, `node_modules` for both systems | the two warm-up jobs in `preDeploy.yml`                      | every native build             |
| Web build (two kept)                        | `webBuild.yml` on `master`                                   | the web check on pull requests |

GitHub allows a repository 10 GB of caches and drops the least recently used past that.

## 6. What to expect

- **After a dependency, a patch or a pod changed,** builds compile everything again until the caches are filled, counted from the merge. So does the pull request that makes the change. If a workflow that fills a compile cache fails, it posts to Discord.
- **The first staging deploy after such a change** compiles iOS in full and saves the cache for the next one.
- **A branch without that change** keeps its compiled code: the last three Android caches stay, and the iOS ones until GitHub drops them.
- **ccache doesn't cover Swift,** so RevenueCat's Swift code and the JS bundle are what's left in an iOS build.
- **Comparing a cached iOS build with an uncached one,** compare the object files, not the finished app: Apple's linker gives builds of one commit different UUIDs, with or without a cache.
- **Damaged caches:** ccache treats a damaged entry as missing and compiles again. Gradle stops with an error instead, so the deploy's retry starts without its build outputs. A test build fails until the damaged cache is deleted and filled again.

## 7. Decisions for Petr to confirm

1. **The iOS deploy waits up to 40 minutes for App Store Connect to list an uploaded build.** Some accepted uploads take over half an hour, and in the worst case a Mac sits waiting that long.
2. **ccache in local iOS builds is opt-in** (D11).
3. **The ruleset on `master`** can drop `test (job 3)`, and `React Compiler Compliance` if a failure in `typecheck` is enough. Then the two stand-in jobs can go (D14).
4. **npm to Bun for the native builds** (D15): not done and not measured.
