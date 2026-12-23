# 💰 Minhas Finanças

Controle financeiro pessoal feito em HTML, CSS e JavaScript puro, sem frameworks.
Projeto de estudo.

## Como usar

- **No computador:** dê dois cliques em `index.html` (os dados ficam só naquele navegador).
- **Na internet:** publique a pasta pelo GitHub Pages (Settings → Pages → branch `main`, pasta `/ (root)`).

Na primeira vez o app cria as categorias padrão e a conta **Carteira**. Depois:

1. **⚙️ Ajustes → Contas → ＋ Conta**: cadastre a conta do banco com o **saldo de hoje** (o que o banco mostra).
2. **⚙️ Ajustes → Cartões de crédito → ＋ Cartão**: nome, **dia do fechamento** e **dia do vencimento** (e o limite, se quiser).
3. Toque em **＋** a cada gasto ou entrada. No computador, a tecla **N** também abre.

## O que ele faz

- **Início**: botões Todas / Inter / Nubank para ver tudo ou só uma conta (o cartão conta junto com a conta que paga a fatura);
  entradas, saídas e sobra do mês; contas a pagar dos próximos 30 dias (com ✓ Paguei e 💳 Pagar);
  saldo de cada conta e o previsto para o fim do mês; gastos por categoria (toque para ver os lançamentos);
  orçamento; entradas e saídas dos últimos 6 meses; metas.
- **Lançamentos**: no topo, uma faixa que fica presa ao rolar mostra o extrato do mês, como na planilha:
  saldo inicial, entrou, saiu e saldo final (de uma conta, escolhida no filtro, ou de todas). Cada dia mostra o saldo no fim do dia.
  Esses saldos contam só o que já foi pago ou recebido; embaixo aparece o que falta e o saldo previsto (que é o da planilha).
  Botões: **📍 Hoje** (rola até o dia de hoje), **ordem** (mais recentes ou mais antigos primeiro) e **☰ Compacto**
  (uma linha por lançamento). A ordem e o modo compacto ficam guardados no navegador.
  Despesa, receita ou transferência entre contas. Busca em todos os meses, filtros por tipo,
  categoria, conta/cartão e "só a pagar". A categoria é adivinhada pelos lançamentos antigos com a descrição parecida.
- **Parcelas**: "TV, R$ 2.000 em 10x" cria uma parcela em cada fatura (os centavos que sobram vão na 1ª).
  Para uma compra antiga, use "Começa na parcela" com a data da parcela atual.
- **Repete todo mês**: aluguel, salário, assinaturas. O app cria o mês atual e o próximo como "a pagar".
  Ao editar dá para mudar também os meses seguintes; ao apagar, parar de repetir. A lista fica em Ajustes.
- **Cartões**: cada compra cai sozinha na fatura certa pelo dia do fechamento. Fatura aberta, fechada, paga ou vencida;
  limite usado e disponível (contando parcelas futuras); **Pagar fatura** (pode ser só uma parte).
- **Orçamento**: limite por categoria, igual todo mês. Barras ✓ / ! (80%) / ✕ (passou) e aviso ao lançar um gasto.
  "✨ Sugerir pela média" preenche com a média dos 3 meses anteriores.
- **Carteira na B3** (em Metas): importe a Movimentação e a Posição baixadas de investidor.b3.com.br. Toque num ativo para ver
  **Compras** (cada compra comparada com o preço de hoje) e **E se…** (se a cota for a tal preço, se comprar mais cotas; nada é gravado).
  Cada Posição importada fica guardada, para comparar depois.
  **💰 Tenho um valor para investir**: escreva o valor e as suas metas por classe; o app calcula quanto falta em cada uma e você escolhe os ativos.
- **Metas**: "Viagem, R$ 6.000 até julho": mostra quanto guardar por mês. Investimentos ligados à meta contam nela.
- **Investimentos**: aplicar, resgatar (pode tirar ou pôr numa conta) e **↻ Saldo** com o valor que o banco mostra.
  A diferença entre o saldo e o que foi aplicado é o rendimento.
