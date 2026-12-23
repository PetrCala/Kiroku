# Styles migration

One-off tools for moving the styles into the form that `docs/styles.md` describes. The folder goes away when that's done, so nothing outside it may import from it.

## Running it again on a newer master

Start from a branch on the new master that has this folder and none of the steps' changes in `src`. Run the steps in this order and commit after each:

```bash
bun scripts/styles-migration/migrate.ts comments     # commented-out code, dead fonts and types
bun scripts/styles-migration/migrate.ts split        # staticStyles, dynamicStyles, plainStyles
bun scripts/styles-migration/migrate.ts merge        # copies of a style become one
bun scripts/styles-migration/migrate.ts tokens       # raw colours, shadows and type sizes get a name
bun scripts/styles-migration/migrate.ts localSheets  # StyleSheet.create in components moves to index.ts
bun scripts/styles-migration/migrate.ts inline       # inline style objects that equal helper classes
```

Each step formats the files it changed and does nothing the second time. A step ends with exit code 1 when something isn't as `migrationData.ts` says, and prints each place: a style that another branch changed, a component with a new local sheet, a use it can't rewrite. Everything else is done by then, so either extend the table and run the step again, or finish those places by hand.

`merge` and `localSheets` also print where a list of styles took the place of one style. Look at new ones: a component that spreads its `style` needs one object.

`inline` has no table. It converts an object that is written with literals, `theme` and `variables` and equals one to three helper classes everywhere, and prints the rest with the reason. Those are for a person: a style with a new name needs one. It leaves alone:

- a constant with a name of its own, such as `BADGE_GAP`, even where a helper class has the same number;
- a theme colour that only looks like the one in the helper class (`theme.componentBG` and `appBG`);
- a place next to a style that may overrule the helper class on web. There, a specific property of a created style beats a general one whatever their order, and a plain object beats both.

What had to be done by hand is in the commits after the script's, so on a newer master cherry-pick those.

On a branch that was made before this change and is now rebased, run all six steps again. Styles and sheets that the branch added are reported or moved.

## Checking it

```bash
bun scripts/styles-migration/dumpStyles.ts --out=before.json   # on the commit before
bun scripts/styles-migration/dumpStyles.ts --out=after.json    # after a step
bun scripts/styles-migration/dumpStyles.ts --compare before.json after.json
bun scripts/findUnusedStyles.ts
```

The dump holds every style, theme colour and variable on web, iOS and Android, in both themes and at several text sizes. `auditStyles.ts` writes the report on how the app uses its styles.
