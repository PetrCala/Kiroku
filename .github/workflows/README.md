# Kiroku GitHub Workflows

The release-cycle guide lives in [contributingGuides/philosophies/DEPLOYING.md](../../contributingGuides/philosophies/DEPLOYING.md).

Use that guide as the source of truth for how `master`, `staging`, `production`, `StagingDeployCash`, deploy locks, blockers, and cherry-picks fit together.

This folder contains the workflow implementations for that cycle. If workflow behavior changes, update the guide in the same PR.

## Failure alerts

These production failures post a silent warning to the private `#alerts` Discord channel, through the [`notifyDiscord`](../actions/composite/notifyDiscord/action.yml) action:

- `deployWeb.yml`: the live deploy to production failed, including the check that the new build is live.
- `deploy.yml`: the `prep` job failed. The later jobs post their own failures to `#announce`.

The action reads the repo secret `DISCORD_ALERTS_WEBHOOK_URL`, the webhook of `#alerts`. While it is unset, the step logs a warning and passes. The message format is shared with kiroku-api, so change both repos together.
