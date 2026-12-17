#!/usr/bin/env python3
"""
scarica-normattiva.py

Scarica un atto normativo NAZIONALE direttamente da **Normattiva** (fonte ufficiale) e lo
prepara per l'acquisizione in storage, SENZA passare dal PDF. Dato un URN NIR (o un alias del
nucleo edilizio gia' verificato), produce nei registry canonici:

    storage/testi/<slug>.testo.md             testo integrale FEDELE (coordinato/vigente) in
                                               Markdown, con titoli `## Art. N`.
    storage/dati/<slug>.normattiva.json        metadati deterministici: urn, titolo, url,
                                               articoli e rinvii.

E' la "porta d'ingresso Normattiva" per ACQUISISCI: sostituisce lo scarico manuale del PDF +
estrazione con visione. Dopo averla eseguita, l'agente prosegue con la skill `acquisisci-fonte`
creando il meta canonico `storage/meta/<slug>.meta.yml` con una fonte `tipo: normattiva`, SALTANDO
l'estrazione (il `.testo.md` esiste gia'). Valida il registry locale una sola volta a fine batch.

Deriva dallo spike `tools/grafo/migrate_normattiva.py` (stessa conversione `normattiva2md`),
ma il sink NON e' piu' Neo4j: e' lo storage.

Contratto CLI (coerente con le altre skill): diagnostica su stderr; JSON del risultato su
stdout; exit 0 a buon fine.

Uso:
    python3 scarica-normattiva.py dpr-380
    python3 scarica-normattiva.py "urn:nir:stato:legge:1978-08-05;457" --slug legge-457-1978-recupero
    python3 scarica-normattiva.py --lista          # elenca gli alias del nucleo di base
    python3 scarica-normattiva.py --inizializza    # scarica TUTTO il nucleo di base
"""
import os
import re
import sys
import json
import argparse
import pathlib

try:
    sys.stdout.reconfigure(encoding="utf-8")   # evita crash su console Windows cp1252
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

# --- Nucleo edilizio nazionale: URN VERIFICATI (conversione convert_url testata). ------------
# Fonte: docs/acquisizione-norme-edilizie.md, tabella 2.1. Gli alias della 2.2 ("da verificare")
# NON sono inclusi: passali per URN esplicito con --slug dopo averli confermati.
ALIAS = {
    "dpr-380": ("urn:nir:stato:decreto.presidente.repubblica:2001-06-06;380",
                "dpr-380-2001-testo-unico-edilizia",
                "DPR 380/2001 - Testo Unico Edilizia"),
    "l-1150":  ("urn:nir:stato:legge:1942-08-17;1150",
                "legge-1150-1942-urbanistica",
                "L. 1150/1942 - Legge urbanistica fondamentale"),
    "l-10":    ("urn:nir:stato:legge:1977-01-28;10",
                "legge-10-1977-bucalossi",
                "L. 10/1977 - Bucalossi (oneri/edificabilita')"),
    "l-241":   ("urn:nir:stato:legge:1990-08-07;241",
                "legge-241-1990-procedimento-amministrativo",
                "L. 241/1990 - Procedimento amministrativo"),
    "dlgs-42": ("urn:nir:stato:decreto.legislativo:2004-01-22;42",
                "dlgs-42-2004-codice-beni-culturali-paesaggio",
                "D.Lgs. 42/2004 - Codice dei beni culturali e del paesaggio"),
    "dpr-327": ("urn:nir:stato:decreto.presidente.repubblica:2001-06-08;327",
                "dpr-327-2001-testo-unico-espropri",
                "DPR 327/2001 - Testo Unico Espropri"),
    "dlgs-50": ("urn:nir:stato:decreto.legislativo:2016-04-18;50",
                "dlgs-50-2016-codice-contratti",
                "D.Lgs. 50/2016 - Codice contratti pubblici (abrogato, v. D.Lgs. 36/2023)"),
}

CONNETTIVI  = {"del", "dello", "della", "dei", "degli", "delle", "di", "e", "a", "il", "la", "lo"}
LINK_RE     = re.compile(r"\[([^\]]+)\]\((https://www\.normattiva\.it[^)]*?urn:nir:[^)]+)\)")
URN_RE      = re.compile(r"urn:nir:[^\s)\"']+")
ART_HEAD_RE = re.compile(r"^#{2,6}\s*Art\.\s*([0-9]+(?:-[a-zA-Z]+)*)", re.IGNORECASE)


def _log(m):
    print(m, file=sys.stderr, flush=True)


def norm_urn(u):
    """(urn_atto_normalizzato, frammento_articolo|None). Toglie !vig, separa ~art, normalizza il tipo."""
    u = u.split("!", 1)[0]
    frag = u.split("~", 1)[1] if "~" in u else None
    base = u.split("~", 1)[0].rstrip(":;")
    parts = base.split(":")
    if len(parts) >= 5:
        parts[3] = ".".join(t for t in parts[3].split(".") if t not in CONNETTIVI)
        base = ":".join(parts)
    if frag:
        frag = re.sub(r"[^a-z0-9]", "", frag.lower())
        if not frag.startswith("art"):
            frag = "art" + frag
    return base, frag


