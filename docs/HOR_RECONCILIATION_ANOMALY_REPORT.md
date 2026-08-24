# HOR Live Reconciliation Anomaly Report

Date: 2026-08-24  
Project: `gtyxjbpbsvzdqfiamnvh`  
Method: privileged, read-only SQL through the linked Supabase project.

No `INSERT`, `UPDATE`, `DELETE`, repair RPC, cache rewrite, or historical
normalization was performed.

## 1. Duplicate stock-movement groups (41)

The detector groups identical `reference_type`, `reference_id`, product,
variant, godown, movement type, and quantity. A duplicate group is evidence of
repeated-looking history, not proof that one row is invalid: several groups are
old manual stock-edit snapshots with empty references. The authoritative stock
cache currently reconciles to godown stock, so no correction is inferred.

| # | Product (ID) | Variant | Godown | Movement / qty | Reference | Count | Movement IDs | Time span |
|---:|---|---|---|---|---|---:|---|---|
| 1 | Nabhi 3 Ft Available Only On Pre-Order (`9ba08edb-d67c-49cc-8a6d-3345c7a0c0a8`) | — | — | adjustment / 1 | empty / — | 2 | `e550ecc3-8e35-47f8-9883-7078e150d3af`, `06d20d02-4aff-4ac3-8c1c-292f14660a5c` | Apr 13 09:41:02–09:41:03 |
| 2 | Iron Lingum (`d444340e-a1a9-4316-a006-0eb56d5612bf`) | — | Main Warehouse (`b719b338-75f2-4065-b225-e7b5d593e926`) | purchase / 63 | purchase_entry `ee07c333-6925-4cb5-8896-e2c7321c36bb` | 2 | `a7aadf36-6425-4324-a04e-996e4d0442ae`, `293abde4-014d-4f7e-9e17-8c8950f3fbde` | Apr 17–May 16 |
| 3 | New Brass Helix (`8d6456c4-1ea3-49a7-829b-ddf50530ec54`) | — | Main Warehouse | adjustment / 95 | stock_edit | 2 | `835ebae0-662e-44a6-8ea4-197259d3528d`, `d2f91cc6-7b8d-4077-bde0-818bd259e2f6` | May 20–Jun 23 |
| 4 | New Copper Helix (`b4892f59-c7ae-442a-848b-e4029027dcb2`) | — | Main Warehouse | adjustment / 150 | stock_edit | 2 | `36bba9fb-c6e3-4908-85ff-d6fe206c5154`, `3ab656fd-fe57-46d3-834d-57419d4da0c8` | May 20–May 29 |
| 5 | New Copper Helix | — | AURANGABAD HIGHWAY (`016b122d-14ca-4801-9cc5-fb98dd75bc3f`) | adjustment / 16 | stock_edit | 2 | `0ceb4744-6db6-44d0-b742-cb93fc08bda2`, `8b0a3ff1-c4f6-4485-b05c-4790e2f84b2a` | May 20–May 29 |
| 6 | New Copper Helix | — | AURANGABAD HIGHWAY | adjustment / 1790 | stock_edit | 2 | `3a7c4045-490a-4eda-8741-0aacc3277999`, `27b943b6-a97b-459e-80ea-39a25fc6d6d2` | May 20–May 29 |
| 7 | New Copper Helix | — | AURANGABAD HIGHWAY | adjustment / 35 | stock_edit | 2 | `5148f08e-88f8-4240-bbc5-a663ee97ba1f`, `415d1ff5-a978-4bdb-af8c-8b59c80751e0` | May 20–May 29 |
| 8 | New Spatik Lingum (`9282652e-3e42-4ebb-9c4d-d5e7ae602a29`) | — | AURANGABAD HIGHWAY | purchase / 27 | stock_edit | 2 | `62dd80c1-11f4-403f-88ac-8bcc740b0f72`, `687dcbf5-2c82-4fe6-b541-5f605f7e869b` | May 20 |
| 9 | New Spatik Lingum | — | AURANGABAD HIGHWAY | adjustment / 27 | stock_edit `9282652e-3e42-4ebb-9c4d-d5e7ae602a29` | 2 | `11e3edc7-3fbd-4039-b293-e2d20c63f107`, `d86238bb-076b-46cf-bddf-0e4b0d701acf` | May 20 |
| 10 | New Spatik Lingum | — | AURANGABAD HIGHWAY | purchase / 22 | stock_edit | 2 | `b1e51828-dd51-431e-a01b-cfd744f6baee`, `03d62161-11a6-473d-8d21-910bc27d2bc7` | May 20 |
| 11 | New Spatik Lingum | — | Main Warehouse | purchase / 6 | stock_edit | 2 | `6eadb76f-cb05-428a-8098-fd0a26a5ec1a`, `198010b8-eb17-49c4-acee-65f8ee14e1e7` | May 20 |
| 12 | New Spatik Lingum | — | AURANGABAD HIGHWAY | adjustment / 22 | stock_edit | 2 | `c1f6d219-aa9a-4c12-810f-50f74f19a9fa`, `6c86715a-178a-4483-a2e7-aa3122ea3010` | May 20 |
| 13 | New Spatik Lingum | — | Main Warehouse | adjustment / 6 | stock_edit | 2 | `4cd997fa-e7bb-4aad-9e81-875bcf26ad51`, `af496f3b-5809-401c-8700-d2f2779289b7` | May 20 |
| 14 | Aluminium Kilak (`8ba9426e-595a-4b70-9ea7-22e3c4554d33`) | — | Main Warehouse | adjustment / 58 | stock_edit | 2 | `ff743800-5198-445e-8789-b13dee4c1add`, `b1fb0d99-6703-4131-bc62-05ded4340ff9` | May 23 |
| 15 | Aluminium Kilak | — | AURANGABAD HIGHWAY | adjustment / 58 | stock_edit | 2 | `9af71935-7749-498e-bdf6-ef634781461f`, `c1e5bff9-ab67-42d9-8fdc-dd831eecaf0f` | May 23–May 29 |
| 16 | White Stone Lingum (`1e266fcb-be83-440e-b11e-c3787dfa3931`) | — | Main Warehouse | adjustment / 10 | stock_edit | 19 | `d7bff3a8-643d-44ea-90ab-fbd3c0c45bf5`, `bc301aa2-ba43-4e91-ad88-7b7d08177902`, `26abf034-377a-4c19-b846-8300c0b89a25`, `e4d35321-6d72-443c-b964-83a32c9875c2`, `35ceba79-a844-42e9-ad35-c41864f0c69b`, `465036c6-0cc0-410a-88ea-62cf2db36e54`, `d968ab9f-571d-42b0-b899-ba5b5deb43d1`, `7899b1ac-fd01-4ed9-b249-1130828e1748`, `ec0beebe-f0dc-4701-b1af-152d7d5c96ae`, `4f097f48-7fe3-4f0b-b769-5f1137a7c402`, `35cc7188-d9d5-415f-928a-c0e7af7fca2a`, `a13f748e-0c50-4608-9f30-99197c86fe6b`, `93bf1d19-82d8-4bb0-95fe-6da8b2c2713d`, `ca7a8888-a921-4199-a8c3-f878eadac742`, `20de8ccd-0055-45d6-ad4a-222ab379a87b`, `236d9b98-8208-4d2f-a045-7418bbbe15f6`, `2b92fdfe-3b1d-43b3-b9d1-a9712c1aa8e1`, `ffd0a63b-9711-4636-b506-6958059d705c`, `4927fc70-9a56-4a5d-af81-f4a9ee1bda35` | May 23–Jun 1 |
| 17 | White Stone Lingum | — | Main Warehouse | adjustment / 7 | stock_edit | 6 | `77f2b003-ff22-4799-bc97-3c6b34742fe2`, `d91987ea-f4a9-414f-868b-517b9785878e`, `a1d88e95-0e08-4559-80d9-a65c33e102b0`, `ecc1e2d6-e378-4ee8-8dc4-182898ceb15a`, `7d49dd89-7f52-417e-b326-26df0d5c72ef`, `43fd10fc-2f18-402a-94fc-05a217fd05f2` | May 23–May 29 |
| 18 | White Stone Lingum | — | Main Warehouse | adjustment / 12 | stock_edit | 6 | `0929abb1-7204-4a22-9e00-700559d3720d`, `0493958e-fefc-4e23-94d4-fe7fef2cf124`, `7331d894-8c5f-49fa-8d2a-6db59b676f31`, `c10e1ba0-260b-4a13-9ae5-a1a6c89c0c4d`, `dc8f940d-cec1-4091-a28c-d0d17724c6dc`, `a1dd3d21-7f8d-4129-9ae0-527f20deba0d` | May 23–May 29 |
| 19 | Yellow Stone Lingum (`00481faf-f16e-4d7b-bcfa-03de84c664d2`) | — | Main Warehouse | adjustment / 6 | stock_edit | 2 | `df635e52-8f5b-4350-a8ab-48fa725bbc23`, `f818d3de-e306-4391-8c76-f38465f5beed` | May 23 |
| 20 | New Brass Helix (`8d6456c4-1ea3-49a7-829b-ddf50530ec54`) | — | AURANGABAD HIGHWAY | adjustment / 7 | stock_edit | 2 | `981968de-4e04-4bbf-8a79-5a8875077d5c`, `2613df13-1b29-4c19-9e4a-342ef75f504c` | May 26–May 29 |
| 21 | New Brass Helix | — | AURANGABAD HIGHWAY | adjustment / 95 | stock_edit | 2 | `dad4bc74-0a0a-4202-abdb-ec180340c96e`, `cbd97808-54a9-4049-a085-ca58418eeb7c` | May 26–May 29 |
| 22 | New Brass Helix | — | AURANGABAD HIGHWAY | adjustment / 560 | stock_edit | 2 | `072429f7-1390-43bf-be31-3ce4c6c3a286`, `c6043ff7-b2c3-4a9b-8dee-3aa70dc6d302` | May 26–May 29 |
| 23 | New Brass Helix | — | AURANGABAD HIGHWAY | adjustment / 145 | stock_edit | 2 | `db108ccd-557a-4795-a94c-ea722316695f`, `f44435cb-aabb-48b1-841a-ade4784a8cc6` | May 26–May 29 |
| 24 | Lead Kilak (`88a5748b-bc7d-44ee-93cc-1c2b403ea863`) | — | AURANGABAD HIGHWAY | adjustment / 38 | stock_edit | 2 | `e6db44c8-28b7-4fd8-a895-707a8a27e62f`, `4c6d084c-6199-4047-a088-f794bf1ce1fd` | May 29–Jun 1 |
| 25 | Lead Kilak | — | AURANGABAD HIGHWAY | adjustment / 10 | stock_edit | 2 | `a8696cd0-dd36-4883-9ea8-3d566d6813e8`, `14eb123d-ff7a-4041-956a-ba23b8261b67` | May 29–Jun 1 |
| 26 | White Stone Lingum | — | AURANGABAD HIGHWAY | adjustment / 10 | stock_edit | 16 | `4ced992a-d887-42ee-a994-b76b22138c6e`, `24a0d3ff-f764-43bc-bc86-e83e00737016`, `b4def851-d709-4dae-8fe0-95b3e3f94246`, `935f926f-41da-4ede-b443-5299814ca190`, `5fb9edb7-23e2-4591-92e2-b659000acf7b`, `39396149-8762-4f16-ad00-49323fec9fbf`, `53312d7d-31b0-4952-bcc9-d969441d1a32`, `8af64f7b-42a2-41cf-8ba2-6b6101d585bb`, `f25add36-9037-4c65-b9e6-edfc7769a41e`, `4d3818ce-a756-4112-a525-2acc461c8910`, `c23471ba-239a-469a-863c-1c97b90bc2b4`, `2239dcb5-19a7-44da-ab0b-e55c902b0c69`, `92a3451c-5690-4ade-86da-3309549b0cdd`, `8f753fed-566b-44c1-9a40-883247d2ae41`, `f2c0aeea-f7ec-41d7-8d4b-34d1114029f4`, `60fcb138-c582-4a49-8983-be31ecc4e3e8` | May 29–Jun 1 |
| 27 | White Stone Lingum | — | AURANGABAD HIGHWAY | adjustment / 12 | stock_edit | 8 | `3e98b7df-7fb5-4464-bf7f-d59ec7be1fc5`, `64593823-fbf6-4eef-9388-df731e7df5f3`, `eccc89d2-7814-4822-b7fc-3e8419571761`, `a8869d97-a758-4b66-90bb-29af510b6ac6`, `39650dd4-820c-46b8-b0c0-a873f2ac2115`, `7c40d554-55c6-43a9-98da-6efb6b6f07b8`, `74824b38-ff3c-466c-a4d4-b7fdf019d19f`, `1860ec83-989d-40a1-9a8c-83d110f57243` | May 29–Jun 1 |
| 28 | White Stone Lingum | — | AURANGABAD HIGHWAY | adjustment / 7 | stock_edit | 8 | `c18bbd5b-2e52-426e-9c0c-680f7c7b1dc8`, `6467bf45-b3f4-43a9-98da-6efb6b6f07b8`, `9c9f76d9-46c6-42c2-879c-2549fdc5528f`, `d00a663e-1d23-4549-b291-7c29d2970c05`, `a315c8f0-4c72-401f-b295-c26d2dd6ed31`, `1918ecba-9efe-4adf-9a85-32bb1141bcc2`, `9b58f223-3b9b-4559-9eeb-6ccf6e1d20c5`, `9b682acd-4665-43ea-99f9-c58861a2596a` | May 29–Jun 1 |
| 29 | Yellow Stone Lingum | — | AURANGABAD HIGHWAY | adjustment / 6 | stock_edit | 4 | `7c7c1dff-117c-4c47-8876-05e26aa7cc14`, `31428f4e-774b-406f-9ddf-6bcdd262d375`, `628a77b4-831c-4913-a31b-07527b1b55e9`, `8e4b8c0c-0763-4660-8770-ad63d70dedc6` | May 29–Jun 1 |
| 30 | Yellow Stone Lingum | — | AURANGABAD HIGHWAY | adjustment / 10 | stock_edit | 2 | `d2f4aa2a-7fad-40b8-9bbb-1efdb3ec9569`, `08f3209d-a350-4264-aef1-7e37c0776da5` | May 29–Jun 1 |
| 31 | Marble Moon 3 Ft (`fa6b3fe4-4517-4660-b24c-4963a79b1657`) | — | Main Warehouse | adjustment / 1 | stock_edit | 3 | `354ee45c-be89-444a-b4a2-8d3a5166f51e`, `f66d3513-3687-4d1b-a391-b53e7b564a77`, `f4c53958-3718-4057-b0ba-312fc8a65bf6` | May 29–Jun 30 |
| 32 | White Stone Lingum | — | AURANGABAD HIGHWAY | adjustment / 80 | stock_edit | 2 | `9dd83766-fd63-4728-94d9-bf97a1564d5d`, `cfcd000f-f63c-4d1f-9347-dc5bb3f1b167` | Jun 1 |
| 33 | White Stone Lingum | — | Main Warehouse | adjustment / 71 | stock_edit | 2 | `67b72ff4-4ecf-44ef-862f-a442aa4a1054`, `1b901f3f-8a60-4cc7-b390-dc880b496a84` | Jun 1 |
| 34 | Yellow Stone Lingum | — | Main Warehouse | adjustment / 2 | stock_edit | 2 | `26dc268d-5c8d-4227-9a7c-7af5bc4ef8be`, `09ef9650-b8e1-445d-8d4c-ee206db32180` | Jun 1–Jun 30 |
| 35 | Yellow Stone Lingum | — | Main Warehouse | adjustment / 1 | stock_edit | 2 | `b8b4abf7-28a5-498f-9738-5a83ced38bc1`, `448bae9a-15d5-4869-948f-a3c95e23023e` | Jun 1–Jun 18 |
| 36 | New Brass Helix | — | Main Warehouse | adjustment / 100 | stock_edit | 2 | `c1bc8eae-f12f-41a6-bf48-350ab78f6bfd`, `4cb32330-67e2-4bf9-9915-b7a94b852e4b` | Jun 1–Jun 23 |
| 37 | Iron Square Helix (`a9d1d0b1-eda2-447c-8100-b3b8c68d5568`) | — | Main Warehouse | adjustment / 36 | stock_edit | 2 | `275a8d08-27f2-46f5-a202-629e9e8ac458`, `41bc6664-6b5c-44ed-8dba-d675c8efd6a6` | Jun 18–Aug 1 |
| 38 | Nabhi 9 (`29c6683f-9294-4cd7-a140-d27e1046d8d8`) | — | Main Warehouse | adjustment / 1 | stock_edit | 3 | `76c872f8-88a9-45bb-86f9-26870b4e09fb`, `396c3da2-89fb-4331-829e-9a4d20ef437f`, `e9c46635-a9ca-444c-b8f4-58539a4a9b60` | Jun 18–Aug 1 |
| 39 | Big Bhoom Yantra (`e7ea66fd-c45e-44c7-86a4-94145380c9d2`) | — | Main Warehouse | adjustment / 2 | stock_edit | 2 | `5776ded7-2bb3-4de0-8f5b-668dcbb565a3`, `7ca3def0-1b2a-414c-a92e-66f882261b2b` | Jun 18–Jun 30 |
| 40 | Iron Round Helix (`58b6fa1e-c686-4af1-88b2-7576f6f13479`) | — | Main Warehouse | adjustment / 1 | stock_edit | 2 | `868ac487-d893-438c-bd10-60f85cd8c352`, `8a027a76-3747-4642-840d-fd0a225d0680` | Jun 30–Aug 1 |
| 41 | Lead Lingum (`19b779fa-e8b1-4b71-b017-fed5f36843c9`) | — | Main Warehouse | adjustment / 1 | stock_edit | 2 | `048736aa-6a34-4672-8fb8-f2a4052df76e`, `4c0f7037-d808-4ad7-8cf8-76e3e8f2a998` | Jun 30–Aug 1 |

