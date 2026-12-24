// node --test testes/limpar.test.mjs   (AMOSTRAS=pasta com os arquivos de gerar_amostras.py, SAIDAS=pasta para as cópias limpas)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { limpar, detectarFormato, pareceIA } from '../limpar.js';
import { zipar, crc32 } from '../zip.js';

const AMOSTRAS = process.env.AMOSTRAS || '/tmp/lm/amostras';
const SAIDAS = process.env.SAIDAS || '/tmp/lm/saidas';
mkdirSync(SAIDAS, { recursive: true });

const temAmostras = existsSync(AMOSTRAS) && readdirSync(AMOSTRAS).length > 0;
const titulos = (r) => r.rastros.map((x) => `${x.tipo}:${x.titulo}:${x.detalhe}`).join('\n');

const esperado = {
  'foto-cheia.jpg': ['local:Localização GPS', 'ia:Programa usado:Midjourney', 'ia:Tipo de origem', 'texto:Comentário', 'Vídeo escondido depois da foto', 'ia:Prompt usado', 'Crédito (IPTC)'],
  'foto-c2pa.jpg': ['ia:Credencial de conteúdo (C2PA)', 'local:Localização GPS'],
  'imagem-sd.png': ['ia:Receita da imagem', 'ia:Programa usado:ComfyUI', 'data:Data de alteração', 'Dados depois do fim da imagem', 'texto:Comentário:feito por IA', 'local:Localização GPS'],
  'imagem-c2pa.png': ['ia:Credencial de conteúdo (C2PA)'],
  'imagem-icc.png': ['ia:Descrição:feito com DALL-E'],
  'video-fragmentado.mp4': ['ia:Título', 'data:Data de gravação'],
  'imagem.webp': ['local:Localização GPS', 'ia:Tipo de origem'],
  'imagem-c2pa.webp': ['ia:Credencial de conteúdo (C2PA)'],
  'anim.gif': ['ia:Comentário:feito no Midjourney', 'ia:Tipo de origem'],
  'video-x264.mp4': ['aparelho:Texto do codificador dentro do vídeo:x264', 'data:Data de gravação:20/12/2026', 'ia:Título', 'aparelho:Codificador:Lavf'],
  'video-rapido.mp4': ['Área sem uso dentro do vídeo', 'aparelho:Texto do codificador dentro do vídeo:x264'],
  'video-x265.mp4': ['aparelho:Texto do codificador dentro do vídeo:x265'],
  'video.mov': ['local:Localização GPS', 'aparelho:Fabricante:Apple', 'aparelho:Assinatura do programa na faixa:FFMP'],
  'video.webm': ['aparelho:Programa que montou o vídeo:Lavf', 'ia:Título', 'Etiqueta'],
  'video-c2pa.mp4': ['ia:Credencial de conteúdo (C2PA)', 'aparelho:Texto em área livre do arquivo:IsoMedia File Produced by Google'],
};

test('detecta formato pelos primeiros bytes', () => {
  assert.equal(detectarFormato(new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0])), 'jpeg');
  assert.equal(detectarFormato(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])), 'png');
  assert.equal(detectarFormato(new TextEncoder().encode('\0\0\0\x18ftypheic\0\0\0\0')), 'heif');
  assert.equal(detectarFormato(new TextEncoder().encode('\0\0\0\x18ftypisom\0\0\0\0')), 'mp4');
  assert.equal(detectarFormato(new Uint8Array([1, 2, 3])), null);
});

test('reconhece nomes de IA sem falso positivo comum', () => {
  for (const s of ['Midjourney v7', 'Made with Google AI', 'OpenAI', 'trainedAlgorithmicMedia', 'Hailuo', 'ComfyUI', 'Venice']) assert.ok(pareceIA(s), s);
  for (const s of ['Lavf60.16.100', 'x264 - core 164', 'Canon EOS R6', 'Pixel 9 Pro', 'VideoHandler']) assert.ok(!pareceIA(s), s);
});

test('zip simples abre e confere o CRC', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
  const z = zipar([{ nome: 'a.txt', bytes: new TextEncoder().encode('oi') }]);
  assert.ok(z.size > 0);
});

for (const nome of temAmostras ? readdirSync(AMOSTRAS).sort() : []) {
  test(`limpa ${nome}`, async () => {
    const entrada = new Uint8Array(readFileSync(join(AMOSTRAS, nome)));
    const r = await limpar(entrada);
    assert.ok(r.suportado, 'formato aceito');
    const lista = titulos(r);
    for (const parte of esperado[nome] || []) {
      const [tipo, ...resto] = parte.split(':');
      const ok = resto.length
        ? r.rastros.some((x) => x.tipo === tipo && `${x.titulo}:${x.detalhe}`.includes(resto.join(':')))
        : lista.includes(parte);
      assert.ok(ok, `devia achar "${parte}"\nachou:\n${lista}`);
    }
    // a cópia limpa, lida de novo, não tem mais nada
    const de_novo = await limpar(r.bytes);
    assert.deepEqual(de_novo.rastros, [], `sobrou:\n${titulos(de_novo)}`);
    // o vídeo limpo no lugar não muda de tamanho (fora o que estava solto no fim)
    if (r.formato === 'mp4' || r.formato === 'webm') assert.ok(r.bytes.length <= entrada.length && r.bytes.length > entrada.length * 0.9);
    // a entrada não é alterada
    assert.deepEqual(new Uint8Array(readFileSync(join(AMOSTRAS, nome))), entrada);
    writeFileSync(join(SAIDAS, nome), r.bytes);
    writeFileSync(join(SAIDAS, `${nome}.relatorio.txt`), `${lista}\n--- mantidos: ${JSON.stringify(r.mantidos)}\n--- avisos: ${JSON.stringify(r.avisos)}\n`);
  });
}

test('arquivo quebrado vira erro amigável, não trava', async () => {
  const jpeg = new Uint8Array(readFileSync(join(AMOSTRAS, 'foto-cheia.jpg'))).subarray(0, 500);
  await assert.rejects(() => limpar(jpeg), /JPEG/);
  const mp4 = new TextEncoder().encode('\0\0\0\x10ftypisom\0\0\0\0\0\0\0\x08free');
  await assert.rejects(() => limpar(mp4), /moov/);
});
