// Limpador de metadados · núcleo
// Usado pela tela (app.js) e pelos testes (testes/). Não envia nada para lugar nenhum:
// recebe os bytes do arquivo, devolve os bytes limpos e a lista do que foi encontrado.
//
// Regra de ouro: a imagem e o vídeo NÃO são recomprimidos. Só saem os blocos de dados que
// não são a imagem nem o som. No vídeo (MP4, MOV, WebM) a limpeza é feita no lugar: cada bloco
// tirado vira um bloco vazio do mesmo tamanho, então nada muda de posição e o vídeo segue tocando.

export const VERSAO = '1.0.0';

export const TIPOS = {
  ia: 'Sinal de IA',
  local: 'Localização',
  aparelho: 'Aparelho ou programa',
  data: 'Data',
  texto: 'Texto escondido',
  outro: 'Outros dados',
};

export class ErroArquivo extends Error {}

// ---------------------------------------------------------------- ajudantes

const u16be = (b, o) => (b[o] << 8) | b[o + 1];
const u32be = (b, o) => b[o] * 16777216 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
const u64be = (b, o) => u32be(b, o) * 4294967296 + u32be(b, o + 4);
const u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216;
const fourcc = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

function igual(b, o, s) {
  if (o + s.length > b.length) return false;
  for (let i = 0; i < s.length; i++) if (b[o + i] !== s.charCodeAt(i)) return false;
  return true;
}

function juntar(partes) {
  let total = 0;
  for (const p of partes) total += p.length;
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}

function latin1(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
  return s;
}

const decUtf8 = new TextDecoder('utf-8');
const utf8 = (b) => decUtf8.decode(b);

