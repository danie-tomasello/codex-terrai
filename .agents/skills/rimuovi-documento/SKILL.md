---
name: rimuovi-documento
description: Calcola e applica dopo conferma il piano di rimozione definitiva di un documento TerrAI.
---

# rimuovi-documento

Esegui dalla radice dati selezionata la [CLI rimuovi-documento](rimuovi-documento.mjs) con lo slug come argomento. Il JSON del dry-run indica file, riferimenti, indice, derivati e `piano_id`. Restituiscilo al principale per la conferma esplicita.

Dopo conferma esegui `node <script> <slug> --esegui --piano-id <id-approvato>`. Se l'identificatore non corrisponde, restituisci il nuovo piano per una nuova conferma. Dopo la rimozione correggi le frasi rimaste monche e usa `verifica-fonti` per ricontrollare lo storage, inclusi gli hash dei nodi modificati.
