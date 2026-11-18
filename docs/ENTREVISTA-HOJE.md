# HELIOS na entrevista de hoje (18/11, 13:30 — Talent Works / LHX7966)

## Antes (12:45–13:15)
1. O HELIOS já fica **aberto** com a reunião **"Entrevista Talent Works - Web Shopify (13:30)"** pronta (perfil Entrevista RH, microfone + áudio do PC, aviso marcado). Abra ela na lista e clique **Iniciar** só na hora da call.
   - Se o HELIOS estiver fechado: atalho **HELIOS Entrevista** na área de trabalho (ou `npm start` na pasta do repositório).
2. **Ajustes**: chaves da **Groq** e do **Gemini** definidas. "Bloco máximo de áudio" já está em **6 s**.
3. Se precisar criar outra: **Nova reunião → Preparação**:
   - Perfil: **Entrevista RH / Recrutador (EN)**.
   - Título: `Entrevista Talent Works - Web Shopify`.
   - Notas (opcional): cole as 3–4 perguntas que você quer fazer (média de horas, plataforma atual, PJ com quem, próximas etapas).
   - Fontes de áudio:
     - **Chamada no PC** (WhatsApp Desktop, WhatsApp Web, Meet no navegador): marque **Microfone** + **Áudio do computador**. Use fone de ouvido.
     - **Chamada no celular**: marque só **Microfone**, deixe o celular no viva-voz perto do PC. O modo entrevista traduz e responde mesmo quando a voz dela entra pelo microfone.
   - Marque "Avisei as outras pessoas" (o app só inicia com isso) e clique **Iniciar reunião**.
4. No painel, deixe o idioma em **Auto** (ela pode falar PT e EN; só o que for falado em inglês ganha tradução). Se a conversa for 100% em inglês e a detecção errar, troque para **EN**.
5. Teste rápido: fale uma frase em inglês perto do microfone e veja se a linha aparece com a tradução em PT embaixo.

## Durante
- **Transcrição + tradução**: cada fala em inglês aparece no painel com a tradução PT logo abaixo (cerca de 0,3 s depois do texto).
- **Resposta sugerida automática** (novo): quando a recrutadora termina uma **pergunta**, o HELIOS espera a frase fechar e sugere sozinho. No teste real: texto ~0,3 s depois da fala, tradução ~0,3–1,5 s, sugestão ~3–4 s (com reserva por limite: até ~10 s).
- **Alt+S** (ou Ctrl+Shift+S, ou o botão **Respostas**) pede a sugestão na hora, para qualquer fala (comentário, pergunta que não terminou com "?"). Formato:
  - `Pergunta` — o que ela perguntou, em PT.
  - `Responda` — **EN:** a fala pronta para ler em voz alta, **PT:** a tradução (em cinza).
  - `Pontos de apoio` — fatos reais do seu perfil, caso ela aprofunde.
  - Se aparecer **⚠ Confira antes de falar**, o número citado não está no seu perfil: não fale esse número.
- **Mais**: o botão "Mais" gera uma versão mais completa da mesma resposta.
- **Como digo isso em inglês?** Digite no campo de pergunta `EN: posso começar semana que vem` e Enter: volta a frase pronta em inglês.
- **Pergunta livre**: digite qualquer dúvida no campo (ex.: "o que é metafield no Shopify?").
- **Ctrl+Shift+Espaço** ou **Ctrl+\\**: mostra/oculta o painel sem parar a escuta.
- O HELIOS responde só a **última** pergunta, não repete o que já sugeriu e usa só o que está no seu `Documentos\HELIOS\contexto.md`.

## Lembretes de conteúdo (já estão no contexto do HELIOS)
- Shopify/Liquid = **conhecimento básico**, nunca em produção. Prática real: Wake (10+ lojas) e Nuvemshop (migração Yamuna).
- Nenhuma loja de cosméticos no currículo; o mais próximo é a Yamuna (naturais e bem-estar).
- Inglês: avançado em leitura e escrita, conversação enferrujada.
- R$ 30/h está ok, sem negociar. Pergunta-chave: **média de horas por semana**.
- Se o HELIOS sugerir algo que você não fez (história, cliente, ferramenta), **não fale**. Ele foi instruído a não inventar, mas confira sempre.

## Teste feito hoje (E2E real, sem você)
- Conversa simulada com silêncios de 30–60 s entre as perguntas: voz da "recrutadora" no alto-falante (capturada pelo áudio do PC) e respostas do "candidato" no caminho do microfone. Todas as perguntas novas depois das pausas foram transcritas, traduzidas e ganharam sugestão. Evidências: `%TEMP%\helios-e2e\`.
- Corrigido: pergunta parecida com a anterior ("can you tell me about X" depois de "about Y") era descartada como duplicata e não aparecia; agora só eco (microfone ouvindo o alto-falante) ou bloco repetido é descartado.
- A voz de teste nunca é do HELIOS: o HELIOS não fala nada. O roteiro de teste morre junto quando o HELIOS fecha. Fechar o HELIOS também encerra qualquer voz de teste registrada.
- Modelos hoje: a cota DIÁRIA do gpt-oss-120b (200 mil tokens) acabou com os testes da manhã. O HELIOS tenta o 120b e, no 429, cai na hora para o **qwen3.8-27b** (Groq, ~1–2 s, sem inventar nos testes). Depois Gemini e, por último, o 20b. Na resposta aparece qual modelo respondeu.
- Se uma sugestão citar algo que você não fez (horário fixo, ferramenta, incidente), **não fale**; use "Mais" ou Alt+S de novo.

## Se algo falhar
- **"Limite gratuito da IA"**: o HELIOS já cai sozinho para o Gemini e depois para o modelo rápido. Espere uns segundos e aperte Alt+S de novo; responda com a frase de segurança enquanto isso.
- **Sem transcrição**: confira se "Ouvindo" está ativo (Ctrl+Shift+R liga/pausa). Se ainda assim nada aparecer, pause e ligue de novo (Ctrl+Shift+R duas vezes). Se a chamada estiver no celular, aproxime do microfone.
- **App travado**: feche pela bandeja e abra de novo; a transcrição já salva fica no histórico.
- **Plano B** (sempre à mão): `prep.md` com pitch PT/EN, respostas prováveis e frases prontas.
  - "Could you please repeat that a little more slowly?"
  - "If I understood correctly, you're asking about…"
  - "I haven't used Shopify in production yet, but I maintain more than ten online stores on Wake and I've worked with Nuvemshop."
  - "What is the estimated number of hours per week?"