**CURRENT STATE:** 41 groups, with many repeated manual `stock_edit` records.  
**EVIDENCE:** IDs, quantities, references, godowns, and timestamps are listed above.  
**LIKELY CAUSE:** historical opening/manual stock editing and legacy reference reuse; the purchase pair for Iron Lingum needs document-level review.  
**CONFIRMED OR UNCERTAIN:** Duplicate-looking rows are confirmed; whether each is an incorrect physical posting is uncertain.  
**PROPOSED CORRECTION:** None in this report. Build a per-group signed movement reconstruction and operator approval list.  
**BUSINESS LOGIC IMPACT:** Any deletion or reversal could change physical stock and audit history.  
**REQUIRES USER DECISION?** YES.

## 2. Gemstone piece/quantity mismatches (3)

| Product ID / product | Godown quantity | In-stock pieces | Difference |
|---|---:|---:|---:|
| `2ccef55c-2d5b-4c64-b3a6-a161c2f669b1` New Yellow Citrine Lingum | 5 | 15 | -10 |
| `9282652e-3e42-4ebb-9c4d-d5e7ae602a29` New Spatik Lingum | 0 | 44 | -44 |
| `e23afa0e-84e9-4c54-aed5-9d4fdb53b1b3` New Pink Quartz Lingam | 10 | 11 | -1 |

