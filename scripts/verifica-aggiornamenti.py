"""Confronta le fonti archiviate con le risorse ufficiali, in sola lettura."""

import argparse
from datetime import datetime
import hashlib
from html.parser import HTMLParser
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit

import requests
import yaml


class VisibleText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.hidden = None

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "noscript"}:
            self.hidden = tag

    def handle_endtag(self, tag):
        if tag == self.hidden:
            self.hidden = None

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def normalized(data, html=False):
    value = data.decode("utf-8-sig", errors="replace")
    if html:
        parser = VisibleText()
        parser.feed(value)
        value = " ".join(parser.parts)
    if value.startswith("---\n"):
        value = value.split("\n---", 1)[-1]
    return re.sub(r"\s+", " ", value).strip()


def contained(directory, name):
    path = (directory / name).resolve()
    if not path.is_relative_to(directory):
        raise ValueError(f"Percorso esterno: {name}")
    return path


def normattiva(root, document, source, staging):
    slug = document["slug"]
    previous = next(item for item in document["risorse"]["testi"]
                    if item["file"] == f"{slug}.testo.md")
    local = contained(root / "storage/testi", previous["file"])
    with local.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != previous["sha256"]:
            raise ValueError("Il testo locale non corrisponde al suo hash")
    tool = root / ".agents/skills/scarica-normattiva/scarica-normattiva.py"
    run = subprocess.run(
        [sys.executable, "-B", str(tool), source["urn"], "--slug", slug,
         "--testi-dir", str(staging), "--dati-dir", str(staging)],
        cwd=root, capture_output=True, encoding="utf-8", errors="replace", timeout=120,
    )
    if run.returncode:
        raise ValueError(run.stderr.strip()[-600:] or "Conversione Normattiva fallita")
    remote = contained(staging, previous["file"])
    return normalized(local.read_bytes()) != normalized(remote.read_bytes())


def official_resource(root, source, session):
    url = source["url"]
    if urlsplit(url).scheme != "https":
        raise ValueError("URL HTTPS assente")
    media = source["media_type"].split(";")[0]
    if media not in ("text/html", "application/pdf"):
        return None
    local = contained(root / "storage/sorgenti", source["file"])
    with local.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != source["sha256"]:
            raise ValueError("L'originale locale non corrisponde al suo hash")
    with session.get(url, timeout=(15, 30), stream=True) as response:
        response.raise_for_status()
        data = bytearray()
        for chunk in response.iter_content(65536):
            data.extend(chunk)
            if len(data) > 64 * 1024 * 1024:
                raise ValueError("Risorsa oltre il limite di 64 MiB")
    if media == "text/html":
        return normalized(local.read_bytes(), html=True) != normalized(data, html=True)
    if not data.startswith(b"%PDF-"):
        raise ValueError("Il server non ha restituito un PDF")
    return hashlib.sha256(data).hexdigest() != source["sha256"]


def check(root, staging, selected):
    meta = contained(root, "storage/meta")
    missing = [name for name in ("index.md", "storage/grafo", "storage/meta")
               if not contained(root, name).exists()]
    if missing:
        raise ValueError(f"Mancano {', '.join(missing)}. Inizializza il workspace corrente.")
    lines = []
    checked = 0
    incomplete = False
    with requests.Session() as session:
        for path in sorted(meta.glob("*.meta.yml")):
            try:
                document = yaml.safe_load(contained(meta, path.name).read_text(encoding="utf-8-sig"))
                if document["acquisizione"]["stato"] != "acquired":
                    continue
                if document.get("tipo") == "prezzario" or not document.get("normativa"):
                    continue
                if selected and document["slug"] not in selected:
                    continue
                for source in document["risorse"]["fonti"]:
                    url = source.get("url")
                    try:
                        if source["tipo"] == "normattiva":
                            changed = normattiva(root, document, source, staging)
                        elif url:
                            changed = official_resource(root, source, session)
                        else:
                            changed = None
                        if changed is None:
                            lines.append(f"NON CONFRONTABILE {path.stem} | {url or 'originale locale'}")
                            continue
                        checked += 1
                        if changed:
                            lines.append(f"DA VERIFICARE {path.stem} | {url}")
                    except (OSError, ValueError, KeyError, StopIteration, requests.RequestException,
                            subprocess.TimeoutExpired) as error:
                        incomplete = True
                        lines.append(f"ERRORE {path.stem} | {url} | {error}")
            except (OSError, ValueError, KeyError, TypeError, yaml.YAMLError) as error:
                incomplete = True
                lines.append(f"ERRORE {path.name} | {error}")
    if not checked:
        incomplete = True
        lines.append("Nessuna fonte confrontata con successo.")
    return checked, incomplete, lines


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--slug", action="append", help="Limita la verifica agli atti indicati.")
    args = parser.parse_args()
    root = Path.cwd().resolve()
    runtime = contained(root, ".terrai-runtime")
    reports = contained(runtime, "verifiche-norme")
    reports.mkdir(parents=True, exist_ok=True)
    now = datetime.now().astimezone()
    try:
        with tempfile.TemporaryDirectory(dir=runtime, prefix="verifica-norme-") as directory:
            checked, incomplete, lines = check(root, Path(directory), args.slug)
    except (OSError, ValueError) as error:
        checked, incomplete, lines = 0, True, [str(error)]
    report = "\n".join([f"{now.isoformat()} | Risorse confrontate: {checked}", *lines]) + "\n"
    (reports / f"{now:%Y%m%d-%H%M%S-%f}.txt").write_text(report, encoding="utf-8")
    print(report, end="")
    return 2 if incomplete else 0


if __name__ == "__main__":
    raise SystemExit(main())
