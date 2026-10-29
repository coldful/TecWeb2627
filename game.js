"use strict";

const SIZE = 5;
const WHITE = "white";
const BLACK = "black";
const HUMAN = WHITE;
const COMPUTER = BLACK;

const opponent = color => (color === WHITE ? BLACK : WHITE);
const byId = id => document.getElementById(id);

// Injeta o estilo do círculo vermelho para as peças que podem ser sopradas
const blowStyle = document.createElement("style");
blowStyle.textContent = `
  .point.blowable {
    box-shadow: 0 0 0 4px #e53935, 0 0 12px rgba(229, 57, 53, 0.9) !important;
    border-radius: 50%;
    animation: pulse-blow 0.8s infinite alternate;
    z-index: 10;
  }
  @keyframes pulse-blow {
    from {
      box-shadow: 0 0 0 3px #e53935, 0 0 8px rgba(229, 57, 53, 0.7);
    }
    to {
      box-shadow: 0 0 0 6px #ff1744, 0 0 18px rgba(255, 23, 68, 1);
    }
  }
`;
document.head.appendChild(blowStyle);

class AlquerqueGame {
  constructor() {
    this.start(HUMAN);
  }

  start(first) {
    this.board = [
      BLACK, BLACK, BLACK, BLACK, BLACK,
      BLACK, BLACK, BLACK, BLACK, BLACK,
      BLACK, BLACK, null,  WHITE, WHITE,
      WHITE, WHITE, WHITE, WHITE, WHITE,
      WHITE, WHITE, WHITE, WHITE, WHITE
    ];
    this.turn = first;
    this.selected = null;
    this.chainVisited = new Set();
    this.blowable = new Set();
    this.finished = false;
  }

  index(row, col) {
    return row * SIZE + col;
  }

  position(index) {
    return [Math.floor(index / SIZE), index % SIZE];
  }

  connected(from, to) {
    const [r1, c1] = this.position(from);
    const [r2, c2] = this.position(to);
    const dr = Math.abs(r2 - r1);
    const dc = Math.abs(c2 - c1);

    return dr + dc === 1 || (dr === 1 && dc === 1 && (r1 + c1) % 2 === 0);
  }

  destinations(from, captureOnly = false) {
    return destinationsOn(this.board, from, captureOnly, this.chainVisited);
  }

  allCaptures(color) {
    return this.board.flatMap((piece, from) =>
      piece === color
        ? this.destinations(from, true).map(move => ({ from, ...move }))
        : []
    );
  }

  // Agora devolve tanto capturas como movimentos simples (captura não é forçada)
  allMoves(color) {
    return this.board.flatMap((piece, from) =>
      piece === color
        ? this.destinations(from, false).map(move => ({ from, ...move }))
        : []
    );
  }

  apply(move) {
    const piece = this.board[move.from];
    this.board[move.to] = piece;
    this.board[move.from] = null;

    if (move.capture !== null) {
      this.board[move.capture] = null;
    }
  }
}

const game = new AlquerqueGame();
let computerThinking = false;
let chainTimer = null;

function clearChainTimer() {
  if (chainTimer !== null) {
    clearTimeout(chainTimer);
    chainTimer = null;
  }
}

function startChainTimer() {
  clearChainTimer();
  chainTimer = window.setTimeout(() => {
    chainTimer = null;
    if (game.finished || game.turn !== HUMAN || game.selected === null) return;

    const offenderPiece = game.selected;
    const playerColor = playerName(game.turn);
    const oppColor = playerName(opponent(game.turn));

    const msg = `o jogador ${playerColor} não concluiu uma captura multipla, o jogador ${oppColor} pode soprar a peça`;
    changeTurn([offenderPiece], msg);
  }, 3000);
}

