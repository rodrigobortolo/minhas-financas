// Tela de abertura: e-mail e senha na primeira vez em cada aparelho; depois, sempre um PIN de 4 números.
//
// Este arquivo é o MESMO nos três apps (Minhas Finanças, Minha Estante e Jogos). O que muda em cada um
// (nome, logo, cores) vem de Acesso.iniciar({...}), no index.html.
//
// Como funciona:
//  - Sem PIN neste aparelho: pede e-mail e senha (a conta da nuvem) e depois manda criar o PIN.
//  - Com PIN: pede o PIN ao abrir e ao voltar depois de VOLTA_MIN minutos fora. Funciona sem internet.
//  - Errou o PIN MAX_ERROS vezes ou esqueceu: sai da conta neste aparelho e volta a pedir a senha.
//
// O PIN não é guardado, só um "embaralhado" dele (hash). Ele protege contra quem pega o aparelho aberto;
// quem protege os dados na nuvem é a senha, com as regras do Supabase.
(() => {
const VOLTA_MIN = 2, MAX_ERROS = 5;
const K_PIN = 'acesso-pin', K_EMAIL = 'acesso-email';
// Cópias da nuvem guardadas no navegador: somem ao sair da conta (vale o começo do nome)
const COPIAS = ['financas-nuvem-cache', 'spfc-nuvem-cache'];
const tirarCopias = () => { try { for (const k of Object.keys(localStorage)) if (COPIAS.some(c => k.startsWith(c))) localStorage.removeItem(k); } catch {} };

const el = id => document.getElementById('ac-' + id);
const limpo = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const ler = k => { try { return localStorage.getItem(k); } catch { return null; } };
const gravar = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const tirar = k => { try { localStorage.removeItem(k); } catch {} };
const lerPin = () => { try { return JSON.parse(ler(K_PIN)); } catch { return null; } };

let op = {}, db = null, dlg = null, tela = '', travado = false, provouSenha = false, saiuEm = 0;
// Chegou pelo link "esqueci a senha" do e-mail? (o Supabase limpa o endereço logo depois, então olha já)
let trocandoSenha = /type=recovery/.test(location.hash);
const linkVencido = /error_code=otp_expired|error=access_denied/.test(location.hash);

// Onde o Supabase guarda a entrada: sb-<projeto>-auth-token
const chaveSessao = () => 'sb-' + new URL(op.url).hostname.split('.')[0] + '-auth-token';
const temSessao = () => !!ler(chaveSessao());

// ---------- PIN ----------
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function embaralhar(pin, sal) {
  const t = new TextEncoder();
  const chave = await crypto.subtle.importKey('raw', t.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: t.encode(sal), iterations: 200000}, chave, 256));
}
async function guardarPin(pin, usuario) {
  const sal = hex(crypto.getRandomValues(new Uint8Array(16)));
  if (!gravar(K_PIN, JSON.stringify({usuario, sal, hash: await embaralhar(pin, sal), erros: 0}))) throw new Error('o navegador não deixou guardar o PIN');
}