def num_to_frag(numero):
    return "art" + re.sub(r"[^a-z0-9]", "", numero.lower())


def parse_markdown(markdown, base):
    """Estrae articoli + rinvii. Ritorna (articoli:[{numero,rubrica}], rinvii:[{da,a_urn,a_articolo,testo}])."""
    articoli, seen, rinvii, cur = [], set(), [], None
    for line in markdown.splitlines():
        mh = ART_HEAD_RE.match(line)
        if mh:
            frag = num_to_frag(mh.group(1))
            cur = frag
            if frag not in seen:
                seen.add(frag)
                articoli.append({"numero": mh.group(1),
                                 "rubrica": re.sub(r"^#+\s*", "", line).strip(),
                                 "ancora": f"## Art. {mh.group(1)}"})
            continue
        for testo, link in LINK_RE.findall(line):
            m = URN_RE.search(link)
            if not m:
                continue
            t_base, t_frag = norm_urn(m.group(0))
            if t_base == base:
                continue  # auto-riferimento
            rinvii.append({"da": cur, "a_urn": t_base, "a_articolo": t_frag, "testo": testo.strip()})
    return articoli, rinvii


def slug_da_urn(base):
    """Slug leggibile di ripiego se non passato --slug. Es. '...legge:1978-08-05;457' -> 'legge-1978-457'."""
    parts = base.split(":")
    if len(parts) >= 5:
        tipo = parts[3].split(".")[0]
        anno = (parts[4].split(";")[0] or "").split("-")[0]
        num = parts[4].split(";")[1] if ";" in parts[4] else ""
        return re.sub(r"-+", "-", f"{tipo}-{anno}-{num}".strip("-"))
    return re.sub(r"[^a-z0-9]+", "-", base.lower()).strip("-")


def risolvi(riferimento, slug_arg):
    """riferimento = alias noto oppure URN. Ritorna (urn, slug, titolo_suggerito|None)."""
    key = riferimento.strip().lower()
    if key in ALIAS:
        urn, slug, titolo = ALIAS[key]
        return urn, (slug_arg or slug), titolo
    if riferimento.startswith("urn:nir:"):
        base, _ = norm_urn(riferimento)
        if not slug_arg:
            raise SystemExit("ERRORE: con un URN diretto serve --slug <slug-leggibile> "
                             "(es. --slug legge-457-1978-recupero).")
        return base, slug_arg, None
    raise SystemExit(f"ERRORE: '{riferimento}' non e' un alias noto ne' un URN. "
                     f"Usa --lista per gli alias, oppure passa un 'urn:nir:...' con --slug.")


def scarica_uno(convert_url, urn, slug, titolo_suggerito, testi_dir, dati_dir, force,
                livello="nazionale"):
    """Scarica un singolo atto nei registry canonici. Ritorna il dict di esito.

    Non solleva: gli errori tornano come {"stato": "errore"} perche' l'inizializzazione
    del nucleo deve proseguire sugli atti successivi.
    """
    testo_path = pathlib.Path(testi_dir) / f"{slug}.testo.md"
    json_path = pathlib.Path(dati_dir) / f"{slug}.normattiva.json"

    if testo_path.exists() and not force:
        _log(f"gia' presente: {testo_path} (usa --force per sovrascrivere)")
        return {"stato": "gia_presente", "slug": slug, "urn": urn,
                "testo_md": str(testo_path), "metadati": str(json_path)}

    url = "https://www.normattiva.it/uri-res/N2Ls?" + urn
    _log(f"scarico {urn}")
    _log(f"  {url}")
    try:
        r = convert_url(url, with_urls=True, quiet=True)
    except Exception as exc:  # rete, parsing, timeout: nessuno deve fermare il batch
        _log(f"ERRORE: {slug}: {exc}")
        return {"stato": "errore", "slug": slug, "urn": urn, "errore": str(exc)}

    if not r or not getattr(r, "markdown", None):
        messaggio = (f"conversione fallita per {urn}. URN errato/non pubblicato, "
                     f"oppure Normattiva non raggiungibile dalla rete del container.")
        _log(f"ERRORE: {messaggio}")
        return {"stato": "errore", "slug": slug, "urn": urn, "errore": messaggio}

    testo_path.parent.mkdir(parents=True, exist_ok=True)
    json_path.parent.mkdir(parents=True, exist_ok=True)
    testo_path.write_text(r.markdown, encoding="utf-8")
    articoli, rinvii = parse_markdown(r.markdown, urn)
    meta = {
        "urn": urn,
        "url": url,
        "titolo": r.title or titolo_suggerito or "",
        "codice_redaz": getattr(r, "codice_redaz", None),
        "data_vigenza": getattr(r, "data_vigenza", None),
        "slug": slug,
        "livello": livello,
        "articoli": articoli,
        "rinvii": rinvii,
    }
    json_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")

    _log(f"OK: {slug}: {len(articoli)} articoli, {len(rinvii)} rinvii")
    return {
        "stato": "ok",
        "slug": slug,
        "urn": urn,
        "titolo": meta["titolo"],
        "testo_md": str(testo_path),
        "metadati": str(json_path),
        "n_articoli": len(articoli),
        "n_rinvii": len(rinvii),
    }


