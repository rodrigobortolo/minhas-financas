// App para celular (PWA): registra o service worker e cuida do botão "📲 Instalar app".
// Android/Chrome/Edge: o navegador mostra a própria janela de instalação.
// iPhone/iPad (Safari): não existe janela automática, então o app explica o passo a passo.
(function(){
const botao = $('instalar');
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let pedido = null;   // o convite de instalação guardado (Chrome/Edge)

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// No iPhone o botão aparece sempre (até instalar); nos outros, quando o navegador oferece
botao.hidden = instalado() || !ios;

addEventListener('beforeinstallprompt', e => { e.preventDefault(); pedido = e; botao.hidden = false; });
addEventListener('appinstalled', () => { pedido = null; botao.hidden = true; U.toast('App instalado! Procure "Finanças" na tela inicial.'); });

botao.addEventListener('click', async () => {
  if (pedido) {
    pedido.prompt();
    const r = await pedido.userChoice.catch(() => null);
    if (r && r.outcome === 'accepted') botao.hidden = true;
    pedido = null;
    return;
  }
  $('inst-ios').hidden = !ios;
  $('inst-outro').hidden = ios;
  $('dlg-instalar').showModal();
});
})();
