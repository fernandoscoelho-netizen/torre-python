// Volume ocupado pelos objetos de uma cena, para a câmara nunca entrar dentro deles nem os cortar.
//   · criarVolume: grelha 3D com a distância (em metros) à superfície mais próxima; negativa dentro dos objetos.
//     Os espaços fechados (o interior de uma caixa ou de uma mesa) contam como sólidos.
//   · criarAlturas: mapa de alturas, para a câmara do aeroporto passar sempre por cima dos edifícios.
// O cálculo é feito aos bocados (~10 ms de cada vez) para não prender a imagem.
import * as THREE from 'three';

const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _i = new THREE.Matrix4();
const respirar = () => new Promise(r => setTimeout(r, 0));

// Percorre pontos da superfície das malhas, afastados no máximo `passo` metros
async function percorrer(malhas, paraLocal, regiao, passo, marcar) {
    let marca = Date.now();
    const caixa = new THREE.Box3(), tri = new THREE.Box3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const malha of malhas) {
        const g = malha.geometry, pos = g.attributes.position, idx = g.index;
        if (!g.boundingBox) g.computeBoundingBox();
        for (let copia = 0; copia < (malha.isInstancedMesh ? malha.count : 1); copia++) {
            _m.multiplyMatrices(paraLocal, malha.matrixWorld);
            if (malha.isInstancedMesh) { malha.getMatrixAt(copia, _i); _m.multiply(_i); }
            if (!caixa.copy(g.boundingBox).applyMatrix4(_m).intersectsBox(regiao)) continue;
            const m = _m.clone(), n = idx ? idx.count : pos.count;
            for (let k = 0; k + 2 < n; k += 3) {
                const [i0, i1, i2] = idx ? [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)] : [k, k + 1, k + 2];
                a.fromBufferAttribute(pos, i0).applyMatrix4(m); b.fromBufferAttribute(pos, i1).applyMatrix4(m); c.fromBufferAttribute(pos, i2).applyMatrix4(m);
                if (!tri.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c).intersectsBox(regiao)) continue;
                const lados = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / passo));
                if (lados > 1500) continue;                                        // terreno sem fim: trata-se à parte, pela altura mínima
                for (let u = 0; u <= lados; u++) for (let v = 0; v <= lados - u; v++) {
                    const w = lados - u - v;
                    marcar((a.x * w + b.x * u + c.x * v) / lados, (a.y * w + b.y * u + c.y * v) / lados, (a.z * w + b.z * u + c.z * v) / lados);
                }
                if ((k & 1023) === 0 && Date.now() - marca > 10) { await respirar(); marca = Date.now(); }
            }
        }
        if (Date.now() - marca > 10) { await respirar(); marca = Date.now(); }
    }
}

