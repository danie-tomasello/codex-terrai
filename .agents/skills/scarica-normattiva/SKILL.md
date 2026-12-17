---
name: scarica-normattiva
description: Scarica da Normattiva testo e metadati di atti nazionali da registrare nello storage TerrAI.
---

# scarica-normattiva

Usa [scarica-normattiva.py](scarica-normattiva.py) con Python e la dipendenza `normattiva2md`. Passa `--testi-dir` e `--dati-dir` con i percorsi assoluti del workspace dati. Passa un alias o un URN con `--slug`. `--lista` mostra gli alias. `--inizializza` è riservato al bootstrap richiesto esplicitamente.

Verifica gli esiti per singolo atto. Passa Markdown e JSON ad `acquisisci-fonte` per completare registrazione e verifica. Per aggiornare con `--force`, conserva una copia recuperabile degli artefatti sostituiti e aggiorna provenienza e hash nel meta. Segnala gli atti non acquisiti e le versioni non verificabili.
