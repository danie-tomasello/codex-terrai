# Connettori CAD di TerrAI

Apri `codex-terrai` come progetto attendibile di Codex. [La configurazione del progetto](.codex/config.toml) registra entrambi i connettori. L'agente principale li rende disponibili a `cad-designe` e il subagent seleziona la skill in base al CAD dell'incarico.

## FreeCAD

`freecad_bim` usa [freecad-bim-agent](https://github.com/ascriba/freecad-bim-agent) come server stdio e un bridge locale dentro FreeCAD. Il server è separato dal connettore FreeCAD generico eventualmente configurato a livello utente.

Su una nuova macchina Windows con Git, Python e FreeCAD 1.1, prepara l'ambiente dalla cartella `codex-terrai`:

```powershell
git clone https://github.com/ascriba/freecad-bim-agent.git .cad-runtime/freecad-bim-agent
git -C .cad-runtime/freecad-bim-agent checkout --detach 7811569bd9107e8db2e350ac15517645c72d8549
python -m venv .cad-runtime/venv
& .cad-runtime/venv/Scripts/python.exe -m pip install 'mcp==1.30.0' 'python-dotenv==1.2.4'
```

Se sposti il progetto o lo apri su un'altra macchina, aggiorna i percorsi assoluti `command` e `cwd` di `freecad_bim` nel TOML del progetto.

In FreeCAD avvia [AvviaBridgeFreeCAD.FCMacro](cad/AvviaBridgeFreeCAD.FCMacro) oppure passa il percorso assoluto della macro all'eseguibile FreeCAD. Il bridge ascolta su `127.0.0.1:8000` e usa `codex-terrai` come area per import ed export. La macro espone le operazioni CAD del connettore con l'esecuzione di Python arbitrario disabilitata. Per modificare un documento esistente, aprilo in FreeCAD e rendilo attivo prima di delegare la revisione.

## AutoCAD

`autocad` usa [AutoGAD](https://github.com/dvdobrovolskiy/AutoGAD#claude-code-and-other-mcp-clients) via Streamable HTTP. Serve un'installazione di AutoCAD per Windows supportata dal plug-in. In AutoCAD abilita il server MCP locale di AutoGAD e lascia il disegno su cui lavorare aperto.

Il progetto usa l'endpoint locale predefinito `http://127.0.0.1:7711/mcp`. Rendi disponibile il token MCP di AutoGAD al processo Codex nella variabile `TERRAI_AUTOGAD_MCP_TOKEN`. Il valore proviene da AutoGAD e va conservato fuori dal repository. Se il plug-in usa una porta diversa, aggiorna l'URL nella configurazione di progetto.

## Verifica della connessione

In una nuova sessione Codex sul progetto, `/mcp` mostra i connettori disponibili. Una prova in sola lettura deve ottenere gli oggetti o lo stato del documento da `freecad_bim` e l'elenco dei disegni da `autocad`. La prova distingue la registrazione in Codex dalla disponibilità del CAD attivo.

## Presentazione a lavoro concluso

`cad-designe` mostra il progetto finale dopo il salvataggio. In FreeCAD, `show_project` apre o attiva l'FCStd e mostra il modello inquadrato o la tavola indicata. Dopo un aggiornamento della macro, riavvia l'istanza FreeCAD che eseguiva la versione precedente del bridge. In AutoCAD, `open_drawing` apre o attiva il DWG/DXF e un comando desktop prova a portare la finestra in primo piano. Windows gestisce il focus. I percorsi di consegna rimangono disponibili anche quando la finestra non viene attivata.
