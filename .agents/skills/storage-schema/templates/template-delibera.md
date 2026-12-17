---
tipo: delibera         # norma | delibera | piano | concetto | analisi | sorgente
livello:               # regionale | comunale
regione:               # es. Lombardia
provincia:             # sigla, es. MI  (se rilevante)
comune:                # es. Milano     (se livello = comunale)
ente_emittente:        # es. Comune di Milano, Regione Lombardia
organo:                # Giunta | Consiglio | Dirigente
riferimento:           # es. "Del. C.C. 45/2023"
numero_atto:           # numero della delibera
numero_seduta:         # numero/data della seduta (se rilevante)
oggetto:               # oggetto della delibera (1 riga, testuale)
data_atto:             # YYYY-MM-DD (data di adozione)
data_esecutivita:      # YYYY-MM-DD (esecutività / pubblicazione all'albo)
data_acquisizione:     # YYYY-MM-DD (data di acquisizione nello storage)
stato: vigente         # vigente | revocata | modificata | proposta
esito_votazione:       # es. "approvata all'unanimità", "approvata a maggioranza"
ambito_territoriale:   # zone/ambiti/immobili interessati
materia: []            # [edilizia, urbanistica, oneri, varianti, …]
attua: []              # norme/piani che la delibera attua → [[nome]]
modifica: []           # atti che modifica/revoca → [[nome]]
fonti: []              # file in storage/sorgenti/
allegati: []           # allegati, elaborati grafici, tabelle citate
tags: []
---

# <Oggetto della delibera>

## In sintesi
_Cosa decide l'atto, in 2-3 frasi: organo, oggetto, esito._

## Cosa delibera
_Il dispositivo: l'elenco puntuale di ciò che viene approvato/adottato/autorizzato. Distingui premesse (motivazioni) da dispositivo (decisioni effettive)._
- _Punto deliberato → contenuto → riferimento._

## Ambito di applicazione
_Su quali aree/immobili/soggetti incide; eventuali esclusioni._

## Efficacia e iter
_Quando diventa efficace (esecutività, pubblicazione), eventuali fasi successive (controdeduzioni, approvazione regionale, ricorsi), termini e scadenze._

## Parametri
_Valori quantitativi rilevanti (indici, oneri, importi, tempi, superfici). Compila solo le righe pertinenti._

| Parametro | Valore | Ambito/immobile | Riferimento |
|-----------|--------|-----------------|-------------|
| _es. oneri urbanizzazione_ | _€ 85/mq_ | _Comparto C1_ | _Allegato A_ |

## Mappa dei riferimenti chiave
_**Sezione obbligatoria.** Indicizza i **punti del dispositivo** e le **norme/atti richiamati** dalla
delibera verso il testo integrale nel companion `storage/testi/<slug>.testo.md`.
NON si trascrive qui il testo (che vive nel `.testo.md`), si mappa solo punto/riferimento → oggetto →
**ancora** (titolo/sezione corrispondente nel `.testo.md`)._

| Punto/riferimento | Oggetto | Ancora nel `.testo.md` |
|-------------------|---------|------------------------|
| _Punto 1 dispositivo_ | _Adozione variante comparto C1_ | _# Dispositivo, punto 1_ |
| _L.R. 12/2005, art. 14_ | _Norma richiamata a fondamento_ | _# Premesse_ |

## Rapporto con altre norme
<!-- Sostituisci il segnaposto con il nome reale della pagina.
     NON lasciare collegamenti interni segnaposto attivi: in Obsidian, cliccarli crea note vuote. -->
- Attua / modifica / deroga: `[[nome-atto-correlato]]`

## Rilevanza per investimento
_Cosa implica per chi valuta un terreno (edificabilità, vincoli, costi, tempi, opportunità)._

## Note e contraddizioni
_Dubbi, incongruenze, "da verificare" (es. esecutività non confermata, allegati mancanti)._

## Fonti
- storage/sorgenti/…  ← PDF/atto originale
- storage/testi/….testo.md  ← testo integrale fedele (companion, fonte delle citazioni verbatim)
