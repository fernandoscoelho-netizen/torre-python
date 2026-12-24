// Avião genérico de corredor único (porte de um A320), da companhia fictícia Porto Express.
// 1 unidade = 1 metro; o nariz aponta para -z e o centro da fuselagem fica a 4 m do chão.
// Fuselagem: sólido de revolução com cauda elevada. Asas, estabilizadores e deriva: superfícies com
// perfil alar (NACA simétrico), enflechamento, afilamento, diedro e winglets. As partes paradas estão
// juntas por material; as que se mexem têm nome e são animadas por animarAviao(): trem (roda, recolhe),
// ventoinhas, flaps, spoilers e luzes. O nome sobrevive a clone(), por isso serve também para os voos do dia.
import * as THREE from 'three';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js?v=188';

const L = 38, R = 2, Y0 = 4;                                                      // comprimento, raio e altura do eixo
const S0 = -19, S1 = 19;
function raio(s) {                                                                // raio da fuselagem ao longo do comprimento
    if (s < -13) { const t = (s - S0) / 6; return R * Math.pow(Math.max(0, 1 - (1 - t) ** 2.1), 0.62); }
    if (s < 7) return R;
    const t = (s - 7) / (S1 - 7);
    return R * (1 - 0.82 * t ** 1.35);
}

