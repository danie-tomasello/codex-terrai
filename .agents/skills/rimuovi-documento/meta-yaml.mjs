// meta-yaml.mjs
//
// Lettura e modifica chirurgica del sottoinsieme YAML usato dai meta dello storage.
//
// Node non ha un parser YAML e gli script dell'agente non hanno dipendenze npm: il
// docker-compose monta ./agent nel container senza `npm install`, quindi qualunque
// `import` da node_modules fallirebbe a runtime. I meta però nascono tutti da
// `.system/template-meta.yml`, quindi la forma è fissa e un lettore del solo
// sottoinsieme necessario è sufficiente e testabile.
//
// NON è un parser YAML generale: niente ancore, riferimenti, scalari multilinea,
// flow mapping (`{a: 1}`) o chiavi complesse. Se il template cambiasse forma in modo
// sostanziale, questo modulo va aggiornato di conseguenza.

function scalare(raw) {
  const value = raw.trim();
  if (value === "" || value === "null" || value === "~") return null;
  if (value === "true") return true;
  if (value === "false") return false;
  if (/^-?\d+$/u.test(value)) return Number(value);
  const quoted = value.match(/^"(.*)"$/su) || value.match(/^'(.*)'$/su);
  return quoted ? quoted[1] : value;
}

// Toglie un commento in coda senza toccare i # dentro le stringhe quotate.
function togliCommento(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "#" && (i === 0 || /\s/u.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function indentazione(line) {
  return line.length - line.trimStart().length;
}

export function parseMetaYaml(text) {
  const righe = text
    .split(/\r?\n/u)
    .map((line) => togliCommento(line).replace(/\s+$/u, ""))
    .filter((line) => line.trim() !== "");

  let posizione = 0;

  // Scalare "piegato": yaml.safe_dump manda a capo i valori lunghi, rientrandoli più
  // della chiave. Le righe di continuazione si ricongiungono con uno spazio.
  // Una chiave che ha già un valore non può essere seguita da una mappa annidata,
  // quindi ogni riga più rientrata è necessariamente continuazione.
  function leggiScalarePiegato(inizio, indentChiave) {
    let raw = inizio;
    while (posizione < righe.length) {
      const continuazione = righe[posizione];
      if (indentazione(continuazione) <= indentChiave) break;
      if (continuazione.trimStart().startsWith("- ")) break;
      raw += ` ${continuazione.trim()}`;
      posizione += 1;
    }
    return scalare(raw);
  }

  function leggiBlocco(livello) {
    if (posizione < righe.length && righe[posizione].trimStart().startsWith("- ")) {
      return leggiLista(livello);
    }
    const mappa = {};
    while (posizione < righe.length) {
      const line = righe[posizione];
      const indent = indentazione(line);
      if (indent < livello) break;
      const contenuto = line.trimStart();
      const separatore = contenuto.indexOf(":");
      if (separatore === -1) break;
      const chiave = contenuto.slice(0, separatore).trim();
      const resto = contenuto.slice(separatore + 1).trim();
      posizione += 1;
      if (resto === "[]") {
        mappa[chiave] = [];
        continue;
      }
      if (resto !== "") {
        mappa[chiave] = leggiScalarePiegato(resto, indent);
        continue;
      }
      // Valore su righe successive. Due stili convivono nel corpus: `yaml.safe_dump`
      // (backend/Python) mette gli elementi di lista alla STESSA indentazione della
      // chiave, il template li mette più a destra. Vanno accettati entrambi.
      const prossima = posizione < righe.length ? righe[posizione] : null;
      if (prossima === null) {
        mappa[chiave] = null;
        continue;
      }
      const indentProssima = indentazione(prossima);
      if (prossima.trimStart().startsWith("- ") && indentProssima >= indent) {
        mappa[chiave] = leggiLista(indentProssima);
      } else if (indentProssima > indent) {
        mappa[chiave] = leggiBlocco(indentProssima);
      } else {
        mappa[chiave] = null;
      }
    }
    return mappa;
  }

  function leggiLista(livello) {
    const elementi = [];
    while (posizione < righe.length) {
      const line = righe[posizione];
      const indent = indentazione(line);
      const contenuto = line.trimStart();
      if (indent !== livello || !contenuto.startsWith("- ")) break;
      const primo = contenuto.slice(2).trim();
      posizione += 1;

      const separatore = primo.indexOf(":");
      if (separatore === -1) {
        elementi.push(scalare(primo));
        continue;
      }
      // Elemento-mappa: la prima coppia sta sulla riga del trattino, le successive
      // sono rientrate di due spazi in più.
      const livelloCampi = indent + 2;
      const elemento = {
        // Soglia = livelloCampi: i campi fratelli stanno esattamente lì e non vanno
        // scambiati per righe di continuazione.
        [primo.slice(0, separatore).trim()]: leggiScalarePiegato(
          primo.slice(separatore + 1),
          livelloCampi,
        ),
      };
      while (posizione < righe.length) {
        const successiva = righe[posizione];
        if (indentazione(successiva) !== livelloCampi) break;
        const campo = successiva.trimStart();
        if (campo.startsWith("- ")) break;
        const sep = campo.indexOf(":");
        if (sep === -1) break;
        posizione += 1;
        elemento[campo.slice(0, sep).trim()] = leggiScalarePiegato(
          campo.slice(sep + 1),
          livelloCampi,
        );
      }
      elementi.push(elemento);
    }
    return elementi;
  }

  return leggiBlocco(0);
}

// Vero se la riga `indice` appartiene ancora al blocco aperto dalla riga `inizio`.
function dentroIlBlocco(righe, inizio, indice) {
  const base = indentazione(righe[inizio]);
  for (let i = inizio + 1; i <= indice; i++) {
    if (righe[i].trim() === "") continue;
    if (indentazione(righe[i]) <= base) return false;
  }
  return true;
}

/**
 * Sposta un UUID da `relazioni.derivato_da` a `relazioni.fonti_rimosse`.
 *
 * Opera sulle righe invece di fare un round-trip YAML: rigenerare il file
 * perderebbe i commenti e l'ordine dei campi, che nei meta sono documentazione.
 */
export function spostaFonteRimossa(text, { documentId, slug, rimossaIl }) {
  const righe = text.split("\n");

  const indiceDerivato = righe.findIndex((r) => r.trim() === "derivato_da:");
  const indiceInline = righe.findIndex((r) => r.trim().startsWith("derivato_da: ["));
  if (indiceDerivato === -1 && indiceInline === -1) {
    throw new Error("relazioni.derivato_da non trovato nel meta");
  }

  if (indiceDerivato !== -1) {
    const voce = righe.findIndex(
      (r, i) =>
        i > indiceDerivato &&
        r.trim().startsWith("- ") &&
        r.includes(documentId) &&
        dentroIlBlocco(righe, indiceDerivato, i),
    );
    if (voce !== -1) righe.splice(voce, 1);

    const restano = righe.some(
      (r, i) =>
        i > indiceDerivato &&
        r.trim().startsWith("- ") &&
        dentroIlBlocco(righe, indiceDerivato, i),
    );
    if (!restano) {
      righe[indiceDerivato] = righe[indiceDerivato].replace("derivato_da:", "derivato_da: []");
    }
  }

  const voceNuova = [
    `    - document_id: "${documentId}"`,
    `      slug: "${slug}"`,
    `      rimossa_il: "${rimossaIl}"`,
  ];
  const indiceFonti = righe.findIndex((r) => r.trim() === "fonti_rimosse:");
  if (indiceFonti === -1) {
    const vuoto = righe.findIndex((r) => r.trim() === "fonti_rimosse: []");
    if (vuoto !== -1) {
      righe.splice(vuoto, 1, "  fonti_rimosse:", ...voceNuova);
    } else {
      righe.push("  fonti_rimosse:", ...voceNuova);
    }
  } else {
    // In coda alle voci già presenti, per conservare l'ordine cronologico.
    let fine = indiceFonti + 1;
    while (fine < righe.length && dentroIlBlocco(righe, indiceFonti, fine)) fine += 1;
    righe.splice(fine, 0, ...voceNuova);
  }

  return righe.join("\n");
}
