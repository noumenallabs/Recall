# [DO NOT MERGE] Temporary Delivery: Literature-Verified MedMCQA Reworded JSONL Exports

> **[DO NOT MERGE TO `main`.]** This directory exists solely on a temporary audit-delivery draft branch/PR (`#84`) so the repository owner can download, check out (`gh pr checkout 84`), and audit the 19 literature-verified full-bank MedMCQA reworded/import-ready JSONL files directly from GitHub. No existing tracked files outside `exports/medmcqa-reworded/` were modified, and PR #82 / PR #83 were left untouched.

## Dataset Summary (Literature-Verified Refresh)

- **Staged records**: `76,433` across `19` subjects (`*-import-ready.jsonl`)
- **Literature verification**: `67,548` / `76,433` (`88.38%`) marked `webVerified: true`
- **Verified anchors**: `78,419` verified PubMed / PMC / StatPearls anchors
- **Validation**: `0` validator errors on `ops/validate-medmcqa-reworded.mjs`
- **Non-dropped literature disagreements**: `25` entries documented in `disagreements-non-dropped.json`

## ZIP Archives & Disagreements Report

| File | Size (bytes) | Contents | SHA-256 |
| --- | ---: | --- | --- |
| `medmcqa-reworded-part1-of-2.zip` | 15,071,304 | 10 JSONL files | `eab09967435802092da815ef457cbc30f88984c7cd3d2fad3e65b023bc15bdb1` |
| `medmcqa-reworded-part2-of-2.zip` | 14,968,873 | 9 JSONL files | `7dee0869b4e3594ec746f7f339f69dede53e80e209ea344c2e7eb6b896f97a3f` |
| `disagreements-non-dropped.json` | 21,404 | 25 non-dropped literature disagreements | `c05211564301a544c9bd2950fd91e35b7a33810e93741dd7d0db5bbb8005e928` |

Verify locally after downloading or checking out the branch:

```sh
sha256sum medmcqa-reworded-part1-of-2.zip medmcqa-reworded-part2-of-2.zip disagreements-non-dropped.json
unzip -t medmcqa-reworded-part1-of-2.zip
unzip -t medmcqa-reworded-part2-of-2.zip
```

## Unpacked JSONL Files (`exports/medmcqa-reworded/jsonl/`)

All 19 `*-import-ready.jsonl` files are unpacked directly under `exports/medmcqa-reworded/jsonl/` so `gh pr checkout 84` provides immediate access without unzipping.

| # | File | Archive | Records | Size (bytes) | SHA-256 |
| ---: | --- | --- | ---: | ---: | --- |
| 1 | `exports/medmcqa-reworded/jsonl/anaesthesia-import-ready.jsonl` | Part 1 | 1,363 | 2,472,078 | `5672d074961d4e963b65d3d28213a52771bd9ae77d5efebf4e32dce89e1dbf3e` |
| 2 | `exports/medmcqa-reworded/jsonl/anatomy-import-ready.jsonl` | Part 1 | 6,588 | 11,984,808 | `17b89afb29601374cc5affeb1a3823847eafca8520bdf870f7044a4c92c3d800` |
| 3 | `exports/medmcqa-reworded/jsonl/biochemistry-import-ready.jsonl` | Part 1 | 4,464 | 8,293,522 | `2a88630a6b1583f467b83d226e816c712724cdbe27e7a8f50d3f940cc71217f8` |
| 4 | `exports/medmcqa-reworded/jsonl/community-medicine-import-ready.jsonl` | Part 1 | 4,377 | 7,539,921 | `5e36a63ceaa9e5303a5053408eb279ccdae6b69efb6436716ad5d06b76c49231` |
| 5 | `exports/medmcqa-reworded/jsonl/dermatology-import-ready.jsonl` | Part 1 | 925 | 1,689,142 | `89390293ac02c75a531160a93904c87e88ed27216d23c7baa3495f7cf509ff59` |
| 6 | `exports/medmcqa-reworded/jsonl/ent-import-ready.jsonl` | Part 1 | 2,102 | 4,422,890 | `a2c20b835fb625bfe7c6b53627d51a03e1b27aee3d5f5379c6d870ff67df4c0a` |
| 7 | `exports/medmcqa-reworded/jsonl/forensic-medicine-import-ready.jsonl` | Part 1 | 2,141 | 4,303,662 | `2e493b83c60289ccb6905be57574d990ba3b4b259b495d8bce56f62faa5ba475` |
| 8 | `exports/medmcqa-reworded/jsonl/medicine-import-ready.jsonl` | Part 1 | 8,206 | 16,042,206 | `13bbfc031b35aa0a8c81c953dac415ab7efb0afc5281f26b9b080234d7397a58` |
| 9 | `exports/medmcqa-reworded/jsonl/microbiology-import-ready.jsonl` | Part 1 | 4,534 | 8,269,429 | `1fac4088b3f39b892b4b56cd860e2463abd5cbb30eaff61b9b587eb7c8d7fd71` |
| 10 | `exports/medmcqa-reworded/jsonl/obstetrics-and-gynaecology-import-ready.jsonl` | Part 1 | 4,615 | 8,806,299 | `0e94b363b88721364fe9421cdbc1e7c9b780528e87e7d507f63366d96206fb43` |
| 11 | `exports/medmcqa-reworded/jsonl/ophthalmology-import-ready.jsonl` | Part 2 | 3,015 | 5,951,541 | `a5ec4a7df9413fb78324fdc45adab1b7b99ba19714b3eab0b8c562690ad74c66` |
| 12 | `exports/medmcqa-reworded/jsonl/orthopaedics-import-ready.jsonl` | Part 2 | 1,431 | 2,991,087 | `a8115f5861f530cfc30510dd68d66466ddcf850ed86007bce65fc000d1cb200c` |
| 13 | `exports/medmcqa-reworded/jsonl/pathology-import-ready.jsonl` | Part 2 | 7,095 | 14,029,532 | `95b7ac1e6443d8d70edcd6a458cd4a6648b80c80f5a2d64bfe5045174e5e563f` |
| 14 | `exports/medmcqa-reworded/jsonl/pediatrics-import-ready.jsonl` | Part 2 | 3,145 | 6,014,862 | `6c747ae13ebd2d5cc50c023de1ea47821a65deb50cf6526f1abf46763fd85bc5` |
| 15 | `exports/medmcqa-reworded/jsonl/pharmacology-import-ready.jsonl` | Part 2 | 6,769 | 12,719,114 | `88e145ac4545e9cfb5af9014b2987500914e7d30152d45f232602ec3eb916db1` |
| 16 | `exports/medmcqa-reworded/jsonl/physiology-import-ready.jsonl` | Part 2 | 4,425 | 8,384,664 | `46c1949711810eb7adba6c6eae96ba7c5ca1ef84c754bdf4b96b1f3510f7d7fa` |
| 17 | `exports/medmcqa-reworded/jsonl/psychiatry-import-ready.jsonl` | Part 2 | 2,099 | 4,352,240 | `0f69640c027c0af175d4750484807ad02aabfebc04a3a3985ff4c083786dbf12` |
| 18 | `exports/medmcqa-reworded/jsonl/radiology-import-ready.jsonl` | Part 2 | 2,091 | 4,288,631 | `3a66bb7075ab6801c91a10436e6a3d50b2bc7b5259ca39e75ff275b5f3cab57b` |
| 19 | `exports/medmcqa-reworded/jsonl/surgery-import-ready.jsonl` | Part 2 | 7,048 | 13,277,461 | `f8c1da26ff90ac6b262c9979f23c1adfb3adb515bdcd1abe99bfc541dd4f25ac` |