function destinationsOn(board, from, captureOnly = false, visited = new Set()) {
  const piece = board[from];
  if (!piece) return [];

  const [row, col] = game.position(from);
  const moves = [];

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;

      const ar = row + dr;
      const ac = col + dc;
      if (ar < 0 || ar >= SIZE || ac < 0 || ac >= SIZE) continue;

      const adjacent = game.index(ar, ac);
      if (!game.connected(from, adjacent)) continue;

      if (board[adjacent] === opponent(piece)) {
        const jr = row + 2 * dr;
        const jc = col + 2 * dc;

        if (jr >= 0 && jr < SIZE && jc >= 0 && jc < SIZE) {
          const landing = game.index(jr, jc);
          if (
            game.connected(adjacent, landing) &&
            !board[landing] &&
            !visited.has(landing)
          ) {
            moves.push({ to: landing, capture: adjacent });
          }
        }
      } else if (!captureOnly && !board[adjacent]) {
        const noRetreat = piece === WHITE ? dr <= 0 : dr >= 0;
        const finalRow = piece === WHITE ? row === 0 : row === SIZE - 1;

        if (finalRow ? dr === 0 : noRetreat) {
          moves.push({ to: adjacent, capture: null });
        }
      }
    }
  }

  return moves;
}

function applyOn(board, move) {
  const next = board.slice();
  const piece = next[move.from];
  next[move.to] = piece;
  next[move.from] = null;

  if (move.capture !== null) {
    next[move.capture] = null;
  }

  return next;
}

function boardAfter(board, move) {
  return move.steps.reduce((state, step) => applyOn(state, step), board);
}

// Para a IA no modo Médio/Difícil continuar a jogar de forma inteligente sem levar sopro
function turnMoves(board, color) {
  const first = [];
  board.forEach((piece, from) => {
    if (piece === color) {
      destinationsOn(board, from, true).forEach(move =>
        first.push({ from, ...move })
      );
    }
  });

  if (!first.length) {
    return board.flatMap((piece, from) =>
      piece === color
        ? destinationsOn(board, from).map(move => ({
            steps: [{ from, ...move }],
            captures: 0
          }))
        : []
    );
  }

  const complete = [];

  const explore = (state, step, steps, visited) => {
    const next = applyOn(state, step);
    const nextVisited = new Set(visited);
    nextVisited.add(step.from);
    nextVisited.add(step.to);

    const following = destinationsOn(next, step.to, true, nextVisited);
    if (!following.length) {
      complete.push({
        steps: [...steps, step],
        captures: steps.length + 1
      });
      return;
    }

    following.forEach(move =>
      explore(
        next,
        { from: step.to, ...move },
        [...steps, step],
        nextVisited
      )
    );
  };

  first.forEach(move => explore(board, move, [], new Set()));
  return complete;
}

function evaluate(board) {
  const cp = board.filter(p => p === COMPUTER).length;
  const hp = board.filter(p => p === HUMAN).length;
  const mobility =
    turnMoves(board, COMPUTER).length - turnMoves(board, HUMAN).length;

  const progress = board.reduce((score, piece, index) => {
    if (piece === COMPUTER) return score + Math.floor(index / SIZE);
    if (piece === HUMAN) return score - (SIZE - 1 - Math.floor(index / SIZE));
    return score;
  }, 0);

  return (cp - hp) * 100 + mobility * 3 + progress;
}

function minimax(board, color, depth, alpha = -Infinity, beta = Infinity) {
  const moves = turnMoves(board, color);

  if (!moves.length) {
    return {
      score: color === COMPUTER ? -100000 - depth : 100000 + depth
    };
  }

  if (depth === 0) {
    return { score: evaluate(board) };
  }

  moves.sort((a, b) => b.captures - a.captures);
  let best = null;

  if (color === COMPUTER) {
    let score = -Infinity;
    for (const move of moves) {
      const value = minimax(
        boardAfter(board, move),
        HUMAN,
        depth - 1,
        alpha,
        beta
      ).score;

      if (value > score) {
        score = value;
        best = move;
      }
      alpha = Math.max(alpha, score);
      if (beta <= alpha) break;
    }
    return { score, move: best };
  }

  let score = Infinity;
  for (const move of moves) {
    const value = minimax(
      boardAfter(board, move),
      COMPUTER,
      depth - 1,
      alpha,
      beta
    ).score;

    if (value < score) {
      score = value;
      best = move;
    }
    beta = Math.min(beta, score);
    if (beta <= alpha) break;
  }

  return { score, move: best };
}

