# Integration provenance for 0.3.136

Source pinned to [OpenMausBot v0.1.187](https://github.com/milind-soni/OpenMausBot/tree/238f2c67eae3018c17ee4ac2431f7a818d279fff), Apache-2.0.

| Source commit | Integration |
| --- | --- |
| `e21999db2669d679ae70b728bc991d8edd53c3d9` | Dynamic confidential OAuth registration adapted to local and remote callbacks and the URL-scoped token store. Manually configured secrets continue to come from the existing MCP entry. |
| `3ce9cc7bf76d887c1d41a42400b7d0a9e6fad71f` | Retire a Claude process after a configured tool server fails to connect. Resume the conversation in the next process. |
| `e9b81c01e53d84e796430fe82937c45d53f2f0b1` | Check for effects before retrying a timed-out command. |
| `e975031fd64fdf1cf8a5c6714aab67a252c30095` | Direct-chat context commands implemented through the existing context route and composer. |
