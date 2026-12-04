Objetivo: evitar que “Testar chaves” consuma tokens ou minutos de transcrição.
Fonte: `src/meeting-host.js` chama Groq/Gemini `chat` com inferência no teste atual.
Mudança: substituir geração por consultas GET aos catálogos dos provedores, com timeout e sem registrar chaves.
Arquivos: `src/providers.js`, `src/meeting-host.js` e um teste unitário do contrato sem inferência.
Verificação: mock de rede confirma apenas GET de catálogo; testes HELIOS, check e diff; nenhuma chave/API real ou instalação ativa.
