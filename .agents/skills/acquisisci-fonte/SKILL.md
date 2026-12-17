---
name: acquisisci-fonte
description: Registra nello storage TerrAI fonti allegate in Codex, URL ufficiali selezionati e atti scaricati.
---

# acquisisci-fonte

Ricevi allegati, URL selezionato o artefatti Normattiva e radice dati. Classifica atto, data e giurisdizione prima di pubblicare. Chiedi solo i metadati critici mancanti. Usa `storage-schema` e copia gli originali nel registro canonico mantenendo disponibili gli allegati ricevuti.

Produci il testo con estrazione deterministica quando possibile. Contrassegna come degradata la trascrizione OCR e verifica che il testo copra il corpo dell'atto. Usa i derivati già prodotti da Normattiva e demanda i dati tabellari a `price-manager`.

Prepara risorse, nodo, indice e meta. Conserva l'UUID quando aggiorni la stessa fonte. Registra nel meta l'hash del contenuto finale e la provenienza. Mantieni lo stato `processing` durante i controlli di `verifica-fonti`. Dopo che risultano positivi pubblica `acquired` con timestamp completo e verifica nuovamente i requisiti dello stato finale. Se il passaggio finale fallisce, ripristina `processing` o registra `error` e segnala i file coinvolti. Aggiorna il log e le proposte pertinenti dopo il successo.