// ---------- A janela (cobre a tela toda) ----------
const CSS = `
html.ac-travado{overflow:hidden}
html.ac-travado body>:not(#acesso){visibility:hidden!important}
#acesso{--ac1:#0794f6;--ac2:#06d4c5;--ac3:#12eb6c;--ac-bt:#0670b8;--ac-bt2:#05589a;
  position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:0;box-shadow:none;overflow:auto;
  background:linear-gradient(180deg,var(--ac1),var(--ac2) 55%,var(--ac3));color:light-dark(#0c2a3e,#eaf4fa);font:16px/1.45 Manrope,system-ui,sans-serif}
#acesso::backdrop{background:var(--ac1,#0794f6)}
#acesso .ac-meio{min-height:100%;display:grid;place-items:center;padding:24px 16px calc(24px + env(safe-area-inset-bottom))}
#acesso .ac-cx{width:min(380px,100%);background:light-dark(#fff,#10202b);border-radius:24px;padding:28px 24px 22px;box-shadow:0 18px 50px #04304a55;text-align:center}
#acesso .ac-cx:focus{outline:none}
#acesso .ac-logo{display:grid;place-items:center;width:68px;height:68px;margin:0 auto 12px;border-radius:20px;background:linear-gradient(180deg,var(--ac1),var(--ac2) 55%,var(--ac3));color:#062b40;font-size:28px;font-weight:800;overflow:hidden}
#acesso .ac-logo img{width:100%;height:100%;object-fit:cover}
#acesso h1{margin:0;font-size:25px;font-weight:800;line-height:1.2;letter-spacing:-.02em}
#acesso p{margin:6px 0 0;color:light-dark(#4a6272,#a9bfcc)}
#acesso form{display:grid;gap:12px;padding:0;margin:20px 0 0;text-align:left}
#acesso label{display:grid;gap:4px;font-size:14px;font-weight:700;color:light-dark(#33505f,#bfd2dd)}
#acesso .ac-campo{position:relative;display:block}
#acesso input{width:100%;height:48px;border:1.5px solid light-dark(#c3d5df,#34505f);border-radius:12px;background:light-dark(#f7fbfd,#0a1720);color:inherit;padding:0 14px;font:inherit;font-size:16px;font-weight:500}
#acesso .ac-campo input{padding-right:78px}
#acesso .ac-ver{position:absolute;right:4px;top:4px;height:40px;padding:0 10px;border:0;background:none;color:light-dark(#0670b8,#5bbaf9);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
#acesso :focus-visible{outline:3px solid light-dark(#0670b8,#5bbaf9);outline-offset:2px}
#acesso .ac-bt{height:50px;border:0;border-radius:12px;background:var(--ac-bt);color:#fff;font:inherit;font-weight:800;cursor:pointer}
#acesso .ac-bt:hover{background:var(--ac-bt2)}
#acesso .ac-bt:disabled{opacity:.6;cursor:default}
#acesso .ac-link{display:inline-block;margin-top:14px;padding:6px 10px;border:0;background:none;color:light-dark(#0670b8,#5bbaf9);font:inherit;font-size:15px;font-weight:700;cursor:pointer}
#acesso .ac-link:hover{text-decoration:underline}
#acesso .ac-msg{min-height:1.45em;margin:12px 0 0;font-size:15px;font-weight:700;color:light-dark(#b3261e,#ff9a8f)}
#acesso .ac-msg.bom{color:light-dark(#08704a,#4be39a)}
#acesso .ac-pontos{display:flex;justify-content:center;gap:18px;margin:22px 0 0}
#acesso .ac-pontos i{width:18px;height:18px;border-radius:50%;border:2px solid light-dark(#9db6c4,#4b6878);transition:transform .12s}
#acesso .ac-pontos i.cheio{border-color:transparent;transform:scale(1.15)}
#acesso .ac-pontos i:nth-child(1).cheio{background:var(--ac1)}
#acesso .ac-pontos i:nth-child(2).cheio{background:color-mix(in srgb,var(--ac1),var(--ac2))}
#acesso .ac-pontos i:nth-child(3).cheio{background:var(--ac2)}
#acesso .ac-pontos i:nth-child(4).cheio{background:var(--ac3)}
#acesso .ac-pontos.errado{animation:ac-treme .35s}
@keyframes ac-treme{25%{transform:translateX(-9px)}50%{transform:translateX(8px)}75%{transform:translateX(-5px)}}
#acesso .ac-teclas{display:grid;grid-template-columns:repeat(3,72px);justify-content:center;gap:12px 18px;margin:12px 0 0}
#acesso .ac-teclas button{height:64px;border:0;border-radius:20px;background:light-dark(#eaf5fb,#1b323f);color:inherit;font:inherit;font-size:25px;font-weight:700;cursor:pointer;touch-action:manipulation;user-select:none}
#acesso .ac-teclas button:hover{background:light-dark(#d7edf8,#26465a)}
#acesso .ac-teclas button:active{background:var(--ac2);color:#062b40}
#acesso .ac-teclas [data-t=apagar]{grid-column:3}
#acesso .ac-teclas [data-t="0"]{grid-column:2}
#ac-menu{width:min(360px,calc(100% - 24px));max-height:calc(100% - 24px);margin:auto;padding:22px;border:0;border-radius:20px;background:light-dark(#fff,#10202b);color:light-dark(#0c2a3e,#eaf4fa);font:16px/1.45 Manrope,system-ui,sans-serif;box-shadow:0 20px 60px #0006}
#ac-menu::backdrop{background:#0009}
#ac-menu h2{margin:0;font:800 21px/1.2 Manrope,system-ui,sans-serif;display:block}
#ac-menu p{margin:4px 0 14px;font-size:14px;color:light-dark(#4a6272,#a9bfcc);overflow-wrap:anywhere}
#ac-menu div{display:grid;gap:8px}
#ac-menu button{height:46px;border:1.5px solid light-dark(#c3d5df,#34505f);border-radius:12px;background:none;color:inherit;font:inherit;font-weight:700;cursor:pointer}
#ac-menu button:hover{background:light-dark(#eaf5fb,#1b323f)}
#ac-menu button.ac-sair{border-color:#0670b8;background:#0670b8;color:#fff}
#ac-menu button.ac-sair:hover{background:#05589a}
@media(max-height:640px){#acesso .ac-cx{padding:16px 20px 12px}#acesso .ac-logo{width:44px;height:44px;border-radius:13px;font-size:18px;margin-bottom:6px}#acesso .ac-pontos{margin-top:12px}#acesso .ac-teclas{gap:8px 18px}#acesso .ac-teclas button{height:50px}}
`;