- **Importar extrato** (CSV ou OFX): prévia com categoria adivinhada; repetidos e pagamentos de fatura vêm desmarcados.
- **Excel**: exporta todos os lançamentos (e um resumo por mês). Dá para editar e importar de volta: a coluna
  "ID (não altere)" atualiza em vez de duplicar; linhas sem ID viram lançamentos novos.
- **JSON**: cópia de segurança completa (contas, cartões, metas...). Importar junta com o que já existe.
- **Cores por conta**: cada conta e cartão tem uma cor (Inter laranja e Nubank roxo sozinhos, pelo nome; as outras em Ajustes).
- **Desfazer** depois de salvar, apagar ou importar. App para celular que abre sem internet.

### Regras que vale saber

- **Cartão conta no mês da fatura** (quando o dinheiro sai de verdade). Uma compra em 20/12 num cartão que fecha
  dia 15 aparece em janeiro (ou fevereiro, se vencer no mês seguinte ao fechamento).
- Compra **no dia do fechamento ou depois** vai para a fatura seguinte. Se o seu banco fizer diferente, troque a
  fatura no formulário.
- **Pagar a fatura não é gasto**: os gastos são as compras, uma por uma. Transferências também não contam.
- Estorno no cartão: lance uma **Receita** no cartão (diminui a fatura).

## Estrutura

```
index.html           estrutura e aparência (o CSS fica junto de cada parte da página)
js/versao.js         número da versão, data e novidades
js/config.js         endereço e chave pública da nuvem (Supabase), sem e-mail
js/acesso.js         tela de abertura: e-mail e senha na primeira vez, depois PIN de 4 números (o mesmo arquivo nos três apps)
js/util.js           dinheiro, datas, meses, fatura do cartão, aviso com Desfazer
js/banco.js          onde os dados ficam: nuvem (Supabase) ou só no navegador
js/calculos.js       saldos, resumo do mês, faturas, orçamento, metas, investimentos, parcelas, recorrentes
js/dialogo.js        a janela usada por todos os formulários
js/graficos.js       gráfico de categorias e dos 6 meses (feitos à mão)
js/inicio.js         aba Início
js/lancamentos.js    aba Lançamentos e o formulário de lançamento
js/cartoes.js        aba Cartões, pagar fatura e cadastro do cartão
js/orcamento.js      aba Orçamento
js/metas.js          aba Metas (metas e investimentos)
js/ajustes.js        aba Ajustes em três grupos (Meu dinheiro, Importar e guardar, Aplicativo) e a tela Entrar
js/importar.js       extrato CSV/OFX, Excel e JSON
js/planilha.js       lê a planilha antiga (abas = contas, meses lado a lado)
js/perfis.js         perfis: trocar, criar (copiando categorias, contas e dicionário), renomear, apagar
js/bancos.js         extratos do Inter (CSV) e do Nubank (OFX/CSV) em lote, com conferência de saldo
js/faturas.js        faturas do cartão em PDF (Nubank e Inter, com senha): lê as compras e confere com o total
js/regras.js         nome legível dos lançamentos e regras "quando o banco escrever X, mostre Y"
js/relatorios.js     aba Relatórios (período, ano a ano, categorias × período anterior, onde mais gastou, proventos)
js/carteira.js       Carteira na B3 (importar, preço médio, compras, simulador)
js/aporte.js         calculadora "Tenho um valor para investir" (metas por classe e divisão manual)
js/app.js            troca de abas e de mês, atalhos, começo de tudo
js/instalar.js       app para celular: botão "📲 Instalar app" e registro do service worker
js/vendor/           bibliotecas do Excel (SheetJS) e do PDF (pdf.js 3.11), carregadas só quando precisa
sw.js                service worker: guarda os arquivos para o app abrir sem internet
manifest.webmanifest nome, ícones e cores do app
icones/              ícones do app
supabase/financas.sql tabela e regras de segurança da nuvem
```

Os arquivos de `js/` são carregados **em ordem** (veja o fim do `index.html`): cada um pode usar o que foi criado
nos anteriores.

**Ao publicar uma versão nova:** aumente `numero` e `data` em `js/versao.js` (e escreva as novidades), troque o
`?v=...` dos `<script>` no fim do `index.html` pelo mesmo número e o nome do cache em `sw.js` (`financas-v1.23`).

### Como os dados são guardados