// Superfície com perfil alar. Secções: p = bordo de ataque, c = corda (para +z), e = espessura relativa, n = lado da espessura.
function perfilado(seccoes, N = 9) {
    const xs = []; for (let i = 0; i <= N; i++) xs.push((1 - Math.cos(Math.PI * i / N)) / 2);
    const naca = (x, e) => 5 * e * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
    const contorno = [...xs.map(x => [x, 1]), ...xs.slice(1, -1).reverse().map(x => [x, -1])], M = contorno.length, P = [], U = [], I = [];
    for (const s of seccoes) contorno.forEach(([x, lado], i) => { const d = naca(x, s.e) * s.c * lado; P.push(s.p[0] + s.n[0] * d, s.p[1] + s.n[1] * d, s.p[2] + x * s.c); U.push(i / M, 0); });
    for (let k = 0; k < seccoes.length - 1; k++) for (let i = 0; i < M; i++) { const a = k * M + i, b = k * M + (i + 1) % M; I.push(a, b, a + M, b, b + M, a + M); }
    for (const k of [0, seccoes.length - 1]) for (let i = 1; i < M - 1; i++) { const o = k * M; k ? I.push(o, o + i, o + i + 1) : I.push(o, o + i + 1, o + i); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function espelhar(g) { const m = g.clone(); m.scale(-1, 1, 1); const i = m.index.array; for (let k = 0; k < i.length; k += 3) [i[k + 1], i[k + 2]] = [i[k + 2], i[k + 1]]; m.computeVertexNormals(); return m; }
const em = (g, x, y, z) => { const c = g.clone(); c.translate(x, y, z); return c; };
const juntar = l => mergeGeometries(l.map(g => { const n = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; }));

const MX = 5.7, MY = Y0 - 2.15, MZ = -2.6;                                       // motor
const XT = 3.8, ZT = 1.6, ZN = -12.2;                                            // trem principal e de nariz (bitola de 7,6 m)
let geo = null;
function geometrias() {
    if (geo) return geo;
    const pts = [];
    for (let s = S0; s <= S1 + 1e-6; s += 0.5) pts.push(new THREE.Vector2(Math.max(0.001, raio(s)), s));
    const fus = new THREE.LatheGeometry(pts, 40); fus.rotateX(Math.PI / 2);       // o eixo do torno (y) passa a ser o z
    const p = fus.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z > 6) p.setY(i, p.getY(i) + 0.95 * ((z - 6) / 13) ** 1.6); }
    fus.computeVertexNormals(); fus.translate(0, Y0, 0);

    const yA = x => Y0 - 1.15 + x * 0.09, cima = [-0.09, 1];
    const asa = perfilado([
        { p: [0.6, yA(0.6), -4.2], c: 8.4, e: 0.15, n: cima }, { p: [6.2, yA(6.2), -1.1], c: 4.9, e: 0.125, n: cima },
        { p: [16.3, yA(16.3), 4.1], c: 1.75, e: 0.11, n: cima }, { p: [16.95, yA(16.95) + 0.08, 4.5], c: 1.55, e: 0.1, n: [-0.5, 0.86] }]);
    const winglet = perfilado([
        { p: [16.95, yA(16.95) + 0.08, 4.5], c: 1.55, e: 0.1, n: [-0.5, 0.86] }, { p: [17.3, yA(17) + 0.6, 4.95], c: 1.3, e: 0.09, n: [-0.95, 0.3] }, { p: [17.55, yA(17) + 2.45, 6.3], c: 0.62, e: 0.08, n: [-1, 0.12] }]);
    const estab = perfilado([{ p: [0.3, Y0 + 0.75, 13.2], c: 4.1, e: 0.1, n: [0, 1] }, { p: [6.2, Y0 + 1.35, 16.6], c: 1.5, e: 0.09, n: [0, 1] }]);
    const deriva = perfilado([{ p: [0, Y0 + 1.3, 8.6], c: 9.6, e: 0.035, n: [1, 0] }, { p: [0, Y0 + 2.3, 11.4], c: 6.9, e: 0.075, n: [1, 0] }, { p: [0, Y0 + 7.7, 16.1], c: 2.8, e: 0.09, n: [1, 0] }]);
    const carenagem = new THREE.SphereGeometry(1, 20, 12); carenagem.scale(2.15, 0.85, 5.6); carenagem.translate(0, Y0 - 1.4, 0.7);
    const trilhos = []; for (const x of [4, 8, 11.6]) { const t = new THREE.SphereGeometry(1, 10, 6); t.scale(0.17, 0.2, 1.35); t.translate(x, yA(x) - 0.28, 3.4 + x * 0.17); trilhos.push(t); }

    // Motor: nacelle com lábio polido, conduta interior escura, bocal e cone de escape
    const torno = (l, n = 28) => { const g = new THREE.LatheGeometry(l.map(([r, z]) => new THREE.Vector2(r, z)), n); g.rotateX(Math.PI / 2); return g; };
    const nac = torno([[0.86, 2.3], [1.08, 1.5], [1.24, 0.2], [1.27, -1.1], [1.2, -1.75]]);
    const labio = torno([[1.2, -1.75], [1.14, -1.95], [1.06, -2.0], [1.0, -1.92], [0.97, -1.7]]);
    const conduta = torno([[0.97, -1.7], [0.98, -0.8]]), bocal = torno([[0.86, 2.3], [0.8, 1.6]]), nucleo = torno([[0.62, 1.6], [0.5, 2.7], [0.44, 2.65]]);
    const cone = new THREE.ConeGeometry(0.36, 1.3, 16); cone.rotateX(Math.PI / 2); cone.translate(0, 0, 2.9);
    const pilone = perfilado([{ p: [0, 1.0, -0.9], c: 5.2, e: 0.07, n: [1, 0] }, { p: [0, 1.75, 0.3], c: 4.4, e: 0.07, n: [1, 0] }]);

    const nosMotores = l => l.flatMap(g => [em(g, MX, MY, MZ), em(g, -MX, MY, MZ)]);
    const asas = [asa, estab, ...trilhos];
    // Trem: roda com jante clara e furos, para se ver rodar
    const roda = r => { const pneu = new THREE.TorusGeometry(r * 0.72, r * 0.3, 8, 20); pneu.rotateY(Math.PI / 2); return pneu; };
    const jante = r => { const l = [new THREE.CylinderGeometry(r * 0.52, r * 0.52, r * 0.34, 14).rotateZ(Math.PI / 2)]; for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4, b = new THREE.BoxGeometry(r * 0.4, r * 0.14, r * 0.14); b.translate(0, Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34); l.push(b); } return juntar(l); };
    const par = (g, d) => juntar([em(g, -d, 0, 0), em(g, d, 0, 0)]);
    const perna = (h, r) => { const l = [new THREE.CylinderGeometry(r, r, h * 0.62, 10).translate(0, h * 0.69, 0), new THREE.CylinderGeometry(r * 0.66, r * 0.66, h * 0.5, 10).translate(0, h * 0.25, 0), new THREE.BoxGeometry(0.62, r, r), new THREE.BoxGeometry(0.06, h * 0.62, 0.7).translate(r + 0.07, h * 0.62, 0)]; return juntar(l); };
    // Pás da ventoinha
    const pas = []; for (let i = 0; i < 18; i++) { const b = new THREE.BoxGeometry(0.17, 0.66, 0.025); b.rotateY(0.75); b.translate(0, 0.62, 0); b.rotateZ(i * Math.PI / 9); pas.push(b); }
    const spinner = new THREE.ConeGeometry(0.32, 0.62, 18); spinner.rotateX(-Math.PI / 2); spinner.translate(0, 0, -0.32);
    const espiral = new THREE.BoxGeometry(0.05, 0.2, 0.05); espiral.rotateZ(0.7); espiral.translate(0.13, 0.05, -0.36);
    const flap = perfilado([{ p: [2.3, 0, 0], c: 1.45, e: 0.13, n: [0, 1] }, { p: [6.2, 0.35, -0.3], c: 1.15, e: 0.13, n: [0, 1] }, { p: [11.6, 0.83, 1.02], c: 0.8, e: 0.13, n: [0, 1] }]);
    const spoiler = new THREE.BufferGeometry().copy(new THREE.BoxGeometry(5.4, 0.05, 0.75)); spoiler.translate(0, 0, 0.38);
    return geo = {
        fus, cor: juntar([deriva, winglet, espelhar(winglet)]),
        asa: juntar([carenagem, ...asas, ...asas.map(g => espelhar(g)), ...nosMotores([pilone])]),
        nacelle: juntar(nosMotores([nac])), polido: juntar(nosMotores([labio, cone, nucleo])),
        escuro: juntar([...nosMotores([conduta, bocal, em(new THREE.CircleGeometry(0.98, 24).rotateY(Math.PI), 0, 0, -0.85)]), new THREE.CylinderGeometry(0.18, 0.24, 0.5, 10).rotateX(Math.PI / 2).translate(0, Y0 + 0.95, S1 + 0.1)]),
        ventoinha: juntar(pas), spinner, espiral, flap, flapE: espelhar(flap), spoiler,
        pneuP: par(roda(0.58), 0.45), janteP: par(jante(0.58), 0.45), pneuN: par(roda(0.38), 0.24), janteN: par(jante(0.38), 0.24), pernaP: perna(2.5, 0.12), pernaN: perna(1.95, 0.09),
        trator: null,
    };
}