let comEstilo = false;
function estilo() { if (!comEstilo) document.head.appendChild(Object.assign(document.createElement('style'), {textContent: CSS})); comEstilo = true; }

// Uma janela do app que tente abrir com a tela travada espera: aberta por cima, ela bloquearia o PIN
const esperando = new Set();
const abrirJanela = HTMLDialogElement.prototype.showModal;
HTMLDialogElement.prototype.showModal = function () {
  if (travado && this !== dlg) { esperando.add(this); return; }
  return abrirJanela.call(this);
};

function montar() {
  if (dlg) return;
  estilo();
  dlg = Object.assign(document.createElement('dialog'), {id: 'acesso'});
  dlg.setAttribute('aria-label', 'Entrar em ' + op.nome);
  for (const [k, v] of Object.entries(op.cores || {})) dlg.style.setProperty('--' + k, v);
  document.body.appendChild(dlg);
  // Esc não fecha a tela travada
  dlg.addEventListener('cancel', e => e.preventDefault());
  dlg.addEventListener('close', () => { if (travado) dlg.showModal(); });
  // Os atalhos de teclado do app não funcionam com a tela travada
  dlg.addEventListener('keydown', e => { teclado(e); e.stopPropagation(); });
  addEventListener('keydown', e => { if (travado && !dlg.contains(e.target)) { teclado(e); e.stopImmediatePropagation(); } }, true);
}

function desenhar(nome, miolo) {
  montar();
  tela = nome; travado = true;
  document.documentElement.classList.add('ac-travado');
  dlg.innerHTML = `<div class="ac-meio"><div class="ac-cx"><div class="ac-logo" aria-hidden="true">${op.logo || ''}</div><h1>${limpo(op.nome)}</h1>${miolo}</div></div>`;
  // Reabre por cima de qualquer janela que esteja aberta no app
  if (dlg.open && !dlg.matches(':modal')) dlg.close();
  if (!dlg.open) dlg.showModal();
}
function msg(texto, bom) { const m = el('msg'); if (m) { m.textContent = texto; m.classList.toggle('bom', !!bom); } }