All listed in-stock pieces are assigned to Main Warehouse (`b719b338-75f2-4065-b225-e7b5d593e926`). Piece dates range from 2026-04-27 through 2026-08-14. The retained reconciliation artifact contains the exact product IDs and counts above, but not the individual `product_units.id` values; obtaining those IDs requires rerunning the privileged detail query. No piece rows were changed.  
**CURRENT STATE:** Piece tracking exceeds aggregate godown quantity for all three products.  
**EVIDENCE:** Counts and godown assignments above; New Spatik has no godown quantity despite 44 pieces.  
**LIKELY CAUSE:** Legacy two-step piece/quantity writes and historical stock edits; New Spatik also appears in duplicate movement groups 8–13.  
**CONFIRMED OR UNCERTAIN:** Count mismatch confirmed; causal classification uncertain.  
**PROPOSED CORRECTION:** Reconcile piece status/godown and quantity with an approved, traceable adjustment; do not delete pieces automatically.  
**BUSINESS LOGIC IMPACT:** Gemstone piece identity and availability would be affected.  
**REQUIRES USER DECISION?** YES.

## 3. Variant-shape anomaly (1)

`godown_stock` row `ab268985-5e43-4409-a5c1-aeffa41eccca` has product
`58b6fa1e-c686-4af1-88b2-7576f6f13479` (Iron Round Helix), product type
`variant`, but `variant_id IS NULL`; godown is Main Warehouse
(`b719b338-75f2-4065-b225-e7b5d593e926`), quantity `0.000`, updated
2026-06-16 06:38:45 UTC. No variant or movement ID is attached to the row.

