# Limpador de metadados · histórico

## Ações suas, nesta ordem

1. Juntar o PR desta versão na `main` (se o limpa-ai já está ligado na Vercel, ela publica sozinha).
2. Se ainda não publicou: importar o limpa-ai em vercel.com/new (Framework "Other", sem build).
3. Abrir o endereço uma vez e tocar em "Instalar no computador" para ter o atalho na área de trabalho.

## 1.1.0 · 23/12/2026

- Baixar com outro nome: cada arquivo tem um campo com o nome, e o que você escrever vale para o "Baixar limpo", para o
  Enter dentro do campo e para o "Baixar todos (.zip)". A extensão fica certa sozinha; caractere que o Windows recusa
  sai; campo vazio volta ao nome da opção escolhida (neutro ou original).

## 1.0.0 · 23/12/2026

- Primeira versão. Limpa JPEG, PNG, WebP e GIF sem recomprimir; MP4, MOV, M4V, WebM e MKV no lugar, sem mexer em
  quadro nem som; HEIC e AVIF viram JPEG ou PNG.
- Tira EXIF, XMP, IPTC, C2PA, prompts de IA, GPS, datas, aparelho e programa; mostra o que achou, com selo de IA e de
  local, e confere a cópia limpa antes de baixar.
- Nome neutro (foto-01.jpg) ou original; "Baixar todos" em .zip com data neutra.
- Tudo no navegador, nada é enviado; funciona sem internet; instala no computador.
- Diz na tela o que não sai (marca d'água invisível como o SynthID) e que o aviso de IA continua valendo
  (Instagram e TSE, conferido em 23/12/2026).