function liberar() {
  travado = false; tela = ''; digitado = ''; provouSenha = false;
  document.documentElement.classList.remove('ac-travado');
  if (dlg?.open) dlg.close();
  if (dlg) dlg.innerHTML = '';
  for (const d of esperando) if (!d.open && d.isConnected) d.showModal();
  esperando.clear();
}

function traduzir(e) {
  const m = String(e?.message || e);
  if (/invalid login credentials/i.test(m)) return 'E-mail ou senha não conferem.';
  if (/email not confirmed/i.test(m)) return 'Este e-mail ainda não foi confirmado: abra o link que o Supabase enviou.';
  if (/fetch|network|load failed/i.test(m)) return 'Sem internet. Tente de novo quando a conexão voltar.';
  if (/rate limit|too many|security purposes/i.test(m)) return 'Muitos pedidos seguidos. Espere um pouco e tente de novo.';
  if (/different from the old/i.test(m)) return 'Esta já é a sua senha atual. Escolha outra ou toque em Cancelar.';
  if (/weak|at least|characters/i.test(m)) return 'Senha fraca: use mais letras, misturadas com números.';
  if (/reauthentication|current password/i.test(m)) return 'Por segurança, troque a senha pelo link do e-mail: saia e toque em “Esqueci a senha”.';
  return 'Não deu certo: ' + m;
}

// ---------- Telas ----------
function telaEspera(texto = 'Abrindo…') { desenhar('espera', `<p id="ac-txt" role="status">${limpo(texto)}</p>`); }

function telaFalha(texto) {
  desenhar('falha', `<p role="alert">${limpo(texto)}</p><form><button class="ac-bt">Tentar de novo</button></form>`);
  dlg.querySelector('form').onsubmit = e => { e.preventDefault(); location.reload(); };
}

const campoSenha = (id, rotulo, auto) => `<label for="ac-${id}">${rotulo}</label><span class="ac-campo" style="margin-top:-8px"><input id="ac-${id}" type="password" autocomplete="${auto}" required><button type="button" class="ac-ver" aria-label="Mostrar a senha">Mostrar</button></span>`;
function ligarVer() {
  dlg.querySelectorAll('.ac-ver').forEach(b => b.onclick = () => {
    const i = b.previousElementSibling, ver = i.type === 'password';
    i.type = ver ? 'text' : 'password'; b.textContent = ver ? 'Esconder' : 'Mostrar'; b.setAttribute('aria-label', ver ? 'Esconder a senha' : 'Mostrar a senha'); i.focus();
  });
}

function telaLogin(aviso = '') {
  desenhar('login', `<p>${limpo(op.frase || 'Entre com a sua conta')}</p>
    <form><label>E-mail<input id="ac-email" type="email" autocomplete="username" required value="${limpo(ler(K_EMAIL) || op.email?.() || '')}"></label>
      ${campoSenha('senha', 'Senha', 'current-password')}
      <button class="ac-bt" id="ac-ok">Entrar</button></form>
    <p class="ac-msg" id="ac-msg" role="status"></p><button type="button" class="ac-link" id="ac-esqueci" style="margin-top:4px">Esqueci a senha</button>`);
  if (aviso) msg(aviso);
  ligarVer();
  el(el('email').value ? 'senha' : 'email').focus();
  dlg.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    if (!db) return msg('Ainda conectando com a nuvem. Tente de novo em instantes.');
    const email = el('email').value.trim(), password = el('senha').value, b = el('ok');
    b.disabled = true; msg('Entrando…', true);
    provouSenha = true;                       // o aviso de "entrou" pode chegar antes da resposta
    const {data, error} = await db.auth.signInWithPassword({email, password}).catch(error => ({error}));
    if (error) { provouSenha = false; b.disabled = false; msg(traduzir(error)); el('senha')?.select(); return; }
    gravar(K_EMAIL, email);
    seguir(data.session);
  };
  el('esqueci').onclick = async () => {
    if (!db) return msg('Ainda conectando com a nuvem. Tente de novo em instantes.');
    const email = el('email').value.trim();
    if (!el('email').checkValidity()) { msg('Escreva o seu e-mail primeiro.'); el('email').focus(); return; }
    msg('Enviando…', true);
    const {error} = await db.auth.resetPasswordForEmail(email, {redirectTo: location.origin + location.pathname}).catch(error => ({error}));
    if (error) return msg(traduzir(error));
    gravar(K_EMAIL, email);
    msg('Link enviado. Abra o e-mail neste aparelho para criar outra senha.', true);
  };
}

