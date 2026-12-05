# Fixture ASR sintética

- Arquivo: `pt-br-kokoro-pf-dora.wav` (4,750 s, mono PCM16, 24.000 Hz).
- Texto de referência PT-BR: “A reunião começa às nove horas. A equipe revisa o orçamento na sexta-feira.”
- Origem: gerado localmente em 05/12/2026 por `scripts/generate-asr-fixture.py`, Kokoro 0.9.4, idioma `p` (pt-BR), voz `pf_dora`, snapshot de modelo já existente `f3ff3571791e39611d31c381e3a41a3af07b4987`. O texto é nosso; não foi usada gravação humana.
- SHA-256: `9667f71a1297cf904e0c33c1cee08360491a88c3500bc13d01c2570757cc77bd`.
- Licença: o model card oficial identifica os pesos Kokoro-82M como Apache-2.0 e descreve os pesos como licenciados sob Apache; o pacote Kokoro instalado também declara Apache-2.0. Fontes: https://huggingface.co/hexgrad/Kokoro-82M e https://github.com/hexgrad/kokoro.
- Geração offline: o script ativa `HF_HUB_OFFLINE`, `TRANSFORMERS_OFFLINE` e desativa telemetria antes de carregar Kokoro; não instala nem baixa pesos/runtime.

Esta fixture é voz sintética e não mede precisão de produção em voz humana.
