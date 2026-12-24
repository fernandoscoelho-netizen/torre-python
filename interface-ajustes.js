// Ajustes de manuseamento da interface: consola, entradas do programa e tecla Esc nas salas 3D.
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

// Esc fecha a sala 3D aberta, exceto quando a tecla pertence ao editor, a um campo de texto ou a uma janela.
window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (!$('missions-panel').hidden || e.target.closest?.('.monaco-editor,textarea,input:not([type=range])')) return;
    document.querySelector('.workspace-viewport .aberta [id$="-fechar"]')?.click();
});