function telaSenhaNova(aoSalvar, cancelar) {
  desenhar('senha', `<p>Crie a sua nova senha, com 8 letras e números ou mais. Ela vale para todos os seus apps.</p>
    <form><input type="email" autocomplete="username" value="${limpo(ler(K_EMAIL) || '')}" hidden>
      ${campoSenha('nova', 'Nova senha', 'new-password')}
      ${campoSenha('nova2', 'Repita a senha', 'new-password')}
      <button class="ac-bt" id="ac-ok">Salvar senha</button></form>
    <p class="ac-msg" id="ac-msg" role="status"></p>${cancelar ? '<button type="button" class="ac-link" id="ac-cancelar">Cancelar</button>' : ''}`);
  ligarVer(); el('nova').focus();
  if (cancelar) el('cancelar').onclick = liberar;
  dlg.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const a = el('nova').value;
    if (a.length < 8) return msg('Use pelo menos 8 letras e números.');
    if (a !== el('nova2').value) return msg('As duas senhas estão diferentes.');
    el('ok').disabled = true; msg('Salvando…', true);
    const {error} = await db.auth.updateUser({password: a}).catch(error => ({error}));
    if (error) { el('ok').disabled = false; return msg(traduzir(error)); }
    aoSalvar();
  };
}

// Teclado de números, usado para digitar e para criar o PIN
let digitado = '', aoCompletar = null, ocupado = false;
function telaTeclas(nome, texto, completar, link) {
  digitado = ''; aoCompletar = completar; ocupado = false;
  desenhar(nome, `<p id="ac-txt" aria-live="polite">${limpo(texto)}</p>
    <div class="ac-pontos" id="ac-pontos" role="img" aria-label="0 de 4 números digitados"><i></i><i></i><i></i><i></i></div>
    <p class="ac-msg" id="ac-msg" role="alert"></p>
    <div class="ac-teclas">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(n => `<button type="button" data-t="${n}">${n}</button>`).join('')}<button type="button" data-t="apagar" aria-label="Apagar o último número">⌫</button></div>
    ${link ? `<button type="button" class="ac-link" id="ac-link">${limpo(link[0])}</button>` : ''}${nome === 'pin' && !link?.[2] ? '<button type="button" class="ac-link" id="ac-sair">Sair da conta</button>' : ''}`);
  if (el('sair')) el('sair').onclick = () => sairDaConta();
  dlg.querySelectorAll('[data-t]').forEach(b => b.onclick = () => tecla(b.dataset.t));
  if (link) el('link').onclick = link[1];
  const cx = dlg.querySelector('.ac-cx'); cx.tabIndex = -1; cx.focus();      // sem tecla marcada: Enter não digita nada
}
function pontos() {
  const p = el('pontos'); if (!p) return;
  [...p.children].forEach((i, n) => i.classList.toggle('cheio', n < digitado.length));
  p.setAttribute('aria-label', `${digitado.length} de 4 números digitados`);
}
async function tecla(t) {
  if (ocupado || !el('pontos')) return;
  if (t === 'apagar') { digitado = digitado.slice(0, -1); return pontos(); }
  if (digitado.length >= 4) return;
  if (!digitado) msg('');
  digitado += t; pontos();
  if (digitado.length < 4) return;
  ocupado = true;
  const pin = digitado;
  await new Promise(ok => setTimeout(ok, 120));      // deixa ver o quarto ponto
  try { await aoCompletar(pin); } catch (e) { recusar('Não deu certo: ' + e.message); }
}
function recusar(texto) {
  digitado = ''; ocupado = false; pontos(); msg(texto);
  const p = el('pontos'); if (p) { p.classList.remove('errado'); void p.offsetWidth; p.classList.add('errado'); }
}
function teclado(e) {
  if (!el('pontos') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[0-9]$/.test(e.key)) { e.preventDefault(); if (!e.repeat) tecla(e.key); }
  else if (e.key === 'Backspace') { e.preventDefault(); tecla('apagar'); }
}