function setMessage(text, kind = "info") {
  const msg = byId("message");
  msg.textContent = text;
  msg.className = `message ${kind}`;
}

function playerName(color) {
  return color === WHITE ? "Claras" : "Escuras";
}

function createBoard() {
  const board = byId("board");
  board.replaceChildren();

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const addLine = (r1, c1, r2, c2) => {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", `${c1 * 25}%`);
    line.setAttribute("y1", `${r1 * 25}%`);
    line.setAttribute("x2", `${c2 * 25}%`);
    line.setAttribute("y2", `${r2 * 25}%`);
    svg.append(line);
  };

  for (let i = 0; i < SIZE; i++) {
    addLine(i, 0, i, 4);
    addLine(0, i, 4, i);
  }

  [
    [0, 0, 4, 4],
    [0, 4, 4, 0],
    [0, 2, 2, 0],
    [0, 2, 2, 4],
    [2, 0, 4, 2],
    [2, 4, 4, 2]
  ].forEach(line => addLine(...line));

  board.append(svg);

  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      const index = game.index(row, col);
      const point = document.createElement("button");
      point.type = "button";
      point.className = "point";
      point.style.left = `${col * 25}%`;
      point.style.top = `${row * 25}%`;
      point.dataset.index = index;
      point.setAttribute("role", "gridcell");
      point.addEventListener("click", onPointClick);
      board.append(point);
    }
  }
}

function legalMovesForSelected() {
  if (game.selected === null) return [];

  // Se já está a meio de uma captura múltipla, só pode continuar a capturar
  if (game.chainVisited.size > 0) {
    return game.destinations(game.selected, true);
  }

  // No início do turno, pode fazer qualquer movimento ou captura (sujeito a sopro)
  return game.destinations(game.selected, false);
}

function render() {
  const turnText = game.finished
    ? "Partida terminada"
    : game.turn === HUMAN
    ? "A sua vez"
    : "Computador joga";

  byId("turn-card").innerHTML = `
    <span class="turn-dot ${game.turn}"></span>
    <span>${turnText}</span>
  `;

  const legal = new Map(legalMovesForSelected().map(move => [move.to, move]));

  document.querySelectorAll(".point").forEach(point => {
    const index = Number(point.dataset.index);
    const piece = game.board[index];

    point.classList.toggle("selected", index === game.selected);
    point.classList.toggle("legal", legal.has(index));
    point.classList.toggle("blowable", game.blowable.has(index));
    point.disabled =
      game.finished || computerThinking || game.turn === COMPUTER;
    point.replaceChildren();

    if (piece) {
      const stone = document.createElement("span");
      stone.className = `piece ${piece}-piece`;
      stone.setAttribute("aria-hidden", "true");
      point.append(stone);

      const pieceLabel = piece === WHITE ? "peça clara" : "peça escura";
      const row = Math.floor(index / SIZE) + 1;
      const col = (index % SIZE) + 1;
      point.setAttribute("aria-label", `${pieceLabel}, posição ${row}, ${col}`);
    } else {
      const row = Math.floor(index / SIZE) + 1;
      const col = (index % SIZE) + 1;
      point.setAttribute("aria-label", `posição ${row}, ${col}`);
    }
  });
}

function finish(result, winner = null) {
  clearChainTimer();
  game.finished = true;
  game.blowable.clear();
  computerThinking = false;

  const record = {
    result,
    winner: winner ? playerName(winner) : "—",
    date: new Date().toLocaleDateString("pt-PT")
  };

  const scores = JSON.parse(localStorage.getItem("alquerque-scores") || "[]");
  scores.unshift(record);
  localStorage.setItem("alquerque-scores", JSON.stringify(scores.slice(0, 12)));

  const endMsg = winner
    ? `${winner === HUMAN ? "Venceu" : "O computador venceu"}!`
    : "Empate acordado.";

  setMessage(endMsg, "success");
  render();
}

