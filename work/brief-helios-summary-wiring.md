Entrega: conectar o botao Resumo ao endpoint de resumo estruturado.
Motivo: o smoke test mostrou que ele so reexibia a resposta anterior, sem pedir resumo.
Arquivos: renderer/meeting/app.js e teste funcional do fluxo do renderer.
Comportamento: cada clique gera resumo com fatos, decisoes, pendencias e proximos passos das falas atuais.
Verificacao: Electron isolado em modo mock, npm test, lint, check e diff-check; sem publicar.