// Pede o PIN. certo = o que fazer quando acertar; cancelar = mostra o botão Cancelar no lugar de "Esqueci o PIN"
function telaPin(certo = liberar, cancelar) {
  telaTeclas('pin', cancelar ? 'Digite o seu PIN atual' : 'Digite o seu PIN', async pin => {
    const g = lerPin();
    if (!g) return esquecer('Entre de novo com a sua senha.');
    // Conta a tentativa antes de conferir: fechar o app no meio não dá tentativas de graça
    g.erros = (g.erros || 0) + 1; gravar(K_PIN, JSON.stringify(g));
    if (await embaralhar(pin, g.sal) === g.hash) { g.erros = 0; gravar(K_PIN, JSON.stringify(g)); return certo(); }
    const faltam = MAX_ERROS - g.erros;
    if (faltam <= 0) return esquecer(`PIN errado ${MAX_ERROS} vezes. Entre com a sua senha.`);
    recusar(faltam === 1 ? 'PIN errado. Falta 1 tentativa.' : `PIN errado. Faltam ${faltam} tentativas.`);
  }, cancelar ? ['Cancelar', liberar, true] : ['Esqueci o PIN', () => esquecer('Entre com a senha para criar outro PIN.')]);
}

function telaCriarPin(usuario, cancelar) {
  const link = cancelar ? ['Cancelar', liberar] : null;
  telaTeclas('criar', 'Crie um PIN de 4 números para este aparelho', async pin => {
    if (/^(\d)\1{3}$/.test(pin) || '0123456789 9876543210'.includes(pin)) return recusar('Muito fácil de adivinhar. Escolha outro.');
    telaTeclas('criar', 'Digite o mesmo PIN de novo', async pin2 => {
      if (pin2 !== pin) { telaCriarPin(usuario, cancelar); return recusar('Os PINs ficaram diferentes. Comece de novo.'); }
      await guardarPin(pin, usuario);
      liberar();
      op.avisar?.('PIN guardado neste aparelho');
    }, link);
  }, link);
}

// Esqueceu o PIN ou errou demais: sai da conta neste aparelho (os dados na nuvem ficam)
function esquecer(aviso) { tirar(K_PIN); return sairDaConta(aviso); }

// Sair: só neste aparelho. O PIN continua valendo para quando a mesma conta entrar de novo com a senha
async function sairDaConta(aviso = '') {
  telaEspera('Saindo…');
  try { await Promise.race([op.antesDeSair?.(), new Promise(ok => setTimeout(ok, 4000))]); } catch {}
  try { await Promise.race([db?.auth.signOut({scope: 'local'}), new Promise(ok => setTimeout(ok, 3000))]); } catch {}
  tirar(chaveSessao()); tirarCopias();
  try { sessionStorage.setItem('acesso-aviso', aviso); } catch {}
  location.reload();      // recomeça do zero: nada dos dados fica na memória
}

// Entrou na nuvem (ou já estava): o que falta?
function seguir(sessao) {
  const usuario = sessao?.user?.id; if (!usuario) return;
  if (sessao.user.email) gravar(K_EMAIL, sessao.user.email);
  if (trocandoSenha) {
    if (tela !== 'senha') telaSenhaNova(() => { trocandoSenha = false; provouSenha = true; seguir(sessao); });
    return;
  }
  let g = lerPin();
  if (g && g.usuario !== usuario) { tirar(K_PIN); g = null; }     // o PIN era de outra conta
  if (provouSenha) { if (tela !== 'criar') g ? liberar() : telaCriarPin(usuario); return; }
  if (g) { if (['espera', 'falha', 'login'].includes(tela)) telaPin(); return; }
  // Já estava conectado de antes, mas sem PIN neste aparelho: confirma a senha uma vez
  if (tela !== 'login') telaLogin();
}

