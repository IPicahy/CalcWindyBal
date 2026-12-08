import os
import io
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "client", "public", "maps")
os.makedirs(OUT_DIR, exist_ok=True)

def fetch_tile(url):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
        with urllib.request.urlopen(req, timeout=5) as res:
            return res.read()
    except Exception:
        return None

def stitch_tiles_to_webp(label, coord_urls, out_filename):
    tiles = {}
    with ThreadPoolExecutor(max_workers=16) as pool:
        futures = {pool.submit(fetch_tile, url): (x, y) for x, y, url in coord_urls}
        for fut in futures:
            coord = futures[fut]
            data = fut.result()
            if data:
                try:
                    img = Image.open(io.BytesIO(data)).convert("RGB")
                    tiles[coord] = img
                except Exception:
                    pass

    if not tiles:
        print(f"Failed to fetch any tiles for {label}")
        return

    max_x = max(k[0] for k in tiles.keys()) + 1
    max_y = max(k[1] for k in tiles.keys()) + 1
    first_tile = next(iter(tiles.values()))
    tile_w, tile_h = first_tile.size

    full_w = max_x * tile_w
    full_h = max_y * tile_h
    print(f"Canvas size for {label}: {full_w}x{full_h} (tiles: {max_x}x{max_y} @ {tile_w}x{tile_h})")

    full_img = Image.new("RGB", (full_w, full_h), (20, 24, 30))
    for (x, y), tile in tiles.items():
        full_img.paste(tile, (x * tile_w, y * tile_h))

    out_path = os.path.join(OUT_DIR, out_filename)
    full_img.save(out_path, "WEBP", quality=82)
    print(f"Saved {out_path} ({full_img.size}, {os.path.getsize(out_path) // 1024} KB)")

def stitch_planops_map(map_key, zoom, out_filename, max_tiles=16):
    print(f"Stitching {map_key} at zoom {zoom}...")
    urls = [
        (x, y, f"https://mapsdata.plan-ops.fr/maps/{map_key}/{zoom}/{x}/{y}.png")
        for y in range(max_tiles)
        for x in range(max_tiles)
    ]
    stitch_tiles_to_webp(map_key, urls, out_filename)

def stitch_squad_map(map_name, zoom, out_filename, tiles_count=8):
    print(f"Stitching Squad map {map_name} at zoom {zoom}...")
    urls = [
        (x, y, f"https://raw.githubusercontent.com/Endebert/squadmc-maps/master/public/maps/{map_name}/{zoom}_{x}_{y}.jpg")
        for y in range(tiles_count)
        for x in range(tiles_count)
    ]
    stitch_tiles_to_webp(f"Squad {map_name}", urls, out_filename)

if __name__ == "__main__":
    # 1. DayZ Chernarus (zoom 4 = 16x16 tiles = 4096 x 4096 -> 266 px/km for 15.36km)
    stitch_planops_map("chernarus", 4, "chernarus.webp", max_tiles=16)
    
    # 2. DayZ Livonia / enoch (zoom 4 = 16x16 tiles = 4096 x 4096 -> 320 px/km for 12.8km)
    stitch_planops_map("enoch", 4, "livonia.webp", max_tiles=16)
    
    # 3. Squad Gorodok (zoom 3 = 8x8 tiles = 2048 x 2048 -> 500 px/km for 4.1km)
    stitch_squad_map("gorodok", 3, "gorodok.webp", tiles_count=8)
    
    # 4. Squad Fallujah (zoom 3 = 8x8 tiles = 2048 x 2048 -> 680 px/km for 3.0km)
    stitch_squad_map("fallujah", 3, "fallujah.webp", tiles_count=8)
    
    # 5. Squad Yehorivka (zoom 3 = 8x8 tiles = 2048 x 2048 -> 500 px/km for 4.1km)
    stitch_squad_map("yehorivka", 3, "yehorivka.webp", tiles_count=8)
    
    # 6. Arma 3 Altis (zoom 4 = 16x16 tiles = 4096 x 4096 -> 133 px/km for 30.7km)
    stitch_planops_map("altis", 4, "altis.webp", max_tiles=16)
    
    # 7. Arma 3 Stratis (zoom 4 = 16x16 tiles = 4096 x 4096 -> 500 px/km for 8.2km)
    stitch_planops_map("stratis", 4, "stratis.webp", max_tiles=16)
    
    # 8. Arma 3 Malden (zoom 4 = 16x16 tiles = 4096 x 4096 -> 320 px/km for 12.8km)
    stitch_planops_map("malden", 4, "malden.webp", max_tiles=16)
