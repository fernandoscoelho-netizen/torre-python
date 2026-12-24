// Peças comuns às cenas 3D: céu com nuvens, ambiente refletido, junção de malhas paradas e gestão
// automática do desempenho (os PCs da escola nem sempre têm placa gráfica dedicada).
import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Ruído de valor periódico em x, para o céu não ter costura.
function criarRuido(semente) {
    const n = 256, tab = new Float32Array(n * n); let s = semente >>> 0;
    for (let i = 0; i < tab.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; tab[i] = s / 4294967296; }
    const suave = t => t * t * (3 - 2 * t);
    return (x, y, periodo = 256) => {
        const xi = Math.floor(x), yi = Math.floor(y), fx = suave(x - xi), fy = suave(y - yi);
        const a = ((xi % periodo) + periodo) % periodo, b = (a + 1) % periodo, c = ((yi % n) + n) % n, d = (c + 1) % n;
        return (tab[c * n + a] * (1 - fx) + tab[c * n + b] * fx) * (1 - fy) + (tab[d * n + a] * (1 - fx) + tab[d * n + b] * fx) * fy;
    };
}
export const ruidoValor = criarRuido;
const misturar = (a, b, k) => a + (b - a) * k;
const grau = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Céu em projeção equirretangular: azul a clarear para o horizonte, cúmulos com base cinzenta e
// brilho em volta do sol. `sol` é a direção da luz da cena, para as sombras baterem certo.
export function texturaCeu({ sol = [-0.5, 0.75, 0.4], horizonte = '#cfdde4', zenite = '#3f7fc0', chao = '#8f9486', nuvens = 0.5, semente = 11, largura = 1024 } = {}) {
    const W = largura, H = W / 2, tela = document.createElement('canvas'); tela.width = W; tela.height = H;
    const g = tela.getContext('2d'), img = g.createImageData(W, H), px = img.data, ruido = criarRuido(semente);
    const rgb = c => { const k = parseInt(c.slice(1), 16); return [k >> 16, (k >> 8) & 255, k & 255]; };
    const ho = rgb(horizonte), ze = rgb(zenite), ch = rgb(chao), L = new THREE.Vector3(...sol).normalize();
    for (let j = 0; j < H; j++) {
        const lat = (0.5 - (j + 0.5) / H) * Math.PI, sy = Math.sin(lat), cy = Math.cos(lat);
        for (let i = 0; i < W; i++) {
            const o = (j * W + i) * 4;
            if (sy < 0) { const k = grau(0, -0.12, sy); for (let c = 0; c < 3; c++) px[o + c] = misturar(ho[c], ch[c], k); px[o + 3] = 255; continue; }
            const lon = ((i + 0.5) / W - 0.5) * 2 * Math.PI, dx = Math.cos(lon) * cy, dz = Math.sin(lon) * cy;
            const k = Math.pow(sy, 0.55), mu = Math.max(0, dx * L.x + sy * L.y + dz * L.z);
            const halo = Math.pow(mu, 900) * 1.4 + Math.pow(mu, 60) * 0.28 + Math.pow(mu, 8) * 0.1;
            // nuvens numa camada plana: a perspetiva achata-as e junta-as perto do horizonte
            const p = 1 / (sy + 0.16), nx = dx * p * 2.3 + 60, nz = dz * p * 2.3 + 60;
            let f = 0, a = 0.5, e = 1; for (let q = 0; q < 5; q++) { f += a * ruido(nx * e, nz * e); a *= 0.5; e *= 2.07; }
            const den = grau(0.62 - nuvens * 0.24, 0.8 - nuvens * 0.12, f) * grau(0.015, 0.13, sy);
            const base = 1 - 0.3 * grau(0.55, 0.85, f);
            for (let c = 0; c < 3; c++) {
                const ceu = misturar(ho[c], ze[c], k), nuvem = Math.min(255, 255 * base * [0.985, 0.99, 1][c]);
                px[o + c] = Math.min(255, misturar(ceu, nuvem, den * 0.92) + halo * 255 * [1, 0.95, 0.82][c]);
            }
            px[o + 3] = 255;
        }
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(tela); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; t.wrapS = THREE.RepeatWrapping; return t;
}

// Cúpula que acompanha a câmara: passa pelo mesmo mapeamento de tons que o nevoeiro, por isso o
// horizonte do terreno funde-se com o céu sem linha de corte.
export function criarCeu(scene, renderer, opcoes = {}, { raio = 1000, ambiente = 0.6 } = {}) {
    const textura = texturaCeu(opcoes);
    if (ambiente > 0) { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(textura).texture; scene.environmentIntensity = ambiente; pm.dispose(); }
    const mapa = textura.clone(); mapa.mapping = THREE.UVMapping; mapa.needsUpdate = true;
    // SphereGeometry: u = 0 em -x e cresce para +z quando vista de fora; espelha-se para coincidir com o equirretangular
    const geo = new THREE.SphereGeometry(raio, 48, 24), uv = geo.attributes.uv, pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) { const col = i % 49; uv.setX(i, col / 48); const a = (col / 48 - 0.5) * 2 * Math.PI, r = Math.hypot(pos.getX(i), pos.getZ(i)); pos.setX(i, Math.cos(a) * r); pos.setZ(i, Math.sin(a) * r); }
    const material = new THREE.MeshBasicMaterial({ map: mapa, side: THREE.DoubleSide, fog: false, depthWrite: false });
    const cupula = new THREE.Mesh(geo, material); cupula.name = 'Céu'; cupula.renderOrder = -10; cupula.frustumCulled = false; cupula.raycast = () => {};
    cupula.onBeforeRender = (r, s, camera) => { cupula.position.setFromMatrixPosition(camera.matrixWorld); cupula.updateMatrixWorld(); cupula.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, cupula.matrixWorld); };
    scene.add(cupula);
    return { cupula, material };
}

