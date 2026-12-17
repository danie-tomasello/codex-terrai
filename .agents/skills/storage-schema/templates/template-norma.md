---
tipo: norma            # norma | delibera | piano | concetto | analisi | sorgente
livello:               # nazionale | regionale | comunale
regione:               # es. Lombardia  (vuoto se nazionale)
provincia:             # sigla, es. MI  (se rilevante)
comune:                # es. Milano     (solo se livello = comunale)
ente_emittente:        # chi ha emanato l'atto (Stato, Regione, Comune, …)
riferimento:           # es. "DPR 380/2001", "L.R. 12/2005"
titolo_atto:           # titolo ufficiale completo
data_atto:             # YYYY-MM-DD (data dell'atto)
data_efficacia:        # YYYY-MM-DD (entrata in vigore / decorrenza, se diversa)
data_acquisizione:     # YYYY-MM-DD (data di acquisizione nello storage)
stato: vigente         # vigente | abrogata | modificata | proposta
ambito_territoriale:   # zone/ambiti/destinazioni a cui si applica (testo breve)
materia: []            # [edilizia, urbanistica, paesaggio, sismica, …]
modifica: []           # norme che QUESTA modifica   → [[nome-norma]]
abroga: []             # norme che QUESTA abroga      → [[nome-norma]]
modificato_da: []      # atti successivi che la toccano → [[nome-atto]]
fonti: []              # file in storage/sorgenti/ o URL Normattiva
allegati: []           # allegati/tabelle/cartografie citati
tags: []
---

# <Titolo dell'atto>

## In sintesi
_Cosa regola, in 2-3 frasi._

## Ambito di applicazione
_Dove e a chi si applica: territorio (regione/comune/zone), tipologie di intervento o destinazioni d'uso, soggetti interessati. Indica eventuali esclusioni._

## Vigenza e modifiche
_Da quando è in vigore, eventuali norme transitorie o decorrenze differite, e la catena normativa: cosa modifica/abroga e da cosa è stata modificata/abrogata. Segnala se lo stato è incerto ("da verificare")._

## Punti chiave
- _Articolo/comma → contenuto → fonte._

## Parametri
_Valori quantitativi rilevanti (indici, distanze, altezze, oneri, tempi). Compila solo le righe pertinenti; lascia la tabella vuota se la norma non ne contiene._

| Parametro | Valore | Zona/ambito | Articolo/fonte |
|-----------|--------|-------------|----------------|
| _es. indice fondiario_ | _1,2 mc/mq_ | _Zona B2_ | _Art. 14_ |

## Mappa degli articoli chiave
_**Sezione obbligatoria.** Indicizza **ogni** articolo/comma rilevante del documento verso il
testo integrale nel companion `storage/testi/<slug>.testo.md`. È ciò che
rende la consultazione rapida e la citazione fedele: NON si trascrive qui il testo (che vive nel
`.testo.md`), si mappa solo articolo → rubrica → **ancora** (il titolo `# Art.N` nel `.testo.md`).
Non omettere articoli._

| Articolo/comma | Rubrica | Ancora nel `.testo.md` |
|----------------|---------|------------------------|
| _Art. 22_ | _Definizioni e principi in materia di accesso_ | _# Art. 22_ |

## Rapporto con altre norme
<!-- Sostituisci il segnaposto con il nome reale della pagina, es. [[dpr-380-2001-testo-unico-edilizia]].
     NON lasciare collegamenti interni segnaposto attivi: in Obsidian, cliccarli crea note vuote. -->
- Attua / deroga / specifica: `[[nome-norma-correlata]]`

## Rilevanza per investimento
_Cosa implica per chi valuta un terreno (edificabilità, vincoli, costi, tempi)._

## Note e contraddizioni
_Dubbi, incongruenze, "da verificare"._

## Fonti
- storage/sorgenti/…  ← originale, se presente
- storage/testi/….testo.md  ← testo integrale fedele (companion, fonte delle citazioni verbatim)
