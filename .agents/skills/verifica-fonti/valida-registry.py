"""Validate the canonical storage registry using local files only."""

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path, PurePosixPath
import re
import unicodedata
from uuid import UUID

import yaml


def mapping(value):
    if not isinstance(value, dict):
        raise ValueError("attesa una mappa YAML")
    return value


def sequence(value):
    if not isinstance(value, list):
        raise ValueError("attesa una lista YAML")
    return value


def slugify(value):
    text = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def graph_directory(meta):
    jurisdiction = mapping(meta["giurisdizione"])
    level = jurisdiction["livello"]
    region = jurisdiction.get("regione")
    town = jurisdiction.get("comune")
    if level not in {"nazionale", "regionale", "comunale"}:
        raise ValueError("giurisdizione.livello non valido")
    if level != "nazionale" and not slugify(region or ""):
        raise ValueError("giurisdizione.regione obbligatoria")
    if level == "comunale" and not slugify(town or ""):
        raise ValueError("giurisdizione.comune obbligatorio")
    if meta["tipo"] == "analisi":
        return PurePosixPath("grafo/analisi")
    if level == "nazionale":
        return PurePosixPath("grafo/nazionale")
    directory = PurePosixPath("grafo/regioni") / slugify(region)
    return directory / "comuni" / slugify(town) if level == "comunale" else directory


def validate_resource(storage, field, entry, graph_dir, declared):
    if field == "fonti" and entry.get("tipo") == "normattiva":
        if not all(entry.get(key) for key in ("urn", "url", "data_vigenza")):
            raise ValueError("fonte Normattiva priva di urn, url o data_vigenza")
        return
    if field == "fonti" and entry.get("tipo") not in {"file", "web"}:
        raise ValueError("risorse.fonti: tipo non valido")
    if field == "fonti" and entry["tipo"] == "web" and not entry.get("url"):
        raise ValueError("risorse.fonti: URL web obbligatorio")
    if field == "nodi_grafo":
        name = entry["path"]
        relative = PurePosixPath(name).relative_to("storage")
        if not relative.is_relative_to(graph_dir) or relative.suffix != ".md":
            raise ValueError(f"nodo {name}: atteso sotto storage/{graph_dir}")
        if type(entry.get("principale", False)) is not bool:
            raise ValueError(f"{name}: principale deve essere un booleano")
    else:
        name = entry["file"]
        if not name or name in {".", ".."} or "/" in name:
            raise ValueError(f"filename non valido: {name}")
        relative = PurePosixPath("sorgenti" if field == "fonti" else field) / name
    if "\\" in name or ":" in name or ".." in relative.parts:
        raise ValueError(f"percorso non valido: {name}")
    file = storage / relative
    if not file.resolve().is_relative_to(storage) or not file.is_file():
        raise ValueError(f"risorsa mancante o esterna allo storage: {relative}")
    declared.add(relative.as_posix())
    if not entry.get("media_type") or not entry.get("retrieved_at"):
        raise ValueError(f"{relative}: media_type e retrieved_at obbligatori")
    with file.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != entry.get("sha256"):
            raise ValueError(f"{relative}: sha256 non corrispondente")


def validate_registry(storage):
    errors = []
    declared = set()
    references = []
    ids = Counter()
    registry = storage / "meta"
    if not registry.is_dir() or not registry.resolve().is_relative_to(storage):
        raise ValueError("directory storage/meta non disponibile nel workspace selezionato")
    for file in sorted(registry.iterdir()):
        try:
            if not file.is_file() or file.is_symlink() or not file.name.endswith(".meta.yml"):
                raise ValueError("atteso un file <slug>.meta.yml")
            meta = mapping(yaml.safe_load(file.read_text(encoding="utf-8-sig")))
            if meta["schema_version"] != 1 or file.name != f"{meta['slug']}.meta.yml":
                raise ValueError("schema_version o slug non corrispondente al filename")
            document_id = UUID(str(meta["document_id"]))
            ids[document_id] += 1
            kind = meta["tipo"]
            if kind not in {"norma", "delibera", "piano", "sorgente", "analisi"}:
                raise ValueError("tipo di documento non valido")
            title = mapping(meta["identita"])["titolo"]
            if not isinstance(title, str) or not title.strip():
                raise ValueError("identita.titolo obbligatorio")
            sequence(mapping(meta["classificazione"])["materie"])
            graph_dir = graph_directory(meta)
            if kind in {"norma", "delibera", "piano"} and mapping(meta["normativa"])["stato"] not in {
                "vigente", "modificata", "abrogata", "proposta"
            }:
                raise ValueError("normativa.stato non valido")
            acquisition = mapping(meta["acquisizione"])
            state = acquisition["stato"]
            if state not in {"acquired", "processing", "error"}:
                raise ValueError("acquisizione.stato non valido")
            if state == "acquired" and not acquisition.get("acquisito_il"):
                raise ValueError("acquisizione.acquisito_il obbligatorio")
            relations = mapping(meta.get("relazioni", {}))
            derived = sequence(relations.get("derivato_da", []))
            removed = sequence(relations.get("fonti_rimosse", []))
            references.extend((file.name, UUID(str(item))) for item in derived)
            if kind == "analisi" and state == "acquired" and not (derived or removed):
                raise ValueError("analisi priva di fonti attive o rimosse")
            resources = mapping(meta["risorse"])
            nodes = sequence(resources.get("nodi_grafo", []))
            if state == "acquired" and sum(mapping(node).get("principale") is True for node in nodes) != 1:
                errors.append(f"{file.name}: atteso esattamente un nodo principale")
            for field in ("fonti", "testi", "dati", "nodi_grafo"):
                for resource in sequence(resources.get(field, [])):
                    try:
                        validate_resource(storage, field, mapping(resource), graph_dir, declared)
                    except (KeyError, ValueError, TypeError, OSError) as error:
                        errors.append(f"{file.name}: risorse.{field}: {error}")
        except (AttributeError, KeyError, TypeError, ValueError, OSError, yaml.YAMLError) as error:
            errors.append(f"{file.name}: {error}")

    errors.extend(f"document_id duplicato: {key}" for key, count in ids.items() if count > 1)
    errors.extend(f"{file}: unknown_document_reference: {key}" for file, key in references if key not in ids)
    warnings = []
    for folder in ("sorgenti", "testi", "dati"):
        directory = storage / folder
        if not directory.resolve().is_relative_to(storage):
            errors.append(f"directory esterna allo storage: {folder}")
            continue
        for file in sorted(directory.glob("*")):
            relative = file.relative_to(storage).as_posix()
            if file.is_file() and relative not in declared:
                warnings.append(f"orphan_resource: storage/{relative}")
    return {"ok": not errors, "documenti": len(ids), "errors": errors, "warnings": warnings}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", type=Path, default=Path.cwd())
    args = parser.parse_args()
    try:
        storage = args.workspace.resolve() / "storage"
        if storage.is_symlink() or not storage.resolve().is_relative_to(args.workspace.resolve()):
            raise ValueError("storage esterno al workspace selezionato")
        result = validate_registry(storage)
    except (OSError, ValueError) as error:
        print(json.dumps({"ok": False, "errors": [str(error)]}, ensure_ascii=False))
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
