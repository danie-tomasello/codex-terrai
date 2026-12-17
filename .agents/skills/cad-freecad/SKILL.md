---
name: cad-freecad
description: Progetta e modifica modelli edilizi parametrici in FreeCAD tramite MCP. Crea elementi edilizi, piante e sezioni da modello, e consegna FCStd, tavole o IFC quando supportati.
---

# Progettazione in FreeCAD

Usa il connettore `freecad_bim` di TerrAI. Verifica la risposta di `list_objects` prima di scrivere: il server MCP disponibile può comunque avere il bridge di FreeCAD disconnesso. Il connettore lavora sul documento attivo. Per modifiche a un progetto esistente verifica che quel documento sia aperto e che gli oggetti attesi siano presenti.

- Definisci unità, origine, livelli e ingombri a partire dalle dimensioni fornite. Il tool `create_wall` riceve coordinate in metri e accetta spessore e altezza con unità esplicita, come `200mm`. Per gli altri tool controlla il contratto. Verifica le dimensioni reali lette dal modello dopo le prime operazioni.
- Usa contenitori edificio e piano e oggetti CAD modificabili per muri, solai e aperture. Dopo ricomputazione controlla che porte e finestre ritaglino il muro e che gli elementi siano alla quota corretta. Usa misure, limiti geometrici e vista CAD come riscontri complementari.
- Per le tavole usa le sezioni, le proiezioni TechDraw e le quote supportate dal connettore. Verifica orientamento, scala, leggibilità delle quote e formato della pagina. Un'anteprima della vista 3D serve per ispezionare il modello. Una tavola richiede un elaborato esportato dal CAD.
- Salva il modello nativo in un nuovo `FCStd` quando richiesto. Per PDF, DXF, SVG e IFC usa gli export del connettore disponibili per l'incarico. Controlla prima il modello e, per IFC, l'esito della verifica IFC quando disponibile. Riscontra il file prodotto e riaprilo nel CAD o usa l'ispezione del CAD se supportata. Restituisci i percorsi al principale.
- A lavoro concluso usa `show_project` con il percorso assoluto dell'FCStd finale. Il tool riusa il documento se è già aperto, inquadra il modello e prova ad attivare la finestra. Passa il nome interno della tavola solo quando vuoi mostrare quella tavola. Se la consegna ha solo formati di scambio e l'utente vuole vedere il lavoro, conserva una copia FCStd nell'area di lavoro per la visualizzazione. Riporta l'esito del tool e lascia disponibili i link di consegna.

[Configurazione del connettore TerrAI](../../../cad-mcp.md#freecad) · [Riferimento TechDraw](https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/TechDraw_Workbench.md)
