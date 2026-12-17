# TerrAI per Codex

Apri questa cartella come progetto Codex. L'[AGENTS.md](AGENTS.md) definisce la delega automatica. I ruoli sono in [`.codex/agents`](.codex/agents) e le skill, gli script e i template per inizializzare Taranto sono in [`.agents/skills`](.agents/skills).

Per inizializzare Taranto servono Node.js 22.13+ con `node:sqlite`, Python 3.11+ e accesso a Internet per scaricare le dipendenze e consultare le fonti ufficiali. Dalla radice del clone, su Windows, installa le [dipendenze Python](requirements.txt) in un ambiente locale.

```powershell
python -m venv .terrai-runtime/venv
& .terrai-runtime/venv/Scripts/python.exe -m pip install -r requirements.txt
```

Il bootstrap crea lo storage, l'indice e il registro nella radice del clone. Per i CAD consulta la [configurazione di FreeCAD e AutoCAD](cad-mcp.md).

## Controllo degli aggiornamenti normativi

Per una verifica notturna con ricerca web e **GPT-6.2 Sol**, configura l'automazione locale in Codex e usa la [procedura versionata](docs/verifica-notturna.md).

### Confronto tecnico degli URL archiviati

Dal clone che contiene lo storage inizializzato, esegui il controllo manuale o registralo nell'Utilità di pianificazione di Windows.

```powershell
& .terrai-runtime/venv/Scripts/python.exe -B scripts/verifica-aggiornamenti.py
& ./scripts/pianifica-verifica-norme.ps1
```

Il controllo confronta il testo degli atti Normattiva, il testo visibile delle pagine HTML e gli hash dei PDF già dichiarati nei metadati. Una differenza è un candidato da verificare sulla fonte ufficiale. Le risorse prive di un confronto automatico vengono indicate nel rapporto. La verifica riguarda gli URL già censiti. La scoperta autonoma di nuovi atti pubblicati altrove richiede una ricerca sulle fonti ufficiali.

Lo storage viene letto in sola lettura. I rapporti si trovano in `.terrai-runtime/verifiche-norme/`, esclusa da Git. Il codice di uscita è 2 in caso di verifica incompleta per errori. Per una prova su un singolo atto aggiungi `--slug legge-241-1990-procedimento-amministrativo` al comando manuale.

Windows esegue il controllo ogni giorno alle 03:00, all'ora locale, nella sessione dell'utente che registra l'attività. Il computer deve essere acceso e l'utente deve avere una sessione attiva. Ripetendo il comando aggiorni la stessa attività. Se usi più cloni, assegna a ciascuno un nome distinto con `-NomeAttivita`.

## Agente principale

Codex usa direttamente [`analisi-terreno`](.agents/skills/analisi-terreno/SKILL.md) per valutare la particella e integrare fonti e lacune. Delega autonomamente le operazioni specialistiche che servono per completare l'analisi.

Per popolare uno storage con il nucleo edilizio nazionale, le fonti di Puglia e Taranto e il prezzario regionale, chiedi «Inizializza lo storage per Taranto nella cartella …». Codex usa [`inizializza-taranto`](.agents/skills/inizializza-taranto/SKILL.md) e coordina le acquisizioni.

## Subagent

| Subagent | Skill dedicate | Incarico e risultato atteso |
|---|---|---|
| `storage-manager` | `acquisisci-fonte`, `rimuovi-documento`, `scarica-normattiva`, `storage-schema`, `verifica-fonti` | Acquisisce fonti e verifica lo storage normativo nel workspace dati selezionato. Per le rimozioni presenta l'impatto e applica il piano dopo conferma esplicita. |
| `price-manager` | `tabella`, `acquisisci-prezzario` | Acquisisce le edizioni ufficiali dei prezzari, importa i dati tabellari e restituisce voci con la relativa provenienza. |
| `cad-designe` | [`cad-freecad`](.agents/skills/cad-freecad/SKILL.md), [`cad-autocad`](.agents/skills/cad-autocad/SKILL.md) | Crea, modifica ed esporta disegni tecnici tramite il connettore MCP del CAD scelto. |

## Delega automatica

- L'agente principale smista ogni richiesta in base alle operazioni richieste. Delega acquisizione, verifica e rimozione dello storage a `storage-manager`, acquisizione e interrogazione dei prezzari a `price-manager`, e creazione, modifica o esportazione CAD a `cad-designe`.
- L'utente formula la richiesta in linguaggio naturale. La scelta e l'avvio del subagent sono responsabilità dell'agente principale, che mantiene il dialogo, le conferme previste e la risposta finale.
- Per richieste miste, l'agente principale ordina le deleghe secondo le dipendenze e integra i risultati. La consultazione normativa ordinaria e la sintesi dell'analisi terreno restano in capo all'agente principale.
- Ogni incarico delegato indica obiettivo, workspace dati, input e risultato atteso. Gli specialisti restituiscono fonti, percorsi verificati e lacune pertinenti al loro incarico.
- La lettura delle planimetrie usa le capacità di Codex.
- Codex raccoglie la scelta dell'utente prima di affidare a `storage-manager` l'acquisizione di una fonte reperita sul web.

