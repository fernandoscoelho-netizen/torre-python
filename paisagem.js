// Paisagem à volta do aeroporto no mapa 3D: terreno com campos, pinhais e povoações, colinas a
// nascente, praia e mar a poente, estradas com trânsito, sinalização de pista (ICAO, Anexo 14) e
// ajudas à navegação. Interpretação livre da envolvente real; x cresce para nascente e z para sul.
import * as THREE from 'three';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js?v=188';
import { ruidoValor } from './realismo.js?v=realismo-1';

const TAU = Math.PI * 2, LADO = 7200, FORA = 44000;
export const RECINTO = { x0: -860, x1: 1100, z0: -2180, z1: 2180 };
const ruido = ruidoValor(73);
const fbm = (x, y, n = 4) => { let f = 0, a = 0.5, e = 1; for (let i = 0; i < n; i++) { f += a * ruido(x * e + 90, y * e + 90); a *= 0.5; e *= 2.03; } return f / (1 - 0.5 ** n); };
const grau = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const misturar = (a, b, k) => a + (b - a) * k;
const costa = z => -3650 + 210 * Math.sin(z / 1900 + 0.6) + 60 * Math.sin(z / 430) + (z > 4200 ? (z - 4200) * 0.16 : 0);
const dentro = (x, z, m = 0) => x > RECINTO.x0 - m && x < RECINTO.x1 + m && z > RECINTO.z0 - m && z < RECINTO.z1 + m;
const mata = (x, z) => fbm(x / 620 + 7, z / 620 + 3);
const povoado = (x, z) => fbm(x / 900 + 31, z / 900 + 17, 3);

let s = 90210; const acaso = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

