import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Chess } from "chess.js";
import "./style.css";

const PIECES = { w: { k:"♔",q:"♕",r:"♖",b:"♗",n:"♘",p:"♙" }, b:{ k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟" } };
const TYPES = ["k","q","r","b","n","p"];
const PIECE_BASE = "https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/cburnett";
function Piece({ color, type, className = "" }) {
  return <img className={"piece-art " + className} src={PIECE_BASE + "/" + color + type.toUpperCase() + ".svg"} alt={color === "w" ? "White" : "Black"} draggable="false" />;
}
const THEMES = {
  "Warm paper": ["#eee9df","#a66b50","#f7f3eb","#e7dfd2"],
  "Claude dusk": ["#f2eee7","#bd7959","#fbf8f2","#e9e1d6"],
  "Slate": ["#202832","#7893a1","#303c48","#27323d"],
  "Forest": ["#e8eee5","#6e8b70","#f2f5ed","#dce6d7"],
  "Midnight": ["#171b25","#8c86c8","#272c3a","#202532"]
};
const BOARDS = { Classic:["#f0d9b5","#b58863"], Walnut:["#e8d4b2","#8a6247"], Ocean:["#dce7e8","#72939a"], Mono:["#dedede","#888888"], "Green club":["#eeeed2","#769656"] };
const placement = (board) => board.map(row => { let s="",n=0; for(const p of row){ if(!p)n++; else {if(n)s+=n; n=0; s+=p.color==="w"?p.type.toUpperCase():p.type;} } if(n)s+=n; return s; }).join("/");
const emptyBoard = () => Array.from({length:8},()=>Array(8).fill(null));

function App() {
  const game = useRef(new Chess());
  const engine = useRef(null);
  const timer = useRef(null);
  const [fen,setFen] = useState(game.current.fen());
  const [fenDraft,setFenDraft] = useState(game.current.fen());
  const [selected,setSelected] = useState(null);
  const [legal,setLegal] = useState([]);
  const [orientation,setOrientation] = useState("w");
  const [theme,setTheme] = useState("Warm paper");
  const [boardStyle,setBoardStyle] = useState("Classic");
  const [depth,setDepth] = useState(16);
  const [status,setStatus] = useState("Loading Stockfish…");
  const [ready,setReady] = useState(false);
  const [thinking,setThinking] = useState(false);
  const [bestMove,setBestMove] = useState(null);
  const [lines,setLines] = useState([]);
  const [score,setScore] = useState(null);
  const [edit,setEdit] = useState(false);
  const [editBoard,setEditBoard] = useState(game.current.board());
  const [active,setActive] = useState({color:"w",type:"q"});
  const [erase,setErase] = useState(false);
  const [turn,setTurn] = useState("w");
  const [rights,setRights] = useState({K:true,Q:true,k:true,q:true});
  const [settings,setSettings] = useState(false);
  const [copied,setCopied] = useState(false);
  const [farmerMode,setFarmerMode] = useState(false);
  const [imperfection,setImperfection] = useState(35);

  const g = game.current;
  const board = edit ? editBoard : g.board();
  const colors = THEMES[theme], squares = BOARDS[boardStyle];
  const history = g.history();
  const evalValue = lines[0]?.score ?? score;
  const evalLabel = evalValue ? (evalValue.type==="mate" ? "M"+evalValue.value : (evalValue.value/100).toFixed(2)) : "0.00";
  const evalBar = evalValue?.type==="mate" ? (evalValue.value>0?96:4) : Math.max(5,Math.min(95,50+(Number(evalValue?.value??0)/100)*8));

  const sync = useCallback(() => {
    const next=g.fen(); setFen(next); setFenDraft(next); setTurn(g.turn());
    const cr=next.split(" ")[2]; setRights({K:cr.includes("K"),Q:cr.includes("Q"),k:cr.includes("k"),q:cr.includes("q")});
    setSelected(null); setLegal([]);
  },[g]);

  const changeTurn = (color) => {
    if (g.turn() === color) return;
    stop();
    const fields = g.fen().split(" ");
    fields[1] = color;
    fields[3] = "-";
    try {
      g.load(fields.join(" "), { skipValidation: true });
      setEdit(false);
      sync();
      setStatus((color === "w" ? "White" : "Black") + " to move");
    } catch {
      setStatus("Could not change the side to move");
    }
  };

  const stop = useCallback(() => {
    if(engine.current) engine.current.postMessage("stop");
    clearTimeout(timer.current); setThinking(false);
    setStatus(ready ? "Analysis stopped" : "Engine is starting…");
  },[ready]);

  const analyze = useCallback(() => {
    if(!engine.current || !ready || edit) return;
    engine.current.postMessage("stop");
    const skillLevel = farmerMode ? Math.max(0,20-Math.round(imperfection/5)) : 20;
    engine.current.postMessage("setoption name Skill Level value "+skillLevel);
    engine.current.postMessage("setoption name MultiPV value 3");
    engine.current.postMessage("ucinewgame");
    engine.current.postMessage("position fen "+g.fen());
    engine.current.postMessage("go depth "+depth);
    setLines([]); setBestMove(null); setScore(null); setThinking(true); setStatus("Analyzing position…");
    clearTimeout(timer.current);
    timer.current=setTimeout(()=>{engine.current?.postMessage("stop");setThinking(false);setStatus("Analysis stopped after 45 seconds");},45000);
  },[g,ready,depth,edit,farmerMode,imperfection]);

  useEffect(()=>{
    let alive=true, worker;
    (async()=>{
      try {
        worker=new Worker(import.meta.env.BASE_URL + "engine/stockfish.js");
        if(!alive){worker?.terminate?.();return;}
        engine.current=worker;
        worker.onerror=()=>{setReady(false);setThinking(false);setStatus("Stockfish worker failed — reload the page to retry");};
        worker.onmessage=(event)=>{
          const line=typeof event==="string"?event:event?.data;
          if(typeof line!=="string")return;
          if(line==="uciok")worker.postMessage("isready");
          if(line==="readyok"){setReady(true);setStatus("Stockfish ready");}
          const m=line.match(/info .*?depth (\d+).*?multipv (\d+).*?score (cp|mate) (-?\d+).*? pv (.+)$/);
          if(m){
            const scoreSign=g.turn()==="w"?1:-1;
            const row={rank:+m[2],depth:+m[1],score:{type:m[3],value:+m[4]*scoreSign},pv:m[5].trim()};
            setLines(old=>[...old.filter(x=>x.rank!==row.rank),row].sort((a,b)=>a.rank-b.rank));
            if(row.rank===1)setScore(row.score);
          }
          if(line.startsWith("bestmove ")){
            const move=line.split(/\s+/)[1];setBestMove(move&&move!=="(none)"?move:null);
            setThinking(false);setStatus("Analysis complete");clearTimeout(timer.current);
          }
        };
        worker.postMessage("uci");
      }catch(e){setStatus("Stockfish failed to load — board controls remain available");}
    })();
    return()=>{alive=false;clearTimeout(timer.current);try{worker?.postMessage("quit");worker?.terminate?.();}catch{}};
  },[]);

  useEffect(()=>{if(ready&&!edit)analyze();},[fen,ready,edit,farmerMode,imperfection]); // eslint-disable-line react-hooks/exhaustive-deps

  const movePiece=(from,to)=>{
    try{
      const p=g.get(from);
      const promotion=p?.type==="p"&&((p.color==="w"&&to[1]==="8")||(p.color==="b"&&to[1]==="1"))?"q":undefined;
      g.move({from,to,...(promotion?{promotion}:{})});sync();return true;
    }catch{return false;}
  };
  const clickSquare=(sq)=>{
    if(edit){
      const r=8-Number(sq[1]),c=sq.charCodeAt(0)-97;
      setEditBoard(old=>old.map((row,i)=>row.map((p,j)=>i===r&&j===c?(erase?null:{...active}):p)));
      return;
    }
    if(selected&&legal.includes(sq)&&movePiece(selected,sq))return;
    const p=g.get(sq);
    if(p&&p.color===g.turn()){setSelected(sq);setLegal(g.moves({square:sq,verbose:true}).map(m=>m.to));}
    else{setSelected(null);setLegal([]);}
  };
  const dragDrop=(e,sq)=>{e.preventDefault();const from=e.dataTransfer.getData("text/plain");if(from&&!edit&&!movePiece(from,sq))clickSquare(sq);};

  const doNext=()=>{
    if(!bestMove||thinking||edit)return;
    const from=bestMove.slice(0,2),to=bestMove.slice(2,4),promotion=bestMove[4];
    try{g.move({from,to,...(promotion?{promotion}:{})});sync();}
    catch{setStatus("Engine returned an invalid move");}
  };
  const undo=()=>{if(!edit&&g.undo())sync();};
  const reset=()=>{g.reset();setEdit(false);sync();setStatus("Starting position restored");};
  const copyFen=async()=>{try{await navigator.clipboard.writeText(g.fen());setCopied(true);setTimeout(()=>setCopied(false),1200);}catch{setStatus("Clipboard access unavailable");}};
  const loadFen=()=>{try{g.load(fenDraft.trim());setEdit(false);sync();setStatus("FEN loaded");}catch{setStatus("Invalid FEN — check all six fields");}};
  const beginEdit=()=>{
    stop();setEditBoard(g.board());const f=g.fen().split(" ");
    setTurn(f[1]);setRights({K:f[2].includes("K"),Q:f[2].includes("Q"),k:f[2].includes("k"),q:f[2].includes("q")});
    setEdit(true);setSelected(null);setLegal([]);
  };
  const finishEdit=()=>{
    const castling=Object.keys(rights).filter(k=>rights[k]).join("")||"-";
    const next=[placement(editBoard),turn,castling,"-", "0","1"].join(" ");
    try{g.load(next,{skipValidation:true});setEdit(false);sync();setStatus("Custom position loaded");}
    catch{setStatus("Position could not be loaded — check both kings");}
  };
  const kingsOnly=()=>{
    const b=emptyBoard();b[7][4]={type:"k",color:"w"};b[0][4]={type:"k",color:"b"};
    setEditBoard(b);setRights({K:false,Q:false,k:false,q:false});setEdit(true);setStatus("Kings-only editor ready");
  };
  const replayTo=(ply)=>{
    const copy=new Chess();for(const m of g.history({verbose:true}).slice(0,ply))copy.move(m);
    g.load(copy.fen());sync();
  };

  const cells=useMemo(()=>{
    const list=[];
    for(let vr=0;vr<8;vr++)for(let vc=0;vc<8;vc++){
      const rank=orientation==="w"?8-vr:vr+1;
      const fileIndex=orientation==="w"?vc:7-vc;
      const file="abcdefgh"[fileIndex],sq=file+rank;
      list.push({sq,piece:board[8-rank][fileIndex],light:(vr+vc)%2===0,vr,vc});
    }
    return list;
  },[board,orientation,fen,edit]);
  const center=(sq)=>{if(!sq)return null;const f="abcdefgh".indexOf(sq[0]),r=+sq[1]-1;return{x:(orientation==="w"?f:7-f)*12.5+6.25,y:(orientation==="w"?7-r:r)*12.5+6.25};};
  const a=center(bestMove?.slice(0,2)),b=center(bestMove?.slice(2,4));
  const statusText=g.isCheckmate()?"Checkmate":g.isDraw()?"Draw":g.isCheck()?"King in check":"Position ready";

  return <main className="app" style={{"--page":colors[0],"--accent":colors[1],"--panel":colors[2],"--panel2":colors[3],"--light":squares[0],"--dark":squares[1]}}>
    <header className="topbar"><a className="brand" href="#"><span className="brand-mark">♞</span><span>chess<span className="brand-soft">god</span></span></a><div className="top-actions"><i className={"status-dot "+(ready?"":"offline")}/><span>{status}</span><button className="icon-button" onClick={()=>setSettings(v=>!v)} title="Settings">⚙</button></div></header>
    <div className="workspace">
      <section className="board-section">
        <div className="board-toolbar"><div><span className="eyebrow">ANALYSIS BOARD</span><div className="board-caption">{statusText} <span>·</span> {turn==="w"?"White":"Black"} to move</div></div><div className="toolbar-actions"><button className={farmerMode?"active":""} onClick={()=>setFarmerMode(v=>!v)}>✦ Brilliant Farmer</button><button onClick={()=>setOrientation(v=>v==="w"?"b":"w")}>⇅ Rotate</button><button className={edit?"active":""} onClick={edit?finishEdit:beginEdit}>{edit?"✓ Done editing":"✎ Edit position"}</button></div></div>
        {edit&&<div className="edit-tools"><div className="edit-colors"><button className={active.color==="w"?"picked":""} onClick={()=>setActive(p=>({...p,color:"w"}))}>White</button><button className={active.color==="b"?"picked":""} onClick={()=>setActive(p=>({...p,color:"b"}))}>Black</button></div><div className="edit-pieces">{TYPES.map(t=><button key={t} className={active.type===t&&!erase?"picked":""} onClick={()=>{setActive(p=>({...p,type:t}));setErase(false);}}><Piece color={active.color} type={t}/></button>)}<button className={erase?"picked":""} onClick={()=>setErase(true)}>⌫</button></div><label>To move <select value={turn} onChange={e=>setTurn(e.target.value)}><option value="w">White</option><option value="b">Black</option></select></label></div>}
        <div className="piece-tray">{TYPES.map(t=><span key={t}><Piece color="w" type={t}/></span>)}</div>
        <div className="board-wrap"><div className="eval-track"><div className="eval-white" style={{height:evalBar+"%"}}/><span>{evalLabel}</span></div><div className="board" role="grid" aria-label="Chess board">
          {cells.map(({sq,piece,light,vr,vc})=><button key={sq} className={"square "+(light?"light":"dark")+(selected===sq?" selected":"")+(legal.includes(sq)?" legal":"")+(bestMove?.slice(0,2)===sq||bestMove?.slice(2,4)===sq?" engine-mark":"")} onClick={()=>clickSquare(sq)} onDragOver={e=>e.preventDefault()} onDrop={e=>dragDrop(e,sq)} draggable={!edit&&!!piece} onDragStart={e=>{if(edit||!piece||piece.color!==g.turn()){e.preventDefault();return;}e.dataTransfer.setData("text/plain",sq);}}>
            {piece&&<span className={"piece "+(piece.color==="w"?"white-piece":"black-piece")}><Piece color={piece.color} type={piece.type}/></span>}
            {legal.includes(sq)&&!piece&&<i className="legal-dot"/>}
            {vc===0&&<small className="rank-coordinate">{sq[1]}</small>}{vr===7&&<small className="file-coordinate">{sq[0]}</small>}
          </button>)}
          {!edit&&a&&b&&bestMove&&<svg className="move-arrow" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><marker id="arrowhead" markerWidth="5" markerHeight="5" refX="3" refY="2.5" orient="auto"><path d="M0 0L5 2.5L0 5" fill="var(--accent)"/></marker></defs><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--accent)" strokeWidth="2.1" markerEnd="url(#arrowhead)"/></svg>}
        </div></div>
        <div className="piece-tray bottom-tray">{TYPES.map(t=><span key={t}><Piece color="b" type={t}/></span>)}</div>
        <div className="board-footer"><span>{history.length} half-moves played</span><span>{g.isGameOver()?"Game finished":"Stockfish analysis board"}</span></div>
        <div className="board-quick-actions"><button onClick={undo} disabled={!history.length||edit}>↶ Back one move</button><button onClick={reset}>Reset board</button><button onClick={kingsOnly}>Kings only</button></div>
      </section>
      <aside className="analysis-panel">
        <div className="panel-heading"><div><span className="eyebrow">CHESS ENGINE</span><h1>Position analysis</h1></div><button className="icon-button" onClick={copyFen}>{copied?"✓":"⧉"}</button></div>
        <div className="best-card"><div className="best-top"><span className="best-label">ENGINE RECOMMENDATION</span><span className="live-pill"><i/> {thinking?"THINKING":ready?"READY":"OFFLINE"}</span></div><div className="best-main"><strong>{bestMove?bestMove.slice(0,2)+" → "+bestMove.slice(2,4):"— —"}</strong><span className="eval-value">{evalLabel}</span></div><div className="best-sub">{bestMove?"Stockfish · strongest line":"Waiting for engine evaluation"}</div><button className="next-button" disabled={!bestMove||thinking||edit} onClick={doNext}>NEXT <span>→</span></button><button className="stop-button" disabled={!thinking} onClick={stop}>■ Stop analysis</button></div>
        <div className="side-turn-control">
          <span className="side-turn-label">SIDE TO MOVE</span>
          <button className={g.turn()==="w"?"chosen":""} onClick={()=>changeTurn("w")}>♔ White</button>
          <button className={g.turn()==="b"?"chosen":""} onClick={()=>changeTurn("b")}>♚ Black</button>
        </div>
        <div className="panel-section"><div className="section-title"><span>Candidate moves</span><span className="muted">TOP 3</span></div>{lines.length?lines.map(l=><div className="candidate" key={l.rank}><span className="candidate-rank">{l.rank}</span><code>{l.pv.split(" ").slice(0,5).join(" ")}</code><span>{l.score.type==="mate"?"M"+l.score.value:(l.score.value/100).toFixed(2)}</span></div>):<div className="empty-state">Candidate lines appear after analysis starts.</div>}</div>
        <div className="panel-section"><div className="section-title"><span>Move history</span><span className="muted">{history.length} PLY</span></div><div className="move-list">{history.length?history.map((m,i)=><button key={i} onClick={()=>replayTo(i+1)}>{Math.floor(i/2)+1}{i%2?". ":"… "}{m}</button>):<span className="muted">No moves yet</span>}</div><div className="history-actions"><button onClick={undo} disabled={!history.length||edit}>↶ Back one move</button><button onClick={reset}>Reset</button></div></div>
        {farmerMode&&<div className="panel-section controls farmer-controls"><div className="section-title"><span>✦ Brilliant Farmer</span><button onClick={()=>setFarmerMode(false)}>Close</button></div><div className="farmer-score"><strong>{imperfection}%</strong><span>Suggestion imperfection</span></div><label>Bad suggestion tendency <strong>{imperfection}%</strong><input type="range" min="0" max="100" step="1" value={imperfection} onChange={e=>setImperfection(+e.target.value)}/></label><p className="farmer-note">0% gives Stockfish full strength. Increase the slider to make its recommended move weaker and more unpredictable, including occasional mistakes and blunders. This uses Stockfish Skill Level; the exact blunder frequency is not guaranteed. Your board moves and genuine position evaluation remain unchanged.</p></div>}{settings&&<div className="panel-section controls"><div className="section-title"><span>Appearance</span><button onClick={()=>setSettings(false)}>Close</button></div><label>Interface theme<select value={theme} onChange={e=>setTheme(e.target.value)}>{Object.keys(THEMES).map(x=><option key={x}>{x}</option>)}</select></label><label>Board style<select value={boardStyle} onChange={e=>setBoardStyle(e.target.value)}>{Object.keys(BOARDS).map(x=><option key={x}>{x}</option>)}</select></label><label>Engine depth <strong>{depth}</strong><input type="range" min="8" max="24" value={depth} onChange={e=>setDepth(+e.target.value)}/></label></div>}
        <div className="panel-section fen-section"><div className="section-title"><span>FEN position</span><button onClick={copyFen}>Copy</button></div><textarea value={fenDraft} onChange={e=>setFenDraft(e.target.value)} spellCheck="false"/><button className="apply-button" onClick={loadFen}>Load FEN</button></div>
        <button className="analyze-button" onClick={analyze} disabled={!ready||thinking||edit}>{thinking?"Analyzing…":"↻  Analyze position"}</button>
      </aside>
    </div><footer className="footer"><span>CHESS GOD</span><span>Stockfish engine · GPL-3.0</span></footer>
  </main>;
}
createRoot(document.getElementById("root")).render(<App />);
