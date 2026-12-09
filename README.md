# Chess God ♟️

A customizable chess analysis board built with React, Vite, chess.js, and Stockfish 19.

## Features
- Legal click-to-move and drag-and-drop play
- Multiple interface themes and board palettes
- Position editor with piece placement, erase, side-to-move, and castling-right controls
- FEN import and copy/export
- Move list, jump-to-move, undo, reset, board rotation, and kings-only setup
- Stockfish 19 lite single-threaded WebAssembly analysis in a dedicated browser worker
- Three principal variations, adjustable search depth, evaluation bar, and best-move arrow
- One-click NEXT button to apply the current engine recommendation

## Development
```bash
npm install
npm run dev
```

## Production
```bash
npm run build
npm run preview
```

The build script copies the Stockfish worker and matching WebAssembly file from the installed npm package into `public/engine/`. The engine is loaded on the client as a separate Web Worker; it does not require cross-origin isolation headers.

## License
This project is distributed under GNU GPL v3. Stockfish.js is also GPL-3.0. Its license text is copied to `public/engine/COPYING.txt` during the build. Keep the license and copyright notices when redistributing.
