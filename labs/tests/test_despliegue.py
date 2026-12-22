"""Las claves viajan a Azure como secretos, nunca como variables a la vista."""
import re
from pathlib import Path

FLUJO = (Path(__file__).parents[2] / ".github/workflows/labs.yml").read_text(encoding="utf-8")


def test_los_secretos_del_flujo_no_van_como_argumentos():
    claves = set(re.findall(r"secrets\.(\w+)", FLUJO))
    assert "PANEL_CLAVE" in claves
    for clave in claves:
        assert re.search(rf"[a-z-]+:{clave}\b", FLUJO), f"{clave} no está en SECRETOS"
        assert f"{clave}=$" not in FLUJO
