# Verifica notturna delle norme con Codex

Configura un'automazione locale Codex per il progetto TerrAI, con **GPT-6.2 Sol** e ricorrenza giornaliera alle **03:00**, ora locale. Indica nel prompt il percorso del clone che contiene lo storage inizializzato e chiedi di applicare questa procedura.

1. Verifica la presenza di `index.md`, `storage/grafo/` e `storage/meta/`. Segui le istruzioni del workspace per consultazione e inventario. Considera gli atti normativi acquisiti e recupera estremi, giurisdizione, versione e collegamenti ufficiali.
2. Usa la ricerca web per ciascun atto. Controlla la fonte ufficiale e cerca anche provvedimenti collegati pubblicati altrove. Verifica modifiche, rettifiche, abrogazioni, sostituzioni e stato di efficacia presso Normattiva, Gazzetta Ufficiale, BURP o portale dell'ente competente.
3. Esegui la verifica in sola lettura. Per ogni novità indica l'atto locale, gli estremi dell'aggiornamento, la data di pubblicazione, l'efficacia quando verificabile e i link ufficiali. Segnala le fonti che non hai potuto verificare. Se tutti i controlli riescono senza novità, termina senza aggiornamenti per l'utente.