function utf16(b, le) {
  let s = '';
  for (let i = 0; i + 1 < b.length; i += 2) {
    const c = le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1];
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

// Texto que a pessoa consegue ler: sem caracteres de controle, espaços juntos, cortado no fim.
export function legivel(s, max = 160) {
  if (!s) return '';
  let t = String(s).replace(/[\u0000-\u001F\u007F-\u009F\uFFFD]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length > max) t = t.slice(0, max - 1).trimEnd() + '…';
  return t;
}

// Pedaços de texto ASCII com pelo menos `min` letras dentro de bytes quaisquer.
function textosSoltos(b, min = 6, limite = 40) {
  const achados = [];
  let ini = -1;
  for (let i = 0; i <= b.length; i++) {
    const c = i < b.length ? b[i] : 0;
    const ok = c >= 0x20 && c < 0x7F;
    if (ok && ini < 0) ini = i;
    if (!ok && ini >= 0) {
      if (i - ini >= min) {
        achados.push(latin1(b.subarray(ini, i)));
        if (achados.length >= limite) break;
      }
      ini = -1;
    }
  }
  return achados;
}

const kb = (n) => (n < 1024 ? `${n} bytes` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0).replace('.', ',')} KB`);

// Nomes que costumam aparecer no metadado de quem gera imagem e vídeo com IA.
const SINAIS_IA = new RegExp([
  'c2pa', 'contentauth', 'trainedAlgorithmic', 'algorithmicMedia', 'compositeSynthetic', '\\bAIGC\\b',
  'openai', 'chatgpt', 'dall[\\s·.\\-]?e', '\\bsora\\b', 'gpt[\\s-]?image', 'gpt-4o', 'google ai', 'made with google',
  'synthid', 'imagen\\s?\\d', 'google veo', '\\bveo\\s?[1-9]\\b', 'gemini', 'nano banana', 'midjourney',
  'stable[\\s-]?diffusion', '\\bsdxl\\b', 'comfyui', 'automatic1111', '\\binvoke\\s?ai\\b', 'novelai', 'firefly',
  'runway', '\\bkling\\b', 'kuaishou', 'hailuo', 'minimax', '\\bpika\\b', 'luma ai', 'dream machine', 'ideogram',
  'leonardo\\.?ai', '\\bflux\\b', 'black forest', '\\bvenice\\b', '\\bkrea\\b', '\\bgrok\\b', '\\bxai\\b',
  'seedance', 'seedream', 'bytedance', 'jimeng', 'doubao', '\\bwan\\s?2', 'tongyi', 'hunyuan', 'higgsfield',
  'happyhorse', 'openart', 'recraft', 'playground\\s?ai', 'bing image', 'microsoft designer', 'meta ai',
  'imagine with meta', 'generat(?:ed|ive)\\s(?:by\\s)?ai', 'ai[\\s-]generated', 'gerad[oa] por ia',
  'criad[oa] (?:com|por) ia', 'made with ai', 'ai info', '\\bdiffusion\\b',
].join('|'), 'i');

export function pareceIA(texto) {
  return !!texto && SINAIS_IA.test(texto);
}

function novoRelatorio() {
  const rastros = [];
  const mantidos = [];
  const avisos = [];
  const vistos = new Set();
  return {
    rastros, mantidos, avisos,
    add(tipo, titulo, detalhe = '') {
      const d = legivel(detalhe);
      const t = pareceIA(`${titulo} ${d}`) && tipo !== 'ia' ? 'ia' : tipo;
      const chave = `${t}|${titulo}|${d}`;
      if (vistos.has(chave)) return;
      vistos.add(chave);
      rastros.push({ tipo: t, titulo, detalhe: d });
    },
    manter(titulo, detalhe = '') {
      if (!mantidos.some((m) => m.titulo === titulo)) mantidos.push({ titulo, detalhe: legivel(detalhe) });
    },
    avisar(texto) {
      if (!avisos.includes(texto)) avisos.push(texto);
    },
  };
}

// ---------------------------------------------------------------- formato

const MARCAS_HEIF = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1', 'avif', 'avis', 'avci', 'avcs']);

export function detectarFormato(b) {
  if (b.length >= 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'jpeg';
  if (igual(b, 0, '\x89PNG\r\n\x1a\n')) return 'png';
  if (igual(b, 0, 'RIFF') && igual(b, 8, 'WEBP')) return 'webp';
  if (igual(b, 0, 'GIF87a') || igual(b, 0, 'GIF89a')) return 'gif';
  if (b.length >= 4 && b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return 'webm';
  if (b.length >= 12) {
    const t = fourcc(b, 4);
    if (t === 'ftyp') return MARCAS_HEIF.has(fourcc(b, 8)) ? 'heif' : 'mp4';
    if (['moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].includes(t)) return 'mp4';
  }
  return null;
}

export const NOMES_FORMATO = {
  jpeg: 'Foto JPEG', png: 'Imagem PNG', webp: 'Imagem WebP', gif: 'GIF',
  mp4: 'Vídeo MP4/MOV', webm: 'Vídeo WebM/MKV', heif: 'Imagem HEIC/AVIF',
};

export const EXTENSOES = { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif', webm: 'webm' };
export const EH_VIDEO = (formato) => formato === 'mp4' || formato === 'webm';

// ---------------------------------------------------------------- entrada principal

// Devolve { formato, suportado, bytes, rastros, mantidos, avisos }.
// `bytes` é a cópia limpa (Uint8Array). Lança ErroArquivo quando o arquivo está quebrado.
export async function limpar(entrada) {
  const b = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada);
  const formato = detectarFormato(b);
  const rel = novoRelatorio();
  let bytes = null;
  if (formato === 'jpeg') bytes = limparJpeg(b, rel);
  else if (formato === 'png') bytes = await limparPng(b, rel);
  else if (formato === 'webp') bytes = limparWebp(b, rel);
  else if (formato === 'gif') bytes = limparGif(b, rel);
  else if (formato === 'mp4') bytes = limparMp4(b, rel);
  else if (formato === 'webm') bytes = limparWebm(b, rel);
  const { rastros, mantidos, avisos } = rel;
  return { formato, suportado: !!bytes, bytes, rastros, mantidos, avisos };
}

// Para formatos que não leio por dentro (HEIC, AVIF): procura EXIF, XMP, C2PA e nomes de IA soltos no arquivo,
// só para mostrar o que havia. A limpeza desses formatos é redesenhar a imagem (na tela).
export function analisarSolto(entrada) {
  const b = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada);
  const rel = novoRelatorio();
  const trecho = b.subarray(0, Math.min(b.length, 4 * 1024 * 1024));
  const texto = latin1(trecho);
  const ex = texto.indexOf('Exif\0\0');
  if (ex >= 0) lerExif(trecho.subarray(ex + 6), rel);
  const xi = texto.indexOf('<x:xmpmeta');
  const xf = texto.indexOf('</x:xmpmeta>', xi);
  if (xi >= 0 && xf > xi) lerXmp(utf8(trecho.subarray(xi, xf + 12)), rel);
  if (/c2pa|jumb/.test(texto)) rel.add('ia', 'Credencial de conteúdo (C2PA)', 'achada no arquivo original');
  for (const t of textosSoltos(trecho, 4, 400)) if (pareceIA(t)) rel.add('ia', 'Texto que menciona IA', t);
  return rel.rastros;
}

// ---------------------------------------------------------------- leitores de metadado

function lerExif(t, rel) {
  // `t` começa no cabeçalho TIFF ("II*\0" ou "MM\0*"). Alguns programas deixam "Exif\0\0" antes.
  if (igual(t, 0, 'Exif\0\0')) t = t.subarray(6);
  const antes = rel.rastros.length;
  try {
    const le = t[0] === 0x49 && t[1] === 0x49;
    if (!le && !(t[0] === 0x4D && t[1] === 0x4D)) throw new Error('sem TIFF');
    const r16 = (o) => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
    const r32 = (o) => (le ? u32le(t, o) : u32be(t, o));
    const TAM = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
    const vistos = new Set();
    let campos = 0;
    const ifd = (off) => {
      const m = new Map();
      if (!off || off + 2 > t.length || vistos.has(off)) return { m, prox: 0 };
      vistos.add(off);
      const n = r16(off);
      if (n > 2000) return { m, prox: 0 };
      for (let i = 0; i < n; i++) {
        const e = off + 2 + i * 12;
        if (e + 12 > t.length) break;
        const tag = r16(e);
        const tipo = r16(e + 2);
        const cnt = r32(e + 4);
        const tam = (TAM[tipo] || 1) * cnt;
        const vo = tam <= 4 ? e + 8 : r32(e + 8);
        campos++;
        m.set(tag, vo + tam <= t.length && tam < 4e6 ? { tipo, cnt, vo, tam } : { tipo, cnt, vo: -1, tam: 0 });
      }
      const po = off + 2 + n * 12;
      return { m, prox: po + 4 <= t.length ? r32(po) : 0 };
    };
    const bytesDe = (v) => (v && v.vo >= 0 ? t.subarray(v.vo, v.vo + v.tam) : new Uint8Array(0));
    const txt = (v) => legivel(utf8(bytesDe(v)).replace(/\0+$/, ''));
    const num = (v, i = 0) => {
      if (!v || v.vo < 0) return NaN;
      if (v.tipo === 3) return r16(v.vo + i * 2);
      if (v.tipo === 4) return r32(v.vo + i * 4);
      if (v.tipo === 5) return r32(v.vo + i * 8) / (r32(v.vo + i * 8 + 4) || 1);
      return t[v.vo + i];
    };
    const xp = (v) => legivel(utf16(bytesDe(v), true));
    const comentario = (v) => {
      const d = bytesDe(v);
      if (d.length <= 8) return '';
      const corpo = d.subarray(8);
      if (igual(d, 0, 'UNICODE')) {
        const a = utf16(corpo, !le); const c = utf16(corpo, le);
        const ascii = (s) => (s.match(/[\x20-\x7E]/g) || []).length;
        return legivel(ascii(a) >= ascii(c) ? a : c);
      }
      return legivel(latin1(corpo).replace(/\0+$/, ''));
    };

    const z = ifd(r32(4));
    const g = z.m;
    const make = txt(g.get(0x010F));
    const model = txt(g.get(0x0110));
    if (make || model) rel.add('aparelho', 'Câmera ou aparelho', [make, model].filter(Boolean).join(' '));
    if (g.has(0x0131)) rel.add('aparelho', 'Programa usado', txt(g.get(0x0131)));
    if (g.has(0x0132)) rel.add('data', 'Data de edição', txt(g.get(0x0132)));
    if (g.has(0x010E)) rel.add('texto', 'Descrição', txt(g.get(0x010E)));
    if (g.has(0x013B)) rel.add('texto', 'Autor', txt(g.get(0x013B)));
    if (g.has(0x8298)) rel.add('texto', 'Direitos autorais', txt(g.get(0x8298)));
    const XP = { 0x9C9B: 'Título', 0x9C9C: 'Comentário', 0x9C9D: 'Autor', 0x9C9E: 'Palavras-chave', 0x9C9F: 'Assunto' };
    for (const [k, nome] of Object.entries(XP)) if (g.has(+k)) rel.add('texto', nome, xp(g.get(+k)));

    if (g.has(0x8769)) {
      const x = ifd(num(g.get(0x8769))).m;
      if (x.has(0x9003)) rel.add('data', 'Data da foto', txt(x.get(0x9003)));
      else if (x.has(0x9004)) rel.add('data', 'Data da foto', txt(x.get(0x9004)));
      if (x.has(0x9286)) rel.add('texto', 'Comentário', comentario(x.get(0x9286)));
      if (x.has(0x927C)) rel.add('aparelho', 'Dados do fabricante da câmera', kb(x.get(0x927C).tam));
      if (x.has(0xA420)) rel.add('aparelho', 'Código único da imagem', txt(x.get(0xA420)));
      if (x.has(0xA430)) rel.add('texto', 'Dono da câmera', txt(x.get(0xA430)));
      if (x.has(0xA431)) rel.add('aparelho', 'Número de série', txt(x.get(0xA431)));
      const lente = [txt(x.get(0xA433)), txt(x.get(0xA434))].filter(Boolean).join(' ');
      if (lente) rel.add('aparelho', 'Lente', lente);
    }
    if (g.has(0x8825)) {
      const gps = ifd(num(g.get(0x8825))).m;
      const coord = (val, ref) => {
        const v = num(val, 0) + num(val, 1) / 60 + num(val, 2) / 3600;
        const r = txt(ref);
        return (r === 'S' || r === 'W' ? -v : v).toFixed(5).replace('.', ',');
      };
      if (gps.has(2) && gps.has(4)) rel.add('local', 'Localização GPS', `${coord(gps.get(2), gps.get(1))} ; ${coord(gps.get(4), gps.get(3))}`);
      else if (gps.size) rel.add('local', 'Dados de GPS', `${gps.size} campos`);
    }
    if (z.prox) {
      const um = ifd(z.prox).m;
      if (um.has(0x0201) || um.has(0x0111)) rel.add('outro', 'Miniatura escondida', 'cópia pequena da imagem dentro do EXIF');
    }
    const ditos = rel.rastros.length - antes;
    if (campos > ditos) rel.add('outro', 'Dados técnicos do EXIF', `${campos} campos ao todo`);
  } catch {
    rel.add('outro', 'Dados EXIF', kb(t.length));
  }
}

function deXml(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function campoXmp(x, nome) {
  const n = nome.replace(':', '\\:');
  let m = x.match(new RegExp(`${n}\\s*=\\s*"([^"]*)"`));
  if (m) return deXml(m[1]);
  m = x.match(new RegExp(`<${n}\\b[^>]*rdf:resource\\s*=\\s*"([^"]*)"`));
  if (m) return deXml(m[1]);
  m = x.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`));
  if (m) return deXml(m[1].replace(/<[^>]+>/g, ' '));
  return null;
}

const ORIGEM_DIGITAL = {
  trainedalgorithmicmedia: ['ia', 'Feito por IA'],
  compositewithtrainedalgorithmicmedia: ['ia', 'Montagem com partes feitas por IA'],
  algorithmicallyenhanced: ['ia', 'Melhorado por algoritmo'],
  algorithmicmedia: ['ia', 'Feito por algoritmo'],
  compositesynthetic: ['ia', 'Montagem sintética'],
  digitalcapture: ['aparelho', 'Captura de câmera'],
  digitalart: ['aparelho', 'Arte digital'],
  screencapture: ['aparelho', 'Captura de tela'],
};

function lerXmp(x, rel) {
  const antes = rel.rastros.length;
  const origem = campoXmp(x, 'Iptc4xmpExt:DigitalSourceType') || campoXmp(x, 'plus:DigitalSourceType');
  if (origem) {
    const chave = origem.split('/').pop().trim();
    const [tipo, nome] = ORIGEM_DIGITAL[chave.toLowerCase()] || ['outro', chave];
    rel.add(tipo, 'Tipo de origem (IPTC)', `${nome} (${chave})`);
  }
  const lista = [
    ['Iptc4xmpExt:AISystemUsed', 'ia', 'Sistema de IA usado'],
    ['Iptc4xmpExt:AISystemVersionUsed', 'ia', 'Versão do sistema de IA'],
    ['Iptc4xmpExt:AIPromptInformation', 'ia', 'Prompt usado'],
    ['Iptc4xmpExt:AIPromptWriterName', 'ia', 'Quem escreveu o prompt'],
    ['xmp:CreatorTool', 'aparelho', 'Programa usado'],
    ['tiff:Make', 'aparelho', 'Fabricante'],
    ['tiff:Model', 'aparelho', 'Modelo'],
    ['photoshop:Credit', 'texto', 'Crédito'],
    ['photoshop:Source', 'texto', 'Fonte'],
    ['dc:creator', 'texto', 'Autor'],
    ['dc:title', 'texto', 'Título'],
    ['dc:description', 'texto', 'Descrição'],
    ['dc:rights', 'texto', 'Direitos'],
    ['dc:subject', 'texto', 'Palavras-chave'],
    ['xmp:CreateDate', 'data', 'Data de criação'],
    ['xmp:ModifyDate', 'data', 'Data de alteração'],
    ['photoshop:DateCreated', 'data', 'Data de criação'],
    ['exif:DateTimeOriginal', 'data', 'Data da foto'],
    ['exif:GPSLatitude', 'local', 'Latitude GPS'],
    ['exif:GPSLongitude', 'local', 'Longitude GPS'],
    ['xmpMM:DocumentID', 'outro', 'Código do documento'],
    ['xmpMM:OriginalDocumentID', 'outro', 'Código do documento original'],
  ];
  for (const [campo, tipo, nome] of lista) {
    const v = campoXmp(x, campo);
    if (v && legivel(v)) rel.add(tipo, nome, v);
  }
  const agentes = [...new Set([...x.matchAll(/softwareAgent\s*=\s*"([^"]+)"|<stEvt:softwareAgent>([^<]+)</g)].map((m) => deXml(m[1] || m[2]).trim()))];
  if (agentes.length) rel.add('aparelho', 'Histórico de edição', agentes.join(', '));
  if (/c2pa/i.test(x)) rel.add('ia', 'Aponta para credencial de conteúdo (C2PA)', 'referência dentro do XMP');
  if (rel.rastros.length === antes) rel.add('outro', 'Dados XMP', kb(x.length));
}

const IPTC = { 5: 'Título', 25: 'Palavras-chave', 55: 'Data', 65: 'Programa usado', 80: 'Autor', 90: 'Cidade', 95: 'Estado', 101: 'País', 105: 'Manchete', 110: 'Crédito', 115: 'Fonte', 116: 'Direitos', 120: 'Legenda', 122: 'Quem escreveu a legenda' };

function lerIptc(d, rel) {
  const valores = new Map();
  let p = 0;
  let total = 0;
  while (p + 5 <= d.length && d[p] === 0x1C) {
    const rec = d[p + 1];
    const ds = d[p + 2];
    const tam = u16be(d, p + 3);
    if (tam & 0x8000) break;
    const v = legivel(utf8(d.subarray(p + 5, p + 5 + tam)));
    p += 5 + tam;
    if (rec !== 2 || ds === 0) continue;
    total++;
    if (IPTC[ds] && v) valores.set(ds, valores.has(ds) ? `${valores.get(ds)}, ${v}` : v);
  }
  for (const [ds, v] of valores) {
    const tipo = ds === 55 ? 'data' : ds === 65 ? 'aparelho' : ds >= 90 && ds <= 101 ? 'local' : 'texto';
    rel.add(tipo, `${IPTC[ds]} (IPTC)`, v);
  }
  if (total > valores.size || !total) rel.add('outro', 'Dados IPTC', `${total} campos`);
}

function lerPhotoshop(d, rel) {
  let p = 0;
  while (p + 12 <= d.length && igual(d, p, '8BIM')) {
    const id = u16be(d, p + 4);
    let q = p + 6;
    const nl = d[q];
    q += 1 + nl + ((1 + nl) % 2);
    if (q + 4 > d.length) break;
    const tam = u32be(d, q);
    q += 4;
    const dados = d.subarray(q, q + tam);
    if (id === 0x0404) lerIptc(dados, rel);
    else if (id === 0x0424) lerXmp(utf8(dados), rel);
    else if (id === 0x0422) lerExif(dados, rel);
    else if (id === 0x040C || id === 0x0409) rel.add('outro', 'Miniatura escondida', 'cópia pequena feita pelo Photoshop');
    p = q + tam + (tam % 2);
  }
  rel.add('aparelho', 'Bloco do Photoshop', kb(d.length));
}

const ASSINANTES = [
  'OpenAI', 'ChatGPT', 'DALL·E', 'DALL-E', 'Sora', 'Adobe', 'Firefly', 'Photoshop', 'Lightroom', 'Google', 'Gemini',
  'Imagen', 'Veo', 'Pixel', 'Microsoft', 'Bing', 'Designer', 'Meta', 'Instagram', 'Truepic', 'Leica', 'Sony', 'Nikon',
  'Canon', 'Samsung', 'TikTok', 'ByteDance', 'Runway', 'Midjourney', 'Stability', 'Shutterstock', 'Getty', 'LinkedIn',
  'Qualcomm', 'Kling', 'Hailuo', 'MiniMax', 'Pika', 'Luma', 'Canva', 'Amazon', 'Nova',
];

function lerC2pa(d, rel) {
  const textos = textosSoltos(d, 3, 4000).join(' ');
  const quem = ASSINANTES.filter((n) => new RegExp(`\\b${n.replace(/[.·-]/g, '.')}\\b`, 'i').test(textos));
  const partes = [];
  if (quem.length) partes.push(`assinada por ${quem.slice(0, 4).join(', ')}`);
  if (/trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia/.test(textos)) partes.push('diz que foi feito por IA');
  partes.push(kb(d.length));
  rel.add('ia', 'Credencial de conteúdo (C2PA)', partes.join(' · '));
}

// Perfil de cor (ICC): fica, porque diz como mostrar as cores, mas sem a data e sem o nome
// do programa e do aparelho que ficam no cabeçalho dele.
function normalizarIcc(p) {
  if (p.length < 128 || !igual(p, 36, 'acsp')) return false;
  p.fill(0, 4, 8);    // programa de cor (CMM)
  p.fill(0, 24, 36);  // data de criação
  p.fill(0, 40, 44);  // plataforma
  p.fill(0, 48, 56);  // fabricante e modelo do aparelho
  p.fill(0, 80, 100); // quem criou o perfil e a impressão digital dele (zero = não calculada)
  return true;
}

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc(partes) {
  let c = 0xFFFFFFFF;
  for (const b of partes) for (let i = 0; i < b.length; i++) c = TABELA_CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

async function comprimir(d) {
  const s = new Blob([d]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

const ICC_MANTIDO = ['Perfil de cor (ICC)', 'fica, porque diz como mostrar as cores (sem data e sem nome de programa)'];

// ---------------------------------------------------------------- JPEG

function limparJpeg(b, rel) {
  const partes = [b.subarray(0, 2)];
  const c2pa = [];
  let p = 2;
  let fim = false;
  while (p < b.length && !fim) {
    if (b[p] !== 0xFF) throw new ErroArquivo('Este JPEG parece quebrado (marcador fora do lugar).');
    let m = b[p + 1];
    while (m === 0xFF && p + 2 < b.length) { p++; m = b[p + 1]; }
    if (m === 0xD9) { partes.push(b.subarray(p, p + 2)); p += 2; fim = true; break; }
    if ((m >= 0xD0 && m <= 0xD7) || m === 0x01) { partes.push(b.subarray(p, p + 2)); p += 2; continue; }
    if (p + 4 > b.length) throw new ErroArquivo('Este JPEG está cortado no fim.');
    const tam = u16be(b, p + 2);
    const seg = b.subarray(p, p + 2 + tam);
    const d = b.subarray(p + 4, p + 2 + tam);
    if (p + 2 + tam > b.length) throw new ErroArquivo('Este JPEG está cortado no fim.');
    p += 2 + tam;

    if (m === 0xDA) {
      partes.push(seg);
      let q = p;
      while (q + 1 < b.length) {
        if (b[q] === 0xFF) {
          const n = b[q + 1];
          if (n === 0x00 || (n >= 0xD0 && n <= 0xD7)) { q += 2; continue; }
          if (n === 0xFF) { q += 1; continue; }
          break;
        }
        q++;
      }
      partes.push(b.subarray(p, q));
      p = q;
      continue;
    }

    if (m === 0xE0) {
      if (igual(d, 0, 'JFIF\0') && d.length >= 14) {
        // JFIF fica (diz como ler as cores), mas sem a miniatura que ele pode carregar
        if (d[12] * d[13] > 0) rel.add('outro', 'Miniatura escondida', 'cópia pequena dentro do JFIF');
        const novo = new Uint8Array(18);
        novo.set([0xFF, 0xE0, 0x00, 0x10]);
        novo.set(d.subarray(0, 12), 4);
        partes.push(novo);
      } else if (igual(d, 0, 'JFXX\0')) rel.add('outro', 'Miniatura escondida', 'cópia pequena (JFXX)');
      else rel.add('outro', 'Bloco de programa (APP0)', textosSoltos(d, 4)[0] || kb(d.length));
      continue;
    }
    if (m === 0xE1) {
      if (igual(d, 0, 'Exif\0')) lerExif(d.subarray(6), rel);
      else if (igual(d, 0, 'http://ns.adobe.com/xap/1.0/\0')) lerXmp(utf8(d.subarray(29)), rel);
      else if (igual(d, 0, 'http://ns.adobe.com/xmp/extension/\0')) lerXmp(utf8(d.subarray(75)), rel);
      else rel.add('outro', 'Bloco de programa (APP1)', textosSoltos(d, 4)[0] || kb(d.length));
      continue;
    }
    if (m === 0xE2) {
      if (igual(d, 0, 'ICC_PROFILE\0')) {
        const copia = seg.slice();
        if (d[12] === 1) normalizarIcc(copia.subarray(18));
        partes.push(copia);
        rel.manter(...ICC_MANTIDO);
      } else if (igual(d, 0, 'MPF\0')) rel.add('outro', 'Imagens extras escondidas (MPF)', kb(d.length));
      else rel.add('outro', 'Bloco de programa (APP2)', textosSoltos(d, 4)[0] || kb(d.length));
      continue;
    }
    if (m === 0xEB) { c2pa.push(d); continue; }
    if (m === 0xED) {
      if (igual(d, 0, 'Photoshop 3.0\0')) lerPhotoshop(d.subarray(14), rel);
      else rel.add('outro', 'Bloco de programa (APP13)', kb(d.length));
      continue;
    }
    if (m === 0xEE && igual(d, 0, 'Adobe')) { partes.push(seg); continue; }
    if (m >= 0xE3 && m <= 0xEF) {
      rel.add('outro', `Bloco de programa (APP${m - 0xE0})`, textosSoltos(d, 4)[0] || kb(d.length));
      continue;
    }
    if (m === 0xFE) { rel.add('texto', 'Comentário', latin1(d)); continue; }
    partes.push(seg); // tabelas, quadro e o resto que forma a imagem
  }
  if (c2pa.length) lerC2pa(juntar(c2pa), rel);
  if (!fim) throw new ErroArquivo('Este JPEG está cortado no fim.');
  if (p < b.length) {
    const resto = b.subarray(p);
    const video = resto.length > 12 && textosSoltos(resto.subarray(0, 64), 4).some((s) => s.includes('ftyp'));
    rel.add('outro', video ? 'Vídeo escondido depois da foto (foto com movimento)' : 'Dados depois do fim da imagem', kb(resto.length));
  }
  return juntar(partes);
}

// ---------------------------------------------------------------- PNG

const PNG_FICA = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'cICP', 'mDCV', 'cLLI', 'acTL', 'fcTL', 'fdAT', 'bKGD', 'pHYs', 'hIST']);

async function inflar(d) {
  try {
    const s = new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  } catch {
    return null;
  }
}

async function textoPng(tipo, d) {
  const z = d.indexOf(0);
  const chave = latin1(d.subarray(0, z < 0 ? Math.min(d.length, 79) : z));
  if (z < 0) return { chave, texto: '' };
  if (tipo === 'tEXt') return { chave, texto: latin1(d.subarray(z + 1)) };
  if (tipo === 'zTXt') {
    const t = await inflar(d.subarray(z + 2));
    return { chave, texto: t ? latin1(t) : '(comprimido)' };
  }
  // iTXt: chave \0 comprimido metodo idioma \0 chave traduzida \0 texto
  const comprimido = d[z + 1] === 1;
  let q = z + 3;
  const a = d.indexOf(0, q); q = a < 0 ? d.length : a + 1;
  const c = d.indexOf(0, q); q = c < 0 ? d.length : c + 1;
  let corpo = d.subarray(q);
  if (comprimido) corpo = (await inflar(corpo)) || new Uint8Array(0);
  return { chave, texto: utf8(corpo) };
}

const PNG_CHAVES = {
  parameters: ['ia', 'Receita da imagem (prompt e configuração)'],
  prompt: ['ia', 'Prompt do ComfyUI'],
  workflow: ['ia', 'Fluxo do ComfyUI'],
  'sd-metadata': ['ia', 'Receita da imagem (InvokeAI)'],
  invokeai_metadata: ['ia', 'Receita da imagem (InvokeAI)'],
  dream: ['ia', 'Receita da imagem'],
  software: ['aparelho', 'Programa usado'],
  source: ['aparelho', 'Fonte'],
  'creation time': ['data', 'Data de criação'],
  'date:create': ['data', 'Data de criação'],
  'date:modify': ['data', 'Data de alteração'],
  comment: ['texto', 'Comentário'],
  description: ['texto', 'Descrição'],
  title: ['texto', 'Título'],
  author: ['texto', 'Autor'],
  copyright: ['texto', 'Direitos'],
};

async function limparPng(b, rel) {
  const partes = [b.subarray(0, 8)];
  let p = 8;
  let fim = false;
  while (p + 12 <= b.length) {
    const tam = u32be(b, p);
    const tipo = fourcc(b, p + 4);
    const total = 12 + tam;
    if (p + total > b.length) throw new ErroArquivo('Este PNG está cortado no fim.');
    const bloco = b.subarray(p, p + total);
    const d = b.subarray(p + 8, p + 8 + tam);
    p += total;
    if (tipo === 'iCCP') {
      const z = d.indexOf(0);
      const perfil = z > 0 ? await inflar(d.subarray(z + 2)) : null;
      if (perfil && normalizarIcc(perfil)) {
        const corpo = juntar([d.subarray(0, z + 2), await comprimir(perfil)]);
        const novo = new Uint8Array(12 + corpo.length);
        novo.set([corpo.length >>> 24, (corpo.length >> 16) & 0xFF, (corpo.length >> 8) & 0xFF, corpo.length & 0xFF], 0);
        novo.set(b.subarray(p - total + 4, p - total + 8), 4);
        novo.set(corpo, 8);
        const c = crc([novo.subarray(4, 8 + corpo.length)]);
        novo.set([c >>> 24, (c >> 16) & 0xFF, (c >> 8) & 0xFF, c & 0xFF], 8 + corpo.length);
        partes.push(novo);
      } else partes.push(bloco);
      rel.manter(...ICC_MANTIDO);
      continue;
    }
    if (PNG_FICA.has(tipo)) {
      partes.push(bloco);
      if (tipo === 'IEND') { fim = true; break; }
      continue;
    }
    if (tipo === 'tEXt' || tipo === 'zTXt' || tipo === 'iTXt') {
      const { chave, texto } = await textoPng(tipo, d);
      if (chave === 'XML:com.adobe.xmp') { lerXmp(texto, rel); continue; }
      if (/^Raw profile type (exif|APP1)$/i.test(chave)) { rel.add('outro', 'Dados EXIF em texto', kb(texto.length)); continue; }
      const [t, nome] = PNG_CHAVES[chave.toLowerCase()] || ['texto', `Texto "${legivel(chave, 40)}"`];
      rel.add(t, nome, texto);
      continue;
    }
    if (tipo === 'eXIf') { lerExif(d, rel); continue; }
    if (tipo === 'caBX') { lerC2pa(d, rel); continue; }
    if (tipo === 'tIME') {
      if (tam >= 7) rel.add('data', 'Data de alteração', `${String(d[3]).padStart(2, '0')}/${String(d[2]).padStart(2, '0')}/${u16be(d, 0)} ${String(d[4]).padStart(2, '0')}:${String(d[5]).padStart(2, '0')}`);
      continue;
    }
    if (tipo.charCodeAt(0) < 0x61) {
      // bloco "crítico" que não conhecemos: tirar pode quebrar a imagem
      partes.push(bloco);
      rel.avisar(`Ficou um bloco "${tipo}" que é necessário para abrir esta imagem.`);
      continue;
    }
    rel.add('outro', `Bloco de programa "${tipo}"`, textosSoltos(d, 4)[0] || kb(tam));
  }
  if (!fim) throw new ErroArquivo('Este PNG está cortado no fim.');
  if (p < b.length) rel.add('outro', 'Dados depois do fim da imagem', kb(b.length - p));
  return juntar(partes);
}

// ---------------------------------------------------------------- WebP

const WEBP_FICA = new Set(['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

function limparWebp(b, rel) {
  const fimRiff = Math.min(b.length, 8 + u32le(b, 4));
  const blocos = [];
  let p = 12;
  while (p + 8 <= fimRiff) {
    const tipo = fourcc(b, p);
    const tam = u32le(b, p + 4);
    const total = 8 + tam + (tam % 2);
    if (p + 8 + tam > b.length) throw new ErroArquivo('Este WebP está cortado no fim.');
    const d = b.subarray(p + 8, p + 8 + tam);
    if (WEBP_FICA.has(tipo)) {
      const copia = b.slice(p, Math.min(p + total, b.length));
      blocos.push(copia);
      if (tipo === 'ICCP') {
        normalizarIcc(copia.subarray(8, 8 + tam));
        rel.manter(...ICC_MANTIDO);
      }
    } else if (tipo === 'EXIF') lerExif(d, rel);
    else if (tipo === 'XMP ') lerXmp(utf8(d), rel);
    else if (tipo === 'C2PA') lerC2pa(d, rel);
    else rel.add('outro', `Bloco de programa "${tipo.trim()}"`, textosSoltos(d, 4)[0] || kb(tam));
    p += total;
  }
  if (!blocos.length) throw new ErroArquivo('Este WebP não tem imagem dentro.');
  if (fourcc(blocos[0], 0) === 'VP8X') blocos[0][8] &= ~(0x08 | 0x04); // desliga as marcas de EXIF e XMP
  if (b.length > 8 + u32le(b, 4) + 1) rel.add('outro', 'Dados depois do fim da imagem', kb(b.length - 8 - u32le(b, 4)));
  const corpo = juntar(blocos);
  const cab = new Uint8Array(12);
  cab.set([0x52, 0x49, 0x46, 0x46]);
  const n = corpo.length + 4;
  cab.set([n & 0xFF, (n >> 8) & 0xFF, (n >> 16) & 0xFF, (n >>> 24) & 0xFF], 4);
  cab.set([0x57, 0x45, 0x42, 0x50], 8);
  return juntar([cab, corpo]);
}

// ---------------------------------------------------------------- GIF

function limparGif(b, rel) {
  const partes = [];
  let p = 13;
  if (b[10] & 0x80) p += 3 * (1 << ((b[10] & 7) + 1));
  partes.push(b.subarray(0, p));
  const subblocos = (q) => {
    while (q < b.length) {
      const n = b[q];
      q += 1 + n;
      if (n === 0) return q;
    }
    throw new ErroArquivo('Este GIF está cortado no fim.');
  };
  let fim = false;
  while (p < b.length) {
    const c = b[p];
    if (c === 0x3B) { partes.push(b.subarray(p, p + 1)); p++; fim = true; break; }
    if (c === 0x2C) {
      let q = p + 10;
      if (b[p + 9] & 0x80) q += 3 * (1 << ((b[p + 9] & 7) + 1));
      q = subblocos(q + 1);
      partes.push(b.subarray(p, q));
      p = q;
      continue;
    }
    if (c === 0x21) {
      const rotulo = b[p + 1];
      const q = subblocos(p + 2);
      const ext = b.subarray(p, q);
      if (rotulo === 0xF9 || rotulo === 0x01) partes.push(ext);
      else if (rotulo === 0xFE) rel.add('texto', 'Comentário', latin1(ext.subarray(3, ext.length - 1)));
      else if (rotulo === 0xFF) {
        const app = latin1(b.subarray(p + 3, p + 14));
        if (app === 'NETSCAPE2.0' || app === 'ANIMEXTS1.0' || app === 'ICCRGBG1012') partes.push(ext);
        else if (app === 'XMP DataXMP') lerXmp(latin1(ext.subarray(14)), rel);
        else rel.add('outro', `Bloco de programa "${legivel(app)}"`, kb(ext.length));
      } else rel.add('outro', 'Bloco de programa', kb(ext.length));
      p = q;
      continue;
    }
    throw new ErroArquivo('Este GIF parece quebrado.');
  }
  if (!fim) throw new ErroArquivo('Este GIF está cortado no fim.');
  if (p < b.length) rel.add('outro', 'Dados depois do fim da imagem', kb(b.length - p));
  return juntar(partes);
}

// ---------------------------------------------------------------- MP4 e MOV (no lugar)

const UUID_C2PA = 'd8fec3d61b0e483c92975828877ec481';
const UUID_XMP = 'be7acfcb97a942e89c71999491e3afac';
const RAIZ_FICA = new Set(['ftyp', 'styp', 'moov', 'mdat', 'moof', 'mfra', 'sidx', 'ssix']);
const MOOV_FICA = new Set(['mvhd', 'trak', 'mvex', 'iods', 'ipmc', 'clip', 'ctab', 'prfl']);
const TRAK_FICA = new Set(['tkhd', 'edts', 'mdia', 'tref', 'trgr', 'tapt', 'load', 'imap', 'matt', 'txas', 'clip', 'kmat']);
const VAZIAS = new Set(['free', 'skip', 'wide']);
const SEMPRE_SAI = new Set(['udta', 'meta', 'uuid', 'XMP_']);
const VISUAIS = new Set(['avc1', 'avc2', 'avc3', 'avc4', 'hvc1', 'hev1', 'dvh1', 'dvhe', 'dva1', 'dvav', 'vp08', 'vp09', 'av01', 'mp4v', 's263', 'h263', 'encv', 'apcn', 'apch', 'apcs', 'apco', 'ap4h', 'ap4x', 'jpeg', 'mjpa', 'mjpb']);
const SONS = new Set(['mp4a', 'lpcm', 'sowt', 'twos', 'ac-3', 'ec-3', 'Opus', 'fLaC', 'alac', 'ipcm', 'fpcm', '.mp3', 'samr', 'sawb']);
const AVC = new Set(['avc1', 'avc2', 'avc3', 'avc4', 'dva1', 'dvav']);
const HEVC = new Set(['hvc1', 'hev1', 'dvh1', 'dvhe']);

function caixa(b, p, fim) {
  if (p + 8 > fim) return null;
  let tam = u32be(b, p);
  const tipo = fourcc(b, p + 4);
  let cab = 8;
  if (tam === 1) {
    if (p + 16 > fim) return null;
    tam = u64be(b, p + 8);
    cab = 16;
  } else if (tam === 0) tam = fim - p;
  if (tam < cab || p + tam > fim) return null;
  let usuario = '';
  if (tipo === 'uuid') {
    if (cab + 16 > tam) return null;
    usuario = Array.from(b.subarray(p + cab, p + cab + 16), (x) => x.toString(16).padStart(2, '0')).join('');
    cab += 16;
  }
  return { tipo, ini: p, fim: p + tam, dados: p + cab, usuario };
}

function filhas(b, ini, fim) {
  const lista = [];
  let p = ini;
  while (p + 8 <= fim) {
    const c = caixa(b, p, fim);
    if (!c) break;
    lista.push(c);
    p = c.fim;
  }
  return { lista, resto: p };
}

function anular(b, c) {
  // vira um bloco "free" vazio do mesmo tamanho: o vídeo não muda de lugar
  const inicio = c.ini + (u32be(b, c.ini) === 1 ? 16 : 8);
  b[c.ini + 4] = 0x66; b[c.ini + 5] = 0x72; b[c.ini + 6] = 0x65; b[c.ini + 7] = 0x65;
  b.fill(0, inicio, c.fim);
}

function dataMp4(seg) {
  const d = new Date(Date.UTC(1904, 0, 1) + seg * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const dd = (n) => String(n).padStart(2, '0');
  return `${dd(d.getUTCDate())}/${dd(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${dd(d.getUTCHours())}:${dd(d.getUTCMinutes())} (UTC)`;
}

function zerarDatas(b, c, rel) {
  const v = b[c.dados];
  const o = c.dados + 4;
  const n = v === 1 ? 8 : 4;
  if (o + 2 * n > c.fim) return;
  const criado = v === 1 ? u64be(b, o) : u32be(b, o);
  const mudado = v === 1 ? u64be(b, o + n) : u32be(b, o + n);
  if (criado) rel.add('data', 'Data de gravação', dataMp4(criado));
  else if (mudado) rel.add('data', 'Data de alteração', dataMp4(mudado));
  b.fill(0, o, o + 2 * n);
}

const ROTULOS_MP4 = {
  '©too': ['aparelho', 'Codificador'], '©swr': ['aparelho', 'Programa usado'], '©enc': ['aparelho', 'Codificado por'],
  '©cmt': ['texto', 'Comentário'], '©nam': ['texto', 'Título'], '©des': ['texto', 'Descrição'], desc: ['texto', 'Descrição'],
  ldes: ['texto', 'Descrição longa'], '©day': ['data', 'Data'], '©xyz': ['local', 'Localização GPS'], '©ART': ['texto', 'Artista'],
  '©aut': ['texto', 'Autor'], '©wrt': ['texto', 'Autor'], aART: ['texto', 'Artista'], '©alb': ['texto', 'Álbum'], cprt: ['texto', 'Direitos'],
  '©cpy': ['texto', 'Direitos'], '©mak': ['aparelho', 'Fabricante'], '©mod': ['aparelho', 'Modelo'], keyw: ['texto', 'Palavras-chave'],
  '©key': ['texto', 'Palavras-chave'], '©gen': ['texto', 'Gênero'], covr: ['outro', 'Imagem de capa'], titl: ['texto', 'Título'],
  dscp: ['texto', 'Descrição'], perf: ['texto', 'Artista'], auth: ['texto', 'Autor'], gnre: ['texto', 'Gênero'], albm: ['texto', 'Álbum'],
  kywd: ['texto', 'Palavras-chave'], loci: ['local', 'Local'], yrrc: ['data', 'Ano'], name: ['texto', 'Nome da faixa'],
};

function rotuloChave(chave) {
  const k = chave.toLowerCase();
  if (k.includes('location')) return ['local', 'Localização GPS'];
  if (k.endsWith('make')) return ['aparelho', 'Fabricante'];
  if (k.endsWith('model')) return ['aparelho', 'Modelo'];
  if (k.includes('software') || k.includes('encoder')) return ['aparelho', 'Programa usado'];
  if (k.includes('date') || k.includes('time')) return ['data', 'Data'];
  if (k.includes('title')) return ['texto', 'Título'];
  if (k.includes('comment')) return ['texto', 'Comentário'];
  if (k.includes('description')) return ['texto', 'Descrição'];
  if (k.includes('keyword')) return ['texto', 'Palavras-chave'];
  if (k.includes('author') || k.includes('artist')) return ['texto', 'Autor'];
  if (k.includes('copyright')) return ['texto', 'Direitos'];
  return ['outro', `Campo "${legivel(chave, 60)}"`];
}

function textoDeItem(b, item) {
  const { lista } = filhas(b, item.dados, item.fim);
  const dado = lista.find((c) => c.tipo === 'data');
  if (dado) {
    const tipoValor = u32be(b, dado.dados) & 0xFFFFFF;
    const v = b.subarray(dado.dados + 8, dado.fim);
    if (tipoValor === 1) return utf8(v);
    if (tipoValor === 2) return utf16(v, false);
    if (tipoValor === 13 || tipoValor === 14 || tipoValor === 27) return `imagem de ${kb(v.length)}`;
    return textosSoltos(v, 3)[0] || kb(v.length);
  }
  return textosSoltos(b.subarray(item.dados, item.fim), 3).join(' ');
}

function relatarMeta(b, c, rel) {
  let ini = c.dados;
  const iso = caixa(b, c.dados + 4, c.fim);
  if (iso && ['hdlr', 'keys', 'ilst', 'xml ', 'ID32', 'iinf', 'iloc', 'pitm', 'free'].includes(iso.tipo)) ini = c.dados + 4;
  const { lista } = filhas(b, ini, c.fim);
  const chaves = [];
  let algo = false;
  for (const f of lista) {
    if (f.tipo === 'keys') {
      const n = u32be(b, f.dados + 4);
      let q = f.dados + 8;
      for (let i = 0; i < n && q + 8 <= f.fim; i++) {
        const t = u32be(b, q);
        if (t < 8) break;
        chaves.push(utf8(b.subarray(q + 8, q + t)));
        q += t;
      }
    }
  }
  for (const f of lista) {
    if (f.tipo === 'ilst') {
      for (const item of filhas(b, f.dados, f.fim).lista) {
        const idx = u32be(b, item.ini + 4);
        const [tipo, nome] = chaves.length && idx >= 1 && idx <= chaves.length
          ? rotuloChave(chaves[idx - 1])
          : ROTULOS_MP4[item.tipo] || ['outro', `Campo "${legivel(item.tipo)}"`];
        const valor = textoDeItem(b, item);
        rel.add(tipo, nome, valor);
        algo = true;
      }
    } else if (f.tipo === 'xml ' || f.tipo === 'XMP_') {
      const x = utf8(b.subarray(f.dados + (f.tipo === 'xml ' ? 4 : 0), f.fim));
      if (/x:xmpmeta|rdf:RDF/.test(x)) lerXmp(x, rel); else rel.add('texto', 'Texto XML', x);
      algo = true;
    } else if (f.tipo === 'ID32') {
      rel.add('texto', 'Etiqueta ID3', textosSoltos(b.subarray(f.dados, f.fim), 4).join(' '));
      algo = true;
    }
  }
  if (!algo) rel.add('outro', 'Bloco de metadados', textosSoltos(b.subarray(c.dados, c.fim), 4).slice(0, 3).join(' ') || kb(c.fim - c.ini));
}

function relatarUdta(b, c, rel) {
  const { lista } = filhas(b, c.dados, c.fim);
  for (const f of lista) {
    if (VAZIAS.has(f.tipo)) continue;
    if (f.tipo === 'meta') { relatarMeta(b, f, rel); continue; }
    if (f.tipo === 'XMP_') { lerXmp(utf8(b.subarray(f.dados, f.fim)), rel); continue; }
    const [tipo, nome] = ROTULOS_MP4[f.tipo] || ['outro', `Campo "${legivel(f.tipo)}"`];
    let valor = '';
    if (f.tipo.charCodeAt(0) === 0xA9 && f.dados + 4 <= f.fim) {
      const n = u16be(b, f.dados);
      valor = n && f.dados + 4 + n <= f.fim ? utf8(b.subarray(f.dados + 4, f.dados + 4 + n)) : textoDeItem(b, f);
    } else valor = textosSoltos(b.subarray(f.dados, f.fim), 3).join(' ');
    rel.add(tipo, nome, valor || kb(f.fim - f.ini));
  }
}

function relatarSolto(b, c, rel) {
  if (c.tipo === 'udta') return relatarUdta(b, c, rel);
  if (c.tipo === 'meta') return relatarMeta(b, c, rel);
  if (c.tipo === 'XMP_') return lerXmp(utf8(b.subarray(c.dados, c.fim)), rel);
  if (c.tipo === 'uuid') {
    const d = b.subarray(c.dados, c.fim);
    if (c.usuario === UUID_C2PA) return lerC2pa(d, rel);
    if (c.usuario === UUID_XMP) return lerXmp(utf8(d), rel);
    return rel.add('outro', 'Bloco de programa (uuid)', textosSoltos(d, 4).slice(0, 3).join(' ') || kb(d.length));
  }
  return rel.add('outro', `Bloco de programa "${legivel(c.tipo)}"`, textosSoltos(b.subarray(c.dados, c.fim), 4).slice(0, 3).join(' ') || kb(c.fim - c.ini));
}

function esvaziar(b, c, rel) {
  // bloco livre: fica, mas sem nada dentro (alguns programas escrevem o próprio nome ali)
  const textos = textosSoltos(b.subarray(c.dados, c.fim), 6);
  if (textos.length) rel.add('aparelho', 'Texto em área livre do arquivo', textos.slice(0, 3).join(' '));
  b.fill(0, c.dados, c.fim);
}

function limparSei(b, ini, fim, rel) {
  let p = ini;
  let zeros = 0;
  const proximo = () => {
    if (p >= fim) return -1;
    if (zeros >= 2 && b[p] === 3) { p++; zeros = 0; if (p >= fim) return -1; }
    const pos = p;
    zeros = b[p] === 0 ? zeros + 1 : 0;
    p++;
    return pos;
  };
  while (p < fim) {
    if (b[p] === 0x80 && b.subarray(p + 1, fim).every((x) => x === 0)) return;
    let tipo = 0;
    let pos;
    do { pos = proximo(); if (pos < 0) return; tipo += b[pos]; } while (b[pos] === 0xFF);
    let tam = 0;
    do { pos = proximo(); if (pos < 0) return; tam += b[pos]; } while (b[pos] === 0xFF);
    if (!tam) continue;
    const primeiro = proximo();
    if (primeiro < 0) return;
    let ultimo = primeiro;
    for (let i = 1; i < tam; i++) { ultimo = proximo(); if (ultimo < 0) return; }
    const junto = ultimo - primeiro + 1 === tam;
    const quebraria = zeros >= 2 && p < fim && b[p] === 3;
    const jaLimpo = b.subarray(primeiro, primeiro + tam).every((x) => x === 0x20);
    if (tipo === 5 && tam >= 16 && junto && !quebraria && !jaLimpo) {
      const texto = legivel(latin1(b.subarray(primeiro + 16, primeiro + tam)).replace(/\0+$/, ''));
      rel.add('aparelho', 'Texto do codificador dentro do vídeo', texto || 'código do programa');
      b.fill(0x20, primeiro, primeiro + tam);
      zeros = 0;
    }
  }
}

function limparNals(b, ini, fim, nalLen, hevc, rel) {
  let p = ini;
  while (p + nalLen < fim) {
    let len = 0;
    for (let k = 0; k < nalLen; k++) len = len * 256 + b[p + k];
    const q = p + nalLen;
    if (!len || q + len > fim) return;
    const t = hevc ? (b[q] >> 1) & 0x3F : b[q] & 0x1F;
    if (!hevc && t === 6) limparSei(b, q + 1, q + len, rel);
    else if (hevc && (t === 39 || t === 40)) limparSei(b, q + 2, q + len, rel);
    p = q + len;
  }
}

function amostrasDaFaixa(b, f) {
  // devolve [inícios, tamanhos] das amostras, ou null se as tabelas não batem
  const co = f.stco || f.co64;
  if (!co || !f.stsc || !(f.stsz || f.stz2)) return null;
  let n = 0;
  let tamanho;
  if (f.stsz) {
    const fixo = u32be(b, f.stsz.dados + 4);
    n = u32be(b, f.stsz.dados + 8);
    if (fixo) tamanho = () => fixo;
    else {
      if (f.stsz.dados + 12 + 4 * n > f.stsz.fim) return null;
      tamanho = (i) => u32be(b, f.stsz.dados + 12 + 4 * i);
    }
  } else {
    const campo = b[f.stz2.dados + 7];
    n = u32be(b, f.stz2.dados + 8);
    const base = f.stz2.dados + 12;
    if (campo === 16) tamanho = (i) => u16be(b, base + 2 * i);
    else if (campo === 8) tamanho = (i) => b[base + i];
    else if (campo === 4) tamanho = (i) => (i % 2 ? b[base + (i >> 1)] & 0x0F : b[base + (i >> 1)] >> 4);
    else return null;
  }
  if (n > b.length) return null;
  const blocos = u32be(b, co.dados + 4);
  const largura = f.stco ? 4 : 8;
  if (co.dados + 8 + largura * blocos > co.fim) return null;
  const inicioDoBloco = (i) => (f.stco ? u32be(b, co.dados + 8 + 4 * i) : u64be(b, co.dados + 8 + 8 * i));
  const entradas = u32be(b, f.stsc.dados + 4);
  if (f.stsc.dados + 8 + 12 * entradas > f.stsc.fim) return null;
  const inicios = new Float64Array(n);
  const tamanhos = new Float64Array(n);
  let s = 0;
  for (let e = 0; e < entradas; e++) {
    const o = f.stsc.dados + 8 + 12 * e;
    const primeiro = u32be(b, o);
    const porBloco = u32be(b, o + 4);
    const proximo = e + 1 < entradas ? u32be(b, o + 12) : blocos + 1;
    for (let k = primeiro; k < proximo && k <= blocos; k++) {
      let off = inicioDoBloco(k - 1);
      for (let j = 0; j < porBloco && s < n; j++) {
        const t = tamanho(s);
        inicios[s] = off;
        tamanhos[s] = t;
        off += t;
        s++;
      }
    }
  }
  return s === n ? { inicios, tamanhos, n } : null;
}

function limparMp4(src, rel) {
  const b = src.slice();
  const faixas = [];
  const mdats = [];
  let fragmentado = false;
  let comprimido = false;

  const visitarStsd = (stsd, faixa) => {
    const { lista } = filhas(b, stsd.dados + 8, stsd.fim);
    for (const e of lista) {
      if (!faixa.codec) faixa.codec = e.tipo;
      if ((VISUAIS.has(e.tipo) || SONS.has(e.tipo)) && e.ini + 24 <= e.fim) {
        const vendedor = latin1(b.subarray(e.ini + 20, e.ini + 24));
        if (/^[\x20-\x7E]{4}$/.test(vendedor) && vendedor.trim()) rel.add('aparelho', 'Assinatura do programa na faixa', vendedor);
        b.fill(0, e.ini + 20, e.ini + 24);
      }
      if (!VISUAIS.has(e.tipo) || e.ini + 86 > e.fim) continue;
      const nome = legivel(latin1(b.subarray(e.ini + 51, e.ini + 51 + Math.min(31, b[e.ini + 50]))));
      if (nome) rel.add('aparelho', 'Codificador do vídeo', nome);
      b.fill(0, e.ini + 50, e.ini + 82);
      for (const f of filhas(b, e.ini + 86, e.fim).lista) {
        if (f.tipo === 'avcC' && AVC.has(e.tipo)) faixa.nalLen = (b[f.dados + 4] & 3) + 1;
        else if (f.tipo === 'hvcC' && HEVC.has(e.tipo)) {
          faixa.nalLen = (b[f.dados + 21] & 3) + 1;
          faixa.hevc = true;
          let q = f.dados + 22;
          const arrays = b[q++];
          for (let i = 0; i < arrays && q + 3 <= f.fim; i++) {
            const t = b[q] & 0x3F;
            const k = u16be(b, q + 1);
            q += 3;
            for (let j = 0; j < k && q + 2 <= f.fim; j++) {
              const L = u16be(b, q);
              q += 2;
              if ((t === 39 || t === 40) && q + L <= f.fim) limparSei(b, q + 2, q + L, rel);
              q += L;
            }
          }
        } else if (SEMPRE_SAI.has(f.tipo)) { relatarSolto(b, f, rel); anular(b, f); }
      }
    }
  };

  const visitarProfundo = (c, faixa) => {
    // mdia, minf, stbl, dinf e companhia: fica tudo que forma o vídeo; sai metadado
    for (const f of filhas(b, c.dados, c.fim).lista) {
      if (SEMPRE_SAI.has(f.tipo)) { relatarSolto(b, f, rel); anular(b, f); continue; }
      if (VAZIAS.has(f.tipo)) { esvaziar(b, f, rel); continue; }
      if (f.tipo === 'mdhd') zerarDatas(b, f, rel);
      else if (f.tipo === 'hdlr') {
        if (c.tipo === 'mdia') faixa.manipulador = fourcc(b, f.dados + 8);
        const nome = legivel(latin1(b.subarray(f.dados + 24, f.fim)));
        if (nome && !/^(Video|Sound|Data|Alias ?Data|Text|Meta|Hint|Timecode)Handler$|^Core Media (Video|Audio|Data Handler)$|^(Apple )?Alias Data Handler$|^DataHandler$/i.test(nome)) {
          rel.add('aparelho', 'Nome gravado na faixa', nome);
        }
        b.fill(0, f.dados + 24, f.fim);
      } else if (f.tipo === 'stsd') visitarStsd(f, faixa);
      else if (['stsz', 'stz2', 'stsc', 'stco', 'co64'].includes(f.tipo)) faixa[f.tipo] = f;
      else if (['minf', 'stbl', 'dinf'].includes(f.tipo)) visitarProfundo(f, faixa);
    }
  };

  const visitarTrak = (trak) => {
    const faixa = { trak, codec: '', manipulador: '', nalLen: 0, hevc: false };
    for (const f of filhas(b, trak.dados, trak.fim).lista) {
      if (f.tipo === 'tkhd') zerarDatas(b, f, rel);
      else if (f.tipo === 'mdia') visitarProfundo(f, faixa);
      else if (VAZIAS.has(f.tipo)) esvaziar(b, f, rel);
      else if (!TRAK_FICA.has(f.tipo)) { relatarSolto(b, f, rel); anular(b, f); }
    }
    if (faixa.manipulador === 'meta' || ['mebx', 'gpmd', 'camm'].includes(faixa.codec)) {
      rel.add(faixa.codec === 'gpmd' || faixa.codec === 'camm' ? 'local' : 'outro', 'Faixa escondida de dados', `faixa "${faixa.codec || faixa.manipulador}" com metadados ao longo do vídeo`);
      anular(b, trak);
      faixa.removida = true;
    }
    faixas.push(faixa);
  };

  const { lista: raiz, resto } = filhas(b, 0, b.length);
  if (!raiz.some((c) => c.tipo === 'moov')) throw new ErroArquivo('Não achei o índice do vídeo (moov). O arquivo pode estar incompleto.');
  for (const c of raiz) {
    if (c.tipo === 'moov') {
      for (const f of filhas(b, c.dados, c.fim).lista) {
        if (f.tipo === 'mvhd') zerarDatas(b, f, rel);
        else if (f.tipo === 'trak') visitarTrak(f);
        else if (f.tipo === 'mvex') fragmentado = true;
        else if (f.tipo === 'cmov') comprimido = true;
        else if (VAZIAS.has(f.tipo)) esvaziar(b, f, rel);
        else if (!MOOV_FICA.has(f.tipo)) { relatarSolto(b, f, rel); anular(b, f); }
      }
    } else if (c.tipo === 'mdat') mdats.push(c);
    else if (c.tipo === 'moof') fragmentado = true;
    else if (VAZIAS.has(c.tipo)) esvaziar(b, c, rel);
    else if (!RAIZ_FICA.has(c.tipo)) { relatarSolto(b, c, rel); anular(b, c); }
  }
  if (comprimido) throw new ErroArquivo('Este MOV usa um índice comprimido (formato antigo do QuickTime), que ainda não sei limpar.');

  if (fragmentado) {
    rel.avisar('Vídeo em pedaços (fragmentado): saíram os blocos de metadados e as datas; o texto interno do codificador, se houver, ficou.');
  } else {
    // amostras de cada faixa que fica
    const usadas = [];
    let tabelasOk = true;
    for (const f of faixas) {
      if (f.removida) continue;
      const a = amostrasDaFaixa(b, f);
      if (!a) { tabelasOk = false; continue; }
      for (let i = 0; i < a.n; i++) usadas.push([a.inicios[i], a.inicios[i] + a.tamanhos[i]]);
      if (f.nalLen && (AVC.has(f.codec) || HEVC.has(f.codec))) {
        for (let i = 0; i < a.n; i++) {
          const ini = a.inicios[i];
          const fim = ini + a.tamanhos[i];
          if (fim <= b.length) limparNals(b, ini, fim, f.nalLen, f.hevc, rel);
        }
      }
    }
    // pedaços do mdat que nenhuma faixa usa: zerados (é onde costuma ficar o que foi escondido)
    const dentro = (x) => mdats.some((m) => x[0] >= m.dados && x[1] <= m.fim);
    if (tabelasOk && mdats.length && usadas.every(dentro)) {
      usadas.sort((x, y) => x[0] - y[0]);
      const buracos = [];
      let total = 0;
      let livre = 0;
      for (const m of mdats) {
        total += m.fim - m.dados;
        let cursor = m.dados;
        for (const [ini, fim] of usadas) {
          if (fim <= m.dados || ini >= m.fim) continue;
          if (ini > cursor) { buracos.push([cursor, ini]); livre += ini - cursor; }
          cursor = Math.max(cursor, fim);
        }
        if (cursor < m.fim) { buracos.push([cursor, m.fim]); livre += m.fim - cursor; }
      }
      const comDados = buracos.some(([ini, fim]) => b.subarray(ini, fim).some((x) => x !== 0));
      if (livre && comDados && livre <= Math.max(total * 0.25, 65536)) {
        let texto = '';
        for (const [ini, fim] of buracos) {
          if (!texto) texto = textosSoltos(b.subarray(ini, Math.min(fim, ini + 65536)), 6).slice(0, 2).join(' ');
          b.fill(0, ini, fim);
        }
        rel.add('outro', 'Área sem uso dentro do vídeo', texto ? `${kb(livre)} zerados; tinha: ${texto}` : `${kb(livre)} zerados`);
      } else if (livre && comDados) rel.avisar('Há uma área grande sem uso dentro do vídeo; por segurança ela ficou como estava.');
    } else if (!tabelasOk) rel.avisar('Não consegui ler o índice de uma das faixas; os metadados saíram, mas o texto interno do codificador pode ter ficado.');
  }

  if (resto < b.length) {
    rel.add('outro', 'Dados soltos no fim do arquivo', kb(b.length - resto));
    return b.subarray(0, resto);
  }
  return b;
}

// ---------------------------------------------------------------- WebM e MKV (no lugar)

const EB = {
  SEGMENT: 0x18538067, INFO: 0x1549A966, TRACKS: 0x1654AE6B, TRACK: 0xAE, CLUSTER: 0x1F43B675, TAGS: 0x1254C367,
  ATTACH: 0x1941A469, VOID: 0xEC, SEEKHEAD: 0x114D9B74, CUES: 0x1C53BB6B, CHAPTERS: 0x1043A770, CRC: 0xBF,
};
const NIVEL1 = new Set([EB.SEEKHEAD, EB.INFO, EB.TRACKS, EB.CLUSTER, EB.CUES, EB.CHAPTERS, EB.TAGS, EB.ATTACH]);

function ebId(b, p) {
  const x = b[p];
  const n = x >= 0x80 ? 1 : x >= 0x40 ? 2 : x >= 0x20 ? 3 : x >= 0x10 ? 4 : 0;
  if (!n || p + n > b.length) return null;
  let id = 0;
  for (let i = 0; i < n; i++) id = id * 256 + b[p + i];
  return { id, n };
}

function ebTam(b, p) {
  if (p >= b.length) return null;
  const x = b[p];
  let n = 1;
  let m = 0x80;
  while (n <= 8 && !(x & m)) { n++; m >>= 1; }
  if (n > 8 || p + n > b.length) return null;
  let v = x & (m - 1);
  let uns = v === m - 1;
  for (let i = 1; i < n; i++) { v = v * 256 + b[p + i]; if (b[p + i] !== 0xFF) uns = false; }
  return { v: uns ? -1 : v, n };
}

function ebEl(b, p, fim) {
  const id = ebId(b, p);
  if (!id) return null;
  const t = ebTam(b, p + id.n);
  if (!t) return null;
  const dados = p + id.n + t.n;
  const fimEl = t.v < 0 ? -1 : dados + t.v;
  if (fimEl > fim) return null;
  return { id: id.id, ini: p, dados, fim: fimEl };
}

function ebFilhos(b, ini, fim) {
  const lista = [];
  let p = ini;
  while (p < fim) {
    const e = ebEl(b, p, fim);
    if (!e || e.fim < 0) break;
    lista.push(e);
    p = e.fim;
  }
  return lista;
}

function ebAnular(b, e) {
  // troca o elemento por um "Void" do mesmo tamanho
  const total = e.fim - e.ini;
  const m = total >= 9 ? 8 : total - 1;
  const v = total - 1 - m;
  b[e.ini] = EB.VOID;
  let resto = v;
  for (let i = m - 1; i >= 0; i--) { b[e.ini + 1 + i] = resto % 256; resto = Math.floor(resto / 256); }
  b[e.ini + 1] |= 1 << (8 - m);
  b.fill(0, e.ini + 1 + m, e.fim);
}

function ebTexto(b, e) {
  return utf8(b.subarray(e.dados, e.fim)).replace(/\0+$/, '');
}

function relatarTags(b, e, rel) {
  const pares = [];
  const andar = (el) => {
    for (const f of ebFilhos(b, el.dados, el.fim)) {
      if (f.id === 0x7373 || f.id === 0x67C8) {
        if (f.id === 0x67C8) {
          const filhos = ebFilhos(b, f.dados, f.fim);
          const nome = filhos.find((x) => x.id === 0x45A3);
          const valor = filhos.find((x) => x.id === 0x4487);
          if (nome) pares.push([ebTexto(b, nome), valor ? ebTexto(b, valor) : '']);
        }
        andar(f);
      }
    }
  };
  andar(e);
  for (const [nome, valor] of pares) {
    const k = nome.toLowerCase();
    if (k === 'duration') continue;
    const tipo = /encoder|software|handler|vendor|writing/.test(k) ? 'aparelho' : /date|time/.test(k) ? 'data' : /location|gps/.test(k) ? 'local' : 'texto';
    rel.add(tipo, `Etiqueta "${legivel(nome, 40)}"`, valor);
  }
  if (!pares.length) rel.add('outro', 'Etiquetas', kb(e.fim - e.ini));
}

function limparWebm(src, rel) {
  const b = src.slice();
  const cab = ebEl(b, 0, b.length);
  if (!cab || cab.fim < 0) throw new ErroArquivo('Este WebM parece quebrado.');
  const seg = ebEl(b, cab.fim, b.length);
  if (!seg || seg.id !== EB.SEGMENT) throw new ErroArquivo('Não achei o conteúdo deste WebM.');
  const fimSeg = seg.fim < 0 ? b.length : seg.fim;
  let p = seg.dados;
  while (p < fimSeg) {
    const e = ebEl(b, p, fimSeg);
    if (!e) break;
    if (e.fim < 0) {
      // bloco de tamanho desconhecido (gravação ao vivo): só os "Cluster" usam isso; anda até o próximo bloco grande
      if (e.id !== EB.CLUSTER) break;
      let q = e.dados;
      while (q < fimSeg) {
        const id = ebId(b, q);
        if (!id || NIVEL1.has(id.id)) break;
        const f = ebEl(b, q, fimSeg);
        if (!f || f.fim < 0) { q = fimSeg; break; }
        q = f.fim;
      }
      p = q;
      continue;
    }
    if (e.id === EB.INFO) {
      for (const f of ebFilhos(b, e.dados, e.fim)) {
        if (f.id === 0x4461) {
          const ns = (u32be(b, f.dados) | 0) * 4294967296 + u32be(b, f.dados + 4);
          const d = new Date(Date.UTC(2001, 0, 1) + ns / 1e6);
          if (ns && !Number.isNaN(d.getTime())) rel.add('data', 'Data de gravação', `${d.toISOString().slice(0, 16).replace('T', ' ')} (UTC)`);
          ebAnular(b, f);
        } else if (f.id === 0x7BA9) {
          const t = ebTexto(b, f);
          if (t) rel.add('texto', 'Título', t);
          ebAnular(b, f);
        } else if (f.id === 0x4D80 || f.id === 0x5741) {
          const t = ebTexto(b, f);
          if (t) rel.add('aparelho', f.id === 0x4D80 ? 'Programa que montou o vídeo' : 'Programa que gravou o vídeo', t);
          b.fill(0, f.dados, f.fim);
        } else if (f.id === 0x73A4) {
          rel.add('outro', 'Código único do arquivo', 'trocado por um aleatório');
          const novo = new Uint8Array(f.fim - f.dados);
          globalThis.crypto.getRandomValues(novo);
          b.set(novo, f.dados);
        } else if (f.id === EB.VOID) b.fill(0, f.dados, f.fim);
      }
    } else if (e.id === EB.TRACKS) {
      for (const t of ebFilhos(b, e.dados, e.fim)) {
        if (t.id !== EB.TRACK) continue;
        for (const f of ebFilhos(b, t.dados, t.fim)) {
          if (f.id === 0x536E || f.id === 0x258688) {
            const s = ebTexto(b, f);
            if (s) rel.add(f.id === 0x536E ? 'texto' : 'aparelho', f.id === 0x536E ? 'Nome da faixa' : 'Nome do codificador', s);
            ebAnular(b, f);
          }
        }
      }
    } else if (e.id === EB.TAGS) {
      relatarTags(b, e, rel);
      ebAnular(b, e);
    } else if (e.id === EB.ATTACH) {
      const nomes = [];
      for (const a of ebFilhos(b, e.dados, e.fim)) for (const f of ebFilhos(b, a.dados, a.fim)) if (f.id === 0x466E) nomes.push(ebTexto(b, f));
      rel.add('outro', 'Arquivo anexado ao vídeo', nomes.join(', ') || kb(e.fim - e.ini));
      ebAnular(b, e);
    } else if (e.id === EB.VOID) {
      b.fill(0, e.dados, e.fim);
    }
    p = e.fim;
  }
  return b;
}
