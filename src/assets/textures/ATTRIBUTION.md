# Texture attribution

All texture sets below are from [Poly Haven](https://polyhaven.com) and are
released under **CC0 1.0 (public domain)** — no attribution is legally required.
They are credited here anyway.

Downloaded at build time by `scripts/fetch-textures.mjs`, downscaled and
committed to this repository. The application makes no network requests
at runtime.

Most sets are 512px. The villa's hero surfaces — the hall floor, the
bedroom floors, the terracotta and the façade — are 1024px, because they
are seen at arm's length on a good screen rather than across a room on a
projector, and a 512px floor at that distance is a blur with a grout line
in it. Each set says which it is in `SETS`.

- **Metal Plate** (`metal_plate`) — Rob Tuytel
- **Painted Metal Shutter** (`painted_metal_shutter`) — Dario Barresi, Rico Cilliers, Charlotte Baglioni
- **Brushed Concrete ** (`brushed_concrete`) — Dario Barresi, Dimitrios Savva
- **Rusty Metal 04** (`rusty_metal_04`) — Amal Kumar
- **Concrete Floor Painted** (`concrete_floor_painted`) — Rob Tuytel
- **Grey Plaster** (`grey_plaster`) — Rob Tuytel
- **Rubber Tiles** (`rubber_tiles`) — Amal Kumar
- **Floor Tiles 04** (`floor_tiles_04`) — Rob Tuytel
- **Floor Tiles 02** (`floor_tiles_02`) — Rob Tuytel
- **Laminate Floor 02** (`laminate_floor_02`) — Dario Barresi, Charlotte Baglioni
- **Brown Floor Tilles** (`brown_floor_tiles`) — Rob Tuytel
- **Floor Tiles 09** (`floor_tiles_09`) — Rob Tuytel
- **Beige Wall 001** (`beige_wall_001`) — Dimitrios Savva, Rico Cilliers
- **Grass Medium 01** (`grass_medium_01`) — Rob Tuytel, Rico Cilliers
- **Asphalt 04** (`asphalt_04`) — Jenelle van Heerden, Sergej Majboroda
- **Machine Shop 01 (HDRI, 1k)** (`machine_shop_01`) — Sergej Majboroda
- **Syferfontein 1d Clear (Pure Sky) (HDRI, 1k)** (`syferfontein_1d_clear_puresky`) — Greg Zaal, Jarod Guest

Each set provides three maps: `_diff` (base colour), `_nor` (OpenGL-convention
normal) and `_arm` (ambient occlusion / roughness / metalness packed into R / G / B).
