"use strict";

const http = require("http");
const { registrar } = require("./utilizadores");
const { consultar } = require("./ranking");
const { jogos, entrar, sair, empatar, notificar, estadoAtualJogo } = require("./jogos");

const PORTA = 8013;

const CABECALHOS_CORS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
};

function enviarResposta(res, status, body) {
    res.writeHead(status, CABECALHOS_CORS);
    res.end(JSON.stringify(body));
}

function lerCorpoPedido(req) {
    return new Promise((resolve, reject) => {
        let dados = "";

        req.on("data", (chunk) => {
            dados += chunk;
        });

        req.on("end", () => {
            if (dados.trim() === "") {
                resolve({});
                return;
            }

            try {
                resolve(JSON.parse(dados));
            } catch {
                reject(new Error("Invalid JSON"));
            }
        });

        req.on("error", (err) => {
            reject(err);
        });
    });
}

const servidor = http.createServer(async (req, res) => {
    if (req.method === "OPTIONS") {
        res.writeHead(200, CABECALHOS_CORS);
        res.end();
        return;
    }

    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    // Canal em tempo real (SSE)
    if (req.method === "GET" && pathname === "/update") {
        const nick = url.searchParams.get("nick");
        const game = url.searchParams.get("game");

        if (!nick || !game) {
            enviarResposta(res, 400, { error: "Invalid arguments" });
            return;
        }

        if (!Object.hasOwn(jogos, game)) {
            enviarResposta(res, 400, { error: "Invalid game" });
            return;
        }

        const jogo = jogos[game];

        if (jogo.jogador1 !== nick && jogo.jogador2 !== nick) {
            enviarResposta(res, 400, { error: "Player not in this game" });
            return;
        }

        res.writeHead(200, {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*"
        });

        // Guarda a ligação aberta deste jogador e envia o estado atual do jogo
        jogo.clientesSSE[nick] = res;
        res.write(`data: ${JSON.stringify(estadoAtualJogo(jogo))}\n\n`);

        req.on("close", () => {
            if (jogo.clientesSSE[nick] === res) {
                delete jogo.clientesSSE[nick];
            }
        });

        return;
    }

    // Pedidos POST
    if (req.method === "POST") {
        let dados;
        try {
            dados = await lerCorpoPedido(req);
        } catch {
            enviarResposta(res, 400, { error: "Invalid JSON" });
            return;
        }

        if (pathname === "/register") {
            const resposta = registrar(dados);
            enviarResposta(res, resposta.status, resposta.body);
            return;
        }

        if (pathname === "/ranking") {
            const resposta = consultar(dados);
            enviarResposta(res, resposta.status, resposta.body);
            return;
        }

        if (pathname === "/join") {
            const resposta = entrar(dados);
            enviarResposta(res, resposta.status, resposta.body);
            return;
        }

        if (pathname === "/leave") {
            const resposta = sair(dados);
            enviarResposta(res, resposta.status, resposta.body);
            return;
        }

        if (pathname === "/draw") {
            const resposta = empatar(dados);
            enviarResposta(res, resposta.status, resposta.body);
            return;
        }

        if (pathname === "/notify") {
            const resposta = notificar(dados);
            enviarResposta(res, resposta.status, resposta.body);
            return;
        }

    }

    enviarResposta(res, 404, { error: "Unknown endpoint" });
});

servidor.listen(PORTA, () => {
    console.log(`Servidor a correr na porta ${PORTA}`);
});
