# raw_inbox

Drop raw sources here exactly as they arrived: transcripts, documents, slides, PDFs, exports and captures.
Existing files under `raw_inbox/` are never edited or deleted — curated pages in `knowledge/` point back to them via `raw: [raw_inbox/…]`.

## Channels

| Folder | What lands here |
|---|---|
| `raw_inbox/echo/` | Call transcripts and sources exported from Echo |
| `raw_inbox/teams/` | Meeting transcripts (`.vtt`, `.md`, `.json`) |
| `raw_inbox/manual/` | Pasted transcripts and `/twin-capture` session captures |
| `raw_inbox/web/` | Web pages saved once through Knowledge → Ingest |

Text raw files (`.vtt`, `.txt`, `.md`, `.json`) are tracked in git so every citation can be verified; heavy audio, video and binary files stay local via `.gitignore`.

Run `/process-inbox` in Claude Code (or *Prepare changes* in Echo's Knowledge → Ingest tab) to turn new sources into structured pages in `knowledge/`.
