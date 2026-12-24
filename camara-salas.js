// Câmara das salas 3D: além de rodar (arrastar) e aproximar (roda do rato), permite "agarrar" a
// imagem e deslocá-la para cima, para baixo e para os lados.
//   · botão "✋ Mover": o arrastar com o botão esquerdo (ou um dedo) passa a deslocar a imagem;
//   · em qualquer modo: botão direito, ou Shift/Ctrl + arrastar, desloca; o outro modo roda;
//   · teclado (depois de clicar na cena): setas ou WASD deslocam, Q/E sobem e descem, + e − aproximam;
//   · duplo clique num ponto centra a vista nesse ponto.
// O ponto para onde a câmara olha fica sempre dentro dos limites da sala, para não se perder a cena.
// A câmara contorna móveis, colunas, máquinas e aviões em vez de os atravessar, e o plano próximo
// ajusta-se à distância livre: nada aparece cortado, por muito que se rode ou aproxime.
import * as THREE from 'three';
import { criarVolume, malhasFixas } from './colisao.js?v=camara-3';

const estilo = document.createElement('style');
estilo.textContent = `
.cam-modo{white-space:nowrap}
.cam-modo[aria-pressed="true"]{background:#3d9be9 !important;border-color:#bfe0ff !important}
.cam-dica{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:#14273ae8;color:#e8eef2;border-radius:6px;padding:7px 12px;font:12px system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity .4s;z-index:4;text-align:center;max-width:80%}
.cam-dica.visivel{opacity:1}
.salas-abrir{position:absolute;right:12px;bottom:32px;z-index:5;display:flex;flex-direction:column-reverse;align-items:flex-end;gap:8px;pointer-events:none}
.salas-abrir>button{position:static !important;pointer-events:auto}
.salas-abrir>button[hidden]{display:none}
`;
document.head.append(estilo);

// Botões que abrem as salas, empilhados no canto do mapa por uma ordem fixa (de baixo para cima).
// Ficam numa coluna flexível: se uma sala não carregar ou o botão estiver escondido, não fica buraco.
export function empilharBotao(viewport, botao, ordem) {
    let pilha = viewport.querySelector(':scope > .salas-abrir');
    if (!pilha) { pilha = document.createElement('div'); pilha.className = 'salas-abrir'; viewport.append(pilha); }
    botao.style.order = ordem; pilha.append(botao);
}

let modoGlobal = 'rodar';                                                         // o modo escolhido vale para todas as salas
const todas = new Set();

