# Apresentações executivas — contrato de produção e backlog

## Modalidades
- Automática: recálculo por operação autorizada, período e canal; narrativa determinística, componentes de motion reutilizáveis, sem depender de IA.
- Executiva: snapshot privado e versionado, produzido por agente após solicitação, nunca publicado automaticamente nem preenchido com fixtures. Estado indisponível até existir edição publicada. Separar gerar, revisar e publicar; manter histórico de versões. Não incluir dados de clientes no Git (repositório público).
- Preservar os roteiros Resultado e Acompanhamento Meli existentes. Usar os mesmos motores de dados, não criar métricas paralelas.

## Roteiro de resultados
1. Capa e principal conclusão; período, operação, última sincronização.
2. Resultado: receita bruta, cancelada e líquida conforme definição oficial, evolução absoluta e relativa, pedidos e ticket. Exaltar avanços reais, não maquiar perdas.
3. Meta: realizado, alvo, diferença e atingimento. Escopo explícito (marketplaces, venda direta ou total); não somar meta total e subconjunto. Ausência de canais cobertos impede concluir atingimento global.
4. Evolução histórica: semana contra semana de igual duração, mês contra mês calendário, ano anterior quando houver base; Black Friday dia 27 e semana 23–29/11/2026 como recortes independentes, compare dias equivalentes. Mostrar mês completo 01–30/11/2026, meses precedentes e tendência de 90 dias quando úteis. Não confundir evento com mês.
5. Canais: consolidado, contribuição em reais à variação, Mercado Livre em foco e demais canais disponíveis. Evitar dupla contagem de contas agrupadas.
6. Ações e promoções: cruzar planejamento, ativações efetivas, linha do tempo e resultados. Usar planejamento-resultados.ts, com grupo controle e efeito em p.p. quando houver base; sem controle, associação, não causalidade. Separar promoções aceitas, ativas e convite. Relâmpago: janela efetiva em horas, unidades, receita, estoque inicial/final, esgotamento e comparação equivalente somente se houver dado granular; não diluir em 14 dias.
7. Produtos: maiores contribuições positivas e negativas, curva ABC do período (documentar limiar e escopo), produtos em recuperação, SKU/conta sem estoque e cobertura em dias. Cruzar histórico de disponibilidade com vendas e timestamp do saldo; não inferir ruptura histórica de saldo atual. ERP e saldo canal não somar se compartilhados. Estimar exposição de receita com ritmo anterior e dias de ruptura verificados, rotular cenário, não perda comprovada.
8. Preço: tabela vigente na data, vitrine, preço médio pago, tarifa padrão/efetiva e redução em p.p., subsídio do canal separado. Exibir lucro/margem somente para operações explicitamente autorizadas e com custos completos; modo tabela de preço não pode renderizar margem, nem em anexos.
9. Programa vigente: próximos 7/14/30 dias; ações já planejadas com responsáveis, datas, estado, objetivo; promoções aceitas agendadas e em curso, início/fim, anúncios participantes, tarifa/rebate, preço e estoque. Convites pendentes em seção separada. Priorizar reposição antes de promoções e alertar conflito estoque/preço. Distinguir compromissos reais de recomendações novas.
10. Fechamento: 3 decisões prioritárias, responsável se registrado, prazo, evidência e indicador de sucesso. Anexo técnico com fontes, filtros e lacunas.

## Fontes e reaproveitamento
- src/lib/dados/vendas.ts e metas-planejamento.ts: vendas e metas por operação, canal e data.
- src/lib/dados/acompanhamento.ts, src/lib/acompanhamento/ponte.ts e gatilhos.ts: ponte de variação, causas candidatas, histórico, preço e saúde.
- src/lib/dados/planejamento-resultados.ts: ações e promoções; relâmpagos deliberadamente excluídos da janela padrão, requerem análise própria.
- src/lib/dados/automacoes.ts e src/lib/agenda-promocoes.ts: agenda, contagem de aceitos/agendados/ativos, prazo de aceite distinto de fim.
- src/lib/dados/estoques.ts: saldos, fonte, atualização, paginação (não usar só página inicial); cruzar histórico do motor de queda.
- docs/relatorios/metodo-operacional.md: definições, consistência, snapshots privados, limites.

