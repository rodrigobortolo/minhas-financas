// Onde as finanças ficam guardadas.
//
// Tudo é guardado como "itens" com um tipo: conta, cartao, categoria, lanc (lançamento),
// recorrente, orcamento, meta, invest e dicionario. Cada item é um objeto: {id, tipo, ...dados}.
//
// PERFIS: cada perfil é um "caderno" separado (ex.: Controle Novo e Controle Real).
// Banco.lista tem só os itens do perfil aberto. A lista de perfis fica em Banco.perfis.
//
// Modo "nuvem" (js/config.js preenchido): os itens vêm do Supabase. Só quem entrou vê,
// e cada conta só enxerga as próprias finanças. Uma cópia fica no navegador para abrir rápido.
// Modo "local" (config vazio): tudo fica só neste navegador (localStorage), uma chave por perfil.
{
const PERFIS = 'financas-perfis';            // [{id, nome}]
const ATUAL = 'financas-perfil-atual';       // id do perfil aberto
const LOCAL = id => 'financas-local-' + id;  // itens de um perfil
const ANTIGO = 'financas-local';             // onde tudo ficava antes dos perfis (v1.5)
const CACHE = 'financas-nuvem-cache';
// Caracteres invisíveis de controle (o PDF do Inter traz o \u0000): a nuvem recusa. Viram espaço.
const CONTROLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, TEM_CONTROLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;
function limparTexto(v) {
  if (typeof v === 'string') return TEM_CONTROLE.test(v) ? v.replace(CONTROLE, ' ').replace(/ {2,}/g, ' ').trim() : v;
  if (Array.isArray(v)) return v.map(limparTexto);
  if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = limparTexto(v[k]); return o; }
  return v;
}
window.limparTexto = limparTexto;
const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js';
const TABELA = 'financas';
const POR_VEZ = 500;
const PRIMEIRO = {id: 'p1', nome: 'Controle Novo'};

const ler = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const lerTxt = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };

let db = null, aoMudar = () => {};
// As gravações na nuvem vão uma de cada vez, na ordem em que foram feitas
let fila = Promise.resolve();
// O "passe" da nuvem (JWT) vale 1 hora e o Supabase renova sozinho. Com o computador dormindo ou a aba parada,
// a renovação pode não acontecer e a nuvem responde "JWT expired". Aqui o app renova o passe e tenta de novo, uma vez.
const expirou = e => /jwt expired|invalid jwt|jwt.*expir|token.*expir|PGRST30[13]/i.test(String(e?.message || e));
async function renovar() {
  if (!db) return;
  const {error} = await db.auth.refreshSession();
  if (error) throw new Error('a sua entrada na nuvem expirou: em Ajustes → Dados toque em Sair e entre de novo');
}
async function comSessao(tarefa) {
  try { return await tarefa(); }
  catch (e) { if (!expirou(e)) throw e; await renovar(); return await tarefa(); }
}
// Passe perto de vencer (menos de 2 minutos)? Renova antes de usar
async function garantirSessao() {
  if (!db) return;
  try { const {data} = await db.auth.getSession(); const exp = data?.session?.expires_at; if (exp && exp * 1000 - Date.now() < 120000) await renovar(); } catch {}
}
const naFila = tarefa => (fila = fila.then(() => comSessao(tarefa), () => comSessao(tarefa)));

function carregarLib() {
  return window.supabase ? Promise.resolve() : new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = LIB; s.onload = ok; s.onerror = () => erro(new Error('não consegui carregar o Supabase'));
    document.head.appendChild(s);
  });
}

function traduzir(e) {
  const m = String(e?.message || e);
  if (/row-level security|permission denied|42501/i.test(m)) return new Error('esta conta não tem permissão para gravar');
  if (/Failed to fetch|NetworkError/i.test(m)) return new Error('sem internet: tente de novo quando a conexão voltar');
  if (/column .*perfil/i.test(m)) return new Error('a tabela da nuvem ainda não tem perfis: rode o supabase/financas.sql de novo (veja o README)');
  return e instanceof Error ? e : new Error(m);
}