// sala3d: Box3 do espaço construído; limites: Box3 onde pode estar o alvo; ignorar: partes que se escondem
// conforme a posição (teto, fachada); piso: altura do chão; envolvente: cor do chão à volta da sala;
// fechada: abaixo da altura das paredes a câmara fica do lado de dentro (de fora só se vê por cima, sem o teto).
export function melhorarCamara({ controls, camera, scene, sala, barra, antesDe, sala3d, limites = sala3d, ignorar = [], piso = 0, folga = 0.9, fechada = false, envolvente = null }) {
    const dom = controls.domElement;
    controls.enablePan = true; controls.screenSpacePanning = true; controls.panSpeed = 1.1; controls.keyPanSpeed = 22; controls.zoomToCursor = true;
    dom.tabIndex = 0; dom.style.outline = 'none';
    dom.addEventListener('pointerdown', () => dom.focus({ preventScroll: true }));
    controls.listenToKeyEvents(dom);                                               // só quando a cena tem o foco: não interfere com o editor de código
    controls.keys = { LEFT: 'ArrowLeft', UP: 'ArrowUp', RIGHT: 'ArrowRight', BOTTOM: 'ArrowDown' };

    // Botão de modo, na barra de controlos da sala
    const botao = document.createElement('button');
    botao.className = 'cam-modo'; botao.type = 'button';
    botao.title = 'Alternar entre rodar a vista e mover a imagem (arrastar). Botão direito ou Shift + arrastar faz sempre o outro.';
    (antesDe && barra.contains(antesDe) ? barra.insertBefore(botao, antesDe) : barra.append(botao));
    const dica = document.createElement('div'); dica.className = 'cam-dica'; sala.append(dica);
    let tDica = 0;
    const mostrarDica = texto => { dica.textContent = texto; dica.classList.add('visivel'); clearTimeout(tDica); tDica = setTimeout(() => dica.classList.remove('visivel'), 2200); };
    const aplicar = (avisar = false) => {
        const mover = modoGlobal === 'mover';
        controls.mouseButtons = mover ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE } : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
        controls.touches = mover ? { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE } : { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
        botao.textContent = mover ? '✋ Mover' : '⟳ Rodar'; botao.setAttribute('aria-pressed', String(mover));
        if (avisar) mostrarDica(mover ? 'Arrasta para mover a imagem · botão direito para rodar' : 'Arrasta para rodar · botão direito ou Shift + arrastar para mover');
    };
    botao.onclick = () => { modoGlobal = modoGlobal === 'mover' ? 'rodar' : 'mover'; for (const f of todas) f(); aplicar(true); };
    todas.add(() => aplicar());
    aplicar();

    // Teclado extra: WASD, Q/E (subir e descer) e +/− (aproximar)
    const _d = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3();
    dom.addEventListener('keydown', e => {
        const k = e.key.toLowerCase(), dist = camera.position.distanceTo(controls.target), passo = Math.max(0.3, dist * 0.06);
        camera.getWorldDirection(_f); _f.y = 0; if (_f.lengthSq() < 1e-6) _f.set(0, 0, -1); _f.normalize(); _r.crossVectors(_f, camera.up).normalize();
        _d.set(0, 0, 0);
        if (k === 'w') _d.copy(_f).multiplyScalar(passo); else if (k === 's') _d.copy(_f).multiplyScalar(-passo);
        else if (k === 'a') _d.copy(_r).multiplyScalar(-passo); else if (k === 'd') _d.copy(_r).multiplyScalar(passo);
        else if (k === 'q') _d.set(0, -passo, 0); else if (k === 'e') _d.set(0, passo, 0);
        else if (k === '+' || k === '=' || k === '-') { const f = k === '-' ? 1.15 : 1 / 1.15; camera.position.sub(controls.target).multiplyScalar(f).add(controls.target); controls.update(); e.preventDefault(); return; }
        else return;
        controls.target.add(_d); camera.position.add(_d); controls.update(); e.preventDefault();
    });

    // Duplo clique: centra a vista no ponto clicado
    const raio = new THREE.Raycaster(), ndc = new THREE.Vector2();
    dom.addEventListener('dblclick', e => {
        const r = dom.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
        raio.setFromCamera(ndc, camera);
        const alvo = raio.intersectObjects(scene.children, true).find(h => h.object.visible && h.object.isMesh);
        if (!alvo) return;
        const d = alvo.point.clone().sub(controls.target); controls.target.add(d); camera.position.add(d); controls.update();
    });

    // Limites: o alvo da câmara fica dentro da caixa da sala
    const _a = new THREE.Vector3();
    const conter = () => { _a.copy(controls.target); controls.target.clamp(limites.min, limites.max); if (!_a.equals(controls.target)) camera.position.add(_a.subVectors(controls.target, _a)); };

    // Volume da parte fixa da sala e, à parte, o de cada grupo que se move ou se esconde (aviões, tapetes, mangas)
    let fixo = null; const grupos = [];
    const paredes = p => Math.min(Math.abs(p.x - sala3d.min.x), Math.abs(p.x - sala3d.max.x), Math.abs(p.z - sala3d.min.z), Math.abs(p.z - sala3d.max.z));
    const preparar = async () => {
        scene.updateMatrixWorld(true);
        const raiz = scene.children.find(o => o.isGroup), saltar = new Set(ignorar), regiao = sala3d.clone(); if (!raiz) return;
        const separar = pai => {
            for (const g of pai.children) {
                if (!g.isGroup || saltar.has(g)) continue;
                saltar.add(g); const caixa = new THREE.Box3().setFromObject(g); if (caixa.isEmpty()) continue;
                const raio = caixa.getSize(new THREE.Vector3()).length() / 2;
                if (raio > 150) separar(g);                                         // a paisagem não conta, só o que lá está pousado
                else grupos.push({ g, volume: null, pedido: false, centro: g.worldToLocal(caixa.getCenter(new THREE.Vector3())), raio });
            }
        };
        separar(raiz);
        const t = regiao.getSize(new THREE.Vector3()), celula = Math.max(0.25, Math.cbrt(t.x * t.y * t.z / 9e5));
        const _p = new THREE.Vector3();                                             // as paredes do perímetro só se veem por dentro: a câmara pode vir de fora
        fixo = await criarVolume(malhasFixas(raiz, saltar), regiao, { celula, aceitar: (x, y, z) => paredes(_p.set(x, y, z)) > 0.3 });
    };
    setTimeout(() => preparar().catch(e => console.warn('Câmara sem deteção de objetos:', e)), 400);

    const _n = new THREE.Vector3(), _c = new THREE.Vector3(), _k = new THREE.Vector3();
    const medir = (p, normal) => {                                                  // distância livre no ponto p e direção de saída
        let d = fixo.medir(p, normal) - fixo.celula * 0.3;
        for (const u of grupos) {
            let v = true; for (let o = u.g; o; o = o.parent) if (!o.visible) { v = false; break; }
            if (!v || _c.copy(u.centro).applyMatrix4(u.g.matrixWorld).distanceTo(p) > u.raio + 3) continue;
            if (!u.pedido) {
                u.pedido = true; u.g.updateWorldMatrix(true, true);
                const malhas = malhasFixas(u.g), inversa = u.g.matrixWorld.clone().invert(), caixa = new THREE.Box3();
                for (const m of malhas) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); caixa.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld).applyMatrix4(inversa)); }
                const t = caixa.getSize(new THREE.Vector3());
                if (!caixa.isEmpty()) criarVolume(malhas, caixa, { celula: Math.max(0.15, Math.cbrt((t.x + 1) * (t.y + 1) * (t.z + 1) / 2e5)), referencia: u.g }).then(x => { u.volume = x; });
            }
            if (!u.volume) continue;
            const e = u.volume.medir(p, normal ? _k : null) - u.volume.celula * 0.3;
            if (e < d) { d = e; if (normal) normal.copy(_k); }
        }
        return d;
    };
    const base = camera.near, ultima = camera.position.clone(); let margem = folga;
    let espreita = false;                                                           // vista preparada do lado de fora das paredes
    const encostar = salto => {
        const p = camera.position, a = sala3d.min, b = sala3d.max, m = Math.min(0.9, folga), topo = b.y + 0.4;
        const fora = q => q.x < a.x + m || q.x > b.x - m || q.z < a.z + m || q.z > b.z - m;
        const mau = p.y < topo && fora(p); if (salto) espreita = mau; else if (!mau) espreita = false;
        if (!mau || espreita) return false;
        if (ultima.y >= topo - 0.01 && fora(ultima)) p.y = topo;                     // vinha de fora: passa por cima da parede
        else { p.x = THREE.MathUtils.clamp(p.x, a.x + m, b.x - m); p.z = THREE.MathUtils.clamp(p.z, a.z + m, b.z - m); }
        return true;
    };
    const contornar = () => {
        const p = camera.position; let d = 20;
        const salto = p.distanceTo(ultima) > 0.45 * Math.max(2, ultima.distanceTo(controls.target));
        if (fechada && encostar(salto)) camera.lookAt(controls.target);
        p.y = Math.max(p.y, piso + 0.35);
        if (fixo) {
            d = medir(p, _n);
            if (salto) margem = Math.max(0.12, Math.min(folga, d));                  // vistas já preparadas junto de um objeto: respeita-as
            const minimo = Math.min(folga, margem), mexeu = d < minimo;
            for (let i = 0; i < 6 && d < minimo; i++) { p.addScaledVector(_n, Math.min(1.5, (minimo - d) * 1.05)); p.y = Math.max(p.y, piso + 0.35); d = medir(p, _n); }
            if (d < minimo * 0.5 && !salto) { p.copy(ultima); d = medir(p, _n); }
            margem = Math.min(folga, Math.max(margem, d));
            if (mexeu) { camera.lookAt(controls.target); }
        }
        ultima.copy(p);
        const perto = THREE.MathUtils.clamp(d * 0.45, Math.min(0.06, base), base);
        if (Math.abs(perto - camera.near) > camera.near * 0.08) { camera.near = perto; camera.updateProjectionMatrix(); }
    };
    const atualizar = controls.update.bind(controls);
    controls.update = dt => { const r = atualizar(dt); conter(); contornar(); return r; };

    // Chão à volta da sala, a desvanecer para a cor do fundo: a sala deixa de flutuar no vazio
    if (envolvente) {
        const cor = [], perto = new THREE.Color(envolvente), longe = scene.background;
        const aneis = new THREE.RingGeometry(0.001, 1, 64, 12).rotateX(-Math.PI / 2), q = aneis.attributes.position, c = new THREE.Color();
        for (let i = 0; i < q.count; i++) { const r = Math.hypot(q.getX(i), q.getZ(i)); c.lerpColors(perto, longe, THREE.MathUtils.smoothstep(r, 0.18, 0.95)); cor.push(c.r, c.g, c.b); }
        aneis.setAttribute('color', new THREE.Float32BufferAttribute(cor, 3));
        const chao = new THREE.Mesh(aneis, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })), t = sala3d.getSize(new THREE.Vector3());
        chao.name = 'Chão em volta'; chao.scale.setScalar(Math.hypot(t.x, t.z) * 1.7); sala3d.getCenter(chao.position); chao.position.y = piso - 0.15; scene.add(chao);
    }
    return { botao, medir: p => fixo ? medir(p, null) : null, pronto: () => !!fixo };
}
