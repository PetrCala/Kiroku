# Agent Framework (Claude Code + GitHub Actions)

A setup for running agents (eg: code review, triage etc.) on **issues and pull requests** using [Anthropic’s Claude Code GitHub Action](https://github.com/anthropics/claude-code-action).

> **⚠️ No agent runs automatically in CI.**
> `translation-review.yml` is the only workflow in this repo using this framework. It is set to `workflow_dispatch` only and must not be changed to fire automatically on PRs, because each run costs Anthropic API credits. To review code, run `/review-code-pr` in Claude Code.

## Architecture

```
.claude/
  agents/      # One prompt per agent
  commands/    # Orchestration prompts that can call multiple agents and tools
.github/workflows/
  translation-review.yml # CI workflow that runs a command
```

## How it works

A manual dispatch starts `translation-review.yml`, which calls `anthropics/claude-code-action` with `/review-translations`. The command does the review itself and returns JSON; the workflow posts the comments with the scripts in `.claude/scripts/`. `/review-code-pr` is run by hand and uses the `code-inline-reviewer` agent.

## Tools

A command's `allowed-tools` frontmatter limits what the run may call. An agent's `tools` frontmatter lists what that agent gets. An MCP tool (`mcp__<server>__<tool>`) must be in both. See the [action's documentation](https://github.com/anthropics/claude-code-action).

## Security

- Give commands and agents the fewest tools that do the job. Restrict `Bash` to specific commands, such as `Bash(gh pr diff:*)`.
- Treat PR content as untrusted: it can carry prompt injection. An agent that reads it shouldn't be able to write files, push or reach secrets.
- With `allowed_non_write_users: "*"`, allow reading and commenting only.