const Acesso = window.Acesso = {
  get travado() { return travado; },

  // opcoes: nome, frase, logo (texto ou <img>), url (do Supabase), cores {ac1, ac2, ac3, ac-bt, ac-bt2}, avisar(texto)
  iniciar(opcoes) {
    op = opcoes;
    if (!op.url) return;                                      // sem nuvem não há conta: o app abre direto
    if (lerPin() && temSessao() && !trocandoSenha) telaPin(); // com PIN, nem espera a internet
    else telaEspera();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { saiuEm = Date.now(); return; }
      if (!travado && saiuEm && Date.now() - saiuEm > VOLTA_MIN * 60000 && lerPin()) telaPin();
      saiuEm = 0;
    });
  },

  // O app chama assim que cria a conexão com o Supabase
  ligar(cliente) {
    if (!op.url) return;
    db = cliente;
    // Fora da "vez" do Supabase (setTimeout): chamar a nuvem dentro do aviso dele trava tudo
    db.auth.onAuthStateChange((evento, sessao) => setTimeout(() => {
      if (evento === 'PASSWORD_RECOVERY') trocandoSenha = true;
      if (sessao) { if (evento !== 'TOKEN_REFRESHED' && evento !== 'USER_UPDATED') seguir(sessao); return; }
      if (evento === 'INITIAL_SESSION' && temSessao()) {      // tem entrada guardada, mas sem internet para renovar
        if (tela !== 'pin' && travado) telaFalha('Sem internet para entrar pela primeira vez neste aparelho.');
        return;
      }
      if (tela === 'login' || (tela === 'espera' && evento === 'SIGNED_OUT')) return;
      let aviso = linkVencido ? 'O link do e-mail venceu ou já foi usado. Peça outro.' : '';
      try { aviso = sessionStorage.getItem('acesso-aviso') || aviso; sessionStorage.removeItem('acesso-aviso'); } catch {}
      telaLogin(aviso);
    }, 0));
  },

  // Não deu para conectar com a nuvem
  falhou(texto) { if (travado && tela === 'espera') telaFalha(texto); },

  sair: () => sairDaConta(),

  // Janela da conta, aberta pelo botão Sair no cabeçalho dos três apps
  menu() {
    estilo();
    const d = Object.assign(document.createElement('dialog'), {id: 'ac-menu'});
    d.setAttribute('aria-label', 'Conta');
    d.innerHTML = `<h2>Sair ou travar</h2><p>Conectado como ${limpo(ler(K_EMAIL) || '')}</p><div>
      <button type="button" class="ac-sair" data-m="sair">Sair da conta</button>
      <button type="button" data-m="travar">Só travar (volta com o PIN)</button>
      <button type="button" data-m="trocarPin">Trocar o PIN</button>
      <button type="button" data-m="trocarSenha">Trocar a senha</button>
      <button type="button" data-m="">Cancelar</button></div>`;
    d.onclick = e => { const b = e.target.closest('[data-m]'); if (!b && e.target !== d) return; d.close(); if (b?.dataset.m) Acesso[b.dataset.m](); };
    d.onclose = () => d.remove();
    document.body.appendChild(d); d.showModal();
  },

  travar() { if (lerPin()) telaPin(); },
  trocarPin() { const g = lerPin(); if (g) telaPin(() => telaCriarPin(g.usuario, true), true); },
  trocarSenha() { if (lerPin()) telaPin(() => telaSenhaNova(() => { liberar(); op.avisar?.('Senha trocada'); }, true), true); }
};
})();