Tudo é uma lista de "itens", cada um com `id` e `tipo`:
`conta`, `cartao`, `categoria`, `lanc` (lançamento), `recorrente`, `orcamento`, `meta` e `invest`.
Um lançamento tem `natureza`: `despesa`, `receita`, `transf` (entre contas) ou `fatura` (pagamento de fatura).
Valores são sempre positivos; a natureza diz se entra ou sai. Datas são texto `AAAA-MM-DD`.

## Nuvem (Supabase) – para usar no celular e no computador

Pode usar o **mesmo projeto da estante e dos jogos**: a tabela é outra (`financas`).
Diferente dos jogos, **ninguém vê nada sem entrar**, e cada conta só enxerga as próprias finanças.

1. **SQL Editor** → cole o conteúdo de `supabase/financas.sql` → **Run**. (Aqui não precisa trocar e-mail.)
   Quem já tinha rodado antes da v1.6 roda de novo: ele acrescenta a coluna `perfil` sem apagar nada.
2. **Authentication → Sign In / Providers**: deixe **Allow new users to sign up** desligado
   (no projeto da estante já está). Assim ninguém cria conta no seu projeto.
3. **Authentication → URL Configuration → Redirect URLs** → **Add URL** →
   `https://rodrigobortolo.github.io/minhas-financas/`. Não mexa no *Site URL*.
4. Em `js/config.js`, preencha `url` e `chave` (os mesmos da estante). **Não coloque e-mail nesse arquivo**: ele é público.
5. Suba para o GitHub, abra o site e entre com e-mail e senha (a mesma conta da Minha Estante). Depois crie o PIN.
   Ainda não tem senha? Toque em **Esqueci a senha** e abra o link que chega no e-mail **no mesmo aparelho**.

### Senha e PIN

- O **PIN** (4 números) vale só no aparelho em que foi criado. É pedido ao abrir o app e ao voltar depois de 2 minutos fora.
- 5 PINs errados, ou **Esqueci o PIN**: sai da conta naquele aparelho e pede a senha.
- Os apps ficam no mesmo endereço (github.io): no mesmo navegador, a entrada e o PIN valem para os três.
- **Sair** (no cabeçalho): sai da conta só neste aparelho. Também dá para só travar, trocar o PIN ou a senha.
- O PIN protege contra quem pega o aparelho. Quem protege os dados na nuvem é a senha, com as regras do Supabase.

Ao **Sair**, a cópia guardada naquele aparelho é apagada.
Sem a nuvem configurada, o app funciona igual, mas os dados ficam só no navegador onde foram feitos
(para levar para outro aparelho: Ajustes → Cópia de segurança → Baixar; no outro, Ajustes → Planilha ou cópia de segurança → Importar).

Se você já usou o modo "só no navegador" e depois configurar a nuvem: antes, baixe o JSON; depois de entrar,
importe o JSON.

## Perfis

Cada perfil é um caderno separado, com as próprias contas, cartões, categorias, lançamentos, orçamento e metas.
O botão **📒** no topo troca de perfil; em **Ajustes → Perfis** dá para criar, renomear e apagar.
Ao criar, dá para copiar de outro perfil as categorias, as contas e os cartões (vazios, com as cores) e o
dicionário "descrição → categoria" (o que você já classificou ajuda a adivinhar as categorias no perfil novo).
Os dados que existiam antes dos perfis viraram o perfil **Controle Novo**.

## Extratos do Inter e do Nubank (vários arquivos de uma vez)

Em **Lançamentos → 🏦 Importar extratos** (ou Ajustes), escolha os arquivos ou a pasta inteira.

- **Inter**: use o **CSV** (traz o saldo de cada linha). O OFX do Inter vem sem o "Histórico" e é ignorado quando há CSV.
- **Nubank (conta)**: use o **OFX** (traz o saldo do fim de cada mês). O CSV também funciona, mas sem saldo para conferir.
- **Faturas do cartão em PDF** (Nubank e Inter): o app lê as compras de cada fatura e confere a soma com o total do banco.
  PDF com senha (o Inter tranca com os 6 primeiros números do CPF): o app pergunta e **não guarda** a senha.
  Pagamentos da fatura ficam de fora (já vêm do extrato da conta). A mesma fatura em PDF e em OFX/CSV entra uma vez só.
  Se um PDF não for reconhecido, aparece o botão **📋 Copiar o texto do PDF** para ensinar o formato novo.
