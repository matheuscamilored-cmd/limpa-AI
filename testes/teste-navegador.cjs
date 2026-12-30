// Teste no navegador (Chromium, 1440 px e 390 px) com o servidor local ligado:
//   node testes/servidor-local.mjs 4173 &   e depois   node testes/teste-navegador.cjs
// Variáveis: AMOSTRAS (pasta de gerar_amostras.py), EXTRA (arquivo AVIF opcional), TELAS (onde salvar as fotos).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const URL_APP = process.env.URL_APP || 'http://localhost:4173/';
const AMOSTRAS = process.env.AMOSTRAS || '/tmp/lm/amostras';
const TELAS = process.env.TELAS || '/tmp/lm/telas';
const EXTRA = process.env.EXTRA || '';
fs.mkdirSync(TELAS, { recursive: true });

const falhas = [];
const conferir = (ok, texto) => { console.log(`${ok ? 'ok  ' : 'FALHA'} ${texto}`); if (!ok) falhas.push(texto); };

(async () => {
  const navegador = await chromium.launch();
  for (const [largura, altura, escala, nome] of [[1440, 900, 2, 'computador'], [390, 844, 2, 'celular']]) {
    const contexto = await navegador.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: escala, acceptDownloads: true });
    const pagina = await contexto.newPage();
    const erros = [];
    pagina.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
    pagina.on('pageerror', (e) => erros.push(String(e)));
    const pedidosDeFora = [];
    pagina.on('request', (r) => { if (!r.url().startsWith(URL_APP) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) pedidosDeFora.push(r.url()); });

    await pagina.goto(URL_APP);
    await pagina.waitForSelector('#escolher');
    await pagina.screenshot({ path: path.join(TELAS, `1-inicio-${nome}.png`), fullPage: true });

    const arquivos = ['foto-c2pa.jpg', 'imagem-sd.png', 'video-c2pa.mp4', 'video.webm', 'anim.gif', 'video.mov'].map((f) => path.join(AMOSTRAS, f));
    if (EXTRA) arquivos.push(EXTRA);
    await pagina.setInputFiles('#entrada', arquivos);
    await pagina.waitForFunction((n) => document.querySelectorAll('.cartao .botao[data-acao="baixar"], .cartao.com-erro').length === n, arquivos.length, { timeout: 60000 });
    const resumo = await pagina.$$eval('.cartao', (cs) => cs.map((c) => `${c.querySelector('.nome')?.textContent} | ${c.querySelector('.situacao')?.textContent.trim()} | ${c.querySelector('.conferido, .situacao.atencao')?.textContent.trim() || ''}`));
    console.log(resumo.join('\n'));
    conferir(resumo.every((r) => /Achei \d+ rastros? e tirei|redesenhada/.test(r)), `${nome}: todos os arquivos limpos`);
    conferir(resumo.every((r) => !/ainda apareceu/.test(r)), `${nome}: conferência sem sobra`);
    conferir(await pagina.$$eval('.cartao', (cs) => cs.every((c) => !!c.querySelector('.selo-ia'))), `${nome}: selo "Sinal de IA" aparece em todos`);

    // prévia do vídeo limpo carrega
    const videoOk = await pagina.$$eval('.previa video', (vs) => Promise.all(vs.map((v) => new Promise((ok) => {
      if (v.readyState >= 1) return ok(true);
      v.addEventListener('loadedmetadata', () => ok(true), { once: true });
      v.addEventListener('error', () => ok(false), { once: true });
      setTimeout(() => ok(v.readyState >= 1), 8000);
    }))));
    conferir(videoOk.length >= 2 && videoOk.every(Boolean), `${nome}: ${videoOk.length} prévias de vídeo tocam`);

    // abre os detalhes do cartão da foto com C2PA
    const cartaoFoto = pagina.locator('.cartao', { hasText: 'foto-c2pa.jpg' });
    await cartaoFoto.locator('summary').click();
    const textoFoto = await cartaoFoto.textContent();
    conferir(/Credencial de conteúdo \(C2PA\)/.test(textoFoto) && /Localização GPS/.test(textoFoto), `${nome}: detalhes mostram C2PA e GPS`);
    await pagina.screenshot({ path: path.join(TELAS, `2-resultado-${nome}.png`), fullPage: true });

    // baixar um e conferir que é o mesmo que o núcleo gera
    const [d1] = await Promise.all([pagina.waitForEvent('download'), cartaoFoto.locator('[data-acao="baixar"]').click()]);
    const baixado = path.join('/tmp/lm', `baixado-${nome}-${d1.suggestedFilename()}`);
    await d1.saveAs(baixado);
    const esperado = fs.readFileSync(path.join('/tmp/lm/saidas', 'foto-c2pa.jpg'));
    conferir(Buffer.compare(fs.readFileSync(baixado), esperado) === 0, `${nome}: arquivo baixado (${d1.suggestedFilename()}) igual ao do teste do núcleo`);
    conferir(/^foto-\d\d\.jpg$/.test(d1.suggestedFilename()), `${nome}: nome neutro no download`);

    // zip com todos
    const [d2] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#baixar-todos')]);
    const zip = path.join('/tmp/lm', `todos-${nome}.zip`);
    await d2.saveAs(zip);
    const lista = execFileSync('python3', ['-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(" ".join(i.filename for i in z.infolist())); print(set(i.date_time for i in z.infolist()))', zip]).toString().trim();
    console.log(`zip: ${lista}`);
    conferir(lista.split('\n')[0].split(' ').length === arquivos.length && lista.includes('(1980, 1, 1, 0, 0, 0)'), `${nome}: zip abre, tem todos e data neutra`);

    // trocar para o nome original
    const campo = cartaoFoto.locator('.nome-saida');
    await pagina.check('input[value="original"]');
    conferir((await campo.inputValue()) === 'foto-c2pa', `${nome}: opção de manter o nome`);
    await pagina.check('input[value="neutro"]');

    // outro nome, escrito no campo do cartão
    await campo.fill('Natal: promo/2026?.jpeg');
    await campo.press('Tab');
    conferir((await campo.inputValue()) === 'Natal promo2026', `${nome}: nome escrito sem caractere proibido nem extensão repetida (${await campo.inputValue()})`);
    const [d3] = await Promise.all([pagina.waitForEvent('download'), cartaoFoto.locator('[data-acao="baixar"]').click()]);
    conferir(d3.suggestedFilename() === 'Natal promo2026.jpg', `${nome}: baixa com o nome escrito (${d3.suggestedFilename()})`);
    await pagina.check('input[value="original"]');
    conferir((await campo.inputValue()) === 'Natal promo2026', `${nome}: nome escrito continua ao trocar a opção`);
    await pagina.check('input[value="neutro"]');
    await campo.fill('praia');
    const [d4] = await Promise.all([pagina.waitForEvent('download'), campo.press('Enter')]);
    conferir(d4.suggestedFilename() === 'praia.jpg', `${nome}: Enter no campo baixa com o nome (${d4.suggestedFilename()})`);
    await cartaoFoto.screenshot({ path: path.join(TELAS, `3-outro-nome-${nome}.png`) });
    const [d5] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#baixar-todos')]);
    const zip2 = path.join('/tmp/lm', `todos2-${nome}.zip`);
    await d5.saveAs(zip2);
    const nomes2 = execFileSync('python3', ['-c', 'import zipfile,sys; print("|".join(i.filename for i in zipfile.ZipFile(sys.argv[1]).infolist()))', zip2]).toString().trim().split('|');
    conferir(nomes2.includes('praia.jpg') && nomes2.length === arquivos.length, `${nome}: o .zip usa o nome escrito (${nomes2.join(', ')})`);
    await campo.fill('');
    await campo.press('Tab');
    conferir(/^foto-\d\d$/.test(await campo.inputValue()), `${nome}: campo vazio volta ao nome neutro (${await campo.inputValue()})`);

    // sem rolagem para o lado
    const largo = await pagina.evaluate(() => document.documentElement.scrollWidth);
    conferir(largo <= largura, `${nome}: sem rolagem lateral (${largo} px)`);

    // funciona sem internet depois de aberto
    await pagina.evaluate(() => navigator.serviceWorker.ready);
    await pagina.reload();
    await pagina.evaluate(() => navigator.serviceWorker.ready);
    await contexto.setOffline(true);
    await pagina.reload();
    conferir(await pagina.isVisible('#escolher'), `${nome}: abre sem internet`);
    await pagina.setInputFiles('#entrada', [path.join(AMOSTRAS, 'foto-cheia.jpg')]);
    await pagina.waitForSelector('.cartao .botao[data-acao="baixar"]', { timeout: 20000 });
    conferir(true, `${nome}: limpa sem internet`);
    await contexto.setOffline(false);

    conferir(pedidosDeFora.length === 0, `${nome}: nenhum pedido para fora do site (${pedidosDeFora.join(', ')})`);
    conferir(erros.length === 0, `${nome}: sem erro no console (${erros.join(' | ')})`);
    await contexto.close();
  }
  await navegador.close();
  console.log(falhas.length ? `\n${falhas.length} FALHA(S)` : '\nTUDO OK');
  process.exit(falhas.length ? 1 : 0);
})();