function computerMove() {
  // Se o jogador humano cometeu infração, o computador sopra 1 peça antes de jogar
  if (game.blowable.size > 0) {
    const toBlow = Array.from(game.blowable)[0];
    game.board[toBlow] = null;
    game.blowable.clear();
  }

  const difficulty = byId("difficulty").value;
  let newBlowable = [];
  let customMsg = null;

  if (difficulty === "easy") {
    // No modo fácil, o computador escolhe qualquer jogada aleatória e pode cometer infrações de sopro!
    const allPossible = game.allMoves(COMPUTER);
    if (!allPossible.length) {
      finish("sem movimentos", HUMAN);
      return;
    }

    const initialCaptures = game.allCaptures(COMPUTER);
    const initialCapturers = new Set(initialCaptures.map(m => m.from));

    const step = allPossible[Math.floor(Math.random() * allPossible.length)];
    game.apply(step);

    if (step.capture === null) {
      // Fez movimento simples; verifica se havia captura
      if (initialCapturers.size > 0) {
        newBlowable = Array.from(initialCapturers).map(pos =>
          pos === step.from ? step.to : pos
        );
        customMsg = `o jogador ${playerName(COMPUTER)} não comeu uma peça, o jogador ${playerName(HUMAN)} pode soprar a peça`;
      }
    } else {
      // Fez uma captura; no modo fácil tem 50% de chance de parar a captura múltipla a meio
      game.chainVisited.add(step.from);
      game.chainVisited.add(step.to);
      let currentPos = step.to;
      let more = game.destinations(currentPos, true);

      while (more.length > 0) {
        if (Math.random() < 0.5) {
          newBlowable = [currentPos];
          customMsg = `o jogador ${playerName(COMPUTER)} não concluiu uma captura multipla, o jogador ${playerName(HUMAN)} pode soprar a peça`;
          break;
        }
        const nextStep = more[Math.floor(Math.random() * more.length)];
        nextStep.from = currentPos;
        game.apply(nextStep);
        game.chainVisited.add(nextStep.to);
        currentPos = nextStep.to;
        more = game.destinations(currentPos, true);
      }
    }

    computerThinking = false;
    changeTurn(newBlowable, customMsg);
    return;
  }

  // Nos modos médio e difícil, o computador joga de forma ótima
  const moves = turnMoves(game.board, COMPUTER);
  if (!moves.length) {
    finish("sem movimentos", HUMAN);
    return;
  }

  const depth = difficulty === "hard" ? 5 : 3;
  const chosen = minimax(game.board.slice(), COMPUTER, depth).move;

  chosen.steps.forEach(step => game.apply(step));
  computerThinking = false;
  changeTurn();
}

function changeTurn(newBlowable = [], customMessage = null) {
  clearChainTimer();
  game.selected = null;
  game.chainVisited.clear();
  game.blowable = new Set(newBlowable);
  game.turn = opponent(game.turn);

  const moves = game.allMoves(game.turn);
  if (!moves.length && game.blowable.size === 0) {
    finish("sem movimentos", opponent(game.turn));
    return;
  }

  if (game.turn === COMPUTER) {
    computerThinking = true;
    setMessage(customMessage || "O computador está a pensar…", customMessage ? "warning" : "info");
    render();
    window.setTimeout(computerMove, customMessage ? 1800 : 400);
    return;
  }

  if (customMessage) {
    setMessage(customMessage, "warning");
  } else {
    setMessage("A sua vez. Selecione uma peça.", "info");
  }
  render();
}

