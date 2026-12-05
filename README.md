# Vida

App pessoal para o celular: rotina do dia, treino, dinheiro e metas. É uma página só (HTML, CSS e JavaScript, sem build), publicada pelo GitHub Pages.

- **Dados:** ficam no repositório privado `vida-dados`, lidos e gravados pela API do GitHub com uma chave de acesso que só vale para aquele repositório. Este repositório não guarda nenhum dado pessoal.
- **Sem internet:** o app guarda uma cópia no aparelho e envia as alterações quando a conexão voltar.
- **Instalar no celular:** abra o endereço do GitHub Pages no navegador e use "Adicionar à tela inicial".

## Primeiro acesso
1. Crie uma chave em GitHub › Settings › Developer settings › Personal access tokens › Fine-grained tokens:
   - Repository access: *Only select repositories* › `vida-dados`
   - Permissions › Repository permissions › *Contents: Read and write*
2. Abra o app, vá em Ajustes (engrenagem), cole a chave e toque em "Salvar e sincronizar".

## Arquivos
- `index.html`: estrutura e estilo (visual no estilo Google Sites).
- `app.js`: telas, sincronização com o GitHub, importação do extrato CSV do PicPay.
- `sw.js`: guarda o app para abrir sem internet.
