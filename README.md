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

## Monid (optional)

Some originals sit on platforms a normal web fetch cannot read, such as X threads or Xiaohongshu
notes. For those the skill can call [Monid](https://monid.ai), a pay-per-request data catalog, through
`skills/follow-the-evidence/scripts/monid.mjs`. The skill works without it; it then says which
original it could not read.

```sh
npm install -g @monid-ai/cli@latest
cp .env.example .env      # then fill in MONID_API_KEY, or run: monid keys add -k <key> -l main
node skills/follow-the-evidence/scripts/monid.mjs status
```

The script checks the quoted price before every run and refuses anything above
`MONID_MAX_USD_PER_RUN` (default $0.05) or that would pass `MONID_MAX_USD_PER_DAY` (default $0.50,
UTC day). Settings are read from the environment, then `.env` in the current folder, then `.env` in
this repo. Spend is logged to `~/.local/state/follow-the-evidence/monid-ledger.jsonl`. `.env` is
git-ignored.

## Layout

| Path | Purpose |
|---|---|
| `skills/follow-the-evidence/SKILL.md` | The skill: where to start, the evidence loop, writing and stopping rules |
| `skills/follow-the-evidence/references/moves.md` | Nine investigation moves matched to symptoms, with a branching example |
| `skills/follow-the-evidence/references/records.md` | Research records for long-running work, and how to back-test the method |
| `skills/follow-the-evidence/references/monid.md` | When and how to use Monid, and the spending rules |
| `skills/follow-the-evidence/scripts/monid.mjs` | Budget-guarded wrapper around the Monid CLI (Node, no dependencies) |
| `skills/follow-the-evidence/agents/openai.yaml` | Codex/ChatGPT interface metadata (ignored by Claude Code) |
| `skills/follow-the-evidence/assets/icon.svg` | Icon |
| `.env.example` | Template for the Monid key and spending limits |
| `install.sh` | Links the skill into both agents' personal skill folders |

## License

[MIT](LICENSE)
