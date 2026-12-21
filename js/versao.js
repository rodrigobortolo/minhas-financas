// Versão do app. Ao publicar uma versão nova:
//  1. aumente o número e a data aqui e escreva as novidades (a mais nova primeiro);
//  2. troque o ?v=... no fim do index.html pelo mesmo número;
//  3. troque o nome do cache em sw.js (financas-v1.21).
window.VERSAO = {
  numero: '1.21',
  data: '17/12/2026',
  novidades: [
    ['1.21', 'Nuvem: quando a entrada vence ("JWT expired", depois do computador dormir ou da aba ficar parada), o app renova sozinho e tenta salvar de novo; também renova ao voltar para a aba'],
    ['1.20', 'Início: saldo de hoje em destaque (com o previsto para o fim do mês, o saldo de cada conta e o investido) e botões − Despesa, ＋ Receita e Importar; entradas, saídas e sobra menores embaixo; contas a pagar compactas, uma linha cada, separadas em atrasadas, próximos 7 dias e depois, com o total e Ver todas; tela de abertura e de entrar com o logo'],
    ['1.19', 'Relatórios: filtro Um mês (com ‹ › e calendário) e De… até…; mês sozinho mostra o gasto de cada dia; novos quadros: fixos × variáveis, em que dia da semana gasta mais, maiores gastos um por um, saldo no fim de cada mês, próximos 6 meses (o que já está combinado) e em quantos meses sobrou dinheiro; "Onde mais gastou" abre os lançamentos só do período escolhido'],
    ['1.18', 'Carteira na B3: preço médio do jeito da Receita, quanto pagou, ganho ou perda no preço, retorno total (preço + proventos + vendas), yield on cost e resultado dos que vendeu (fundo incorporado leva o custo para o novo, ex. RBRF11 → RBRX11); tocar no título ordena; 📊 Estatísticas com totais, proventos dos últimos 24 meses, peso de cada classe e rankings'],
    ['1.17', 'Cartões: botão 📄 Ver PDF abre a fatura guardada no seu computador (pasta escolhida uma vez em Ajustes → Dados; nada vai para a internet; Chrome ou Edge no computador)'],
    ['1.16', 'Lançamentos: as linhas de hoje (ou do dia mais perto de hoje) ficam em destaque e a linha embaixo do mouse ganha foco; no modo Tabela, tocar no título da coluna ordena (data, descrição, categoria, conta, valor; de novo inverte); a coluna 📝 escondida não ocupa mais espaço; botão 📅 no cabeçalho para ir direto a qualquer mês e ano, com quantos lançamentos cada um tem'],
    ['1.15', 'Transferências e investimentos também ganham nome legível: campo Nome ao editar (ex.: Vencimento CDB Porquinho), Renomear em lote e regra do tipo Transferência / investimento, que vale nas próximas importações'],
    ['1.14', 'Contas que se repetem ficam criadas até dezembro do ano que vem (antes só até o mês seguinte); botão ＋ 12 meses em Ajustes e aviso no Início 3 meses antes de acabar; repetida com o mesmo valor e dia aparece com ⚠; repetir ao editar não confunde duas cobranças do mesmo nome em dias diferentes (dia 3 e dia 26)'],
    ['1.13', 'Regras com dia do mês e faixa de valor (mesmo texto do banco vira nomes diferentes: Flash - ADTO, Flash - PGTO); ✏️ Renomear em lote (procurar, marcar por dia e valor, dar o nome de uma vez e criar a regra); importar extrato junta a linha do banco com o que você lançou ou que se repete na conta (fica o seu nome e categoria, entra a descrição oficial e vira pago/recebido); modo Tabela com a coluna 📝 Observação (abre e fecha)'],
    ['1.12', 'Tema Oceano (azul, verde-água e verde) e Clássico em Ajustes; Ajustes com as partes fechadas (toque para abrir); editar um lançamento antigo e 🔁 repetir nos próximos meses (até um mês ou sempre), pulando os meses que já têm um igual; transferência de/para um 🐷 investimento (aplicação, resgate, vencimento de renda fixa); Relatórios: categoria abre os lançamentos do período inteiro, "Sem categoria" mostra só os sem categoria e há o botão ← Voltar; telas mais compactas'],
    ['1.11', 'Lançamentos e Cartões: novo modo ▦ Tabela (data na frente e colunas alinhadas: descrição, categoria, conta, valor); a conta escolhida no Início continua escolhida em Lançamentos (e o contrário); categorias e contas repetidas sem uso (como a segunda Carteira) são apagadas sozinhas'],
    ['1.10', 'Metas: nova parte Carteira na B3. Importe a Movimentação e a Posição baixadas da Área do Investidor da B3 (Excel) e veja ações, FIIs, renda fixa e Tesouro separados, com cotas, preço médio, quanto vale hoje, proventos de cada ativo, proventos por ano e o histórico completo de cada um'],
    ['1.9.16', 'Nuvem: tira os caracteres invisíveis que alguns PDFs do Inter trazem (a nuvem recusava a importação com "unsupported Unicode escape sequence")'],
    ['1.9.15', 'Nuvem ligada no site; importar a cópia (JSON) num perfil ainda sem lançamentos troca as categorias e a conta iniciais pelas da cópia (sem duplicar)'],
    ['1.9.14', 'Lançamentos: o pagamento de cada fatura que falta pagar aparece no dia do vencimento, com o valor e o botão ✓ Paguei, e entra no saldo previsto; faturas futuras não aparecem mais como pagas por um crédito errado (o crédito agora vem do que o PDF do banco mostra; pagamento de mês sem PDF fica nesse mês); estorno que o Inter abate na fatura anterior não deixa ela vencida'],
    ['1.9.13', 'Cartões: botão ☰ Compacto / ▤ Normal também nesta tela (antes só dava para voltar ao normal em Lançamentos)'],
    ['1.9.12', 'Lançamentos: gasto em vermelho com −; transferência, resgate, aplicação e pagamento de fatura com + verde quando o dinheiro entra na conta e − vermelho quando sai (entre duas contas suas fica sem sinal, a não ser que você escolha uma conta no filtro)'],
    ['1.9.11', 'Cartões começam recolhidos (toque para abrir; o app lembra quais você deixou abertos) e botão 📅 com todos os anos e meses para ir direto a uma fatura antiga; pagamentos do cartão Inter ficam na fatura que vencia naquele dia (antes iam para a do mês seguinte); investimento que resgatou mais do que aplicou mostra o excesso como rendimento, sem saldo negativo'],
    ['1.9.10', 'Importar fatura de novo corrige o que a versão anterior leu com o sinal trocado (desconto lido como compra): o errado sai e entra o certo'],
    ['1.9.9', 'Faturas: cada pagamento vai para a fatura certa pela lista de pagamentos do próprio PDF; pagamento a mais vira crédito na fatura seguinte; fatura só com estorno aparece como crédito; faturas antigas do Inter (2018–2020) sem ler o quadro de próximas parcelas; setas ‹ › andam mês a mês'],
    ['1.9.8', 'Cartões: parcelas que ainda vão vir (previstas pela última fatura em PDF, sem as antecipadas); pagamento que sobra (antecipação) vai para a próxima fatura que falta pagar; parcela do banco aparece na lista; fatura zerada não é erro; botão 🔧 Acertar faturas'],
    ['1.9.7', 'Importar fatura: mostra as compras que você já lançou à mão (ou que se repetem) e parecem iguais às do banco, para juntar num só; avisa o que você lançou e não está na fatura'],
    ['1.9.6', 'Cartões: botão 🔗 Ligar pagamentos às faturas (pagamento que entrou como despesa vira pagamento de fatura e vai para a fatura de mesmo valor); reconhece "Pagamento Fatura - NOME" e "Débito Automático Cartão" do Inter'],
    ['1.9.5', 'Faturas do Inter (2023 a 2026): ignora a linha do boleto, entende estorno de pagamento (débito automático cobrado duas vezes) e estorno que o Inter deixa fora do total'],
    ['1.9.4', 'Faturas do Inter: a conferência usa o "Total da sua fatura" (e não a simulação do pagamento mínimo); botão para salvar o texto dos PDFs'],
    ['1.9.3', 'Faturas novas do Inter em PDF: junta as palavras que o PDF guarda picadas e acha o total pela posição na página'],
    ['1.9.2', 'Fatura em PDF que não bate com o total: botão 📋 para copiar o texto e ajustar o leitor'],
    ['1.9.1', 'Cartões: o botão Importar faturas abre a janela que lê PDF (Inter e Nubank)'],
    ['1.9', 'Faturas do cartão em PDF (Nubank e Inter, pergunta a senha) conferidas com o total do banco; nome legível nos lançamentos com regras para os parecidos (Ajustes → Nomes e regras); nova aba Relatórios: resumo do período, ano a ano, entradas × saídas, categorias × período anterior, onde mais gastou e proventos'],
    ['1.8', 'Importação dos extratos: categorias agrupadas pela loja ou pessoa (e não pelo começo padrão do banco), melhor palpite para mercados'],
    ['1.7', 'Extratos do Nubank: caixinhas (RDB) e fundos do Nubank como investimento próprio, NuInvest em Proventos, descrições cortadas agrupadas juntas'],
    ['1.6', 'Perfis (Controle Novo e Controle Real) e importação dos extratos do Inter (CSV) e do Nubank (OFX/CSV) em lote: confere o saldo com o banco, transferências entre contas, pagamento de fatura, aplicações e resgates como investimento'],
    ['1.5', 'Início: ver todas as contas ou só uma; Lançamentos: botão 📍 Hoje, ordem das datas (recentes ou antigos primeiro) e modo compacto; caixa do mês com tamanho fixo'],
    ['1.4', 'Saldo da faixa e de cada dia conta só o que já foi pago ou recebido; o que falta aparece embaixo, com o saldo previsto'],
    ['1.3', 'Importação da planilha: data fora do bloco do mês passa para o mês do bloco (igual à planilha) e corrige a que já tinha sido importada'],
    ['1.2', 'Lançamentos: faixa presa no topo com saldo inicial, entrou, saiu e saldo final (e o saldo de cada dia), cores por conta (Inter laranja, Nubank roxo), importação lê linhas sem descrição e avisa datas fora do mês'],
    ['1.1', 'Importa a planilha antiga (uma aba por conta, meses lado a lado): amarelas viram contas de todo mês, pagamentos de cartão viram pagamento de fatura, categoria Proventos'],
    ['1.0', 'Contas, cartões com fatura, parcelas, contas que se repetem, orçamento por categoria, metas, investimentos, importar extrato (CSV e OFX), Excel, JSON e app para celular']
  ]
};
