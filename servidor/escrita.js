"use strict";

const fs = require("fs");
const path = require("path");

function caminhoFicheiro(nomeFicheiro) {
  return path.join(__dirname, nomeFicheiro);
}

function lerDados(nomeFicheiro) {
  const caminho = caminhoFicheiro(nomeFicheiro);

  if (!fs.existsSync(caminho)) {
    return {};
  }

  const conteudo = fs.readFileSync(caminho, "utf8");
  if (conteudo.trim() === "") {
    return {};
  }

  return JSON.parse(conteudo);
}

function gravarDados(nomeFicheiro, dados) {
  const caminho = caminhoFicheiro(nomeFicheiro);
  const conteudo = JSON.stringify(dados, null, 2);
  fs.writeFileSync(caminho, conteudo, "utf8");
}

module.exports = {
  lerDados,
  gravarDados
};