"""Espone gli strumenti upstream e la presentazione del progetto TerrAI."""

import sys
from pathlib import Path

progetto = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(progetto / ".cad-runtime" / "freecad-bim-agent"))

from mcp_server import get_bridge, mcp


@mcp.tool()
def show_project(path: str, page: str | None = None) -> dict[str, str | bool]:
    """Apri o attiva il file FCStd salvato, inquadralo e mostra FreeCAD.

    path: percorso assoluto del modello finale sotto codex-terrai.
    page: nome interno facoltativo di una tavola TechDraw da mostrare.
    Il risultato distingue l'attivazione del documento dal focus della finestra.
    """
    result = get_bridge().mostra_progetto(path, page)
    if not isinstance(result, dict):
        raise RuntimeError(str(result))
    return result


if __name__ == "__main__":
    mcp.run()
