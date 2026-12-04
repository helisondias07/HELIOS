Entrega: a tela inicial inicia uma reunião com um clique usando idioma/dispositivos de áudio salvos; personalização continua disponível.
Motivo: remover campos obrigatórios do caminho padrão, mantendo consentimento explícito, validação do backend e captura de tela desligada.
Arquivos previstos: renderer/index.html, renderer/app.js, src/meeting-prompts.js e testes meeting-ui.test.js.
Texto: avisar antes de começar que o clique confirma aviso aos participantes e mostra quais fontes de áudio serão capturadas.
Verificação: npm test, npm run lint, npm run check e protótipo visual em 375px e 1280px; sem build/publicação.