// ---------------------------------------------------------------------------
// Junta as malhas que nunca se mexem numa só por material: o mapa passa de milhares de chamadas de
// desenho para algumas dezenas. Materiais com userData.metros recebem coordenadas de textura em metros.
export function fundirEstaticos(raiz, manter = new Set()) {
    raiz.updateMatrixWorld(true);
    const lotes = new Map();
    const visitar = o => {
        if (manter.has(o) || !o.visible) return;
        const simples = o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && !o.material.transparent && !o.children.length && !o.geometry.userData.papel && o.geometry.attributes.normal;
        if (simples) {
            const chave = [o.material.uuid, o.castShadow, o.receiveShadow].join();
            if (!lotes.has(chave)) lotes.set(chave, []); lotes.get(chave).push(o);
        }
        for (const f of o.children) visitar(f);
    };
    visitar(raiz);
    const v = new THREE.Vector3(), nm = new THREE.Matrix3(); let antes = 0, depois = 0;
    for (const lista of lotes.values()) {
        const mat = lista[0].material, metros = mat.userData.metros;
        if (lista.length < 2 && !metros) continue;
        let nv = 0, ni = 0; for (const m of lista) { nv += m.geometry.attributes.position.count; ni += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count; }
        const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = mat.vertexColors ? new Float32Array(nv * 3).fill(1) : null, I = new Uint32Array(ni); let a = 0, b = 0;
        for (const m of lista) {
            const g = m.geometry, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, cor = g.attributes.color, inverte = m.matrixWorld.determinant() < 0; nm.getNormalMatrix(m.matrixWorld);
            for (let i = 0; i < p.count; i++) {
                v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); P.set([v.x, v.y, v.z], (a + i) * 3);
                if (metros) U.set([v.x / metros, v.z / metros], (a + i) * 2); else if (u) U.set([u.getX(i), u.getY(i)], (a + i) * 2);
                v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], (a + i) * 3);
                if (C && cor) C.set([cor.getX(i), cor.getY(i), cor.getZ(i)], (a + i) * 3);
            }
            const c = g.index ? g.index.count : p.count;
            for (let i = 0; i < c; i += 3) for (let k = 0; k < 3; k++) { const q = i + (inverte ? 2 - k : k); I[b++] = a + (g.index ? g.index.getX(q) : q); }
            a += p.count; antes++; m.removeFromParent();
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); if (C) g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
        const m = new THREE.Mesh(g, mat); m.name = 'Estático'; m.castShadow = lista[0].castShadow; m.receiveShadow = lista[0].receiveShadow; m.matrixAutoUpdate = false; raiz.add(m); depois++;
    }
    return { antes, depois };
}

// ---------------------------------------------------------------------------
// Desempenho: mede o tempo entre imagens e, se o computador não acompanhar, baixa por esta ordem a
// resolução e a frequência e o detalhe das sombras. O nível vale para todas as cenas da sessão.
const NIVEIS = [{ pr: 1.7, cada: 1, mapa: 4096 }, { pr: 1.25, cada: 2, mapa: 2048 }, { pr: 1, cada: 3, mapa: 2048 }, { pr: 0.8, cada: 5, mapa: 1024 }];
let nivel = 0;
try { nivel = Math.max(0, Math.min(3, Number(sessionStorage.getItem('porto-python.qualidade')) || 0)); } catch { /* sem armazenamento */ }
export const qualidade = () => nivel;
export function gerirDesempenho(renderer, scene) {
    let anterior = 0, soma = 0, n = 0, pior = 0, arranque = 5, aplicado = -1, quadro = 0, mapas = null;
    renderer.shadowMap.autoUpdate = false;
    const aplicar = () => {
        const q = NIVEIS[nivel]; aplicado = nivel;
        renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr));
        mapas ??= (() => { const l = []; scene.traverse(o => { if (o.isLight && o.castShadow && o.shadow) l.push([o, o.shadow.mapSize.x]); }); return l; })();
        for (const [luz, max] of mapas) { const lado = Math.min(max, q.mapa); if (luz.shadow.mapSize.x !== lado) { luz.shadow.mapSize.set(lado, lado); luz.shadow.map?.dispose(); luz.shadow.map = null; } }
        quadro = 0;
    };
    // chamar uma vez por imagem, imediatamente antes de renderer.render
    return agora => {
        const dt = agora - anterior; anterior = agora;
        if (dt > 0 && dt < 3000 && !document.hidden) {
            if (arranque > 0) arranque--;                                          // as primeiras imagens incluem a compilação dos materiais
            else { soma += dt; n++; pior = Math.max(pior, dt); }
            if (n >= 50 || (n > 5 && soma > 5000)) {                                // média sem a pior imagem, para um soluço isolado não contar
                const media = (soma - pior) / (n - 1); soma = n = pior = 0;
                if (media > 36 && nivel < 3) { nivel++; try { sessionStorage.setItem('porto-python.qualidade', nivel); } catch { /* idem */ } }
            }
        } else { soma = n = pior = 0; arranque = 5; }
        if (aplicado !== nivel) aplicar();
        renderer.shadowMap.needsUpdate = quadro++ % NIVEIS[nivel].cada === 0;
    };
}
