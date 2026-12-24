// Limpador de metadados · tela
import { limpar, analisarSolto, ErroArquivo, TIPOS, NOMES_FORMATO, EXTENSOES, EH_VIDEO, VERSAO } from './limpar.js?v=1.1.0';
import { zipar } from './zip.js?v=1.1.0';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICONES = {
  borracha: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
  subir: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
  baixar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  escudo: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  ok: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  alerta: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  erro: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  ia: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
  local: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  aparelho: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
  data: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  texto: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  outro: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  imagem: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  video: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  lixo: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  pacote: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
  instalar: '<path d="M12 13V7"/><path d="m15 10-3 3-3-3"/><rect width="20" height="14" x="2" y="3" rx="2"/><path d="M12 17v4"/><path d="M8 21h8"/>',
  girando: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  seta: '<path d="m6 9 6 6 6-6"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  lapis: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
};

const icone = (nome, classe = '') => `<svg class="ic ${classe}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONES[nome] || ''}</svg>`;

const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const LIMITE = 2 * 1024 * 1024 * 1024;
const ORDEM_TIPOS = ['ia', 'local', 'aparelho', 'data', 'texto', 'outro'];

const estado = {
  itens: [],
  fila: Promise.resolve(),
  contador: { foto: 0, video: 0 },
  nomeNeutro: localStorage.getItem('limpador.nome') !== 'original',
};