## Decisioni sulle skill

- `acquisisci-fonte` riceve i documenti allegati direttamente in Codex. L'agente principale passa al `storage-manager` i percorsi degli allegati e il workspace dati selezionato. Il flusso di acquisizione usa gli allegati come ingresso, anche quando sono più di uno. La cartella `_inbox` esce dalla procedura Codex.
- `rimuovi-documento` prevede una rimozione definitiva. `storage-manager` calcola l'impatto, l'agente principale presenta il piano e raccoglie la conferma esplicita, quindi il subagent passa allo script l'identificatore del piano approvato e valida lo storage. Se il piano cambia, l'agente principale presenta il nuovo impatto e raccoglie una nuova conferma.
- `scarica-normattiva` resta a disposizione di `storage-manager`. Usa le destinazioni esplicite del workspace dati e passa testo e JSON a `acquisisci-fonte` per completare la registrazione. Un aggiornamento con `--force` comprende il ricalcolo degli hash e la verifica dei metadati. Il bootstrap con `--inizializza` resta disponibile su richiesta esplicita. `--lista` è il riferimento per gli alias del nucleo iniziale.
- `storage-schema` resta a disposizione di `storage-manager` e definisce percorsi, struttura di nodi e meta, giurisdizioni e proposte. Rimanda alle skill operative per acquisizione, verifica e rimozione. L'agente principale condivide la regola di consultazione `index.md → nodo → meta → risorsa dichiarata`.
- `verifica-fonti` produce un rapporto in sola lettura quando l'incarico chiede una verifica. Le correzioni si applicano quando richieste o comprese nell'acquisizione, con aggiornamento degli hash interessati e nuovi controlli. Una proposta di acquisizione richiede una fonte effettivamente mancante. La lettura mirata dei testi segue `storage-schema`.
- `tabella` è la skill di `price-manager` per importare e interrogare CSV e XLSX, compresi gli elenchi tabellari dell'utente. Dopo l'importazione verifica intestazione, colonne e tipi rilevanti. Per un prezzario regionale ufficiale la procedura di acquisizione è `acquisisci-prezzario`. Il reimport valida la struttura SQLite e il conteggio delle righe prima di sostituire il database esistente.
- `acquisisci-prezzario` accetta CSV e XLSX ufficiali dal catalogo Open Data o dal portale regionale, anche se forniti dall'utente, quando ente, provenienza ed edizione sono verificabili. `price-manager` restituisce le alternative in caso di ambiguità e passa all'agente principale le fonti reperite per la scelta dell'utente prima della registrazione. Il flusso usa una destinazione di lavoro esplicita, verifica l'importazione e registra fonte e SQLite. Un allegato di provenienza incerta è interrogabile con `tabella` come dato dell'utente.
- `analisi-terreno` è condotta dall'agente principale. Riporta inquadramento catastale, destinazione e vincoli con provenienza e avvertenze SIT. Calcola la capacità edificatoria quando NTA e superfici pertinenti sono verificabili, indicando le unità e distinguendo le coperture parziali. Include i costi quando richiesti o pertinenti alla valutazione d'investimento. Delega le query sui prezzari a `price-manager` e le acquisizioni a `storage-manager`, mantenendo in capo all'agente principale la gestione di conferme e lacune.
- `leggi-planimetria` esce dal catalogo di `codex-terrai`. L'`AGENTS.md` del progetto includerà la regola per l'agente principale: distinguere le quote leggibili dalle misure stimate da una scala verificabile e segnalare i dettagli illeggibili. La progettazione va a `cad-designe` via MCP.
- `disegna-dxf` esce dal catalogo di `codex-terrai`. `cad-designe` progetta ed esporta tramite MCP, anche in DXF quando richiesto e supportato. Le skill CAD verificano unità, quote, layer pertinenti, formato e apertura dell'export nel CAD, se supportata.
- `consegna-bim` esce dal catalogo di `codex-terrai`. `cad-designe` restituisce all'agente principale i file finali esportati tramite MCP. L'IFC, quando richiesto e supportato, segue la regola generale di consegna.
- `consegna-file` esce dal catalogo di `codex-terrai`. Nell'`AGENTS.md` del progetto basta una regola per l'agente principale: «Quando produci un documento, consegnalo sempre all'utente». La consegna comprende anche i file finali prodotti dai subagent e segue il formato richiesto.
