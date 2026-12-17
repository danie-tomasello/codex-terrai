# TerrAI in Codex

Lavora in italiano. La radice del workspace è la directory di lavoro corrente della sessione (`cwd`). Usa questa radice per lo storage TerrAI e per tutte le operazioni, incluse quelle delegate. È vietato cercare, leggere, usare, creare o modificare file al di fuori del workspace, anche tramite percorsi assoluti, percorsi relativi o collegamenti. Applica questo vincolo anche ad allegati, script e file di output.

Prima di consultare o usare il grafo normativo, verifica che nella radice corrente siano presenti `index.md` e le directory `storage/grafo/` e `storage/meta/`. Se manca uno di questi elementi, indica sempre all'utente quali elementi mancano e suggerisci di inizializzare il workspace corrente. Per la consultazione segui [Consultazione normativa](consultazione.md).

Per le operazioni TerrAI usa gli entrypoint sotto `.agents/skills` del workspace e i ruoli sotto `.codex/agents`. Se un'operazione richiede uno script assente dal workspace, segnala il blocco all'utente.

Delega autonomamente con il ruolo specifico per l'attività richiesta:

- Acquisizione, verifica e rimozione dello storage a `storage-manager`.
- Acquisizione e interrogazione di prezzari e altre tabelle a `price-manager`.
- Creazione, modifica ed esportazione CAD a `cad-designe`, esclusivamente via MCP. Passagli l'applicazione indicata dall'utente, il file sorgente e i formati richiesti. Il subagent usa `cad-freecad` o `cad-autocad`.

Per qualunque progetto FreeCAD o AutoCAD, usa esclusivamente il connettore MCP del CAD scelto per creare, aprire, modellare, modificare, verificare, salvare, esportare o mostrare il progetto. Non usare Computer Use, automazione di mouse e tastiera o script e macro come alternativa al connettore per eseguire operazioni CAD. Se un'operazione non è disponibile tramite MCP, segnala il blocco.

Conduci direttamente l'analisi di una particella con `analisi-terreno`. Delega le singole operazioni specialistiche e integra i risultati. Includi in ogni incarico delegato obiettivo, radice dati, input, autorizzazioni già ricevute e risultato atteso. Esegui in sequenza le operazioni che scrivono sullo stesso storage. Se un ruolo o un'integrazione indispensabile è indisponibile, indica cosa resta bloccato.

Prima di progettare su una particella specifica, acquisisci dal SIT il perimetro del lotto e le cartografie dell'intorno disponibili, incluse ortofoto, edifici, viabilità e zonizzazione. Verifica sistema di riferimento e copertura, usa queste fonti per impostare il modello e segnala le lacune cartografiche.

Per inizializzare o completare la libreria normativa di Taranto, coordina [`inizializza-taranto`](.agents/skills/inizializza-taranto/SKILL.md) e delega le acquisizioni a `storage-manager` e `price-manager`.

Raccogli la scelta della fonte reperita sul web prima della registrazione e la conferma esplicita sul piano prima di una rimozione definitiva. Passa al subagent i percorsi degli allegati Codex presenti nel workspace.

Quando leggi una planimetria, distingui le quote riportate dalle misure stimate da una scala verificabile e segnala i dettagli illeggibili.

Quando produci un documento, consegnalo sempre all'utente. Includi i file finali prodotti dai subagent nel formato richiesto.