const Banco = window.Banco = {
  modo: 'local',
  lista: [],
  perfis: [],      // [{id, nome}]
  perfil: '',      // id do perfil aberto
  usuario: null,   // e-mail de quem entrou
  pronto: false,   // já tentou carregar
  erro: '',

  // Itens de um tipo. Ex.: Banco.de('conta')
  de(tipo) { return this.lista.filter(x => x.tipo === tipo); },
  pegar(id) { return this.lista.find(x => x.id === id); },
  // No modo nuvem só dá para ver e mexer depois de entrar
  podeUsar() { return this.modo === 'local' || !!this.usuario; },
  nomePerfil(id = this.perfil) { return this.perfis.find(p => p.id === id)?.nome || ''; },

  // Uma linha da tabela da nuvem
  _linha(x, perfil = this.perfil) { const {id, tipo, ...d} = limparTexto(x); return {id, tipo, perfil, d, atualizado_em: new Date().toISOString()}; },

  async iniciar(callback) {
    aoMudar = callback;
    const cfg = window.NUVEM || {};
    if (!cfg.url || !cfg.chave) {
      // Primeira vez com perfis: o que existia vira o perfil "Controle Novo"
      this.perfis = ler(PERFIS) || [];
      if (!this.perfis.length) {
        this.perfis = [{...PRIMEIRO}];
        const antigos = ler(ANTIGO);
        if (antigos) gravar(LOCAL(PRIMEIRO.id), antigos);
        gravar(PERFIS, this.perfis);
      }
      this.perfil = this.perfis.some(p => p.id === lerTxt(ATUAL)) ? lerTxt(ATUAL) : this.perfis[0].id;
      this.lista = ler(LOCAL(this.perfil)) || [];
      this.pronto = true;
      return aoMudar();
    }
    this.modo = 'nuvem';
    // Abre logo com a última cópia deste aparelho e depois atualiza pela nuvem
    const cache = ler(CACHE);
    if (cache?.lista) { this.lista = cache.lista; this.usuario = cache.usuario; this.perfis = cache.perfis || []; this.perfil = cache.perfil || ''; }
    aoMudar();
    try {
      await carregarLib();
      db = supabase.createClient(cfg.url, cfg.chave);
      Acesso.ligar(db);      // a tela de abertura cuida de senha e PIN (js/acesso.js)
      const {data, error} = await db.auth.getSession();
      if (!data.session && error) throw error;      // sem internet para renovar: fica com a cópia deste aparelho
      this.usuario = data.session?.user?.email || null;
      db.auth.onAuthStateChange((ev, sessao) => {
        if (!sessao && ev !== 'SIGNED_OUT') return;
        const antes = this.usuario;
        this.usuario = sessao?.user?.email || null;
        if (antes !== this.usuario) this.usuario ? this.atualizar().catch(() => {}) : this.esquecer();
      });
      if (this.usuario) await this.atualizar(); else this.esquecer();
    } catch (e) { this.erro = 'Sem conexão com a nuvem: ' + traduzir(e).message; Acesso.falhou(this.erro); }
    this.pronto = true;
    aoMudar();
  },

  // Nuvem: baixa a lista de perfis e os itens do perfil aberto (de 1000 em 1000, o máximo por pedido)
  // Voltou para a aba (ou o computador acordou): renova o passe da nuvem se estiver vencendo
  async acordar() { if (this.modo === 'nuvem') await garantirSessao(); },

  async atualizar() {
    await garantirSessao();
    if (this.modo !== 'nuvem' || !this.usuario) return;
    await fila.catch(() => {});
    const {data: ps, error: e1} = await comSessao(async () => { const r = await db.from(TABELA).select('id,d').eq('tipo', 'perfil').order('id'); if (r.error && expirou(r.error)) throw r.error; return r; });
    if (e1) throw traduzir(e1);
    this.perfis = ps.map(r => ({id: r.id, nome: r.d.nome}));
    if (!this.perfis.length) {
      // Primeira vez com perfis: as linhas antigas já estão no perfil p1 (padrão da coluna)
      this.perfis = [{...PRIMEIRO}];
      await this._salvarPerfis();
    }
    if (!this.perfis.some(p => p.id === this.perfil)) this.perfil = this.perfis.some(p => p.id === lerTxt(ATUAL)) ? lerTxt(ATUAL) : this.perfis[0].id;
    const todos = [];
    for (let de = 0; ; de += 1000) {
      const {data, error} = await comSessao(async () => { const r = await db.from(TABELA).select('id,tipo,d').eq('perfil', this.perfil).neq('tipo', 'perfil').order('id').range(de, de + 999); if (r.error && expirou(r.error)) throw r.error; return r; });
      if (error) throw traduzir(error);
      todos.push(...data);
      if (data.length < 1000) break;
    }
    this.lista = todos.map(r => ({...r.d, id: r.id, tipo: r.tipo}));
    this.erro = '';
    this.guardar();
    aoMudar();
  },

  // Insere ou atualiza vários itens de uma vez (um item também vale)
  async salvar(itens, perfil = this.perfil) {
    itens = [].concat(itens).filter(Boolean);
    if (!itens.length) return;
    if (!this.podeUsar()) throw new Error('entre na sua conta primeiro');
    if (this.modo === 'nuvem') {
      for (let i = 0; i < itens.length; i += POR_VEZ) {
        const parte = itens.slice(i, i + POR_VEZ).map(x => this._linha(x, perfil));
        await naFila(async () => { const {error} = await db.from(TABELA).upsert(parte); if (error) throw traduzir(error); });
      }
    }
    if (perfil !== this.perfil) {   // gravando em outro perfil (ao criar um perfil novo)
      if (this.modo === 'local') { const outro = ler(LOCAL(perfil)) || []; const m = new Map(outro.map(x => [x.id, x])); for (const x of itens) m.set(x.id, x); if (!gravar(LOCAL(perfil), [...m.values()])) throw new Error('o navegador não deixou guardar (espaço cheio?)'); }
      return;
    }
    const porId = new Map(this.lista.map(x => [x.id, x]));
    for (const x of itens) porId.set(x.id, U.copia(x));
    this.lista = [...porId.values()];
    this.guardar();
  },

  // Apaga um ou vários itens pelo id
  async apagar(ids) {
    ids = [].concat(ids).filter(Boolean);
    if (!ids.length) return;
    if (!this.podeUsar()) throw new Error('entre na sua conta primeiro');
    if (this.modo === 'nuvem') {
      for (let i = 0; i < ids.length; i += POR_VEZ) {
        const parte = ids.slice(i, i + POR_VEZ);
        await naFila(async () => { const {error} = await db.from(TABELA).delete().in('id', parte); if (error) throw traduzir(error); });
      }
    }
    const fora = new Set(ids);
    this.lista = this.lista.filter(x => !fora.has(x.id));
    this.guardar();
  },

  guardar() {
    if (this.modo === 'nuvem') gravar(CACHE, {usuario: this.usuario, lista: this.lista, perfis: this.perfis, perfil: this.perfil});
    else if (!gravar(LOCAL(this.perfil), this.lista)) this.erro = 'O navegador não deixou guardar os dados (espaço cheio?)';
  },

  // ---------- Perfis ----------
  async _salvarPerfis() {
    if (this.modo === 'nuvem') {
      const linhas = this.perfis.map(p => ({id: p.id, tipo: 'perfil', perfil: p.id, d: {nome: p.nome}, atualizado_em: new Date().toISOString()}));
      await naFila(async () => { const {error} = await db.from(TABELA).upsert(linhas); if (error) throw traduzir(error); });
    } else gravar(PERFIS, this.perfis);
  },

  // Abre outro perfil
  async trocarPerfil(id) {
    if (!this.perfis.some(p => p.id === id) || id === this.perfil) return;
    try { localStorage.setItem(ATUAL, id); } catch {}
    this.perfil = id;
    if (this.modo === 'local') { this.lista = ler(LOCAL(id)) || []; aoMudar(); }
    else { this.lista = []; aoMudar(); await this.atualizar(); }
  },

  // Cria um perfil novo com os itens iniciais (categorias, contas… copiados de outro perfil)
  async criarPerfil(nome, itensIniciais = []) {
    const p = {id: U.novoId('p'), nome};
    this.perfis.push(p);
    await this._salvarPerfis();
    await this.salvar(itensIniciais, p.id);
    return p;
  },

  async renomearPerfil(id, nome) {
    const p = this.perfis.find(x => x.id === id);
    if (!p) return;
    p.nome = nome;
    await this._salvarPerfis();
    this.guardar();
  },

  // Apaga um perfil e todos os dados dele (não pode ser o aberto)
  async apagarPerfil(id) {
    if (id === this.perfil) throw new Error('abra outro perfil antes de apagar este');
    if (this.modo === 'nuvem') {
      await naFila(async () => { const {error} = await db.from(TABELA).delete().eq('perfil', id); if (error) throw traduzir(error); });
      await naFila(async () => { const {error} = await db.from(TABELA).delete().eq('id', id); if (error) throw traduzir(error); });
    } else { try { localStorage.removeItem(LOCAL(id)); } catch {} }
    this.perfis = this.perfis.filter(p => p.id !== id);
    await this._salvarPerfis();
  },

  // Itens de outro perfil (para copiar categorias e contas ao criar um perfil)
  async itensDoPerfil(id) {
    if (id === this.perfil) return this.lista;
    if (this.modo === 'local') return ler(LOCAL(id)) || [];
    const todos = [];
    for (let de = 0; ; de += 1000) {
      const {data, error} = await db.from(TABELA).select('id,tipo,d').eq('perfil', id).neq('tipo', 'perfil').range(de, de + 999);
      if (error) throw traduzir(error);
      todos.push(...data);
      if (data.length < 1000) break;
    }
    return todos.map(r => ({...r.d, id: r.id, tipo: r.tipo}));
  },

  // Ao sair, apaga a cópia deste aparelho: dinheiro é assunto particular
  esquecer() {
    try { localStorage.removeItem(CACHE); } catch {}
    this.lista = []; this.usuario = null;
    aoMudar();
  },

  async sair() { await db.auth.signOut(); this.esquecer(); }
};
}
