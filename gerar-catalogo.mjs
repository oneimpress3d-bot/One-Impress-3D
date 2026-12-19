import { readFile, writeFile } from 'node:fs/promises';
const read = file => readFile(new URL(file, import.meta.url), 'utf8');
const quantities = [1, 3, 5, 10];
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const escapeHtml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const template = await read('catalogo.modelo.html');
const products = JSON.parse(await read('produtos.json'));
const groups = new Map([...template.matchAll(/<!-- products:([a-z-]+) -->/g)].map(([, category]) => [category, []]));
const names = new Set();

for (const product of products) {
  const { nome, categoria, imagem, precosPorPeca } = product;
  if (typeof nome !== 'string' || !nome.trim() || names.has(nome.trim().normalize('NFC').toLocaleLowerCase('pt-BR'))) {
    throw new Error('Nome de produto vazio ou repetido: ' + nome);
  }
  names.add(nome.trim().normalize('NFC').toLocaleLowerCase('pt-BR'));
  if (!groups.has(categoria)) throw new Error('Categoria inválida: ' + nome);
  if (quantities.some(q => !Number.isFinite(precosPorPeca?.[q]) || precosPorPeca[q] <= 0)) {
    throw new Error('Preço por peça inválido: ' + nome);
  }
  if (imagem !== null && (typeof imagem !== 'string' || !/^imagens\/produtos\/[\w.-]+\.(png|jpe?g|webp|avif)$/i.test(imagem))) {
    throw new Error('Caminho de imagem inválido: ' + nome);
  }
  groups.get(categoria).push(product);
}

function card({ nome, imagem, precosPorPeca }) {
  const name = escapeHtml(nome);
  const total = q => money.format(Math.round(precosPorPeca[q] * 100) * q / 100);
  const photo = imagem ? '<img alt="' + name + '" src="' + escapeHtml(imagem) + '" loading="lazy">' : 'Foto em breve';
  const tiers = quantities.slice(1).map(q => '<p class="tier">' + q + ' peças · ' + total(q) + '</p>').join('');
  return '<article class="card"><div class="photo" style="">' + photo + '</div><div class="info"><h3>' + name + '</h3><p class="unit">' + total(1) + '</p><p class="label">1 peça</p>' + tiers + '</div></article>';
}

const catalog = template.replace(/<!-- products:([a-z-]+) -->/g, (_, category) =>
  groups.get(category).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(card).join('')
);
if (process.argv.includes('--check')) {
  if (catalog !== await read('catalogo.html')) throw new Error('catalogo.html desatualizado. Execute node gerar-catalogo.mjs.');
} else {
  await writeFile(new URL('catalogo.html', import.meta.url), catalog);
}

const canvaIndex = process.argv.indexOf('--canva-text');
if (canvaIndex !== -1) {
  const path = process.argv[canvaIndex + 1];
  if (!path || path.startsWith('--')) throw new Error('Informe o arquivo de texto do Canva.');
  const text = (await readFile(path, 'utf8')).replace(/\r\n/g, '\n').replaceAll('\u202f', ' ').replaceAll('\u00a0', ' ');
  const prices = new Map([...text.matchAll(/^([^\n]+)\n(R\$[^\n]+)\n1 peça\n3 peças · (R\$[^\n]+)\n5 peças · (R\$[^\n]+)\n10 peças · (R\$[^\n]+)/gm)].map(([, name, ...totals]) => [name, totals]));
  const mismatch = products.filter(({nome, precosPorPeca}) =>
    quantities.some((q, index) => prices.get(nome)?.[index] !== money.format(Math.round(precosPorPeca[q] * 100) * q / 100).replaceAll('\u00a0', ' '))
  );
  const extra = [...prices.keys()].filter(name => !products.some(product => product.nome === name));
  if (mismatch.length || extra.length) throw new Error('Divergências no Canva: ' + [...mismatch.map(p => p.nome), ...extra].join(', '));
  console.log('Canva conferido: ' + products.length + ' produtos e ' + products.length * quantities.length + ' valores.');
}
