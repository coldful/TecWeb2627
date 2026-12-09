"use strict";

const crypto = require("crypto");
const { autenticar } = require("./utilizadores");
const { atualizar } = require("./ranking");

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

module.exports = {
    SIZE,
    jogos,
    entrar,
    sair,
    estadoAtualJogo,
    enviarEventoSSE
};
