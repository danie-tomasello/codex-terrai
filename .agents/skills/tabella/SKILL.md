---
name: tabella
description: Importa CSV o XLSX in SQLite e interroga dati tabellari e prezzari già acquisiti.
---

# tabella

Usa lo [script tabella](tabella.mjs) con Node 22+ e `node:sqlite`. Importa con `ingest <file> --db <sqlite>`. Per strutture insolite imposta `--foglio`, `--salta` o `--intestazione`. Controlla intestazione, righe e tipi, in particolare codici, unità e prezzi. Usa `info`, `cerca` e `sql` per consultare lo SQLite in sola lettura. `grafico` è disponibile se serve.

Per prezzari ufficiali applica `acquisisci-prezzario`. Identifica gli allegati di provenienza incerta come dati forniti dall'utente.