function tamanho(n) {
  if (n < 1024) return `${n} bytes`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2).replace('.', ',')} GB`;
}

function extensaoDe(nome) {
  const m = /\.([a-z0-9]{2,5})$/i.exec(nome || '');
  return m ? m[1].toLowerCase() : '';
}

// Nome digitado pela pessoa: sem o que o Windows recusa, sem a extensão repetida, até 120 letras.
function nomeLimpo(texto, ext) {
  let s = String(texto ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '').replace(/\s+/g, ' ').trim();
  for (const e of ext === 'jpg' ? ['jpg', 'jpeg'] : [ext]) {
    if (e && s.toLowerCase().endsWith(`.${e}`)) { s = s.slice(0, -(e.length + 1)); break; }
  }
  s = s.replace(/^[. ]+|[. ]+$/g, '').slice(0, 120).replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s += '-1';
  return s;
}

function basePadrao(item) {
  if (!estado.nomeNeutro) return nomeLimpo(item.arquivo.name.replace(/\.[^.]+$/, ''), '') || 'arquivo';
  return `${item.video ? 'video' : 'foto'}-${String(item.numero).padStart(2, '0')}`;
}

const baseDeSaida = (item) => nomeLimpo(item.nomeProprio, item.extensao) || basePadrao(item);
const nomeDeSaida = (item) => `${baseDeSaida(item)}.${item.extensao}`;

// Fecha o que foi digitado: mostra o nome que vai ser usado; vazio ou igual ao padrão volta a seguir a opção.
function firmarNome(item, campo) {
  const limpo = nomeLimpo(campo.value, item.extensao);
  item.nomeProprio = limpo && limpo !== basePadrao(item) ? limpo : null;
  campo.value = baseDeSaida(item);
}

// ---------------------------------------------------------------- processamento

function adicionar(arquivos) {
  for (const arquivo of arquivos) {
    const item = { id: crypto.randomUUID(), arquivo, estado: 'esperando' };
    estado.itens.push(item);
    criarCartao(item);
    estado.fila = estado.fila.then(() => processar(item));
  }
  atualizarRodape();
}

async function processar(item) {
  if (!estado.itens.includes(item)) return;
  item.estado = 'lendo';
  desenhar(item);
  try {
    if (item.arquivo.size > LIMITE) throw new ErroArquivo('Arquivo grande demais para limpar no navegador (o limite é 2 GB).');
    const bytes = new Uint8Array(await item.arquivo.arrayBuffer());
    const r = await limpar(bytes);
    if (r.suportado) {
      item.formato = r.formato;
      item.video = EH_VIDEO(r.formato);
      item.resultado = r;
      const ext = extensaoDe(item.arquivo.name);
      if (r.formato === 'mp4') item.extensao = ['mov', 'm4v', 'mp4', '3gp'].includes(ext) ? ext : 'mp4';
      else if (r.formato === 'webm') item.extensao = ext === 'mkv' ? 'mkv' : 'webm';
      else item.extensao = EXTENSOES[r.formato];
      const tipo = r.formato === 'mp4' ? (item.extensao === 'mov' ? 'video/quicktime' : 'video/mp4')
        : r.formato === 'webm' ? (item.extensao === 'mkv' ? 'video/x-matroska' : 'video/webm') : MIME[r.formato];
      item.saida = new Blob([r.bytes], { type: tipo });
      item.conferencia = (await limpar(r.bytes)).rastros;
    } else {
      await redesenhar(item, r.formato);
    }
    item.numero = ++estado.contador[item.video ? 'video' : 'foto'];
    item.estado = 'pronto';
  } catch (e) {
    item.estado = 'erro';
    item.erro = e instanceof ErroArquivo ? e.message : (e && e.motivo) || 'Não consegui ler este arquivo. Ele pode estar incompleto ou num formato que ainda não aceito.';
    if (!(e instanceof ErroArquivo) && !(e && e.motivo)) console.error(e);
  }
  desenhar(item);
  atualizarRodape();
}

// HEIC, AVIF e outros que o navegador abre mas que não leio por dentro: redesenha sem nada além dos pixels.
async function redesenhar(item, formato) {
  const ehImagem = formato === 'heif' || (item.arquivo.type || '').startsWith('image/');
  if (!ehImagem) {
    const erro = new Error('não aceito');
    erro.motivo = 'Este formato ainda não é aceito. Use JPEG, PNG, WebP, GIF, HEIC, AVIF, MP4, MOV ou WebM.';
    throw erro;
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(item.arquivo);
  } catch {
    const erro = new Error('não abre');
    erro.motivo = formato === 'heif'
      ? 'Este navegador não abre HEIC. Abra a foto no celular ou no app Fotos e salve como JPEG antes.'
      : 'Este navegador não conseguiu abrir esta imagem.';
    throw erro;
  }
  const tela = document.createElement('canvas');
  tela.width = bitmap.width;
  tela.height = bitmap.height;
  const ctx = tela.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  const px = ctx.getImageData(0, 0, tela.width, tela.height).data;
  let transparente = false;
  for (let i = 3; i < px.length; i += 4) if (px[i] < 255) { transparente = true; break; }
  const tipo = transparente ? 'image/png' : 'image/jpeg';
  const blob = await new Promise((ok) => tela.toBlob(ok, tipo, 0.92));
  if (!blob) throw new ErroArquivo('Não consegui redesenhar esta imagem.');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const r = await limpar(bytes);
  item.formato = transparente ? 'png' : 'jpeg';
  item.video = false;
  item.extensao = transparente ? 'png' : 'jpg';
  item.saida = new Blob([r.bytes || bytes], { type: tipo });
  item.redesenhada = true;
  const achados = analisarSolto(new Uint8Array(await item.arquivo.arrayBuffer()));
  item.resultado = {
    rastros: [...achados, { tipo: 'outro', titulo: 'Todo o metadado do arquivo original', detalhe: `a imagem foi redesenhada e virou ${transparente ? 'PNG' : 'JPEG'}` }],
    mantidos: [],
    avisos: [`Este formato (${formato === 'heif' ? 'HEIC/AVIF' : (item.arquivo.type || 'imagem')}) foi convertido: a cópia limpa é ${transparente ? 'PNG' : 'JPEG'}, com uma recompressão leve.`],
  };
  item.conferencia = r.rastros || [];
}

// ---------------------------------------------------------------- tela

const lista = $('#lista');
const vivo = $('#aviso-vivo');

function criarCartao(item) {
  const art = document.createElement('article');
  art.className = 'cartao';
  art.dataset.id = item.id;
  art.innerHTML = `<div class="previa">${icone('imagem', 'grande')}</div><div class="corpo"></div>`;
  lista.prepend(art);
  item.el = art;
  desenhar(item);
}

function contagens(rastros) {
  const c = {};
  for (const r of rastros) c[r.tipo] = (c[r.tipo] || 0) + 1;
  return ORDEM_TIPOS.filter((t) => c[t]).map((t) => `<span class="selo selo-${t}">${icone(t)}${esc(TIPOS[t])} <b>${c[t]}</b></span>`).join('');
}

function desenhar(item) {
  const el = item.el;
  if (!el) return;
  const corpo = $('.corpo', el);
  const nome = `<h3 class="nome" title="${esc(item.arquivo.name)}">${esc(item.arquivo.name)}</h3>`;
  if (item.estado === 'esperando' || item.estado === 'lendo') {
    corpo.innerHTML = `${nome}<p class="situacao">${icone('girando', 'gira')} ${item.estado === 'lendo' ? 'Lendo e limpando…' : 'Na fila…'} <span class="leve">${esc(tamanho(item.arquivo.size))}</span></p>`;
    return;
  }
  if (item.estado === 'erro') {
    el.classList.add('com-erro');
    corpo.innerHTML = `${nome}<p class="situacao ruim">${icone('erro')} ${esc(item.erro)}</p>
      <div class="acoes"><button type="button" class="botao fraco" data-acao="tirar">${icone('lixo')} Tirar da lista</button></div>`;
    vivo.textContent = `${item.arquivo.name}: ${item.erro}`;
    return;
  }
  const r = item.resultado;
  const n = r.rastros.length;
  const previa = $('.previa', el);
  if (!item.url) {
    item.url = URL.createObjectURL(item.saida);
    previa.innerHTML = item.video
      ? `<video src="${item.url}#t=0.1" controls muted playsinline preload="metadata" aria-label="Prévia da cópia limpa"></video>`
      : `<img src="${item.url}" alt="Prévia da cópia limpa">`;
  }
  const resumo = item.redesenhada
    ? `${icone('ok')} Imagem redesenhada sem nenhum metadado.`
    : n
      ? `${icone('ok')} Achei ${n} ${n === 1 ? 'rastro' : 'rastros'} e ${n === 1 ? 'tirei' : 'tirei todos'}.`
      : `${icone('ok')} Nada para tirar: o arquivo já estava limpo.`;
  const itens = [...r.rastros]
    .sort((a, b) => ORDEM_TIPOS.indexOf(a.tipo) - ORDEM_TIPOS.indexOf(b.tipo))
    .map((x) => `<li class="rastro rastro-${x.tipo}">${icone(x.tipo)}<span><b>${esc(x.titulo)}</b>${x.detalhe ? `<span class="detalhe">${esc(x.detalhe)}</span>` : ''}</span><span class="sr-only"> (${esc(TIPOS[x.tipo])})</span></li>`)
    .join('');
  const mantidos = r.mantidos.length
    ? `<p class="mantido">${icone('escudo')} Ficou: ${r.mantidos.map((m) => `${esc(m.titulo)}, ${esc(m.detalhe)}`).join('; ')}.</p>` : '';
  const avisos = r.avisos.map((a) => `<p class="situacao atencao">${icone('alerta')} ${esc(a)}</p>`).join('');
  const sobrou = item.conferencia || [];
  const conferida = sobrou.length
    ? `<p class="situacao atencao">${icone('alerta')} Na conferência ainda apareceu: ${esc(sobrou.map((s) => s.titulo).join(', '))}.</p>`
    : `<p class="conferido">${icone('escudo')} Conferi a cópia limpa de novo: nenhum metadado sobrou.</p>`;
  corpo.innerHTML = `${nome}
    <p class="leve">${esc(NOMES_FORMATO[item.formato] || '')} · ${esc(tamanho(item.arquivo.size))} → ${esc(tamanho(item.saida.size))}</p>
    <p class="situacao boa">${resumo}</p>
    ${n ? `<div class="selos">${contagens(r.rastros)}</div>
    <details class="detalhes"><summary>${icone('seta', 'seta')} Ver o que saiu</summary><ul>${itens}</ul></details>` : ''}
    ${mantidos}${avisos}${conferida}
    <div class="acoes">
      <button type="button" class="botao" data-acao="baixar">${icone('baixar')} Baixar limpo</button>
      <label class="campo-nome" title="Nome do arquivo baixado: toque para trocar">${icone('lapis')}<span class="sr-only">Nome do arquivo baixado</span><input type="text" class="nome-saida" value="${esc(baseDeSaida(item))}" placeholder="${esc(basePadrao(item))}" maxlength="140" spellcheck="false" autocomplete="off" enterkeyhint="done"><span class="ext">.${esc(item.extensao)}</span></label>
      <button type="button" class="botao fraco so-icone" data-acao="tirar" aria-label="Tirar da lista" title="Tirar da lista">${icone('lixo')}</button>
    </div>`;
  vivo.textContent = `${item.arquivo.name}: ${n} ${n === 1 ? 'rastro tirado' : 'rastros tirados'}.`;
}

function atualizarRodape() {
  const prontos = estado.itens.filter((i) => i.estado === 'pronto');
  const temItens = estado.itens.length > 0;
  $('#barra-lista').hidden = !temItens;
  $('#baixar-todos').hidden = prontos.length < 2;
  $('#total').textContent = temItens
    ? `${prontos.length} de ${estado.itens.length} ${estado.itens.length === 1 ? 'arquivo pronto' : 'arquivos prontos'}`
    : '';
}

function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function tirar(item) {
  estado.itens = estado.itens.filter((i) => i !== item);
  if (item.url) URL.revokeObjectURL(item.url);
  item.el?.remove();
  atualizarRodape();
}

async function baixarTodos() {
  const prontos = estado.itens.filter((i) => i.estado === 'pronto').reverse();
  const usados = new Set();
  const arquivos = [];
  for (const item of prontos) {
    let nome = nomeDeSaida(item);
    const [base, ext] = [nome.replace(/\.[^.]+$/, ''), extensaoDe(nome)];
    for (let k = 2; usados.has(nome.toLowerCase()); k++) nome = `${base}-${k}.${ext}`;
    usados.add(nome.toLowerCase());
    arquivos.push({ nome, bytes: new Uint8Array(await item.saida.arrayBuffer()) });
  }
  try {
    baixar(zipar(arquivos), 'arquivos-limpos.zip');
  } catch (e) {
    vivo.textContent = e.message;
  }
}

// ---------------------------------------------------------------- eventos

const zona = $('#zona');
const entrada = $('#entrada');

$('#escolher').addEventListener('click', () => entrada.click());
entrada.addEventListener('change', () => {
  if (entrada.files?.length) adicionar([...entrada.files]);
  entrada.value = '';
});

let arrastando = 0;
document.addEventListener('dragenter', (e) => {
  if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
  e.preventDefault();
  arrastando++;
  zona.classList.add('arrastando');
});
document.addEventListener('dragleave', () => {
  arrastando = Math.max(0, arrastando - 1);
  if (!arrastando) zona.classList.remove('arrastando');
});
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  arrastando = 0;
  zona.classList.remove('arrastando');
  const arquivos = [...(e.dataTransfer?.files || [])];
  if (arquivos.length) adicionar(arquivos);
});
document.addEventListener('paste', (e) => {
  const arquivos = [...(e.clipboardData?.files || [])];
  if (arquivos.length) adicionar(arquivos);
});

lista.addEventListener('click', (e) => {
  const botao = e.target.closest('button[data-acao]');
  if (!botao) return;
  const item = estado.itens.find((i) => i.id === botao.closest('.cartao')?.dataset.id);
  if (!item) return;
  if (botao.dataset.acao === 'baixar') baixar(item.saida, nomeDeSaida(item));
  if (botao.dataset.acao === 'tirar') tirar(item);
});

const itemDoCampo = (campo) => campo.matches?.('.nome-saida') && estado.itens.find((i) => i.id === campo.closest('.cartao')?.dataset.id);
lista.addEventListener('input', (e) => {
  const item = itemDoCampo(e.target);
  if (item) item.nomeProprio = e.target.value;
});
lista.addEventListener('change', (e) => {
  const item = itemDoCampo(e.target);
  if (item) firmarNome(item, e.target);
});
lista.addEventListener('keydown', (e) => {
  const item = itemDoCampo(e.target);
  if (!item || e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  firmarNome(item, e.target);
  baixar(item.saida, nomeDeSaida(item));
});

$('#baixar-todos').addEventListener('click', baixarTodos);
$('#limpar-lista').addEventListener('click', () => {
  for (const item of [...estado.itens]) tirar(item);
  estado.contador = { foto: 0, video: 0 };
});

for (const radio of document.querySelectorAll('input[name="nome"]')) {
  radio.checked = (radio.value === 'neutro') === estado.nomeNeutro;
  radio.addEventListener('change', () => {
    estado.nomeNeutro = $('input[name="nome"]:checked').value === 'neutro';
    localStorage.setItem('limpador.nome', estado.nomeNeutro ? 'neutro' : 'original');
    for (const item of estado.itens) if (item.estado === 'pronto') {
      const campo = $('.nome-saida', item.el);
      if (!campo) continue;
      campo.placeholder = basePadrao(item);
      if (item.nomeProprio == null) campo.value = basePadrao(item);
    }
  });
}

// ícones estáticos da página
for (const el of document.querySelectorAll('[data-icone]')) el.insertAdjacentHTML('afterbegin', icone(el.dataset.icone));
$('#versao').textContent = `versão ${VERSAO}`;

// instalar no computador ou no celular (atalho na área de trabalho)
let pedidoInstalar = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  pedidoInstalar = e;
  $('#instalar').hidden = false;
});
$('#instalar').addEventListener('click', async () => {
  if (!pedidoInstalar) return;
  pedidoInstalar.prompt();
  await pedidoInstalar.userChoice.catch(() => null);
  pedidoInstalar = null;
  $('#instalar').hidden = true;
});
window.addEventListener('appinstalled', () => { $('#instalar').hidden = true; });

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
