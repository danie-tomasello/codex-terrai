---
tipo: piano            # norma | delibera | piano | concetto | analisi | sorgente
livello:               # regionale | comunale
regione:               # es. Lombardia
provincia:             # sigla, es. MI
comune:                # es. Milano
ente_emittente:        # es. Comune di Milano
riferimento:           # es. "PGT 2019", "PRG", "Piano Attuativo X"
tipo_piano:            # PGT/PRG | Piano dei Servizi | Piano delle Regole | Piano Attuativo | PII | …
titolo_atto:           # denominazione ufficiale
data_atto:             # YYYY-MM-DD (adozione)
data_approvazione:     # YYYY-MM-DD (approvazione definitiva, se diversa)
data_acquisizione:     # YYYY-MM-DD (data di acquisizione nello storage)
stato: vigente         # vigente | adottato | in variante | decaduto
ambito_territoriale:   # ambito/comparto/zone coperte
materia: []            # [urbanistica, edilizia, servizi, paesaggio, …]
varianti: []           # varianti collegate → [[nome]]
sostituisce: []        # piano previgente → [[nome]]
fonti: []              # file in storage/sorgenti/
allegati: []           # NTA, tavole, cartografie, schede
tags: []
---

# <Denominazione del piano>

## In sintesi
_Cosa disciplina il piano e su quale territorio, in 2-3 frasi._

## Struttura del piano
_Componenti ed elaborati (es. Documento di Piano, Piano delle Regole, Piano dei Servizi, NTA, tavole) e a cosa serve ciascuno._

## Zonizzazione e destinazioni d'uso
_Le zone/ambiti previsti e le destinazioni d'uso ammesse/escluse per ciascuno. Indica dove trovare la classificazione di una specifica area._
- _Zona/ambito → destinazioni ammesse → fonte (tavola/articolo NTA)._

## Parametri urbanistico-edilizi
_I numeri che determinano l'edificabilità. Compila per zona/ambito; lascia vuote le righe non pertinenti._

| Parametro | Valore | Zona/ambito | Fonte (NTA/tavola) |
|-----------|--------|-------------|--------------------|
| _Indice territoriale/fondiario_ | _0,65 mq/mq_ | _ART_ | _Art. 12 NTA_ |
| _Altezza max_ | _15 m_ | … | … |
| _Distanze / arretramenti_ | … | … | … |
| _Destinazione_ | … | … | … |

## Vincoli e tutele
_Vincoli che gravano sugli ambiti (paesaggistici, idrogeologici, sismici, fasce di rispetto, beni tutelati) e cosa comportano._

## Vigenza, varianti e attuazione
_Stato del piano, varianti in corso/approvate, modalità e tempi di attuazione (intervento diretto vs. piano attuativo), eventuali decadenze._

## Mappa degli articoli chiave
_**Sezione obbligatoria.** Indicizza **ogni** articolo/comma delle NTA (e atti richiamati) verso
il testo integrale nel companion `storage/testi/<slug>.testo.md`. NON si
trascrive qui il testo (che vive nel `.testo.md`), si mappa solo articolo → rubrica → **ancora**
(il titolo `# Art.N` nel `.testo.md`). Non omettere articoli._

| Articolo/comma | Rubrica | Ancora nel `.testo.md` |
|----------------|---------|------------------------|
| _Art. 12 NTA_ | _Indici di zona ART_ | _# Art. 12_ |

## Rapporto con altre norme
<!-- Sostituisci il segnaposto con il nome reale della pagina.
     NON lasciare collegamenti interni segnaposto attivi: in Obsidian, cliccarli crea note vuote. -->
- Sovraordinato / attuativo / in variante a: `[[nome-atto-correlato]]`

## Rilevanza per investimento
_Cosa implica per chi valuta un terreno (edificabilità, vincoli, costi, tempi, potenziale)._

## Note e contraddizioni
_Dubbi, incongruenze, "da verificare"._

## Fonti
- storage/sorgenti/…  ← PDF/elaborati originali
- storage/testi/….testo.md  ← testo integrale fedele (companion, fonte delle citazioni verbatim)
