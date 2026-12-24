// Ajustes de manuseamento da interface: consola, entradas do programa, ecrã inteiro e tecla Esc nas salas 3D.
const $ = id => document.getElementById(id);

// O botão da janela de leitura fica na linha dos separadores, para a consola ganhar altura.
const ler = $('output-read-open'), limpar = $('clear-console');
if (ler && limpar) { ler.textContent = '⛶ Ler em grande'; limpar.before(ler); }

// Depois de um erro, a consola mostra o início da mensagem e não o fim.
const consola = $('output-console');
new MutationObserver(registos => {
    const titulo = registos.flatMap(r => [...r.addedNodes]).find(n => n.classList?.contains('console-error-title'));
    if (titulo) consola.scrollTop += titulo.getBoundingClientRect().top - consola.getBoundingClientRect().top - 6;
}).observe(consola, { childList: true });

// «Entradas do programa» só aparece quando o código usa input() ou quando já há respostas escritas.
const entradas = $('stdin-box');
function atualizarEntradas() {
    const modelos = window.monaco?.editor.getModels() ?? [];
    const codigo = modelos.length ? modelos.map(m => m.getValue()).join('\n') : $('editor-fallback').value;
    entradas.classList.toggle('sem-input', !/\binput\s*\(/.test(codigo) && !$('program-stdin').value.trim());
}
function iniciarEntradas() {
    const editor = window.monaco?.editor;
    if (editor) {
        const vigiar = m => m.onDidChangeContent(atualizarEntradas);
        editor.getModels().forEach(vigiar);
        editor.onDidCreateModel(m => { vigiar(m); atualizarEntradas(); });
    }
    $('editor-fallback').addEventListener('input', atualizarEntradas);
    $('program-stdin').addEventListener('change', atualizarEntradas);
    atualizarEntradas();
}
if (window.workspaceBridge) iniciarEntradas(); else window.addEventListener('workspace-ready', iniciarEntradas, { once: true });

// Ecrã inteiro: a cena 3D ocupa a página toda (e o monitor, quando o navegador deixa). Os dados e o painel
// do dia ficam numa coluna à direita que se abre e fecha com um botão.
const raiz = document.documentElement, ampliar = $('workspace-expand'), painel = document.createElement('button'), CHAVE = 'porto-python.painel-ecra-inteiro';
painel.id = 'expanded-data'; painel.type = 'button'; ampliar.before(painel);
const ampliado = () => document.body.classList.contains('airport-expanded');
function acertar() {
    const sim = ampliado(), aberto = document.body.classList.contains('dados-abertos');
    ampliar.textContent = sim ? '✕ Sair do ecrã inteiro' : '⛶';
    ampliar.title = sim ? 'Voltar ao editor (Esc)' : 'Ecrã inteiro: aeroporto a ocupar a página toda'; ampliar.setAttribute('aria-label', ampliar.title); ampliar.setAttribute('aria-pressed', String(sim));
    painel.textContent = aberto ? 'Esconder painel' : 'Mostrar painel'; painel.title = 'Dados das operações e horários do dia'; painel.setAttribute('aria-expanded', String(aberto));
    window.dispatchEvent(new Event('workspace-layout-change'));
    setTimeout(() => window.monaco?.editor.getEditors().forEach(e => e.layout()), 60);
}
function mudarEcra(sim) {
    if (sim === ampliado()) return;
    document.body.classList.toggle('airport-expanded', sim);
    if (sim) { document.body.classList.toggle('dados-abertos', localStorage.getItem(CHAVE) === '1'); raiz.requestFullscreen?.().catch(() => {}); }
    else if (document.fullscreenElement === raiz) document.exitFullscreen().catch(() => {});
    acertar();
}
ampliar.onclick = () => mudarEcra(!ampliado());
painel.onclick = () => { const aberto = document.body.classList.toggle('dados-abertos'); try { localStorage.setItem(CHAVE, aberto ? '1' : '0'); } catch {} acertar(); };
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) mudarEcra(false); });
acertar();

// Esc sai do ecrã inteiro ou, antes disso, fecha a sala 3D aberta, exceto quando a tecla pertence ao editor, a um campo de texto ou a uma janela.
window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (!$('missions-panel').hidden || e.target.closest?.('.monaco-editor,textarea,input:not([type=range])')) return;
    const fechar = document.querySelector('.workspace-viewport .aberta [id$="-fechar"]');
    if (fechar) fechar.click(); else mudarEcra(false);
});