## Motion e composição
Uma conclusão por cena, título editorial curto, texto principal até duas linhas, números grandes e eixo com unidade. Formato 16:9 adaptável. Sem cards repetidos, ícones decorativos, gradientes genéricos, parágrafos ou fundos excessivos. Cor de destaque funcional, neutros e contraste adequado. Gráficos não misturam unidades; escala honesta, sem animar um valor ausente como zero.
Passos: fato → comparação → evidência → decisão. Avanço manual e reversível; manter contexto entre passos. Contagem de número apenas uma vez, 450–750 ms; barras crescem a partir do zero, linha é desenhada cronologicamente, cascata mostra parcelas, marcador de evento aparece sobre a data, comparação e meta entram depois do resultado; destaque do SKU segue o gráfico. Sem autoavanço obrigatório. Movimento reduzido respeitado; teclado, foco, mobile e modo tela cheia. Animação não deve mascarar dado nem travar controles.
 
## Contrato do agente (para reduzir tokens e retrabalho)
Antes de gerar: ler este arquivo, método-operacional, contratos de dados e perfil de apresentação da operação. Coletar somente campos necessários no contexto autorizado. Criar manifesto privado com schemaVersion, operationId, interval, comparison, asOf, dataCoverage, goalScopes, pricingMode, sources, scenes e notes. Cada cena: id, pergunta, conclusão, visual, dados/unidade, passos, referências, limitação e ação opcional. Conteúdo declarativo validado, sem HTML/script arbitrário. Renderer compartilha componentes; o agente não reinventa layout. Não usar dados de fixture na produção. Revisar números e conferir narrativa com fonte antes de publicar.

## Pendências de implementação (prioridade)
- P0: catálogo de edições executivas por operação com snapshot privado, validação de escopo/RLS, publicação explícita, estado vazio e botão bloqueado; revisar permissões granulares (autor, revisor, público interno) com o responsável antes de ampliar acesso. Nunca confiar em ocultar botão.
- P0: perfil de preços por operação (tabela ou margem autorizada); aplicar em servidor e renderer, impedir vazamento de custos no payload executivo.
- P0: validar metas e classificação de canais por operação, reconciliação de períodos, cobertura/atualização.
- P1: motor de resultados integrar planejamento, agenda real, relâmpagos por janela e curva ABC/rupturas; não prometer resultado quando falta histórico.
- P1: renderer compartilhado de cenas e controles, comparação com mês calendário e histórico dinâmico.
- P1: três primeiras edições de Black Friday 2026 para operações solicitadas; obter IDs e dados da sessão autorizada, nunca publicar metas ou vendas no Git.
- P2: testes de contratos, regressão dos gráficos, comparações vazias, reduced motion, teclado, mobile, isolamento entre empresas, aprovação/publicação. Executar typegen, tsc, build e testes offline; não executar testes de escrita contra produção.

## Revisão de direção criativa — palco independente
A aba Gerizo é o catálogo; a edição executiva abre em `/apresentar/[id]`, uma página React sem moldura de navegação. O link é privado: a sessão autenticada e as políticas RLS da edição continuam obrigatórias, mesmo quando aberto diretamente; não transformar UUID em chave pública. Manter revisão e publicação no catálogo.

O agente entrega uma história composta, não um slide por indicador. Agrupar os dados em 9–15 capítulos principais quando disponíveis; manter valores e fontes consultáveis no painel Dados. Cada capítulo deve ter conclusão editorial, hierarquia de projeção e composição variável. Capa de impacto, linha temporal, sequência visitas → pedidos → unidades, metas com arco de progresso, rankings por valor e volume, conversão por SKU, ruptura, comparação de campanhas, relâmpagos, tabela e tarifa, agenda e decisões. Animações funcionais: contar valores, desenhar tendências, crescer barras, revelar comparações e destacar decisões. Não exigir vários cliques para revelar o conteúdo principal. Respeitar movimento reduzido, oferecer avanço manual e automático. Não usar decoração sem função, cartões repetitivos nem parágrafos extensos. Usar dados reais somente no banco, nunca no repositório. Validar legibilidade em navegador a 16:9 e em celular antes de considerar uma edição finalizada.
