# Rejected-items review

These are the 315 items an AI reviewer had rejected (204 questions, 111 concept cards). A reject is final for a version, so they could not be released. Claude reviewed each one in this repository and wrote one decision per item.

- `reviews/rejected/questions.jsonl`: `{"id", "decision", "answer", "fix"?, "note"}`. A fix carries the whole corrected `options` list and/or `stem`, and `answerIndex` when the key moves.
- `reviews/rejected/cards-*.jsonl`: `{"item": "C-<conceptId>", "decision", "fix"?: {"core"?, "trap"?}, "note"}`.

Decisions: questions 63 keep, 132 fix, 9 drop; cards 42 keep, 69 fix.

- **keep:** the reject was wrong (often it quoted another item, or misread the key). The same text goes in as a new version.
- **fix:** a wrong fact, overstatement, truncated option, or stem that did not match the options. The corrected text goes in as a new version.
- **drop:** single-study trivia or claims that cannot be checked. The question is quarantined (reversible) and flagged `held_editorial` in the bank.

## Who approves

Approvals are recorded under a separate AI reviewer member whose model is `claude-opus-5-5`, the model that made these decisions. They are not recorded under External reviewer 1. As in the held round, the owner decided there is no human step: this AI verdict is the last check for the clearable flags (`key_doubtful`, `multi_key`, `chatgpt_clinical_gate`). The one `image_ref` question has its stem rewritten to stand alone, so that flag comes off.

## Apply

```
node ops/apply-rejected-review.mjs --reviewer <uuid> --admin <uuid> --dry-run
node ops/apply-rejected-review.mjs --reviewer <uuid> --admin <uuid>
node ops/apply-rejected-review.mjs --write-bank
```

Then rebuild the blind bank, attest the new approvals and release, as in `docs/HELD-REVIEW.md`.
