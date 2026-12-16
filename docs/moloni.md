# Blendd | Rascunhos Moloni

A interface calcula uma previsão sem contactar o Moloni. O agendamento corre às 08h UTC, com a data de Lisboa. O dia 1 é uma data de emissão. Só prepara serviços previstos nesse dia. Não recupera dias anteriores. Os valores configurados são bases sem IVA. Cada serviço origina um rascunho separado. Não existe fecho nem envio nesta fase.

## Ativação

1. Aplicar db/moloni_drafts.sql uma vez no Supabase. As tabelas são privadas e a chave de serviço fica exclusivamente no servidor.
2. Configurar apenas na produção da Vercel CRON_SECRET aleatório, SUPABASE_SERVICE_ROLE_KEY, MOLONI_CLIENT_ID, MOLONI_CLIENT_SECRET e MOLONI_REFRESH_TOKEN inicial obtido pelo administrador via OAuth. O token renovado diariamente fica na tabela restrita cc_moloni_auth. Se expirar, substituir o token nessa tabela através de um canal seguro.
3. Definir MOLONI_CONFIG com os identificadores confirmados no Moloni. Exemplo fictício para uma única ficha financeira.

```json
{"company":1,"series":2,"taxes":{"23":3},"services":{"id-da-ficha":{"customer":4,"product":5,"nif":"123456789"}}}
```

4. Validar numa conta de teste os IDs de empresa, série, cliente, artigo e taxa, a referência e os totais. Para isenção, configurar a taxa 0 e o código Mxx do motivo. Confirmar o registo, os dados, o valor do mês e as horas. Incluir apenas os serviços autorizados para rascunho. Ativar MOLONI_MODE=draft e fazer novo deployment. Sem esta opção o agendamento fica inativo.
5. Conferir os rascunhos no Moloni e consultar o estado no painel. Uma tentativa sem document_id exige pesquisa manual pela referência CC-id-da-ficha-AAAA-MM antes de qualquer desbloqueio. Não repetir automaticamente. A chave de controlo é ficha e mês. Não deteta documentos emitidos fora da aplicação, nem fichas duplicadas. Uma execução interrompida exige revisão manual no próprio dia.

Nunca colocar credenciais no código, nas fichas, em URLs de diagnóstico ou no chat.

## Ligação assistida

Registar a origem de produção seguida de /moloni.html como URI de resposta. A alternativa ao MOLONI_REFRESH_TOKEN inicial é a autorização em Faturação → Ligar Moloni. Requer MOLONI_CLIENT_ID, MOLONI_CLIENT_SECRET e SUPABASE_SERVICE_ROLE_KEY no servidor de produção e MOLONI_MODE desligado. O código de autorização só deve ser copiado da janela do próprio administrador. A autorização não ativa a automatização. Se caducar antes do início das execuções, voltar a autorizar.

A seleção de mês em Faturação indica o mês de emissão. O serviço pode ser do mês anterior, do próprio mês ou do seguinte, conforme a ficha de cliente. O controlo de duplicados e a nota obrigatória usam o mês de serviço. A nota obrigatória impede sempre a criação automática. Os emails são pré-visualizações.
