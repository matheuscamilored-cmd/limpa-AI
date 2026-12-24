# Limpador de metadados · v1.0.0

Página que tira os metadados de fotos e vídeos **no próprio navegador**. O arquivo nunca sai do aparelho: a página
não tem servidor, e a CSP (`connect-src 'self'`) impede o navegador de mandar qualquer coisa para outro lugar.
Funciona sem internet depois de aberta uma vez e pode ser instalada no computador (botão "Instalar no computador",
que cria o atalho na área de trabalho).

## O que tira

| Formato | Como | O que some |
|---|---|---|
| JPEG | sem recomprimir | EXIF (GPS, aparelho, datas, programa), XMP (inclusive "feito por IA" e o prompt), IPTC/Photoshop, C2PA (APP11), comentários, miniatura, MPF, dados depois do fim |
| PNG | sem recomprimir | tEXt/zTXt/iTXt (o prompt do Stable Diffusion e do ComfyUI), eXIf, caBX (C2PA), tIME |
| WebP | sem recomprimir | EXIF, XMP e o que não é imagem |
| GIF | sem recomprimir | comentários e extensões de programa (mantém a animação) |
| MP4, MOV, M4V | no lugar, mesmo tamanho | udta, meta, XMP, C2PA (uuid), datas de criação, nomes de programa e de aparelho, faixa de metadados (GPS de câmera), SEI de texto do H.264/H.265 (onde o x264 escreve as opções), sobras escondidas fora das amostras |
| WebM, MKV | no lugar, mesmo tamanho | Tags, anexos, data, títulos, programa que gravou, id do segmento |
| HEIC, AVIF | redesenha | vira JPEG (ou PNG se tiver transparência) |

O perfil de cor (ICC) fica, para a cor não mudar, mas sem a data e o programa que o criaram.
Antes de baixar, a página confere a cópia limpa e mostra o que foi tirado.

## O que não tira

- Marca d'água visível (logo no canto).
- Marca d'água invisível gravada nos pixels ou no som, como o SynthID do Google. Não é metadado.
- O conteúdo em si: redes e detectores também olham a imagem.

Tirar o metadado não dispensa o aviso de IA onde ele é exigido (Instagram para conteúdo realista; TSE em propaganda
eleitoral). A página diz isso na tela.

## Publicar na Vercel

Pela linha de comando (a Vercel CLI já está logada no PC), dentro desta pasta:

```
vercel          (na primeira vez: nome do projeto limpador-metadados, pasta ./, não mudar nada)
vercel --prod   (publica no endereço final)
```

Ou importe o repositório `matheuscamilored-cmd/limpa-ai` em vercel.com/new (sem framework, sem comando de build):
daí em diante cada envio para a `main` publica sozinho.
Não há variável de ambiente nem banco.

## Testes

```
python3 testes/gerar_amostras.py <pasta das amostras> <pasta dos certificados de teste>
AMOSTRAS=<pasta> node --test testes/limpar.test.mjs
node testes/servidor-local.mjs 4173 &
AMOSTRAS=<pasta> node testes/teste-navegador.cjs
```

As amostras precisam de ffmpeg (x264, x265, libvpx), Pillow e c2pa-python (para assinar com C2PA de verdade).
`testes/` não vai para a Vercel (`.vercelignore`).