- **Nubank (fatura do cartão)** também em OFX (vem junto do e-mail) ou CSV `date,title,amount`.
- **Nome legível**: na tela de importação, escreva um nome ("Mercado Dia") ao lado da descrição do banco; vira uma
  regra usada nas próximas importações. Ao abrir um lançamento importado, a descrição do banco aparece guardada e o
  nome pode ser trocado; "Usar nos parecidos" aplica em todos. As regras ficam em **Ajustes → Nomes e regras**.
- O app cria as contas, calcula o **saldo inicial** pelo arquivo e **confere o saldo** com o do banco
  (Inter dia a dia, Nubank mês a mês). Diferença (rendimento que o extrato não lista) pode virar "Ajuste de saldo".
- Cada linha do banco tem um identificador: importar de novo (ou períodos que se sobrepõem) **não duplica**.
- **Pagamento de fatura** (inclusive "Pagamento efetuado – Nubank" no Inter) vira pagamento do cartão, não gasto.
- **Aplicação / resgate** (Porquinho, CDB, LCI/LCA, fundos, poupança, B3) viram transferência para um investimento
  ("Renda fixa Inter", "Ações (B3)", "Caixinhas Nubank (RDB)", "Fundos Nubank"), que aparece em Metas → Investimentos. Use ↻ Saldo para anotar o valor real.
- Saída de uma conta e entrada na outra (mesmo valor, até 2 dias) = **transferência** entre as suas contas.
- "Crédito Evento B3" (proventos) vai para **Proventos**.

## Planilha antiga (uma aba por conta, meses lado a lado)

Em **Ajustes → Planilha ou cópia de segurança → Importar**, escolha a planilha. O app reconhece o formato:

- **Cada aba é uma conta** (Inter, Nubank…). Se a conta ainda não existe, é criada com o saldo inicial do 1º mês.
- **Cada mês é um bloco de 4 colunas**: Data | Valor | Descrição | Saldo, com a data do mês na linha de cima e o
  saldo inicial logo abaixo. Valor negativo = saiu, positivo = entrou. Linhas com valor 0 ou vazias são puladas; linha sem descrição entra como "Sem descrição".
- A tela de conferência avisa linhas sem descrição e datas fora do mês do bloco (ex.: 01/01/2027 no bloco de dezembro).
  Data fora do bloco passa para o mesmo dia no mês do bloco (caixinha marcada), para cada mês bater com a planilha;
  se a linha já tinha sido importada com a data antiga, a data é corrigida, sem duplicar.
- A coluna **Saldo** não é lida: o app faz a conta e mostra se o saldo final bate com a planilha (✓).
- **Fundo amarelo** = conta de todo mês. Vira "repete todo mês" com o valor e o dia do último mês
  (a mesma descrição duas vezes no mês, em dias diferentes, vira duas contas fixas).
- Descrição começando com **"Cartão"** ou **"Fatura"** = pagamento da fatura do cartão daquela conta
  (cria "Cartão Inter", "Cartão Nubank"…). As compras do cartão entram depois, pelo extrato da fatura (📥 Importar fatura).
- Antes de gravar, aparece a lista de descrições com a **categoria adivinhada** (códigos de ações e FIIs e o
  Porquinho vão para **Proventos**). Corrija as que ficaram sem categoria.
- Importar de novo a mesma planilha não duplica: linhas iguais (conta, data, valor e descrição) são puladas.

## Extrato do banco

No app ou site do banco, procure "Exportar extrato" ou "Baixar fatura". Prefira **OFX** (todo banco tem o mesmo
formato). O CSV também funciona quando tem colunas de data, descrição e valor (Nubank, Inter, C6 e outros).

- Conta: gastos vêm negativos. Fatura de cartão: gastos costumam vir positivos (o app percebe sozinho; dá para trocar).
- Linhas iguais às que já existem (mesma data e valor, ou mesmo identificador do banco) vêm desmarcadas.
- "Pagamento de fatura" vem desmarcado: registre com **Pagar fatura** na aba Cartões, para não contar duas vezes.
