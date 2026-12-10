"use strict";

const crypto = require("crypto");
const { autenticar } = require("./utilizadores");
const { atualizar } = require("./ranking");
const {
    dentroDoTabuleiro,
    capturasDaPeca,
    movimentosSimplesDaPeca,
    temAlgumaCaptura,
    temAlgumMovimento
} = require("./regras");

const SIZE = 5;

// jogos ativos ou em espera: {[gameId]: objetoJogo}
const jogos = {};

// salas esperando adversário: {[group]: gameId}
const filaEspera = {};

function criarTabuleiroInicial() {
    return [
        ["Red", "Red", "Red", "Red", "Red"],
        ["Red", "Red", "Red", "Red", "Red"],
        ["Red", "Red", null, "Blue", "Blue"],
        ["Blue", "Blue", "Blue", "Blue", "Blue"],
        ["Blue", "Blue", "Blue", "Blue", "Blue"]
    ];
}

function gerarIdJogo(grupo, nick) {
    const base = `${grupo}-${SIZE}-${nick}-${Date.now()}-${Math.random()}`;
    return crypto.createHash("md5").update(base).digest("hex");
}

function validarTexto(txt) {
    return typeof txt === "string" && txt.trim() !== "";
}

function validarJoin(dados) {
    if (!dados) {
        return false;
    }
    if (!Number.isInteger(dados.group) || dados.group < 0) {
        return false;
    }
    if (!validarTexto(dados.nick) || !validarTexto(dados.password)) {
        return false;
    }
    return true;
}

function validarLeave(dados) {
    if (!dados) {
        return false;
    }
    return (
        validarTexto(dados.nick) &&
        validarTexto(dados.password) &&
        validarTexto(dados.game)
    );
}

function estadoAtualJogo(jogo) {
    if (jogo.estado === "espera") {
        return {};
    }

    const payload = {
        players: {
            [jogo.jogador1]: "Blue",
            [jogo.jogador2]: "Red"
        },
        pieces: jogo.pieces,
        selected: jogo.selected,
        turn: jogo.turno
    };

    if (jogo.acceptedDraw.length > 0) {
        payload.acceptedDraw = jogo.acceptedDraw;
    }

    return payload;
}

function enviarEventoSSE(jogo, payload, encerrar = false) {
    const mensagem = `data: ${JSON.stringify(payload)}\n\n`;

    for (const nick of Object.keys(jogo.clientesSSE)) {
        const res = jogo.clientesSSE[nick];
        if (res && !res.writableEnded) {
            res.write(mensagem);
            if (encerrar) {
                res.end();
            }
        }
    }
}

function entrar(dados) {
    if (!validarJoin(dados)) {
        return {
            status: 400,
            body: { error: "Invalid arguments" }
        };
    }

    const { group, nick, password } = dados;

    if (!autenticar(nick, password)) {
        return {
            status: 401,
            body: { error: "User registered with a different password" }
        };
    }

    const idEmEspera = filaEspera[group];

    // 1. Já existe um jogador à espera neste grupo
    if (idEmEspera && Object.hasOwn(jogos, idEmEspera)) {
        const jogo = jogos[idEmEspera];

        // Evita auto-emparelhamento se o mesmo jogador clicar duas vezes
        if (jogo.jogador1 === nick) {
            return {
                status: 200,
                body: { game: idEmEspera }
            };
        }

        delete filaEspera[group];
        jogo.jogador2 = nick;
        jogo.estado = "em_curso";
        jogo.turno = jogo.jogador1;

        enviarEventoSSE(jogo, estadoAtualJogo(jogo));

        return {
            status: 200,
            body: { game: idEmEspera }
        };
    }

    // 2. Ninguém à espera: cria uma nova sala e aguarda adversário
    const gameId = gerarIdJogo(group, nick);

    jogos[gameId] = {
        id: gameId,
        group,
        size: SIZE,
        jogador1: nick,
        jogador2: null,
        estado: "espera",
        turno: nick,
        pieces: criarTabuleiroInicial(),
        selected: [],
        acceptedDraw: [],
        clientesSSE: {}
    };

    filaEspera[group] = gameId;

    return {
        status: 200,
        body: { game: gameId }
    };
}

