"use strict";

const SIZE = 5;

function dentroDoTabuleiro(row, col) {
    return (
        Number.isInteger(row) &&
        Number.isInteger(col) &&
        row >= 0 &&
        row < SIZE &&
        col >= 0 &&
        col < SIZE
    );
}

function saoConectadas(r1, c1, r2, c2) {
    const dr = Math.abs(r2 - r1);
    const dc = Math.abs(c2 - c1);
    return dr + dc === 1 || (dr === 1 && dc === 1 && (r1 + c1) % 2 === 0);
}

function jaVisitado(visitados, row, col) {
    return visitados.some((p) => p.row === row && p.column === col);
}

function capturasDaPeca(pieces, row, col, visitados = []) {
    const cor = pieces[row][col];
    if (!cor) {
        return [];
    }

    const adversario = cor === "Blue" ? "Red" : "Blue";
    const capturas = [];

    for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) {
                continue;
            }

            const ar = row + dr;
            const ac = col + dc;
            const jr = row + 2 * dr;
            const jc = col + 2 * dc;

            if (!dentroDoTabuleiro(jr, jc)) {
                continue;
            }

            if (!saoConectadas(row, col, ar, ac) || !saoConectadas(ar, ac, jr, jc)) {
                continue;
            }

            if (
                pieces[ar][ac] === adversario &&
                pieces[jr][jc] === null &&
                !jaVisitado(visitados, jr, jc)
            ) {
                capturas.push({
                    to: { row: jr, column: jc },
                    capture: { row: ar, column: ac }
                });
            }
        }
    }

    return capturas;
}

function movimentosSimplesDaPeca(pieces, row, col) {
    const cor = pieces[row][col];
    if (!cor) {
        return [];
    }

    const movimentos = [];

    for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) {
                continue;
            }

            const ar = row + dr;
            const ac = col + dc;

            if (!dentroDoTabuleiro(ar, ac)) {
                continue;
            }

            if (!saoConectadas(row, col, ar, ac) || pieces[ar][ac] !== null) {
                continue;
            }

            // Blue avança para cima (dr <= 0); Red avança para baixo (dr >= 0)
            const permitido =
                cor === "Blue"
                    ? row === 0
                        ? dr === 0
                        : dr <= 0
                    : row === SIZE - 1
                    ? dr === 0
                    : dr >= 0;

            if (permitido) {
                movimentos.push({ to: { row: ar, column: ac } });
            }
        }
    }

    return movimentos;
}

function temAlgumaCaptura(pieces, cor) {
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            if (pieces[r][c] === cor && capturasDaPeca(pieces, r, c).length > 0) {
                return true;
            }
        }
    }
    return false;
}

function temAlgumMovimento(pieces, cor) {
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            if (pieces[r][c] === cor) {
                if (
                    capturasDaPeca(pieces, r, c).length > 0 ||
                    movimentosSimplesDaPeca(pieces, r, c).length > 0
                ) {
                    return true;
                }
            }
        }
    }
    return false;
}

module.exports = {
    dentroDoTabuleiro,
    capturasDaPeca,
    movimentosSimplesDaPeca,
    temAlgumaCaptura,
    temAlgumMovimento
};
