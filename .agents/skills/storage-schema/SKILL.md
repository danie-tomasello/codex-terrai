---
name: storage-schema
description: Applica i percorsi, la giurisdizione e i metadati canonici dello storage normativo TerrAI.
---

# storage-schema

Usa la radice dati indicata nell'incarico. `index.md` e `log.md` stanno nella radice. I registri piatti `storage/sorgenti`, `storage/testi`, `storage/dati` e `storage/meta` contengono originali, testi estratti, derivati e un meta YAML per documento.

I nodi vivono in `storage/grafo/nazionale`, `storage/grafo/regioni/<regione>`, `storage/grafo/regioni/<regione>/comuni/<comune>` o `storage/grafo/analisi`. Usa slug minuscoli senza accenti. Mantieni il frontmatter del nodo piatto e usa il [template meta](templates/template-meta.yml) per lo schema annidato. Il meta dichiara filename per i registri piatti, percorsi dalla radice per i nodi, un nodo principale, hash finali e UUID delle fonti derivate. Per le schede usa i [template TerrAI](templates/).

Per la lettura segui [Consultazione normativa](../../../consultazione.md). Registra le lacune accertate come proposte Markdown in `storage/proposte/` quando previsto dall'incarico. Deduplica per atto, ente, giurisdizione e URL. Registra origine, motivazione e stato e collega il meta dopo l'acquisizione.

Usa le skill operative per acquisizione, verifica e rimozione.