// Pintura da fuselagem. u dá a volta (0 = ventre, 0,5 = topo, 0,25 = lado direito), v corre do nariz (0) à cauda (1).
const pinturas = new Map();
function pintura(cor) {
    if (pinturas.has(cor)) return pinturas.get(cor);
    const W = 1024, H = 4096, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const Y = s => H * (1 - (s - S0) / L), X = u => u * W;                     // a textura entra com flipY
    g.fillStyle = '#f4f5f2'; g.fillRect(0, 0, W, H);
    const ventre = g.createLinearGradient(0, 0, W, 0);
    for (const [u, a] of [[0, 1], [0.13, 1], [0.2, 0], [0.8, 0], [0.87, 1], [1, 1]]) ventre.addColorStop(u, `rgba(190,196,202,${a})`);
    g.fillStyle = ventre; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(110,118,125,0.20)'; g.lineWidth = 1.5;                   // juntas dos painéis
    for (let s = -14; s < 17; s += 2.4) { g.beginPath(); g.moveTo(0, Y(s)); g.lineTo(W, Y(s)); g.stroke(); }
    for (const u of [0.16, 0.34, 0.42, 0.58, 0.66, 0.84]) { g.beginPath(); g.moveTo(X(u), Y(-14)); g.lineTo(X(u), Y(17)); g.stroke(); }
    for (const lado of [1, -1]) {
        const u = lado > 0 ? 0.25 : 0.75, du = d => u + lado * d;
        const faixa = (d0, d1, s0, s1) => { const a = X(Math.min(du(d0), du(d1))), b = X(Math.max(du(d0), du(d1))); g.fillRect(a, Y(s1), b - a, Y(s0) - Y(s1)); };
        g.fillStyle = cor; faixa(-0.075, -0.035, -14.5, 15.5);
        g.fillStyle = '#ffffff'; faixa(-0.035, -0.028, -14.5, 15.5);
        for (let s = -12.2; s < 12.5; s += 0.6) {                                   // janelas de cabina com aro
            if (Math.abs(s - 0.9) < 0.62) continue; const a = X(du(0.03)), b = X(du(0.062)), x = Math.min(a, b), w = Math.abs(b - a), y = Y(s + 0.28), h = Y(s) - y;
            g.fillStyle = '#c4cace'; g.beginPath(); g.roundRect(x - 3, y - 3, w + 6, h + 6, 14); g.fill(); g.fillStyle = '#1d262d'; g.beginPath(); g.roundRect(x, y, w, h, 12); g.fill();
        }
        g.strokeStyle = '#8f979d'; g.lineWidth = 3;                                 // portas e saídas de emergência
        for (const [s, l, d0, d1] of [[-13.9, 0.95, -0.03, 0.085], [12.9, 0.85, -0.03, 0.085], [0.45, 0.55, 0.0, 0.08], [1.15, 0.55, 0.0, 0.08]]) { const a = X(du(d0)), b = X(du(d1)); g.beginPath(); g.roundRect(Math.min(a, b), Y(s + l), Math.abs(b - a), Y(s) - Y(s + l), 10); g.stroke(); }
        g.fillStyle = '#16202a';                                                     // janelas laterais do cockpit
        const a = X(du(0.07)), b = X(du(0.125)); g.beginPath(); g.roundRect(Math.min(a, b), Y(-15.5), Math.abs(b - a), Y(-16.5) - Y(-15.5), 8); g.fill();
        g.save(); g.translate(X(du(0.118)), Y(-7.6)); g.rotate(lado > 0 ? Math.PI / 2 : -Math.PI / 2); g.scale(H / L / (W / (2 * Math.PI * R)), 1); g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = '700 74px Arial, sans-serif'; g.fillStyle = '#1b3a63'; const wA = g.measureText('PORTO ').width, wB = g.measureText('EXPRESS').width; g.fillText('PORTO ', -wB / 2, 0); g.fillStyle = cor; g.fillText('EXPRESS', wA / 2, 0); g.restore();
    }
    g.fillStyle = '#16202a'; g.fillRect(X(0.385), Y(-15.85), X(0.23), Y(-16.7) - Y(-15.85));   // para-brisas com montantes
    g.fillStyle = '#e9ebea'; for (const u of [0.44, 0.4975, 0.555]) g.fillRect(X(u), Y(-15.85), X(0.005), Y(-16.7) - Y(-15.85));
    g.fillStyle = cor; g.fillRect(X(0.3), Y(S1), X(0.4), Y(13.5) - Y(S1));
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = { fus: new THREE.MeshStandardMaterial({ map: t, metalness: 0.1, roughness: 0.3 }), cor: new THREE.MeshStandardMaterial({ color: cor, metalness: 0.1, roughness: 0.35 }) };
    pinturas.set(cor, m); return m;
}
const comuns = {
    asa: new THREE.MeshStandardMaterial({ color: '#c3c8cc', metalness: 0.35, roughness: 0.4 }),
    nacelle: new THREE.MeshStandardMaterial({ color: '#eceeed', metalness: 0.15, roughness: 0.3 }),
    escuro: new THREE.MeshStandardMaterial({ color: '#25292d', metalness: 0.4, roughness: 0.55, side: THREE.DoubleSide }),
    metal: new THREE.MeshStandardMaterial({ color: '#b9bfc4', metalness: 0.9, roughness: 0.22, side: THREE.DoubleSide }),
    pa: new THREE.MeshStandardMaterial({ color: '#6d757c', metalness: 0.8, roughness: 0.35 }),
    pneu: new THREE.MeshStandardMaterial({ color: '#1b1d1f', roughness: 0.92 }),
    branco: new THREE.MeshBasicMaterial({ color: '#f2f2f2' }),
    amarelo: new THREE.MeshStandardMaterial({ color: '#e8b91c', roughness: 0.5, metalness: 0.1 }),
};
let brilho = null;
function luz(cor) {
    if (!brilho) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); brilho = new THREE.CanvasTexture(c); }
    return comuns['luz' + cor] ??= new THREE.SpriteMaterial({ map: brilho, color: cor, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
}

export function criarAviao(cor) {
    const G = geometrias(), P = pintura(cor), grupo = new THREE.Group();
    const add = (g, m, x = 0, y = 0, z = 0, pai = grupo, sombra = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = sombra; o.receiveShadow = true; pai.add(o); return o; };
    const no = (nome, x, y, z, pai = grupo) => { const o = new THREE.Group(); o.name = nome; o.position.set(x, y, z); pai.add(o); return o; };
    add(G.fus, P.fus); add(G.cor, P.cor); add(G.asa, comuns.asa); add(G.nacelle, comuns.nacelle); add(G.polido, comuns.metal); add(G.escuro, comuns.escuro);
    for (const k of [-1, 1]) {
        const v = no('ventoinha', k * MX, MY, MZ - 1.0); add(G.ventoinha, comuns.pa, 0, 0, 0, v, false); add(G.spinner, comuns.escuro, 0, 0, 0, v, false); add(G.espiral, comuns.branco, 0, 0, 0, v, false);
        const f = no('flap', 0, Y0 - 1.02, 3.0); add(k > 0 ? G.flap : G.flapE, comuns.asa, 0, 0, 0, f);
        const s = no('spoiler', k * 8.2, Y0 - 1.15 + 8.2 * 0.09 + 0.2, 2.35); s.rotation.y = -k * 0.24; const ps = add(G.spoiler, comuns.asa, 0, 0, 0, s); ps.name = 'painel-spoiler'; ps.rotation.z = k * 0.09;
        const t = no('trem', k * XT, 3.05, ZT); t.scale.x = k; const c = no('trem-corpo', 0, -2.47, 0, t); add(G.pernaP, comuns.metal, 0, 0, 0, c);
        const r = no('roda', 0, 0, 0, c); add(G.pneuP, comuns.pneu, 0, 0, 0, r); add(G.janteP, comuns.metal, 0, 0, 0, r, false);
    }
    const tn = no('trem-nariz', 0, 2.35, ZN), cn = no('trem-corpo', 0, -1.97, 0, tn); add(G.pernaN, comuns.metal, 0, 0, 0, cn); const rn = no('roda-nariz', 0, 0, 0, cn); add(G.pneuN, comuns.pneu, 0, 0, 0, rn); add(G.janteN, comuns.metal, 0, 0, 0, rn, false);
    const foco = (nome, cor, tam, x, y, z) => { const s = new THREE.Sprite(luz(cor)); s.name = nome; s.scale.setScalar(tam); s.position.set(x, y, z); s.visible = false; s.raycast = () => {}; grupo.add(s); };
    foco('luz-anticolisao', '#ff2a1c', 3.2, 0, Y0 + 2.35, -1); foco('luz-anticolisao', '#ff2a1c', 3.2, 0, Y0 - 2.5, 1);
    foco('luz-estrobo', '#ffffff', 4.2, 17.4, Y0 + 0.6, 6); foco('luz-estrobo', '#ffffff', 4.2, -17.4, Y0 + 0.6, 6);
    foco('luz-navegacao', '#2cff6a', 1.5, 17.3, Y0 + 0.5, 4.9); foco('luz-navegacao', '#ff3a2a', 1.5, -17.3, Y0 + 0.5, 4.9);
    foco('luz-aterragem', '#fff6dc', 5, 2.6, Y0 - 1.2, -4.4); foco('luz-aterragem', '#fff6dc', 5, -2.6, Y0 - 1.2, -4.4);
    // Trator de recuo com barra de reboque, só visível durante o push-back
    const tr = no('trator-recuo', 0, 0, ZN - 7.4); tr.visible = false;
    if (!G.trator) { const cx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z); G.trator = juntar([cx(2.5, 0.85, 5, 0, 0.95, 0), cx(1.9, 0.12, 1.5, 0, 2.15, -1.4), cx(0.14, 0.14, 5, 0, 0.5, 4.8)]); G.tratorEscuro = juntar([cx(1.7, 0.75, 1.3, 0, 1.72, -1.4), ...[[-1.1, -1.6], [1.1, -1.6], [-1.1, 1.6], [1.1, 1.6]].map(([x, z]) => new THREE.CylinderGeometry(0.55, 0.55, 0.45, 16).rotateZ(Math.PI / 2).translate(x, 0.55, z))]); }
    add(G.trator, comuns.amarelo, 0, 0, 0, tr); add(G.tratorEscuro, comuns.pneu, 0, 0, 0, tr);
    return grupo;
}

