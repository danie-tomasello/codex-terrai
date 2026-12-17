---
name: acquisisci-prezzario
description: Reperisce, verifica e importa prezzari regionali ufficiali da fonti tabellari.
---

# acquisisci-prezzario

Identifica regione, ente, edizione e fonte. Usa [acquisisci-prezzario.mjs](acquisisci-prezzario.mjs) con `--elenca` per i candidati Open Data. Sono ammessi anche CSV e XLSX da portali regionali, inclusi allegati dell'utente di provenienza ed edizione verificabili. Se manca una versione tabellare ufficiale, segnala la lacuna.

Per fonti reperite restituisci all'agente principale i candidati con URL, ente e anno. Dopo la scelta usa l'URL preciso approvato. Puoi usare [scarica-opendata.mjs](scarica-opendata.mjs) passando URL e directory di lavoro esplicita. Importa con `tabella` e verifica intestazione, unità e prezzi. Registra fonte tabellare e SQLite secondo `storage-schema` e `acquisisci-fonte`, con scheda sintetica e verifica finale.