// ---------------------------------------------------------------------------
// Grão visto de perto: multiplica a cor por um ruído em metros do mundo, a duas escalas, para nem o
// asfalto nem a relva se repetirem em mosaico.
let grao = null;
export function comGrao(material, { perto = 5, longe = 61, forca = 0.5 } = {}) {
    if (!grao) {
        const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
            let f = 0, a = 0.5; for (const e of [8, 16, 32, 64, 128]) { const x = i / n * e, y = j / n * e, xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, h = (p, q) => { const k = Math.sin((p % e) * 127.1 + (q % e) * 311.7 + e) * 43758.5453; return k - Math.floor(k); }; f += a * ((h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v); a *= 0.62; }
            im.data.set([0, 1, 2].map(() => Math.max(0, Math.min(255, (f / 1.19 - 0.5) * 420 + 128))).concat(255), (j * n + i) * 4);
        }
        g.putImageData(im, 0, 0); grao = new THREE.CanvasTexture(c); grao.wrapS = grao.wrapT = THREE.RepeatWrapping; grao.anisotropy = 8;
    }
    material.onBeforeCompile = sh => {
        sh.uniforms.grao = { value: grao };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMundo;').replace('#include <project_vertex>', '#include <project_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMundo;\nuniform sampler2D grao;').replace('#include <map_fragment>', `#include <map_fragment>
            { float g1 = texture2D(grao, vMundo.xz / ${perto.toFixed(2)}).r, g2 = texture2D(grao, vMundo.zx / ${longe.toFixed(2)} + 0.37).r;
              diffuseColor.rgb *= 1.0 + ${forca.toFixed(3)} * ((g1 - 0.5) * 0.8 + (g2 - 0.5) * 0.7); }`);
    };
    material.customProgramCacheKey = () => ['grao', perto, longe, forca].join();
    return material;
}

// Cor do chão em cada ponto: relva cortada dentro do recinto; fora, campos, pinhal e povoações.
const hex = c => { const k = parseInt(c.slice(1), 16); return [k >> 16, (k >> 8) & 255, k & 255]; };
const CAMPOS = ['#7f8d52', '#8f9a5c', '#a39c66', '#6f8348', '#9a8f63', '#788b4e', '#867a55', '#94a263'].map(hex), PINHAL = hex('#3f5638'), RELVA = hex('#748250'), ALDEIA = hex('#8f8e74'), AREIA = hex('#d9caa2'), MONTE = hex('#5f7350');
function corChao(x, z, saida) {
    const c = costa(z), areia = x - c;
    let r, g, b;
    if (dentro(x, z)) {
        const f = fbm(x / 170, z / 170), risca = (Math.floor(x / 14) & 1) ? 0.965 : 1.03, k = (0.84 + f * 0.32) * (Math.abs(x) < 170 ? risca : 1); [r, g, b] = RELVA.map(q => q * k);
    } else {
        // parcelas: grelha rodada com linhas deslocadas, cada célula com a sua cultura
        const w = x * 0.94 + z * 0.34 + 190 * fbm(x / 420, z / 420, 2), v = z * 0.94 - x * 0.34 + 170 * fbm(x / 380 + 9, z / 380, 2), li = Math.floor(v / 118), dx = ruido(li * 1.7 + 0.5, 3.5) * 190, co = Math.floor((w + dx) / 172);
        const p = CAMPOS[Math.floor(ruido(co * 3.1 + 0.5, li * 2.3 + 0.5) * 1.6 * CAMPOS.length) % CAMPOS.length], bu = (w + dx) / 172 - co, bv = v / 118 - li, sebe = Math.min(bu * 172, (1 - bu) * 172, bv * 118, (1 - bv) * 118);
        const k = (0.9 + fbm(x / 60, z / 60, 2) * 0.2) * (sebe < 4 ? 0.82 : 1) * (((v / 7) & 1) ? 0.98 : 1.01); [r, g, b] = p.map(q => q * k);
        const pov = grau(0.52, 0.6, povoado(x, z)), pin = grau(0.56, 0.6, mata(x, z)) * (1 - pov * 0.8);
        for (const [alvo, q] of [[ALDEIA, pov * 0.55], [PINHAL, pin], [MONTE, grau(5000, 11000, Math.hypot(x, z)) * 0.7]]) { r = misturar(r, alvo[0], q); g = misturar(g, alvo[1], q); b = misturar(b, alvo[2], q); }
        const a = 1 - grau(70, 130, areia + 40 * fbm(x / 90, z / 90, 2)); r = misturar(r, AREIA[0], a); g = misturar(g, AREIA[1], a); b = misturar(b, AREIA[2], a);
        const m = 1 - grau(0, 26, areia); r *= 1 - 0.28 * m; g *= 1 - 0.26 * m; b *= 1 - 0.2 * m;
    }
    saida[0] = r; saida[1] = g; saida[2] = b;
}
function pintarChao(lado, n, faixas) {
    const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n), o = [0, 0, 0];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { corChao(((i + 0.5) / n - 0.5) * lado, ((j + 0.5) / n - 0.5) * lado, o); const k = (j * n + i) * 4; im.data[k] = o[0]; im.data[k + 1] = o[1]; im.data[k + 2] = o[2]; im.data[k + 3] = 255; }
    g.putImageData(im, 0, 0);
    // bermas gastas e terra batida junto ao asfalto
    g.setTransform(n / lado, 0, 0, n / lado, n / 2, n / 2); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [pontos, largura, cor] of faixas) { g.strokeStyle = cor; g.lineWidth = largura; g.beginPath(); pontos.forEach(([x, z], i) => i ? g.lineTo(x, z) : g.moveTo(x, z)); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const pecaCor = (g, cor) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal'].includes(k)) n.deleteAttribute(k); const c = new THREE.Color(cor), a = new Float32Array(n.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i); n.setAttribute('color', new THREE.BufferAttribute(a, 3)); return n; };
const cx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const rodas = (r, e, l, zs) => zs.flatMap(z => [-1, 1].map(k => pecaCor(new THREE.CylinderGeometry(r, r, 0.24, 12).rotateZ(Math.PI / 2).translate(k * e, r, z), '#1c1d1f')));
// Automóvel: a carroçaria é branca para receber a cor de cada instância.
export function geometriaCarro() {
    const f = new THREE.Shape(); [[-2.1, 0.32], [2.05, 0.32], [2.12, 0.62], [1.95, 0.84], [1.05, 0.95], [0.45, 1.42], [-1.05, 1.46], [-1.85, 0.98], [-2.12, 0.9]].forEach(([a, b], i) => i ? f.lineTo(a, b) : f.moveTo(a, b));
    const corpo = new THREE.ExtrudeGeometry(f, { depth: 1.7, bevelEnabled: false }).translate(0, 0, -0.85).rotateY(Math.PI / 2);
    const v = new THREE.Shape(); [[0.88, 0.97], [0.38, 1.35], [-1.0, 1.38], [-1.62, 0.99]].forEach(([a, b], i) => i ? v.lineTo(a, b) : v.moveTo(a, b));
    const vidro = new THREE.ExtrudeGeometry(v, { depth: 1.73, bevelEnabled: false }).translate(0, 0, -0.865).rotateY(Math.PI / 2);
    const pb = new THREE.BoxGeometry(1.45, 0.05, 0.72).rotateX(-0.66 + Math.PI).translate(0, 1.2, -0.76), ot = new THREE.BoxGeometry(1.45, 0.05, 0.8).rotateX(0.54).translate(0, 1.23, 1.45);
    return mergeGeometries([pecaCor(corpo, '#ffffff'), pecaCor(vidro, '#20282e'), pecaCor(pb, '#20282e'), pecaCor(ot, '#20282e'), pecaCor(cx(1.4, 0.12, 0.06, 0, 0.72, -2.1), '#dfe3e0'), pecaCor(cx(1.4, 0.12, 0.06, 0, 0.78, 2.1), '#7a1f1a'), ...rodas(0.32, 0.78, 0, [-1.3, 1.3])]);
}
// Veículos de placa: carrinha de apoio, autocarro de passageiros e trator com reboques de bagagem.
function veiculos() {
    return {
        carrinha: mergeGeometries([pecaCor(cx(2, 1.75, 3.6, 0, 1.35, 0.9), '#f1f1ec'), pecaCor(cx(2, 1, 1.6, 0, 0.95, -1.7), '#f1f1ec'), pecaCor(cx(1.9, 0.72, 0.9, 0, 1.75, -1.25), '#222b31'), pecaCor(cx(2.03, 0.22, 5.2, 0, 1.0, 0.1), '#e2a21d'), pecaCor(cx(0.9, 0.16, 0.2, 0, 2.32, -0.4), '#ff9a1e'), ...rodas(0.38, 0.92, 0, [-1.6, 1.8])]),
        autocarro: mergeGeometries([pecaCor(cx(3, 2.5, 13, 0, 1.65, 0), '#eceeea'), pecaCor(cx(3.04, 1.05, 12.2, 0, 2.0, 0), '#26323a'), pecaCor(cx(3.05, 0.3, 13.02, 0, 0.85, 0), '#2f7c8c'), pecaCor(cx(2.2, 0.35, 5, 0, 3.05, 1), '#d6d9d5'), ...rodas(0.5, 1.42, 0, [-4.2, 4.2])]),
        comboio: mergeGeometries([pecaCor(cx(1.5, 0.8, 2.9, 0, 0.75, -5.4), '#e8b91c'), pecaCor(cx(1.4, 0.1, 1.3, 0, 1.95, -5.1), '#e8b91c'), pecaCor(cx(0.08, 0.85, 1.2, -0.65, 1.5, -5.1), '#2a2f33'), pecaCor(cx(0.08, 0.85, 1.2, 0.65, 1.5, -5.1), '#2a2f33'), ...[-1.6, 2, 5.6].flatMap((z, i) => [pecaCor(cx(1.6, 0.14, 3, 0, 0.62, z), '#7b848a'), pecaCor(cx(1.4, 0.75, 2.6, 0, 1.08, z), ['#37475c', '#6b3f37', '#4f5a4a'][i]), ...rodas(0.24, 0.72, 0, [z - 1, z + 1])]), ...rodas(0.36, 0.72, 0, [-6.4, -4.5])]),
        cisterna: mergeGeometries([pecaCor(new THREE.CylinderGeometry(1.25, 1.25, 8, 18).rotateX(Math.PI / 2).translate(0, 2.1, 1), '#e9ebe7'), pecaCor(cx(2.4, 0.4, 11, 0, 0.8, 0), '#33383c'), pecaCor(cx(2.4, 2, 2, 0, 1.7, -4.6), '#b23a2e'), pecaCor(cx(2.42, 0.75, 1.2, 0, 2.15, -5.02), '#222b31'), ...rodas(0.5, 1.15, 0, [-4.4, 1.8, 3.2])]),
    };
}
function instancias(scene, geo, mat, lista, { sombra = true, recebe = true, nome = '' } = {}) {      // lista: [x, y, z, ry, sx, sy, sz, cor]
    const m = new THREE.InstancedMesh(geo, mat, lista.length), o = new THREE.Object3D(), cor = new THREE.Color();
    lista.forEach(([x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, c], i) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (c) m.setColorAt(i, cor.set(c)); });
    m.castShadow = sombra; m.receiveShadow = recebe; m.name = nome; m.computeBoundingSphere(); scene.add(m); return m;
}
function emBlocos(scene, geo, mat, lista, op, celula = 1500) {                                  // por quadrícula, para não desenhar o que está fora do ecrã
    const b = new Map(); for (const i of lista) { const k = Math.floor(i[0] / celula) + ',' + Math.floor(i[2] / celula); if (!b.has(k)) b.set(k, []); b.get(k).push(i); }
    return [...b.values()].map(l => instancias(scene, geo, mat, l, op));
}
function fachada(w, h, colunas, pisos, desenhar) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    const sujo = g.createLinearGradient(0, 0, 0, h); sujo.addColorStop(0, 'rgba(90,85,75,.12)'); sujo.addColorStop(0.2, 'rgba(90,85,75,0)'); sujo.addColorStop(0.85, 'rgba(90,85,75,.04)'); sujo.addColorStop(1, 'rgba(80,75,66,.3)'); g.fillStyle = sujo; g.fillRect(0, 0, w, h);
    for (let p = 0; p < pisos; p++) for (let q = 0; q < colunas; q++) desenhar(g, q * w / colunas, p * h / pisos, w / colunas, h / pisos, p, q);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// Copas irregulares, mais escuras por baixo, com normais arredondadas para a luz não mostrar as facetas.
function geometriasArvore() {
    const copa = (camadas, sem) => { let q = sem; const h = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 4294967296; }; const l = camadas.map(([r, x, y, z, e]) => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, m = new Map(); for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(); if (!m.has(k)) m.set(k, 0.78 + h() * 0.4); const d = m.get(k) * r; p.setXYZ(i, p.getX(i) * d + x, p.getY(i) * d * e + y, p.getZ(i) * d + z); } g.computeVertexNormals(); return g; });
        const g = mergeGeometries(l.map(a => { a.deleteAttribute('uv'); return a; })), p = g.attributes.position, nn = g.attributes.normal, c = new Float32Array(p.count * 3); g.computeBoundingBox(); const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y; const cc = new THREE.Vector3(0, (y0 + y1) / 2, 0), v = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(cc).normalize().multiplyScalar(0.75); v.x += nn.getX(i) * 0.25; v.y += nn.getY(i) * 0.25; v.z += nn.getZ(i) * 0.25; v.normalize(); nn.setXYZ(i, v.x, v.y, v.z); const k = 0.5 + 0.55 * (p.getY(i) - y0) / (y1 - y0); c.set([k, k, k], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
    const tronco = (h, r) => pecaCor(new THREE.CylinderGeometry(r * 0.7, r, h, 5, 1, true).translate(0, h / 2, 0), '#6b5a48');
    const folhosa = mergeGeometries([copa([[0.42, 0, 0.62, 0, 0.85]], 5), tronco(0.36, 0.04)]), pinheiro = mergeGeometries([copa([[0.3, 0, 0.8, 0, 0.62]], 9), tronco(0.72, 0.028)]);
    return { folhosa, pinheiro };
}

export function criarPaisagem({ scene, path, line, ground, asfalto, estrada, caminhos }) {
    const ruas = [];                                                                              // [ [x,z], [x,z], largura ]
    const rua = (a, b, l) => ruas.push([a, b, l]);
    for (const x of [-1150, 1240]) {
        rua([x, -5200], [x, 5200], 14);
        for (let z = -3800; z < 4400; z += 900) { const f = x < 0 ? [-2900, -1150] : [1240, 3400]; rua([f[0], z], [f[1], z], 9); }
    }
    rua([970, 1900], [1240, 1960], 16); rua([-2900, -4300], [-2900, 4600], 9);
    for (let x = -3300; x < 3500; x += 128) for (let z = -3700; z < 3700; z += 300) if (!dentro(x, z, 330) && x > costa(z) + 330 && povoado(x, z) > 0.555 && acaso() < 0.8) { const c = 170 + acaso() * 130; rua([x, z - c / 2], [x + (acaso() - 0.5) * 50, z + c / 2], 6.5); }

    // --- Terreno ---------------------------------------------------------------------------------------
    const bermas = [...caminhos.map(([p, l]) => [p, l + 9, 'rgba(120,118,88,.55)']), ...ruas.map(([a, b, l]) => [[a, b], l + 7, 'rgba(132,126,100,.6)']), [[[RECINTO.x0 + 25, RECINTO.z0 + 25], [RECINTO.x1 - 25, RECINTO.z0 + 25], [RECINTO.x1 - 25, RECINTO.z1 - 25], [RECINTO.x0 + 25, RECINTO.z1 - 25], [RECINTO.x0 + 25, RECINTO.z0 + 25]], 6, 'rgba(150,140,112,.9)']];
    const perto = new THREE.Mesh(new THREE.PlaneGeometry(LADO, LADO).rotateX(-Math.PI / 2), comGrao(new THREE.MeshStandardMaterial({ map: pintarChao(LADO, 2048, bermas), roughness: 1 }), { perto: 7, longe: 83, forca: 0.42 }));
    perto.position.y = -0.08; perto.receiveShadow = true; perto.name = 'Terreno';
    const gl = new THREE.PlaneGeometry(FORA, FORA, 176, 176).rotateX(-Math.PI / 2), pp = gl.attributes.position;
    for (let i = 0; i < pp.count; i++) {                                                         // colinas suaves a nascente e a norte; plano junto ao mar
        const x = pp.getX(i), z = pp.getZ(i), d = Math.hypot(x, z), k = grau(4800, 13000, d) * grau(-3200, 3500, x - costa(z) - 3650);
        pp.setY(i, x < costa(z) - 120 ? -14 : k * (40 + 420 * Math.max(0, fbm(x / 5200, z / 5200, 5) - 0.32)));
    }
    gl.computeVertexNormals();
    const longe = new THREE.Mesh(gl, new THREE.MeshStandardMaterial({ map: pintarChao(FORA, 1024, []), roughness: 1 })); longe.position.y = -1.6; longe.name = 'Terreno distante';
    // O recinto fica coberto pelo terreno próximo; a praia desce para o mar.
    const vs = [], is = []; for (let j = 0; j <= 220; j++) { const z = -FORA / 2 + j * FORA / 220; vs.push(costa(z), 0, z, -FORA / 2, 0, z); if (j < 220) { const k = j * 2; is.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3)); gm.setAttribute('uv', new THREE.Float32BufferAttribute(vs.filter((_, i) => i % 3 !== 1).map(v => v / 780), 2)); gm.setIndex(is); gm.computeVertexNormals(); if (gm.attributes.normal.getY(0) < 0) { gm.index.array.reverse(); gm.computeVertexNormals(); }
    const n = 256, cn = document.createElement('canvas'); cn.width = cn.height = n; const gn = cn.getContext('2d'), im = gn.createImageData(n, n), alt = (i, j) => { let f = 0; for (const [a, b, m] of [[3, 1, 1], [2, 3, 0.8], [7, 2, 0.5], [5, 9, 0.35], [13, 6, 0.25], [11, 17, 0.18], [23, 9, 0.12]]) f += m * Math.sin(TAU * (a * i + b * j) / n + a * b); return f; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const e = 2.4, dx = (alt(i + 1, j) - alt(i - 1, j)) * e, dy = (alt(i, j + 1) - alt(i, j - 1)) * e, l = Math.hypot(dx, dy, 1); im.data.set([128 - dx / l * 127, 128 - dy / l * 127, 128 + 127 / l, 255], (j * n + i) * 4); }
    gn.putImageData(im, 0, 0); const ondas = new THREE.CanvasTexture(cn); ondas.wrapS = ondas.wrapT = THREE.RepeatWrapping; ondas.anisotropy = 8;
    const mar = new THREE.Mesh(gm, new THREE.MeshStandardMaterial({ color: '#2c5f74', roughness: 0.42, metalness: 0.05, normalMap: ondas, normalScale: new THREE.Vector2(0.28, 0.28), envMapIntensity: 1.2 })); mar.position.y = 0.25; mar.name = 'Oceano Atlântico';
    // Rebentação: duas faixas de espuma ao longo da praia
    const espC = document.createElement('canvas'); espC.width = 1024; espC.height = 64; const ge = espC.getContext('2d'); for (let i = 0; i < 1024; i++) for (let j = 0; j < 64; j++) { const f = fbm(i / 26, j / 9, 3), a = Math.max(0, f - 0.42 - Math.abs(j - 32) / 90) * 3.4; if (a > 0.02) { ge.fillStyle = `rgba(255,255,255,${Math.min(0.95, a).toFixed(2)})`; ge.fillRect(i, j, 1, 1); } }
    const espT = new THREE.CanvasTexture(espC); espT.wrapS = THREE.RepeatWrapping; espT.colorSpace = THREE.SRGBColorSpace;
    const espuma = []; for (const [d, l] of [[-6, 26], [-62, 34], [-118, 28]]) { const v = [], u = [], k = []; for (let j = 0; j <= 240; j++) { const z = -9000 + j * 75, x = costa(z) + d + 9 * Math.sin(j * 0.7 + d); v.push(x - l / 2, 0, z, x + l / 2, 0, z); u.push(j / 3.2, 0, j / 3.2, 1); if (j < 240) { const q = j * 2; k.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(k); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: espT, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.position.y = 1.1; m.userData.d = d; espuma.push(m); scene.add(m); }
    for (const m of [perto, longe, mar, ...espuma]) m.raycast = () => {};
    scene.add(perto, longe, mar);

    // --- Estradas --------------------------------------------------------------------------------------
    const branco = new THREE.MeshStandardMaterial({ color: '#d8d6c8', roughness: 0.9 });
    for (const [a, b, l] of ruas) { path([a, b], l, estrada, 0.02); if (l >= 9) { const c = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / c, dz = (b[1] - a[1]) / c; for (let d = 6; d < c - 6; d += l > 10 ? 14 : 22) line([[a[0] + dx * d, a[1] + dz * d], [a[0] + dx * (d + 5), a[1] + dz * (d + 5)]], branco, 0.28, 0.11); } }

    // --- Casas, prédios e naves ------------------------------------------------------------------------
    const ocupado = new Map(), ch = (x, z) => Math.floor(x / 22) + ',' + Math.floor(z / 22);
    const livre = (x, z, r) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [a, b, q] of ocupado.get(ch(x + i * 22, z + j * 22)) ?? []) if (Math.hypot(a - x, b - z) < q + r) return false; return true; };
    const ocupar = (x, z, r) => { const k = ch(x, z); if (!ocupado.has(k)) ocupado.set(k, []); ocupado.get(k).push([x, z, r]); };
    const naRua = (x, z, m) => ruas.some(([a, b, l]) => { const ax = b[0] - a[0], az = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ax + (z - a[1]) * az) / (ax * ax + az * az))); return Math.hypot(x - a[0] - ax * t, z - a[1] - az * t) < l / 2 + m; });
    const casas = [], telhados = [], predios = [], naves = [], PAREDES = ['#f3efe4', '#f6f4ee', '#efe3c8', '#f1ead9', '#e9d9bd', '#e6e2d8', '#ecd9c6', '#f7f6f2'], TELHAS = ['#a8583c', '#9c5038', '#b56547', '#8f4a36', '#a45f45'];
    const um = l => l[Math.floor(acaso() * l.length)];
    for (const [a, b, l] of ruas) {
        const c = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / c, dz = (b[1] - a[1]) / c;
        for (let d = 10; d < c - 8; d += 15 + acaso() * 9) for (const k of [-1, 1]) {
            const r = l / 2 + 8.5 + acaso() * 4, x = a[0] + dx * d - dz * r * k, z = a[1] + dz * d + dx * r * k, pv = povoado(x, z);
            if (dentro(x, z, 22) || x < costa(z) + 210 || Math.abs(x) > 3500 || Math.abs(z) > 3560 || acaso() > (pv > 0.545 ? 0.9 : pv > 0.48 ? 0.28 : 0.05) || !livre(x, z, 9) || naRua(x, z, 5.5)) continue;
            const ry = Math.atan2(dx, dz) + (k > 0 ? 0 : Math.PI) + Math.PI / 2;
            if (pv > 0.62 && acaso() < 0.34 && livre(x, z, 15)) { predios.push([x, 0, z, ry, 24 + acaso() * 8, 12 + Math.floor(acaso() * 3) * 3.2, 13, um(PAREDES)]); ocupar(x, z, 15); continue; }
            const w = 9 + acaso() * 5, f = 8 + acaso() * 3, h = acaso() < 0.6 ? 6.2 : 3.4; casas.push([x, 0, z, ry, w, h, f, um(PAREDES)]); telhados.push([x, h, z, ry, w + 0.9, 1.7 + acaso() * 0.8, f + 0.9, um(TELHAS)]); ocupar(x, z, 8.5);
        }
    }
    for (const [x0, z0] of [[1450, -640], [1480, 420], [-1420, 1000], [1500, 2050], [-1450, -650]]) for (let i = 0; i < 6; i++) { const x = x0 + (i % 2) * 105 * Math.sign(x0), z = z0 + (i >> 1) * 74; if (!livre(x, z, 30) || naRua(x, z, 30)) continue; naves.push([x, 0, z, 0, 72 + acaso() * 14, 9 + acaso() * 4, 46, um(['#dfe2e0', '#c9d2d6', '#e6e1d4', '#b9c4c9'])]); for (let q = -40; q <= 40; q += 20) for (let w = -24; w <= 24; w += 16) ocupar(x + q, z + w, 13); }
    const janela = (g, x, y, w, h, p, q) => { const jw = w * 0.34, jh = h * 0.42, jx = x + (w - jw) / 2, jy = y + h * 0.26; g.fillStyle = '#cfcabd'; g.fillRect(jx - 3, jy - 3, jw + 6, jh + 7); g.fillStyle = (p + q) % 3 ? '#39444b' : '#b9b8ac'; g.fillRect(jx, jy, jw, jh); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(jx, jy, jw / 2, jh * 0.5); };
    const porta = (g, x, y, w, h, p, q) => { if (p === 1 && q === 1) { g.fillStyle = '#6a4c38'; g.fillRect(x + w * 0.32, y + h * 0.26, w * 0.36, h * 0.74); } else janela(g, x, y, w, h, p, q); };
    const varanda = (g, x, y, w, h, p, q) => { janela(g, x, y, w, h, p, q); if (p < 4 && q % 2) { g.fillStyle = '#a9adab'; g.fillRect(x + w * 0.12, y + h * 0.66, w * 0.76, h * 0.2); } };
    const caixa = () => { const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), u = g.attributes.uv; for (let i = 8; i < 16; i++) u.setXY(i, 0.001, 0.999); return g; };   // topo sem janelas
    const gp = new THREE.BufferGeometry(); { const h = 0.5, P = [[-h, 0, h], [h, 0, h], [h, 1, 0], [-h, 1, 0], [h, 0, -h], [-h, 0, -h]], f = []; for (const [a, b, c] of [[0, 1, 2], [0, 2, 3], [4, 5, 3], [4, 3, 2], [1, 4, 2], [5, 0, 3]]) f.push(...P[a], ...P[b], ...P[c]); gp.setAttribute('position', new THREE.Float32BufferAttribute(f, 3)); gp.computeVertexNormals(); }
    emBlocos(scene, caixa(), new THREE.MeshStandardMaterial({ map: fachada(256, 160, 4, 2, porta), roughness: 0.92 }), casas, { nome: 'Casas' }); emBlocos(scene, gp, new THREE.MeshStandardMaterial({ roughness: 0.95 }), telhados, { nome: 'Telhados' });
    if (predios.length) emBlocos(scene, caixa(), new THREE.MeshStandardMaterial({ map: fachada(512, 256, 8, 5, varanda), roughness: 0.88 }), predios, { nome: 'Prédios' });
    if (naves.length) { const chapa = fachada(256, 64, 32, 1, (g, x, y, w, h) => { g.fillStyle = 'rgba(60,70,76,.16)'; g.fillRect(x, y, w * 0.35, h); }); instancias(scene, caixa(), new THREE.MeshStandardMaterial({ map: chapa, roughness: 0.6, metalness: 0.25 }), naves, { nome: 'Naves' }); }

    // --- Árvores: copas irregulares, escuras por baixo; pinhal e folhosas ---------------------------------
    const { folhosa, pinheiro } = geometriasArvore();
    const arvs = [], pins = [], VERDES = ['#5f7a45', '#6b8449', '#56703f', '#738a52', '#4f6a3e'], VPIN = ['#4a633c', '#425a38', '#547046'];
    for (let i = 0; i < 26000 && arvs.length + pins.length < 3600; i++) {
        const x = (acaso() - 0.5) * 6800, z = (acaso() - 0.5) * 6900; if (dentro(x, z, 28) || x < costa(z) + 260) continue;
        const m = mata(x, z), p = povoado(x, z), k = m > 0.575 ? 0.95 : p > 0.52 ? 0.16 : 0.05; if (acaso() > k || !livre(x, z, 3) || naRua(x, z, 4)) continue;
        const h = 8 + acaso() * 8, e = h * (0.85 + acaso() * 0.4); if (m > 0.575 && acaso() < 0.72) pins.push([x, 0, z, acaso() * TAU, e, h * 1.25, e, um(VPIN)]); else arvs.push([x, 0, z, acaso() * TAU, e, h, e, um(VERDES)]);
    }
    for (let z = 960; z < 1390; z += 21) for (const x of [828, 1046]) arvs.push([x, 0, z, z, 7, 7.5, 7, um(VERDES)]);          // parque de estacionamento
    for (let z = 900; z < 1380; z += 24) arvs.push([727, 0.2, z, z, 5, 5.5, 5, um(VERDES)]);                                        // faixa ajardinada do terminal
    const mf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    const arvoredo = [...emBlocos(scene, folhosa, mf, arvs, { nome: 'Folhosas', recebe: false }), ...emBlocos(scene, pinheiro, mf, pins, { nome: 'Pinheiros', recebe: false })];

    // --- Automóveis: parque cheio e trânsito nas duas estradas -------------------------------------------
    const carro = geometriaCarro(), mc = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.4 }), CORES = ['#f1f2f0', '#d6d9da', '#8d9499', '#2c3136', '#6e7479', '#a33227', '#2d4a6d', '#e8e6de', '#4a5a50'];
    const parados = []; for (let z = 976.5; z < 1372; z += 28) for (let c = 0; c < 10; c++) for (const f of [0]) if (acaso() < 0.78) parados.push([863 + c * 16 + f, 0.12, z, acaso() < 0.5 ? 0 : Math.PI, 1, 1, 1, um(CORES)], [869 + c * 16 + f, 0.12, z + (acaso() - 0.5) * 0.5, Math.PI, 1, 1, 1, um(CORES)]);
    instancias(scene, carro, mc, parados, { nome: 'Automóveis estacionados' });
    const transito = []; for (const x of [-1150, 1240]) for (const k of [-1, 1]) for (let i = 0; i < 17; i++) transito.push({ x: x - k * 3.4, z0: -4000 + (i + acaso() * 0.7) * 470, k, v: 17 + acaso() * 6, cor: um(CORES) });
    const mt = instancias(scene, carro, mc, transito.map(t => [t.x, 0.1, t.z0, 0, 1, 1, 1, t.cor]), { nome: 'Trânsito', sombra: false }); mt.frustumCulled = false;
    const apoio = veiculos(), mv = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 });

    // --- Animação leve: trânsito e rebentação --------------------------------------------------------------
    const o = new THREE.Object3D();
    return {
        apoio, materialVeiculo: mv, instancias: (g, m, l, op) => instancias(scene, g, m, l, op),
        sombraArvores(sim) { for (const m of arvoredo) m.castShadow = sim; },                      // na vista geral a sombra de uma árvore não chega a um píxel
        atualizar(t) {
            transito.forEach((c, i) => { const z = ((c.z0 + 4000 + c.k * c.v * t) % 8000 + 8000) % 8000 - 4000; o.position.set(c.x, 0.1, z); o.rotation.y = c.k > 0 ? Math.PI : 0; o.updateMatrix(); mt.setMatrixAt(i, o.matrix); }); mt.instanceMatrix.needsUpdate = true;
            ondas.offset.set(t * 0.004, t * 0.0065);
            for (const m of espuma) { const f = (t * 0.045 + m.userData.d * 0.007) % 1, u = f < 0 ? f + 1 : f; m.position.x = -26 + 34 * u; m.material.opacity = Math.sin(Math.PI * u) ** 0.7; }
        },
    };
}

// ---------------------------------------------------------------------------
// Pista 17/35: marcas ICAO para 45 m de largura, borracha na zona de toque, PAPI, luzes de aproximação,
// localizador do ILS e mangas de vento.
export function criarPista({ scene, ground, textPlane, box, branco, aco }) {
    const laranja = new THREE.MeshStandardMaterial({ color: '#d8642b', roughness: 0.7 }), Y = 0.21;
    const marca = (w, d, x, z) => { const m = ground(w, d, x, z, branco, Y); m.scale.y = 0.4; m.castShadow = false; return m; };
    for (let z = -1290; z <= 1450; z += 50) marca(0.9, 30, 0, z);
    for (const x of [-22, 22]) marca(0.9, 3440, x, 0);
    const luzes = { branca: [], verde: [], vermelha: [], ambar: [] };
    for (const [k, limiar, numero] of [[-1, -1440, '17'], [1, 1590, '35']]) {                    // k: lado de fora da pista
        const d = m => limiar - k * m;                                                             // distância para dentro da pista
        marca(43, 1.8, 0, d(0)); for (let i = 0; i < 6; i++) for (const e of [-1, 1]) marca(1.8, 30, e * (2.7 + i * 3.6), d(21));
        textPlane(numero, 30, 22, 0, d(56), k === -1 ? Math.PI : 0);
        for (const e of [-1, 1]) { marca(8, 50, e * 13, d(425)); for (const [m, q] of [[150, 3], [300, 3], [600, 2], [750, 1], [900, 1]]) for (let i = 0; i < q; i++) marca(2, 22.5, e * (10 + i * 3.6), d(m)); }
        const fim = k * 1740;                                                                       // setas até ao limiar deslocado
        for (let z = fim - k * 20; k * z > k * limiar + 24; z -= k * 48) { marca(0.9, 30, 0, z); for (const e of [-1, 1]) { const s = marca(0.9, 9, e * 2.6, z - k * 13); s.rotation.y = e * k * 0.62; } }
        // PAPI à esquerda de quem aterra (duas brancas, duas vermelhas: na ladeira de 3°)
        const lado = k === -1 ? 1 : -1; for (let i = 0; i < 4; i++) { const x = lado * (37 + i * 9); box(1.6, 0.7, 1.2, x, 0.55, d(390), laranja); luzes[i < 2 ? 'vermelha' : 'branca'].push([x, 0.75, d(390) + k * 0.8]); }
        for (let i = -12; i <= 12; i++) { luzes.verde.push([i * 1.8, 0.35, limiar + k * 2]); luzes.vermelha.push([i * 1.8, 0.35, fim + k * 2]); }
        for (let m = 60; m <= 720; m += 60) { const z = fim + k * m, larg = m === 300 ? 15 : 2; for (let x = -larg; x <= larg; x += 1.5) luzes.ambar.push([x, 1.5, z]); box(larg * 2 + 1, 0.12, 0.12, 0, 1.35, z, aco); for (const x of [-larg, larg]) box(0.1, 1.3, 0.1, x, 0.65, z, aco); }
        const zl = fim + k * 330; for (let i = -9; i <= 9; i++) box(0.25, 3.2, 1.6, i * 2.1, 2.4, zl, laranja); box(40, 0.2, 0.2, 0, 0.9, zl, aco);           // localizador
        const xs = -lado * 75, zs = d(330); box(0.18, 7, 0.18, xs, 3.5, zs, branco);                                                   // manga de vento
        const mg = new THREE.Group(); mg.position.set(xs, 6.7, zs); mg.rotation.y = 0.85; scene.add(mg); for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.62 - i * 0.075, 0.7 - i * 0.075, 0.85, 14, 1, true), new THREE.MeshStandardMaterial({ color: i % 2 ? '#f3f1ea' : '#e2571f', side: THREE.DoubleSide, roughness: 0.9 })); c.rotation.x = Math.PI / 2; c.position.set(0, -i * 0.09, 0.6 + i * 0.85); c.rotation.x += 0.09; mg.add(c); }
    }
    // Borracha dos pneus: traços sobrepostos, mais densos entre 250 e 600 m depois do limiar
    const c = document.createElement('canvas'); c.width = 256; c.height = 1024; const g = c.getContext('2d');
    for (let i = 0; i < 620; i++) { const lado = acaso() < 0.5 ? -1 : 1, x = 128 + lado * (28 + (acaso() + acaso() - 1) * 34), y = 512 + (acaso() + acaso() + acaso() - 1.5) * 560, h = 60 + acaso() * 190; g.fillStyle = `rgba(16,16,17,${0.03 + acaso() * 0.07})`; g.fillRect(x, y, 2 + acaso() * 3, h); }
    const tb = new THREE.CanvasTexture(c); tb.colorSpace = THREE.SRGBColorSpace; tb.anisotropy = 8;
    for (const [z, op] of [[-1010, 1], [1160, 0.75]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(36, 900).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tb, transparent: true, opacity: op, depthWrite: false })); m.position.set(0, 0.27, z); m.raycast = () => {}; scene.add(m); }
    return luzes;
}

// ---------------------------------------------------------------------------
// O que se vê para lá do terminal nas cenas da placa e do embarque: parque de estacionamento, alameda,
// arvoredo e a linha azulada das colinas. y é a cota do chão dentro do grupo.
export function criarHorizonte(grupo, y = 0) {
    const plano = (w, d, cor, x, z, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), comGrao(new THREE.MeshStandardMaterial({ color: cor, roughness: 0.97 }), { perto: 5, longe: 67, forca: 0.35 })); m.position.set(x, y + h, z); m.receiveShadow = true; m.raycast = () => {}; grupo.add(m); };
    plano(520, 16, '#5a5c5d', 0, -34, -0.03); plano(330, 62, '#53565a', 0, -84, -0.03); plano(900, 11, '#5a5c5d', 0, -142, -0.03);
    const { folhosa, pinheiro } = geometriasArvore(), mf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), a = [], p = [], carros = [], VERDES = ['#5f7a45', '#6b8449', '#56703f', '#738a52'], um = l => l[Math.floor(acaso() * l.length)];
    const tracos = []; for (const z of [-62, -80, -98]) for (let x = -158; x < 160; x += 2.6) { tracos.push([x - 1.3, y, z, 0]); if (acaso() < 0.72) carros.push([x, y, z + (acaso() - 0.5) * 0.4, acaso() < 0.5 ? 0 : Math.PI, 1, 1, 1, um(['#f1f2f0', '#d6d9da', '#8d9499', '#2c3136', '#6e7479', '#a33227', '#2d4a6d'])]); }
    for (let x = -250; x <= 250; x += 13) a.push([x, y, -46, x, 6.5, 7.5, 6.5, um(VERDES)]);
    for (let i = 0; i < 620; i++) { const x = (acaso() - 0.5) * 1700, norte = acaso() < 0.55, z = norte ? -165 - acaso() * 420 : 420 + acaso() * 500; if (fbm(x / 130, z / 130, 2) < 0.47) continue; const h = 9 + acaso() * 8; (acaso() < 0.45 ? p : a).push([x, y, z, acaso() * TAU, h, h * 1.15, h, um(VERDES)]); }
    instancias(grupo, folhosa, mf, a, { recebe: false, nome: 'Árvores' }); instancias(grupo, pinheiro, mf, p, { recebe: false, sombra: false, nome: 'Pinhal' });
    instancias(grupo, geometriaCarro(), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.4 }), carros, { nome: 'Automóveis' });
    instancias(grupo, new THREE.BoxGeometry(0.1, 0.01, 4.8), new THREE.MeshStandardMaterial({ color: '#d8d6c8', roughness: 0.9 }), tracos, { sombra: false });
    for (const [r, h, cor, f] of [[1050, 52, '#8fa59a', 7], [900, 26, '#7c9678', 13]]) { const v = [], k = []; for (let i = 0; i <= 180; i++) { const g = i / 180 * TAU, alto = h * (0.25 + Math.max(0, fbm(5 + f * Math.cos(g), 5 + f * Math.sin(g), 4) - 0.28) * 1.9); v.push(Math.cos(g) * r, y - 6, Math.sin(g) * r, Math.cos(g) * r, y + alto, Math.sin(g) * r); if (i < 180) { const q = i * 2; k.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(k); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: cor, side: THREE.DoubleSide, fog: false })); m.raycast = () => {}; m.name = 'Colinas'; grupo.add(m); }
}
