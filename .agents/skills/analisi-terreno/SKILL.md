---
name: analisi-terreno
description: Valuta una particella usando dati SIT, fonti urbanistiche locali ed eventuali voci di costo.
---

# analisi-terreno

Usa Comune, foglio, particella e sezione se necessaria. Esegui il [connettore SIT](../../../../agent/skills/analisi-terreno/interroga-sit.mjs) con Node su `<comune> <foglio> <particella> [--sezione C]`. La copertura documentata riguarda i Comuni pugliesi sulla piattaforma SIT srl. Riporta provenienza, avvertenze e coperture restituite. Dichiara l'eventuale fallback GeoServer e i dati mancanti.

Inquadra identificazione catastale, destinazione e vincoli. Consulta le NTA del Comune e le altre fonti pertinenti secondo [Consultazione normativa](../../../consultazione.md). Deduce gli effetti giuridici dalle fonti. Per la capacità edificatoria usa l'indice e la superficie pertinenti secondo la NTA. Verifica le porzioni se la particella ricade in più zone e mostra calcolo e unità. Con m³/m² moltiplicati per m², il risultato è in m³.

Quando il costo è richiesto o rilevante per l'investimento, delega a `price-manager` le query e riporta voci, edizione, ipotesi e ordine di grandezza. Delega a `storage-manager` le acquisizioni autorizzate. Concludi con risultati, fonti e lacune.
