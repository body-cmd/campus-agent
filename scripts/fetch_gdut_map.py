"""Archive one Overpass response. Never run during site startup or tests."""
import gzip
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

DATA = Path(__file__).resolve().parents[1] / "data/gdut/map"
URL = "https://overpass-api.de/api/interpreter"


def archive(raw):
    data = json.loads(raw)
    if data.get("remark") or not data["elements"]:
        raise ValueError(data.get("remark", "Empty snapshot"))
    stamp = data["osm3s"]["timestamp_osm_base"][:10]
    target = DATA / "snapshots" / f"gdut-dxc-{stamp}.osm.json.gz"
    with target.open("xb") as out:
        out.write(gzip.compress(raw, mtime=0))
    return target


if __name__ == "__main__":
    query = urlencode({"data": (DATA / "campus.overpassql").read_text()})
    request = Request(URL + "?" + query, headers={"User-Agent": "CampusAgent/1.0 (github.com/body-cmd/campus-agent)"})
    with urlopen(request, timeout=150) as response:
        print(archive(response.read()))