function sair(dados) {
    if (!validarLeave(dados)) {
        return {
            status: 400,
            body: { error: "Invalid arguments" }
        };
    }

    const { nick, password, game } = dados;

    if (!autenticar(nick, password)) {
        return {
            status: 401,
            body: { error: "User registered with a different password" }
        };
    }

    if (!Object.hasOwn(jogos, game)) {
        return {
            status: 400,
            body: { error: "Invalid game" }
        };
    }

    const jogo = jogos[game];

    if (jogo.jogador1 !== nick && jogo.jogador2 !== nick) {
        return {
            status: 400,
            body: { error: "Player not in this game" }
        };
    }

    // Cenário A: desistiu enquanto estava à espera de adversário
    if (jogo.estado === "espera") {
        if (filaEspera[jogo.group] === game) {
            delete filaEspera[jogo.group];
        }

        enviarEventoSSE(jogo, { winner: null }, true);
        delete jogos[game];

        return {
            status: 200,
            body: {}
        };
    }

    // Cenário B: desistiu a meio de uma partida em curso (adversário ganha)
    const vencedor = jogo.jogador1 === nick ? jogo.jogador2 : jogo.jogador1;

    atualizar(jogo.group, jogo.jogador1, jogo.jogador2, vencedor);
    jogo.estado = "terminado";

    enviarEventoSSE(jogo, { winner: vencedor }, true);
    delete jogos[game];

    return {
        status: 200,
        body: {}
    };
}

function empatar(dados) {
    if (!validarLeave(dados)) {
        return {
            status: 400,
            body: { error: "Invalid arguments" }
        };
    }

    const { nick, password, game } = dados;

    if (!autenticar(nick, password)) {
        return {
            status: 401,
            body: { error: "User registered with a different password" }
        };
    }

    if (!Object.hasOwn(jogos, game)) {
        return {
            status: 400,
            body: { error: "Invalid game" }
        };
    }

    const jogo = jogos[game];

    if (jogo.jogador1 !== nick && jogo.jogador2 !== nick) {
        return {
            status: 400,
            body: { error: "Player not in this game" }
        };
    }

    if (jogo.estado !== "em_curso") {
        return {
            status: 400,
            body: { error: "Game not in progress" }
        };
    }

    if (!jogo.acceptedDraw.includes(nick)) {
        jogo.acceptedDraw.push(nick);
    }

    // 1. Ambos os jogadores aceitaram o empate
    if (jogo.acceptedDraw.length >= 2) {
        atualizar(jogo.group, jogo.jogador1, jogo.jogador2, null);
        jogo.estado = "terminado";

        enviarEventoSSE(
            jogo,
            {
                acceptedDraw: jogo.acceptedDraw,
                winner: null
            },
            true
        );

        delete jogos[game];

        return {
            status: 200,
            body: {}
        };
    }

    // 2. Apenas um jogador propôs empate: notifica ambos pelo SSE
    enviarEventoSSE(jogo, estadoAtualJogo(jogo));

    return {
        status: 200,
        body: {}
    };
}

function validarNotify(dados) {
    if (!validarLeave(dados)) {
        return false;
    }
    if (!dados.position || typeof dados.position !== "object") {
        return false;
    }
    return dentroDoTabuleiro(dados.position.row, dados.position.column);
}

function concluirJogadaOuVitoria(jogo, nickAtual) {
    const proximoJogador =
        jogo.jogador1 === nickAtual ? jogo.jogador2 : jogo.jogador1;
    const corProximo = proximoJogador === jogo.jogador1 ? "Blue" : "Red";

    jogo.selected = [];

    // Se o adversário ficou sem peças ou sem movimentos legais, o jogador atual vence
    if (!temAlgumMovimento(jogo.pieces, corProximo)) {
        atualizar(jogo.group, jogo.jogador1, jogo.jogador2, nickAtual);
        jogo.estado = "terminado";

        enviarEventoSSE(
            jogo,
            {
                pieces: jogo.pieces,
                selected: [],
                winner: nickAtual
            },
            true
        );

        delete jogos[jogo.id];
        return;
    }

    jogo.turno = proximoJogador;
    enviarEventoSSE(jogo, estadoAtualJogo(jogo));
}

