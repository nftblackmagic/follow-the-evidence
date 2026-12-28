# follow-the-evidence（追问式深度调研）

An agent skill for evidence-driven deep research. Starting from a topic, a news item, a paper or a
confusion you can't quite name, it reconstructs how something actually happened: it replays the known
process, finds the first step that can't be explained, fetches the original source for that step, and
repeats. The output is one or more self-contained passages of observation, explanation or argument,
with boundaries and unknowns kept. The skill itself is written in Chinese.

Works in both **Claude Code** and **Codex** from the same files.

## Install

```sh
git clone https://github.com/nftblackmagic/follow-the-evidence.git && cd follow-the-evidence
./install.sh
```

This symlinks `skills/follow-the-evidence` into `~/.claude/skills/` and `~/.codex/skills/`, so pulling
the repo updates both. `./install.sh --remove` takes the links away. Restart the agent afterwards.

Inside this repo no install is needed: `.claude/skills/` and `.agents/skills/` already link to the
skill, so either agent picks it up when started here.

## Use

- Claude Code: `/follow-the-evidence 我有个选题……`, or just describe the topic and it triggers itself.
- Codex: `$follow-the-evidence 我一直没想通……`, or implicitly in the same way.

## Layout

| Path | Purpose |
|---|---|
| `skills/follow-the-evidence/SKILL.md` | The skill: where to start, the evidence loop, writing and stopping rules |
| `skills/follow-the-evidence/references/moves.md` | Nine investigation moves matched to symptoms, with a branching example |
| `skills/follow-the-evidence/references/records.md` | Research records for long-running work, and how to back-test the method |
| `skills/follow-the-evidence/agents/openai.yaml` | Codex/ChatGPT interface metadata (ignored by Claude Code) |
| `skills/follow-the-evidence/assets/icon.svg` | Icon |
| `install.sh` | Links the skill into both agents' personal skill folders |