def inizializza_nucleo(convert_url, testi_dir, dati_dir, force, livello="nazionale"):
    """Scarica l'intero nucleo di base ALIAS. Ritorna (payload, exit_code)."""
    _log(f"inizializzazione nucleo di base: {len(ALIAS)} atti")
    esiti = []
    for alias, (urn, slug, titolo) in ALIAS.items():
        _log(f"[{len(esiti) + 1}/{len(ALIAS)}] {alias}")
        esito = scarica_uno(convert_url, urn, slug, titolo, testi_dir, dati_dir, force,
                            livello)
        esito["alias"] = alias
        esiti.append(esito)

    conteggi = {stato: sum(1 for e in esiti if e["stato"] == stato)
                for stato in ("ok", "gia_presente", "errore")}
    falliti = conteggi["errore"]
    _log(f"nucleo: {conteggi['ok']} scaricati, {conteggi['gia_presente']} gia' presenti, "
         f"{falliti} falliti")
    payload = {
        "stato": "errore" if falliti == len(esiti) else ("parziale" if falliti else "ok"),
        "nucleo": esiti,
        "scaricati": conteggi["ok"],
        "gia_presenti": conteggi["gia_presente"],
        "falliti": falliti,
        "prossimo_passo": (
            "Per OGNI atto scaricato prosegui con 'acquisisci-fonte': fase 1 nodi e index, "
            "fase 2 storage/meta/<slug>.meta.yml con fonte tipo: normattiva (urn, url, "
            "data_vigenza dal sidecar .normattiva.json). Una sola validazione locale alla "
            "fine di tutto il batch."
        ),
    }
    return payload, (1 if falliti else 0)


def main():
    ap = argparse.ArgumentParser(description="Scarica un atto da Normattiva per l'acquisizione in storage.")
    ap.add_argument("riferimento", nargs="?", help="alias (es. dpr-380) oppure URN NIR completo")
    ap.add_argument("--slug", help="slug leggibile dei file nei registry (obbligatorio con URN diretto)")
    ap.add_argument("--livello", default="nazionale", choices=["nazionale"],
                    help="giurisdizione (per ora solo nazionale: Normattiva e' fonte statale)")
    ap.add_argument("--testi-dir", default="storage/testi", help="directory registry testi (default storage/testi)")
    ap.add_argument("--dati-dir", default="storage/dati", help="directory registry dati (default storage/dati)")
    ap.add_argument("--lista", action="store_true", help="elenca gli alias del nucleo di base e termina")
    ap.add_argument("--inizializza", action="store_true",
                    help="scarica l'intero nucleo di base (tutti gli alias), senza argomenti")
    ap.add_argument("--force", action="store_true", help="sovrascrivi se il .testo.md esiste gia'")
    args = ap.parse_args()

    if args.lista:
        print(json.dumps({"alias": {k: {"urn": v[0], "slug": v[1], "titolo": v[2]}
                                    for k, v in ALIAS.items()}}, ensure_ascii=False, indent=2))
        return 0

    if args.inizializza and args.riferimento:
        raise SystemExit("ERRORE: --inizializza scarica tutto il nucleo di base: non accetta "
                         "un riferimento. Usa l'uno o l'altro.")
    if not args.inizializza and not args.riferimento:
        raise SystemExit("ERRORE: specifica un alias o un URN, oppure usa --inizializza per il "
                         "nucleo di base. Usa --lista per gli alias disponibili.")

    try:
        from normattiva2md import convert_url
    except ImportError:
        raise SystemExit("ERRORE: manca il pacchetto 'normattiva2md'. Nel container: "
                         "pip3 install --break-system-packages normattiva2md "
                         "(o aggiungilo a agent/tools/requirements.txt e ribuilda l'immagine).")

    if args.inizializza:
        payload, exit_code = inizializza_nucleo(
            convert_url, args.testi_dir, args.dati_dir, args.force, args.livello
        )
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return exit_code

    urn, slug, titolo_suggerito = risolvi(args.riferimento, args.slug)
    esito = scarica_uno(
        convert_url, urn, slug, titolo_suggerito, args.testi_dir, args.dati_dir, args.force,
        args.livello
    )
    if esito["stato"] == "errore":
        raise SystemExit(f"ERRORE: {esito['errore']}")
    if esito["stato"] == "ok":
        esito["prossimo_passo"] = ("Prosegui con la skill 'acquisisci-fonte' creando il meta "
                                   "canonico: il .testo.md e' gia' pronto, salta l'estrazione.")
    print(json.dumps(esito, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