function notificar(dados) {
    if (!validarNotify(dados)) {
        return {
            status: 400,
            body: { error: "Invalid arguments" }
        };
    }

    const { nick, password, game, position } = dados;

    if (!autenticar(nick, password)) {
        return {
            status: 401,
            body: { error: "User registered with a different password" }
        };
    }

    if (!Object.hasOwn(jogos, game)) {
        return {
            status: 400,
            body: { error: "Invalid game" }
        };
    }

    const jogo = jogos[game];

    if (jogo.jogador1 !== nick && jogo.jogador2 !== nick) {
        return {
            status: 400,
            body: { error: "Player not in this game" }
        };
    }

    if (jogo.estado !== "em_curso") {
        return {
            status: 400,
            body: { error: "Game not in progress" }
        };
    }

    if (jogo.turno !== nick) {
        return {
            status: 400,
            body: { error: "Not your turn" }
        };
    }

    const { row, column } = position;
    const minhaCor = jogo.jogador1 === nick ? "Blue" : "Red";
    const casaClicada = jogo.pieces[row][column];
    const emSequencia = jogo.selected.length >= 2;

    // 1. Seleção ou troca de peça própria (apenas antes de iniciar uma captura múltipla)
    if (!emSequencia && casaClicada === minhaCor) {
        // Clicar na mesma peça desseleciona
        if (
            jogo.selected.length === 1 &&
            jogo.selected[0].row === row &&
            jogo.selected[0].column === column
        ) {
            jogo.selected = [];
            enviarEventoSSE(jogo, estadoAtualJogo(jogo));
            return { status: 200, body: {} };
        }

        // Captura obrigatória: se existe captura no tabuleiro, tem de escolher uma peça que capture
        if (
            temAlgumaCaptura(jogo.pieces, minhaCor) &&
            capturasDaPeca(jogo.pieces, row, column).length === 0
        ) {
            return {
                status: 400,
                body: { error: "Must select a piece that can capture" }
            };
        }

        jogo.selected = [{ row, column }];
        enviarEventoSSE(jogo, estadoAtualJogo(jogo));
        return { status: 200, body: {} };
    }

    // 2. Tem de clicar numa casa vazia de destino e já ter uma peça selecionada
    if (casaClicada !== null || jogo.selected.length === 0) {
        return {
            status: 400,
            body: { error: "Invalid move" }
        };
    }

    const origem = jogo.selected[jogo.selected.length - 1];

    // 3. Verifica se o clique corresponde a uma captura válida
    const capturas = capturasDaPeca(
        jogo.pieces,
        origem.row,
        origem.column,
        jogo.selected
    );
    const capturaEscolhida = capturas.find(
        (c) => c.to.row === row && c.to.column === column
    );

    if (capturaEscolhida) {
        jogo.pieces[row][column] = minhaCor;
        jogo.pieces[origem.row][origem.column] = null;
        jogo.pieces[capturaEscolhida.capture.row][
            capturaEscolhida.capture.column
        ] = null;

        jogo.selected.push({ row, column });

        // Verifica se há mais capturas encadeadas com a mesma peça
        const proximasCapturas = capturasDaPeca(
            jogo.pieces,
            row,
            column,
            jogo.selected
        );

        if (proximasCapturas.length > 0) {
            enviarEventoSSE(jogo, estadoAtualJogo(jogo));
            return { status: 200, body: {} };
        }

        concluirJogadaOuVitoria(jogo, nick);
        return { status: 200, body: {} };
    }

    // 4. Se não houve captura, só pode fazer movimento simples se não estiver em sequência nem houver capturas obrigatórias
    if (emSequencia || temAlgumaCaptura(jogo.pieces, minhaCor)) {
        return {
            status: 400,
            body: { error: "Capture is mandatory" }
        };
    }

    const simples = movimentosSimplesDaPeca(
        jogo.pieces,
        origem.row,
        origem.column
    );
    const movimentoSimples = simples.find(
        (m) => m.to.row === row && m.to.column === column
    );

    if (!movimentoSimples) {
        return {
            status: 400,
            body: { error: "Invalid move" }
        };
    }

    jogo.pieces[row][column] = minhaCor;
    jogo.pieces[origem.row][origem.column] = null;

    concluirJogadaOuVitoria(jogo, nick);
    return { status: 200, body: {} };
}


module.exports = {
    SIZE,
    jogos,
    entrar,
    sair,
    empatar,
    notificar,
    estadoAtualJogo,
    enviarEventoSSE
};