**CURRENT STATE:** Zero-quantity base-product row with missing variant identity.  
**EVIDENCE:** Exact stock row and product/godown IDs above.  
**LIKELY CAUSE:** Legacy pre-variant stock row or cache/data-shape residue.  
**CONFIRMED OR UNCERTAIN:** Shape violation confirmed; business relevance is uncertain because quantity is zero.  
**PROPOSED CORRECTION:** Confirm whether the row is a historical placeholder; remove or reclassify only through an approved migration/adjustment.  
**BUSINESS LOGIC IMPACT:** Variant stock reporting could be affected if non-zero later.  
**REQUIRES USER DECISION?** YES.

## 4. Non-cancelled DC lines missing godown (3)

All three lines belong to DC `3eabc5e2-c42b-4e0f-a95e-7157d633dd0f`, number
`DC/2606/009`, status `invoiced`, date 2026-06-30, SO
`8f6a9c24-8e9c-4bb7-843e-047fff671e7e` (`SO/2606/007`):

| DC item ID | Product ID / product | Variant | Quantity |
|---|---|---|---:|
| `17163574-f66d-49c7-a90e-8465ad867284` | `25eff931-f868-4831-bf7a-262c0697c225` Moti (Kg) | — | 0.200 |
| `82a02a0d-024e-4556-8f5d-8b1746141a2d` | `e64993da-7042-4264-ab88-32ec8beaa90d` Ring | — | 1 |
| `c1cdfeb9-a55d-443d-9b4d-e2381bdf7dd7` | `9bce5048-20aa-4d35-9f8a-5b98a4c155bc` North Ling Bhairavi | — | 1 |

