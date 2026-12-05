# Golden Contract — prompt-passport-and-rubric

- [ ] Emits deterministic `passport_id` and `content_sha256` independent of key ordering.
- [ ] `verifyPromptPassport` rejects any tampered field.
- [ ] Appends immutable revision records with `parent_sha256` lineage to local JSONL history.
- [ ] Keeps `evaluation_status` honest (`untested` by default until eval evidence exists).
