# Nick Anim Editor

Browser-based 3D keyframe animation editor for GTA V and FiveM (`.ycd`).

Built with React, TypeScript, and Three.js on top of the Rockstar `mp_m_freemode_01` skeleton, with direct RSC7 `.ycd` import/export and FiveM resource packaging.

## Quick Start

### Option 1 — Prebuilt Release (Recommended)

1. Download the latest archive from [Releases](https://github.com/Nick-TheDev/Nick-Anim-Editor---Fivem/releases).
2. Extract the zip to a folder.
3. Run `RUN.bat` on Windows (or `./run.sh` on macOS/Linux) — requires either Python 3 or Node.js.
4. Open `http://localhost:4173` in your browser.

### Option 2 — From Source

Requires Node.js 18+.

```bash
git clone https://github.com/Nick-TheDev/Nick-Anim-Editor---Fivem.git
cd Nick-Anim-Editor---Fivem
npm install
npm run dev
```

On Windows you can also double-click `start.bat` (installs dependencies automatically on first run and opens `http://localhost:5173`).

Production build:

```bash
npm run build
```

## FiveM Usage

1. Create or import a `.ycd` / `.ycd.xml` animation in the editor.
2. Click **Esporta FiveM-ready** in the right sidebar, choose dictionary and clip names, and download the `.zip`.
3. Extract the folder into your server's `resources/` directory and add `ensure <resource_name>` to `server.cfg`.

## Features

- **Skeleton & Peds**: `MP_M` and `MP_F` humanoid rigs based on the GTA V `mp_m_freemode_01` bone hierarchy (with finger joints) plus a `Dog` quadruped rig. Supports two simultaneous peds (`Ped A` / `Ped B`) for paired or synced animations.
- **3D Viewport & Gizmos**: Orbit/pan/zoom camera, bone dot selection with `Shift` multi-select, local/world translate (`W`) and rotate (`E`) gizmos, axis locking (`Shift+X/Y/Z`), mirror editing, and semi-transparent mesh toggle.
- **Timeline**: Scrubbing, configurable FPS and duration, loop toggle, keyframe insertion/deletion, pose copy/paste, and full undo/redo history.
- **Import**: Binary RSC7 `.ycd`, CodeWalker `.ycd.xml`, JSON clip files, built-in presets, plus `.glb`, `.obj`, `.ydr`, and `.ydr.xml` reference props attachable to any bone.
- **Export**: Binary `.ycd` (`RSC7` v46 `ClipDictionary`) compatible with CodeWalker and GTA V/FiveM, or ready-to-run FiveM resource `.zip` (`fxmanifest.lua`, `client.lua`, `stream/*.ycd`).

## Shortcuts

| Input | Action |
| :--- | :--- |
| `LMB drag` | Orbit camera |
| `MMB` / `RMB drag` | Pan camera |
| `Scroll` | Zoom |
| `Click bone dot` | Select bone |
| `Shift + Click` | Multi-select bones |
| `W` / `E` | Translate / Rotate gizmo |
| `F` | Focus camera on selected bone |
| `Shift + X / Y / Z` | Lock transform axis |
| `Space` | Play / Pause |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |

## Architecture

- `src/engine/gtaBones.ts` — Bone hierarchy, GTA V bone IDs, bind transforms, mirroring, and SLERP keyframe sampling.
- `src/engine/pedMeshBuilder.ts` — Procedural `SkinnedMesh` builder and bone handle rig in RAGE Z-up to Three.js Y-up coordinates.
- `src/engine/ycdParser.ts` — RSC7 `.ycd` binary, `.ycd.xml`, and JSON parser.
- `src/engine/ycdWriter.ts` — Binary `ClipDictionary` RSC7 serializer and FiveM ZIP packager.
- `src/engine/ydrLoader.ts` — Reference prop loader (`.glb`, `.obj`, `.ydr`, `.ydr.xml`).
- `src/components/Viewport3D.tsx` — Three.js scene, `TransformControls`, raycasting, and pose synchronization.
- `src/components/Timeline.tsx` — Playback transport, ruler, and keyframe track.
- `src/components/Sidebar.tsx` — Ped switcher, pose templates, prop manager, and import/export controls.

## License

[MIT](LICENSE)
