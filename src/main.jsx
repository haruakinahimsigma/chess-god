import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Chess } from "chess.js";
import Stockfish from "stockfish";
import "./style.css";

const PIECES = {
  w: { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
  b: { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" },
};
const THEMES = {
  "Warm paper": ["#eee9df", "#a66b50", "#f7f3eb", "#e7dfd2"],
  "Claude dusk": ["#f2eee7", "#c47b5a", "#fbf8f2", "#e9e1d6"],
  "Slate": ["#202832", "#607b8c", "#303c48", "#27323d"],
  "Forest": ["#e8eee5", "#6e8b70", "#f2f5ed", "#dce6d7"],
  "Midnight": ["#171b25", "#8c86c8", "#272c3a", "#202532"],
};
const SQUARES = ["Classic", "Walnut", "Ocean", "Mono"];
const COLORS = {
  Classic: ["#f0d9b5", "#b58863"],
  Walnut: ["#e8d4b2", "#8a6247"],
  Ocean: ["#dce7e8", "#72939a"],
  Mono: ["#dedede", "#888888"],
};

function App() {
  const gameRef = useRef(new Chess());
  const engineRef = useRef(null);
  const historyRef = useRef([]);
  const [fen, setFen] = useState(gameRef.current.fen());
  const [selected, setSelected] = useState(null);
  const [legal, setLegal] = useState([]);
  const [orientation, setOrientation] = useState("w");
  const [theme, setTheme] = useState("Warm paper");
  const [squareStyle, setSquareStyle] = useState("Classic");
  const [engineStatus, setEngineStatus] = useState("Engine idle");
  const [bestMove, setBestMove] = useState(null);
  const [evaluation, setEvaluation] = useState("—");
  const [depth, setDepth] = useState(16);
  const [thinking, setThinking] = useState(false);
  const [side, setSide] = useState("w");
  const [fenInput, setFenInput] = useState(gameRef.current.fen());
  const [moves, setMoves] = useState([]);
  const [analysisLines, setAnalysisLines] = useState([]);
  const [engineReady, setEngineReady] = useState(false);
  const [editMode, setEditMode] = useState(false);

  const game = gameRef.current;
  const board = game.board();
  const palette = COLORS[squareStyle];
  const themeColors = THEMES[theme];

  const sync = useCallback(() => {
    setFen(game.fen());
    setFenInput(game.fen());
    setSide(game.turn());
    setMoves(game.history());
    setSelected(null);
    setLegal([]);
  }, [game]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const sf = await Stockfish();
        if (!alive) return;
        engineRef.current = sf;
        sf.onmessage = (event) => {
          const line = typeof event === "string" ? event : event?.data;
          if (!line) return;
          if (line.includes(" pv ")) {
            const match = line.match(/multipv (\d+).*?score (cp|mate) (-?\d+).*? pv (.+)$/);
            if (match) {
              const row = { rank: Number(match[1]), score: match[2] === "mate" ? `M${match[3]}` : (Number(match[3]) / 100).toFixed(2), pv: match[4] };
              setAnalysisLines((old) => {
                const next = old.filter((x) => x.rank !== row.rank);
                next.push(row);
                return next.sort((a, b) => a.rank - b.rank).slice(0, 3);
              });
            }
          }
          if (line.startsWith("bestmove ")) {
            const move = line.split(" ")[1];
            if (move && move !== "(none)") setBestMove(move);
            setThinking(false);
            setEngineStatus("Analysis complete");
          }
          if (line.startsWith("uciok")) {
            sf.postMessage("isready");
          }
          if (line.startsWith("readyok")) {
            setEngineReady(true);
            setEngineStatus("Stockfish ready");
          }
        };
        sf.postMessage("uci");
      } catch (error) {
        setEngineStatus("Engine unavailable — board still works");
      }
    })();
    return () => { alive = false; };
  }, []);

  const analyze = useCallback(() => {
    const sf = engineRef.current;
    if (!sf || !engineReady) {
      setEngineStatus("Engine is starting…");
      return;
    }
    setThinking(true);
    setBestMove(null);
    setAnalysisLines([]);
    setEngineStatus("Calculating…");
    sf.postMessage("stop");
    sf.postMessage("ucinewgame");
    sf.postMessage(`position fen ${game.fen()}`);
    sf.postMessage(`setoption name MultiPV value 3`);
    sf.postMessage(`go depth ${depth}`);
  }, [depth, engineReady, game]);

  useEffect(() => {
    if (engineReady) analyze();
  }, [fen, engineReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseSquare = (square) => {
    if (editMode) return;
    const piece = game.get(square);
    if (selected && legal.includes(square)) {
      try {
        game.move({ from: selected, to: square, promotion: "q" });
        historyRef.current.push(game.fen());
        sync();
      } catch {}
      return;
    }
    if (piece && piece.color === game.turn()) {
      setSelected(square);
      setLegal(game.moves({ square, verbose: true }).map((m) => m.to));
    } else {
      setSelected(null);
      setLegal([]);
    }
  };

  const nextMove = () => {
    if (!bestMove || thinking) return;
    const from = bestMove.slice(0, 2);
    const to = bestMove.slice(2, 4);
    const promotion = bestMove[4] || "q";
    try {
      game.move({ from, to, promotion });
      historyRef.current.push(game.fen());
      sync();
    } catch {
      setEngineStatus("Best move could not be applied");
    }
  };

  const undo = () => {
    if (game.undo()) sync();
  };
  const reset = () => {
    game.reset();
    historyRef.current = [];
    sync();
  };
  const importFen = () => {
    try {
      game.load(fenInput.trim());
      sync();
    } catch {
      setEngineStatus("That FEN is invalid");
    }
  };
  const copyFen = async () => {
    try { await navigator.clipboard.writeText(game.fen()); setEngineStatus("FEN copied"); }
    catch { setEngineStatus("Clipboard unavailable"); }
  };
  const boardSquares = useMemo(() => {
    const rows = orientation === "w" ? [...Array(8).keys()] : [...Array(8).keys()].reverse();
    const cols = orientation === "w" ? [...Array(8).keys()] : [...Array(8).keys()].reverse();
    return rows.flatMap((r) => cols.map((c) => {
      const rank = 8 - r;
      const file = String.fromCharCode(97 + c);
      return { square: file + rank, piece: board[r][c], light: (r + c) % 2 === 0 };
    }));
  }, [board, orientation, fen]);

  const displayEval = analysisLines[0]?.score ?? evaluation;
  const evalNumber = Number(displayEval);
  const evalWhite = Number.isFinite(evalNumber) ? Math.max(8, Math.min(92, 50 + evalNumber * 8)) : 50;

  return (
    <main className="app" style={{ "--page": themeColors[0], "--accent": themeColors[1], "--panel": themeColors[2], "--panel2": themeColors[3], "--light": palette[0], "--dark": palette[1] }}>
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-mark">♞</span><span>chess<span className="brand-soft">god</span></span></a>
        <div className="top-actions"><span className="status-dot" /> <span className="top-status">{engineStatus}</span><button className="icon-button" title="Settings">⚙</button></div>
      </header>
      <div className="workspace">
        <section className="board-section">
          <div className="board-toolbar"><span className="eyebrow">ANALYSIS BOARD</span><div className="toolbar-actions"><button onClick={() => setOrientation(orientation === "w" ? "b" : "w")}>⇅ Rotate</button><button onClick={() => setEditMode(!editMode)} className={editMode ? "active" : ""}>✎ Edit</button></div></div>
          <div className="piece-tray">{Object.entries(PIECES.w).map(([type, glyph]) => <span key={type} className="tray-piece">{glyph}</span>)}</div>
          <div className="board-wrap">
            <div className="eval-track"><div className="eval-white" style={{ height: `${evalWhite}%` }} /><span>{displayEval}</span></div>
            <div className="board" role="grid" aria-label="Chess board">
              {boardSquares.map(({ square, piece, light }) => {
                const row = Number(square[1]) - 1;
                const col = square.charCodeAt(0) - 97;
                const showCoords = orientation === "w" ? (row === 0 || col === 0) : (row === 7 || col === 7);
                return <button key={square} className={`square ${light ? "light" : "dark"} ${selected === square ? "selected" : ""} ${legal.includes(square) ? "legal" : ""}`} onClick={() => chooseSquare(square)} aria-label={square} >
                  {piece && <span className={piece.color === "w" ? "piece white-piece" : "piece black-piece"}>{PIECES[piece.color][piece.type]}</span>}
                  {showCoords && <small>{orientation === "w" ? (col === 0 ? square[1] : square[0]) : (col === 7 ? square[1] : square[0])}</small>}
                </button>;
              })}
            </div>
          </div>
          <div className="piece-tray bottom-tray">{Object.entries(PIECES.b).map(([type, glyph]) => <span key={type} className="tray-piece">{glyph}</span>)}</div>
          <div className="board-footer"><span>{side === "w" ? "White" : "Black"} to move</span><span>{game.isCheck() ? "Check" : game.isGameOver() ? "Game over" : "Position ready"}</span></div>
        </section>
        <aside className="analysis-panel">
          <div className="panel-heading"><div><span className="eyebrow">CHESS ENGINE</span><h1>Position analysis</h1></div><button className="icon-button" onClick={copyFen} title="Copy FEN">⧉</button></div>
          <div className="best-card">
            <div className="best-top"><span className="best-label">BEST MOVE</span><span className="live-pill"><i /> {thinking ? "THINKING" : "LIVE"}</span></div>
            <div className="best-main"><strong>{bestMove ? `${bestMove.slice(0,2)} → ${bestMove.slice(2,4)}` : "— —"}</strong><span className="eval-value">{displayEval}</span></div>
            <div className="best-sub">{bestMove ? "Stockfish recommendation" : "Run analysis to find the strongest move"}</div>
            <button className="next-button" onClick={nextMove} disabled={!bestMove || thinking}>NEXT MOVE <span>→</span></button>
          </div>
          <div className="panel-section">
            <div className="section-title"><span>Candidate moves</span><span className="muted">TOP 3</span></div>
            {analysisLines.length ? analysisLines.map((line) => <div className="candidate" key={line.rank}><span className="candidate-rank">{line.rank}</span><code>{line.pv.split(" ").slice(0, 4).join(" ")}</code><span>{line.score}</span></div>) : <div className="empty-state">Candidates appear after engine analysis.</div>}
          </div>
          <div className="panel-section">
            <div className="section-title"><span>Move history</span><span className="muted">{moves.length} PLY</span></div>
            <div className="move-list">{moves.length ? moves.map((move, i) => <span key={i}>{i + 1}. {move}</span>) : <span className="muted">No moves yet</span>}</div>
            <div className="history-actions"><button onClick={undo} disabled={!moves.length}>↶ Back one move</button><button onClick={reset}>Reset board</button></div>
          </div>
          <div className="panel-section controls">
            <div className="section-title"><span>Board settings</span></div>
            <label>Interface theme<select value={theme} onChange={(e) => setTheme(e.target.value)}>{Object.keys(THEMES).map((x) => <option key={x}>{x}</option>)}</select></label>
            <label>Board style<select value={squareStyle} onChange={(e) => setSquareStyle(e.target.value)}>{SQUARES.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label>Engine depth <strong>{depth}</strong><input type="range" min="8" max="24" value={depth} onChange={(e) => setDepth(Number(e.target.value))} /></label>
          </div>
          <div className="panel-section fen-section"><div className="section-title"><span>FEN position</span><button onClick={copyFen}>Copy</button></div><textarea value={fenInput} onChange={(e) => setFenInput(e.target.value)} spellCheck="false" /><button className="apply-button" onClick={importFen}>Load FEN</button></div>
          <button className="analyze-button" onClick={analyze} disabled={thinking}>{thinking ? "Analyzing…" : "↻  Analyze position"}</button>
        </aside>
      </div>
      <footer className="footer"><span>CHESS GOD</span><span>Powered by Stockfish · GPL-3.0</span></footer>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
