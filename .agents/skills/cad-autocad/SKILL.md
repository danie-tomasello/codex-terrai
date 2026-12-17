---
name: cad-autocad
description: Crea, modifica e verifica disegni tecnici DWG e DXF in AutoCAD tramite MCP. Usa per planimetrie 2D, revisioni di disegni con layer e blocchi, quote e layout.
---

# Disegno tecnico in AutoCAD

Usa `autocad`, il connettore AutoGAD configurato per TerrAI. Verifica che il suo MCP risponda e identifichi il disegno previsto. Apri il file richiesto con il tool MCP quando disponibile. Prima di una revisione leggi unità, layer, blocchi, layout ed entità interessate. Conserva una copia separata quando consegni una variante.

- Disegna nello spazio modello in dimensioni reali. Distingui le unità della geometria dalla scala delle viste e della tavola. Riusa layer, tipi di linea, stili di quota e blocchi del file esistente, oppure applica il template concordato se presente.
- Per le planimetrie verifica muri, aperture e bordi chiusi quando necessari. Usa le quote del brief e crea entità di quota riferite alla geometria effettiva quando il connettore lo consente. Verifica le misure su entità rilette dal disegno. Una quota ottenuta da due coordinate inserite dall'agente conferma la distanza tra quei punti.
- Per layout, cartiglio, stampa o export usa solo le operazioni esposte dal connettore. Verifica il layout e la scala quando richiesti. Salva il DWG o DXF tramite MCP, riscontra il file e verifica nuovamente geometria e layer dopo la riapertura se supportata. Comunica i percorsi dei file finali.
- A lavoro concluso usa `open_drawing` sul DWG o DXF finale per aprirlo o riattivarlo. Verifica con `list_drawings` che sia quello attivo e usa `zoom` per inquadrarlo quando la tavola non richiede una vista specifica. Porta in primo piano la finestra di AutoCAD con [MostraAutoCAD.ps1](../../../cad/MostraAutoCAD.ps1) sul desktop locale. Se il focus non riesce, comunica che il documento è attivo in AutoCAD e consegna comunque il link.

[Configurazione del connettore TerrAI](../../../cad-mcp.md#autocad) · [AutoGAD MCP](https://github.com/dvdobrovolskiy/AutoGAD#claude-code-and-other-mcp-clients)
