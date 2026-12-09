"use strict";

const crypto = require("crypto");
const {lerDados, gravarDados} = require("./escrita");

const FICHEIRO_USERS = "users.json";

function cifrar(senha) {
    const hash = crypto
                    .createHash('md5')
                    .update(senha)
                    .digest('hex');
    return hash;
}

function check(dados) {
    if (!dados) {
        return false;
    }
    if (typeof(dados.nick) !== "string" || typeof(dados.password) !== "string"){
        return false;
    }
    if (dados.nick.trim() === "" || dados.password.trim() === ""){
        return false;
    }
    return true;
}

function registrar(dados) {
    if (!check(dados)) {
        return {
            status: 400,
            body: {error: "Invalid arguments"}
        };
    }

    const utilizadores = lerDados(FICHEIRO_USERS);
    const senhaCifrada = cifrar(dados.password);

    if (Object.hasOwn(utilizadores, dados.nick)) {
        // jogador existe

        if (utilizadores[dados.nick] === senhaCifrada){
            // senhas batem
            return {
                status: 200,
                body: {}
            };
        }

        return {
            // senhas não batem
            status: 401,
            body: {error: "User registered with a different password"}
        };
    }

    utilizadores[dados.nick] = senhaCifrada;
    gravarDados(FICHEIRO_USERS, utilizadores);
    
    return {
        status: 200,
        body: {}
    };
}

function autenticar(nick, senha) {
    if (!check({nick, password:senha})){
        return false;
    }

    const utilizadores = lerDados(FICHEIRO_USERS);
    const senhaCifrada = cifrar(senha);

    if (Object.hasOwn(utilizadores, nick)) {
        // jogador esta registrado

        if (utilizadores[nick] === senhaCifrada) {
            // senhas batem;
            return true;
        }
    }
    // senhas não batem ou jogador não existe;
    return false;
}

module.exports = {
    registrar,
    autenticar
};