function onPointClick(event) {
  const index = Number(event.currentTarget.dataset.index);
  if (game.finished || computerThinking || game.turn !== HUMAN) return;

  // 1. Verifica se o jogador clicou numa peça adversária destacada a vermelho para a soprar
  if (game.blowable.has(index) && game.chainVisited.size === 0) {
    game.board[index] = null;
    // Mesmo que várias peças pudessem ser sopradas, apenas 1 é retirada
    game.blowable.clear();

    // Verifica se o adversário ficou sem peças ou sem movimentos após o sopro
    if (!game.board.includes(COMPUTER)) {
      finish("captura total", HUMAN);
      return;
    }

    setMessage("Peça soprada! Continue o seu turno selecionando uma peça.", "success");
    render();
    return;
  }

  // 2. Execução de um movimento ou captura para a peça selecionada
  if (game.selected !== null) {
    const move = legalMovesForSelected().find(item => item.to === index);

    if (move) {
      clearChainTimer();
      move.from = game.selected;

      // Verifica quais peças podiam capturar ANTES de aplicar o movimento
      const initialCaptures = game.allCaptures(HUMAN);
      const initialCapturers = new Set(initialCaptures.map(m => m.from));

      // Ao iniciar a sua jogada, perde o direito de soprar peças do turno anterior
      game.blowable.clear();
      game.apply(move);

      if (move.capture !== null) {
        game.chainVisited.add(move.from);
        game.chainVisited.add(move.to);
        game.selected = move.to;

        const more = game.destinations(game.selected, true);
        if (more.length) {
          setMessage(
            "Captura feita! Tem 3 segundos para continuar a captura múltipla.",
            "warning"
          );
          render();
          startChainTimer();
          return;
        }

        setMessage("Sequência de capturas concluída.", "success");
        changeTurn();
        return;
      } else {
        // Fez um movimento simples: verifica se ignorou alguma captura disponível
        let offenders = [];
        let msg = null;

        if (initialCapturers.size > 0) {
          offenders = Array.from(initialCapturers).map(pos =>
            pos === move.from ? move.to : pos
          );
          msg = `o jogador ${playerName(HUMAN)} não comeu uma peça, o jogador ${playerName(COMPUTER)} pode soprar a peça`;
        }

        changeTurn(offenders, msg);
        return;
      }
    }
  }

  // 3. Durante os 3 segundos de captura múltipla, impede a troca de peça
  if (game.chainVisited.size > 0) {
    setMessage(
      "Tem 3 segundos para continuar a sequência com a mesma peça!",
      "warning"
    );
    return;
  }

  // 4. Seleção normal de peça
  if (game.board[index] !== HUMAN) {
    setMessage("Selecione uma peça clara (ou clique numa peça com círculo vermelho para soprar).", "warning");
    return;
  }

  game.selected = index;
  const options = legalMovesForSelected();

  if (options.length) {
    setMessage("Escolha um ponto destacado.", "info");
  } else {
    setMessage("Esta peça não tem movimentos possíveis.", "warning");
  }

  render();
}

function openDialog(id) {
  byId(id).showModal();
}

function renderScores() {
  const scores = JSON.parse(localStorage.getItem("alquerque-scores") || "[]");
  const body = byId("scores-body");
  body.replaceChildren();

  if (!scores.length) {
    const row = body.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 3;
    cell.textContent = "Ainda não há partidas terminadas.";
    return;
  }

  scores.forEach(score => {
    const row = body.insertRow();
    [score.result, score.winner, score.date].forEach(value => {
      row.insertCell().textContent = value;
    });
  });
}

// Eventos da Interface
byId("settings-form").addEventListener("submit", event => {
  event.preventDefault();
  clearChainTimer();
  computerThinking = false;

  const firstInput = document.querySelector(
    'input[name="first-player"]:checked'
  );
  const first = firstInput ? firstInput.value : HUMAN;

  game.start(first);
  createBoard();

  if (first === COMPUTER) {
    computerThinking = true;
    setMessage("O computador está a pensar…");
    render();
    window.setTimeout(computerMove, 250);
  } else {
    setMessage("A sua vez. Selecione uma peça.");
    render();
  }
});

byId("rules-button").addEventListener("click", () =>
  openDialog("rules-dialog")
);

byId("draw-button").addEventListener("click", () => {
  if (!game.finished) openDialog("draw-dialog");
});

byId("accept-draw").addEventListener("click", () => {
  byId("draw-dialog").close();
  finish("empate");
});

byId("resign-button").addEventListener("click", () => {
  if (!game.finished && window.confirm("Desiste da partida?")) {
    finish("desistência", COMPUTER);
  }
});

byId("scores-button").addEventListener("click", () => {
  renderScores();
  openDialog("scores-dialog");
});

byId("login-button").addEventListener("click", () =>
  setMessage(
    "A autenticação estará disponível numa próxima entrega.",
    "info"
  )
);

document.querySelectorAll("[data-close]").forEach(button =>
  button.addEventListener("click", () => byId(button.dataset.close).close())
);

// Inicialização
createBoard();
render();