**CURRENT STATE:** Historical, non-cancelled/invoiced DC lines have null godown.  
**EVIDENCE:** Exact DC, SO, line, product, quantities, and dates above.  
**LIKELY CAUSE:** Created before the missing-godown guard; the live guard prevents new omissions but does not rewrite history.  
**CONFIRMED OR UNCERTAIN:** Missing godown confirmed; intended warehouse cannot be inferred safely from this query alone.  
**RELATED MOVEMENTS:** No reliable stock-movement IDs or operation keys can be attributed to these lines from the retained read-only joins; the null godown prevents safe physical-location matching.  
**PROPOSED CORRECTION:** Review the originating SO/dispatch documents and obtain operator confirmation; do not infer or fill a godown automatically.  
**BUSINESS LOGIC IMPACT:** Any chosen godown would determine physical stock attribution and possible reversal behavior.  
**REQUIRES USER DECISION?** YES.

## 5. Migration-history divergence

The remote `supabase_migrations.schema_migrations` table contains 86 entries;
the local directory contains 89 timestamped files. The 86 remote entries are
also present locally; there are no remote-only timestamps. Local-only files are:

`20260323164924`, `20260402000001`, `20260406000001`, `20260406000002`,
`20260407000001`, `20260413000001`, `20260414000001`, `20260417000001`,
`20260417000002`, `20260417000003`, `20260417000004`, `20260417120000`,
`20260418120000`, `20260418130000`, `20260419100000`, `20260419110000`,
`20260424160000`, `20260425000000`, `20260425170000`, `20260426000001`,
`20260426100000`, `20260502000001`–`20260502000008`, `20260503000001`,
`20260823000000`, `20260823000001`, `20260824000000`.