// Estado visual do avião. velocidade em m/s de tempo simulado; dt em segundos simulados; relogio em segundos reais.
const pecas = new WeakMap(), LUZES = ['luz-anticolisao', 'luz-estrobo', 'luz-navegacao', 'luz-aterragem'];
export function animarAviao(grupo, { dt = 0, relogio = 0, velocidade = 0, motores = 0, trem = 1, flaps = 0, spoilers = 0, recuo = false, aterragem = false, emVoo = false } = {}) {
    let p = pecas.get(grupo);
    if (!p) { p = { ventoinha: [], flap: [], 'painel-spoiler': [], trem: [], 'trem-nariz': [], roda: [], 'roda-nariz': [], 'trator-recuo': [] }; for (const n of LUZES) p[n] = []; grupo.traverse(o => { p[o.name]?.push(o); }); pecas.set(grupo, p); }
    const chao = emVoo ? 0 : velocidade;
    for (const r of p.roda) r.rotation.x = (r.rotation.x - chao * dt / 0.58) % (2 * Math.PI);
    for (const r of p['roda-nariz']) r.rotation.x = (r.rotation.x - chao * dt / 0.38) % (2 * Math.PI);
    if (motores > 0) for (const v of p.ventoinha) v.rotation.z = (v.rotation.z + Math.min(0.9, (6 + 26 * motores) * Math.min(dt, 0.1))) % (2 * Math.PI);
    for (const f of p.flap) f.rotation.x = 0.62 * flaps;
    for (const s of p['painel-spoiler']) s.rotation.x = -0.85 * spoilers;
    for (const t of p.trem) { t.rotation.z = -t.scale.x * (1 - trem) * 1.45; t.visible = trem > 0.02; }
    for (const t of p['trem-nariz']) { t.rotation.x = (1 - trem) * 1.6; t.visible = trem > 0.02; }
    for (const t of p['trator-recuo']) t.visible = recuo;
    const ativo = motores > 0, f = relogio % 1.2;
    for (const l of p['luz-anticolisao']) l.visible = (ativo || recuo) && f < 0.16;
    for (const l of p['luz-estrobo']) l.visible = (emVoo || aterragem) && (f < 0.05 || (f > 0.14 && f < 0.19));
    for (const l of p['luz-navegacao']) l.visible = ativo;
    for (const l of p['luz-aterragem']) l.visible = aterragem;
}

// Fumo dos pneus no momento em que tocam a pista: função da distância já percorrida, por isso
// aparece igual quando se recua a barra de tempo.
export function criarFumoPneus(scene) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(235,235,232,.8)'); r.addColorStop(1, 'rgba(235,235,232,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c), nuvens = [];
    for (let i = 0; i < 10; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); s.visible = false; s.raycast = () => {}; scene.add(s); nuvens.push(s); }
    return (toque, distancia) => nuvens.forEach((s, i) => {
        const k = distancia === null ? -1 : (distancia - (i >> 1) * 5) / 170; s.visible = k > 0 && k < 1; if (!s.visible) return;
        s.position.set((i % 2 ? 1 : -1) * (XT + k * 1.5), 0.7 + k * 3.2, toque + (i >> 1) * 5 + 2); s.scale.setScalar(1.6 + k * 9); s.material.opacity = 0.55 * (1 - k) ** 1.5;
    });
}
