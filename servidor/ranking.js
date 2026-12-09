"use strict";

const {lerDados, gravarDados} = require("./escrita");
const FICHEIRO_RANKING = "ranking.json";

function check(dados) {
    if (!dados || dados.group === undefined){
        return false;
    }

    if (!Number.isInteger(dados.group) || dados.group < 0) {
        return false;
    }

    return true;
}


function consultar(dados) {

    if (!check(dados)) {
        return {
            status: 400,
            body: {error: "Invalid arguments"}
        };
    }

    const grupo = dados.group;
    const ranking = lerDados(FICHEIRO_RANKING);

    if (Object.hasOwn(ranking, grupo)) {
        //grupo ja existe
        const jogadores = ranking[grupo];

        const lista = Object.entries(jogadores)
                    .map(([nick, dadosJogador]) => ({
                        nick: nick,
                        victories: dadosJogador.victories,
                        games: dadosJogador.games
                    }))
                    .sort((a, b) => b.victories - a.victories)
                    .slice(0, 10);
        
        return {
            status: 200,
            body: {ranking: lista}
        };
    }

    return {
        status: 200,
        body: {ranking: []}
    };
}

function atualizar(grupo, jogador1, jogador2, vencedor) {
    const ranking = lerDados(FICHEIRO_RANKING);

    if(!Object.hasOwn(ranking, grupo)) {
        ranking[grupo] = {};
    }

    for (const nick of [jogador1,jogador2]) {

        if (!Object.hasOwn(ranking[grupo], nick)){
            ranking[grupo][nick] = {victories:0, games:0};
        }

        ranking[grupo][nick].games++;

        if(nick === vencedor){
            ranking[grupo][nick].victories++;
        }
    }
    
    gravarDados(FICHEIRO_RANKING, ranking);
}

module.exports = {
    consultar,
    atualizar
};