The two stabilization SQL files (`20260823000000` and `20260824000000`) were
executed directly and their live functions/policies were verified, but they are
not recorded in remote migration history. The website file
`20260823000001` remains intentionally unapplied.  
**CURRENT STATE:** Bookkeeping divergence, not by itself proof of schema drift.  
**EVIDENCE:** 86 remote/86 shared timestamps, 33 local-only timestamps, no remote-only timestamps; live RPC and policy inspection succeeded.  
**LIKELY CAUSE:** Remote project was migrated through a different historical migration sequence and direct SQL application was used to avoid the staged website migration.  
**CONFIRMED OR UNCERTAIN:** Divergence confirmed; whether every local-only historical statement is represented in the live schema requires schema diff, not migration-table inference.  
**PROPOSED CORRECTION:** Reconcile migration history only after a schema diff and owner-approved bookkeeping plan. Do not run blanket `db push`.  
**BUSINESS LOGIC IMPACT:** Incorrect history repair could replay old destructive/website changes.  
**REQUIRES USER DECISION?** YES.

## Overall conclusion

All requested anomalies were expanded with exact live identifiers where the
database could provide them. Several are clearly historical/manual patterns,
but none can be safely classified as a removable duplicate or repairable stock
error without document review. This report intentionally proposes no data
change.
