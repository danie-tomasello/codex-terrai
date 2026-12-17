---
name: verifica-fonti
description: Verifica l'integrità dei metadati, del grafo e dei testi estratti dello storage TerrAI.
---

# verifica-fonti

Esegui gli [script di verifica](./) con directory corrente nella radice dati. Per un controllo in sola lettura usa `normalizza-riferimenti.mjs --check --tutto`, `scova-grafo.mjs`, `scova-degradati.mjs` con Node e `valida-registry.py` con Python 3.11+ e PyYAML. Riporta percorsi, diagnostica e controlli indisponibili.

Per le correzioni richieste o comprese nell'acquisizione, usa `--fix` sui file interessati, aggiorna gli hash nei meta dopo l'ultima modifica e ripeti i controlli. Verifica che la fonte manchi davvero prima di proporne l'acquisizione. Per leggere le fonti segui [Consultazione normativa](../../../consultazione.md).