// Distância aproximada (duas passagens) às células onde `origem` é verdadeiro
async function distancias(origem, nx, ny, nz, celula) {
    const d = new Float32Array(nx * ny * nz), viz = [];
    for (let i = 0; i < d.length; i++) d[i] = origem[i] ? 0 : 1e6;
    for (let z = -1; z <= 0; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (z < 0 || y < 0 || (y === 0 && x < 0)) viz.push([x, y, z, x + nx * (y + ny * z), Math.hypot(x, y, z) * celula]);
    for (const s of [1, -1]) {
        let marca = Date.now();
        for (let k = 0; k < nz; k++) {
            const z = s > 0 ? k : nz - 1 - k;
            for (let j = 0; j < ny; j++) {
                const y = s > 0 ? j : ny - 1 - j;
                for (let h = 0; h < nx; h++) {
                    const x = s > 0 ? h : nx - 1 - h, i = x + nx * (y + ny * z); let m = d[i]; if (m === 0) continue;
                    for (const [vx, vy, vz, di, custo] of viz) {
                        const X = x + s * vx, Y = y + s * vy, Z = z + s * vz;
                        if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
                        const e = d[i + s * di] + custo; if (e < m) m = e;
                    }
                    d[i] = m;
                }
            }
            if (Date.now() - marca > 10) { await respirar(); marca = Date.now(); }
        }
    }
    return d;
}

// malhas: lista de THREE.Mesh; regiao: Box3 em coordenadas de `referencia` (ou da cena); aceitar(x, y, z): pontos que contam
export async function criarVolume(malhas, regiao, { celula = 0.35, referencia = null, aceitar = null, fecho = 0.3 } = {}) {
    const o = regiao.min.clone().subScalar(celula * 2), t = regiao.max.clone().addScalar(celula * 2).sub(o);
    const nx = Math.ceil(t.x / celula), ny = Math.ceil(t.y / celula), nz = Math.ceil(t.z / celula), N = nx * ny * nz;
    const cheia = new Uint8Array(N), paraLocal = referencia ? referencia.matrixWorld.clone().invert() : new THREE.Matrix4();
    await percorrer(malhas, paraLocal, regiao, celula * 0.9, (x, y, z) => {
        if (aceitar && !aceitar(x, y, z)) return;
        const i = Math.floor((x - o.x) / celula), j = Math.floor((y - o.y) / celula), k = Math.floor((z - o.z) / celula);
        if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) cheia[i + nx * (j + ny * k)] = 1;
    });
    // Onde a câmara consegue chegar, vinda de fora ou de cima; o resto fica sólido
    const perto = await distancias(cheia, nx, ny, nz, celula), livre = new Uint8Array(N), fila = new Int32Array(N); let fim = 0;
    const semear = i => { if (!livre[i] && perto[i] > fecho) { livre[i] = 1; fila[fim++] = i; } };
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) semear(i + nx * (ny - 1 + ny * k));
    for (let q = 0; q < fim; q++) {
        const p = fila[q], x = p % nx, y = Math.floor(p / nx) % ny, z = Math.floor(p / (nx * ny));
        if (x > 0) semear(p - 1); if (x < nx - 1) semear(p + 1); if (y > 0) semear(p - nx); if (y < ny - 1) semear(p + nx); if (z > 0) semear(p - nx * ny); if (z < nz - 1) semear(p + nx * ny);
    }
    const ateLivre = await distancias(livre, nx, ny, nz, celula), solida = new Uint8Array(N), vazia = new Uint8Array(N);
    for (let i = 0; i < N; i++) { solida[i] = cheia[i] || ateLivre[i] > fecho + celula ? 1 : 0; vazia[i] = 1 - solida[i]; }
    const fora = await distancias(solida, nx, ny, nz, celula), dentro = await distancias(vazia, nx, ny, nz, celula), d = fora;
    for (let i = 0; i < N; i++) d[i] = Math.max(-20, Math.min(20, solida[i] ? celula / 2 - dentro[i] : fora[i] - celula / 2));

    const amostra = (x, y, z) => {
        const fx = (x - o.x) / celula - 0.5, fy = (y - o.y) / celula - 0.5, fz = (z - o.z) / celula - 0.5;
        if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) return 20;
        const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, v = fy - j, w = fz - k, p = i + nx * (j + ny * k), P = p + nx * ny;
        const l = (q, r) => (d[q] * (1 - u) + d[q + 1] * u) * (1 - r) + (d[q + nx] * (1 - u) + d[q + nx + 1] * u) * r;
        return l(p, v) * (1 - w) + l(P, v) * w;
    };
    // Distância no ponto p; em `normal` fica a direção de saída (nas coordenadas da cena)
    const inversa = new THREE.Matrix4();
    return {
        celula,
        medir(p, normal = null) {
            _v.copy(p); if (referencia) _v.applyMatrix4(inversa.copy(referencia.matrixWorld).invert());
            const { x, y, z } = _v, e = celula, s = amostra(x, y, z);
            if (normal && s < 20) {
                normal.set(amostra(x + e, y, z) - amostra(x - e, y, z), amostra(x, y + e, z) - amostra(x, y - e, z), amostra(x, y, z + e) - amostra(x, y, z - e));
                if (normal.lengthSq() < 1e-4 || !Number.isFinite(normal.x)) normal.set(0, 1, 0);
                normal.normalize(); if (referencia) normal.transformDirection(referencia.matrixWorld);
            }
            return s;
        },
    };
}

// Altura máxima dos objetos em cada quadrado do terreno, alisada para a câmara subir e descer sem saltos
export async function criarAlturas(malhas, regiao, { celula = 4, folga = 3 } = {}) {
    const nx = Math.ceil((regiao.max.x - regiao.min.x) / celula), nz = Math.ceil((regiao.max.z - regiao.min.z) / celula); let h = new Float32Array(nx * nz);
    await percorrer(malhas, new THREE.Matrix4(), regiao, celula * 0.9, (x, y, z) => {
        const i = Math.floor((x - regiao.min.x) / celula), k = Math.floor((z - regiao.min.z) / celula);
        if (i >= 0 && k >= 0 && i < nx && k < nz && y > h[i + nx * k]) h[i + nx * k] = y;
    });
    const filtrar = (r, f) => { const s = new Float32Array(nx * nz); for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { let a = 0, n = 0; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const X = i + x, Z = k + y; if (X >= 0 && Z >= 0 && X < nx && Z < nz) { a = f(a, h[X + nx * Z]); n++; } } s[i + nx * k] = f === Math.max ? a : a / n; } h = s; };
    filtrar(3, Math.max); await respirar(); filtrar(2, (a, b) => a + b);
    return (x, z) => {
        const fx = (x - regiao.min.x) / celula - 0.5, fz = (z - regiao.min.z) / celula - 0.5;
        if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) return 0;
        const i = Math.floor(fx), k = Math.floor(fz), u = fx - i, w = fz - k, p = i + nx * k, a = (h[p] * (1 - u) + h[p + 1] * u) * (1 - w) + (h[p + nx] * (1 - u) + h[p + nx + 1] * u) * w;
        return a > 0.5 ? a + folga : 0;
    };
}

// Malhas visíveis de uma raiz, sem pessoas, sem objetos soltos e sem os ramos indicados
export function malhasFixas(raiz, saltar = new Set()) {
    const lista = [];
    const ver = o => {
        if (!o.visible || saltar.has(o) || o.isSkinnedMesh || o.userData.vestida) return;
        if (o.isMesh && o.geometry.attributes.position && o.material.visible !== false) lista.push(o);
        for (const f of o.children) ver(f);
    };
    ver(raiz); return lista;
}
