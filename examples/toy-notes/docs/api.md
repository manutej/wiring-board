# Notes API

| Capability | CLI | MCP tool | Wire |
|---|---|---|---|
| Add a note | `notes add <title>` | `notes_add` | `notes.add` |
| List notes | `notes list` | `notes_list` | `notes.list` |
| Remove a note | `notes rm <id>` | `notes_remove` | `notes.remove` |
| Tag a note | `notes tag <id> <tag>` | — | `notes.tag` |
| Search notes | `notes search <q>` | `notes_search` | `notes.search` |
| Export all notes | — | `notes_export` | `notes.export` |
| Watch for changes | — | — | *client-side event* |
