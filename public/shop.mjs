import { categories, compatibilityByCategory, compatibilityFields, compatibilityLabel, conditions, node, photoCarousel, request, rubles, sections, priceLabel, statuses, telegramContact } from './shared.mjs?catalog-swipe=1';

const $ = (id) => document.getElementById(id);
const query = $('query');
const sort = $('sort');
const filters = $('filters');
const products = $('products');
const compatibilityOptions = $('compatibility-options');
const perPage = 12;
const api = document.querySelector('meta[name="store-api"]')?.content || '';
let items = [];
let section;
function inSection(item) {
  return section === 'services' ? item.category === 'service'
    : item.category !== 'service' && (section !== 'offers' || item.featured);
}
function selectSection() {
  const name = location.hash.slice(1);
  section = Object.hasOwn(sections, name) ? name : 'catalog';
  $('catalog-title').textContent = sections[section];
  query.placeholder = section === 'services' ? 'Поиск услуг' : section === 'offers' ? 'Поиск предложений' : 'Поиск по каталогу';
  query.setAttribute('aria-label', query.placeholder);
  for (const link of document.querySelectorAll('.sections a, .head-links a')) {
    if (link.hash === '#' + section) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.querySelector('.catalog-controls').hidden = section === 'services';
  $('find-part').hidden = section === 'services';
  $('catalog').dataset.section = section;
}
let limit = perPage;
let ready = false;
let composing = false;
let category = '';
let compatibility = {};

function readFilters() {
  selectSection();
  const params = new URLSearchParams(location.search);
  category = section !== 'services' && params.get('category') !== 'service' && Object.hasOwn(categories, params.get('category')) ? params.get('category') : '';
  compatibility = Object.fromEntries((compatibilityByCategory[category] || []).map((key) => [key, params.get(key) || '']));
  sort.value = ['recent', 'low', 'high'].includes(params.get('sort')) ? params.get('sort') : 'recent';
  query.value = (params.get('q') || '').slice(0, 100);
}

function commitFilters() {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  for (const [key, value] of Object.entries(compatibility)) {
    if (value) params.set(key, value);
  }
  if (query.value.trim()) params.set('q', query.value.trim());
  if (sort.value !== 'recent') params.set('sort', sort.value);
  history.replaceState(null, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
  limit = perPage;
  render();
}

function itemPhotos(item) {
  return item.images || (item.image ? [item.image] : []);
}

function media(src, alt = '') {
  if (!src) return node('span', 'image-placeholder', 'Фото пока нет');
  const img = node('img');
  img.src = api + src;
  img.alt = alt;
  img.draggable = false;
  img.loading = 'lazy';
  img.onerror = () => img.replaceWith(node('span', 'image-placeholder', 'Фото недоступно'));
  return img;
}

function itemValues(item, key) {
  const value = item.compatibility?.[key];
  return value == null ? [] : [value].flat().map(String);
}

function renderCompatibility() {
  const current = items.filter(inSection).filter((item) => item.category === category);
  compatibilityOptions.replaceChildren();
  const keys = compatibilityByCategory[category] || [];
  for (const key of keys) {
    const { label, options } = compatibilityFields[key];
    const found = new Set(current.flatMap((item) => itemValues(item, key)));
    const values = options ? options.filter((option) => found.has(option)) : Array.from(found).sort((a, b) => Number(a) - Number(b));
    const selected = compatibility[key];
    if (selected && !values.includes(selected)) values.push(selected);
    const field = node('label', '', label);
    const select = node('select');
    select.disabled = !values.length;
    select.add(new Option(values.length ? 'Любой' : 'Пока не указано', ''));
    for (const value of values) select.add(new Option(compatibilityLabel(key, value), value));
    select.value = selected || '';
    select.addEventListener('change', () => {
      compatibility[key] = select.value;
      commitFilters();
    });
    field.append(select);
    compatibilityOptions.append(field);
  }
  $('compatibility-filter').hidden = !keys.length || !ready;
}

function coverGallery(photos, title, href) {
  const track = node('a', 'catalog-carousel is-carousel');
  track.href = href;
  track.tabIndex = -1;
  track.setAttribute('aria-label', 'Открыть объявление — ' + title);
  for (const source of photos) {
    const slide = node('div', 'gallery-slide');
    slide.append(media(source));
    track.append(slide);
  }

  const controls = node('div', 'catalog-gallery-controls');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Фото — ' + title);
  const previous = node('button', '', '‹');
  previous.type = 'button';
  previous.setAttribute('aria-label', 'Предыдущее фото');
  const next = node('button', '', '›');
  next.type = 'button';
  next.setAttribute('aria-label', 'Следующее фото');
  const count = node('span');
  count.setAttribute('role', 'status');
  controls.append(previous, count, next);

  let active = 0;
  function showPosition(index) {
    active = index;
    count.textContent = (index + 1) + ' / ' + photos.length;
    previous.setAttribute('aria-disabled', String(index === 0));
    next.setAttribute('aria-disabled', String(index === photos.length - 1));
  }
  const showPhoto = photoCarousel(track, showPosition);
  showPosition(0);
  previous.addEventListener('click', () => {
    if (active > 0) showPhoto(active - 1);
  });
  next.addEventListener('click', () => {
    if (active < photos.length - 1) showPhoto(active + 1);
  });
  return [track, controls];
}

function card(item) {
  const article = node('article', 'product');
  const photos = itemPhotos(item);
  const service = item.category === 'service';
  const href = api + '/part/' + item.id;
  const cover = node('div', 'product-cover' + (item.demo ? ' demo-photo' : ''));
  if (photos.length > 1) {
    cover.classList.add('has-gallery');
    cover.append(...coverGallery(photos, item.title, href));
  } else {
    cover.append(media(photos[0]));
  }
  const body = node('div', 'product-body');
  const meta = node('div', 'product-meta');
  meta.append(node('p', 'item-category', categories[item.category]));
  const status = Object.hasOwn(statuses, item.status) ? item.status : 'available';
  if (item.featured) cover.append(node('span', 'special', 'Спецпредложение'));
  if (!item.demo && !service) meta.append(node('span', 'listing-badge status-' + status, statuses[status]));
  body.append(meta, node('h3', '', item.title));
  const spec = item.spec || Object.entries(item.compatibility || {})
    .map(([key, value]) => compatibilityLabel(key, value)).join(' · ');
  if (spec) body.append(node('p', 'product-spec', spec));
  if (service) body.append(node('p', 'product-spec service-description', item.description));
  if (item.condition && Object.hasOwn(conditions, item.condition)) {
    body.append(node('p', 'product-spec', 'Состояние: ' + conditions[item.condition].toLowerCase()));
  }
  if (item.contents) body.append(node('p', 'product-spec product-contents', 'Комплект: ' + item.contents));
  const bottom = node('div', 'product-bottom');
  const link = node('a', 'button outline card-action', 'Подробнее');
  link.href = href;
  link.setAttribute('aria-label', 'Подробнее — ' + item.title);
  const price = node('span', 'price-line');
  price.append(node('strong', 'price', priceLabel(item)));
  if (item.previousPrice) price.append(node('del', '', rubles(item.previousPrice)));
  bottom.append(price, link);
  body.append(bottom);
  if (photos.length || !service) article.append(cover);
  article.append(body);
  return article;
}

function render() {
  $('clear').hidden = !query.value;
  for (const button of filters.children) button.setAttribute('aria-pressed', String(button.dataset.category === category));
  if (!ready) return;
  const terms = query.value.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е').split(/\s+/).filter(Boolean);
  const pool = items.filter(inSection);
  const matching = pool.filter((item) => {
    if (category && item.category !== category) return false;
    if (Object.entries(compatibility).some(([key, value]) => value && !itemValues(item, key).includes(value))) return false;
    const sizes = Object.entries(item.compatibility || {}).map(([key, value]) => compatibilityLabel(key, value));
    const searchable = [item.title, item.spec, section === 'services' ? item.description : '', categories[item.category], ...sizes].join(' ').toLocaleLowerCase('ru').replaceAll('ё', 'е');
    return terms.every((term) => searchable.includes(term));
  });
  if (sort.value === 'low') matching.sort((a, b) => a.price - b.price);
  if (sort.value === 'high') matching.sort((a, b) => b.price - a.price);
  products.replaceChildren(...matching.slice(0, limit).map(card));
  const count = matching.length;
  const noun = {one: 'объявление', few: 'объявления', many: 'объявлений', other: 'объявления'}[new Intl.PluralRules('ru').select(count)];
  $('status').textContent = count ? count + ' ' + noun : pool.length ? 'Ничего не найдено. Измените запрос или фильтры.' : ({ services: 'Услуги скоро появятся.', offers: 'Сейчас нет специальных предложений.', catalog: 'Объявления скоро появятся.' })[section];
  $('more').hidden = count <= limit;
  $('find-link').hidden = count > 0 || section === 'services';
}

async function load() {
  $('retry').hidden = true;
  $('status').textContent = 'Загружаем каталог…';
  try {
    const data = await request(api + '/api/products');
    items = data.items;
    $('catalog-caption').hidden = !data.demo;
    ready = true;
    renderFilters();
    renderCompatibility();
    render();
  } catch {
    $('status').textContent = 'Не удалось загрузить каталог.';
    $('retry').hidden = false;
  }
}

function renderFilters() {
  const listed = new Set(items.filter(inSection).map((item) => item.category));
  filters.replaceChildren();
  for (const [key, label] of [['', 'Все детали'], ...Object.entries(categories).filter(([id]) => listed.has(id) || id === category)]) {
    const button = node('button', 'filter', label);
    button.type = 'button';
    button.dataset.category = key;
    button.addEventListener('click', () => {
      if (key !== category) compatibility = {};
      category = key;
      renderCompatibility();
      commitFilters();
    });
    filters.append(button);
  }
}

readFilters();
renderFilters();
render();
load();
query.addEventListener('compositionstart', () => { composing = true; });
query.addEventListener('compositionend', () => { composing = false; commitFilters(); });
query.addEventListener('input', () => { if (!composing) commitFilters(); });
$('clear').addEventListener('click', () => { query.value = ''; commitFilters(); query.focus(); });
$('retry').addEventListener('click', load);
sort.addEventListener('change', commitFilters);
$('more').addEventListener('click', () => {
  const firstNew = limit;
  limit += perPage;
  render();
  products.children[firstNew]?.querySelector('.card-action').focus();
});
window.addEventListener('hashchange', () => {
  if (!Object.hasOwn(sections, location.hash.slice(1))) return;
  readFilters();
  renderFilters();
  renderCompatibility();
  render();
  $('catalog').scrollIntoView();
});
for (const link of document.querySelectorAll('.sections a, .head-links a, .hero a')) {
  if (!Object.hasOwn(sections, link.hash.slice(1))) continue;
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.pushState(null, '', link.pathname + link.hash);
    limit = perPage;
    readFilters();
    renderFilters();
    renderCompatibility();
    render();
    $('catalog').scrollIntoView();
  });
}
window.addEventListener('popstate', () => {
  limit = perPage;
  readFilters();
  renderFilters();
  renderCompatibility();
  render();
});

const specimenTrack = $('specimen-track');
const specimenButtons = document.querySelectorAll('.specimen-picker button');
const showSpecimen = photoCarousel(specimenTrack, (index) => {
  specimenButtons.forEach((button, position) => {
    button.setAttribute('aria-pressed', String(position === index));
    specimenTrack.children[position].setAttribute('aria-hidden', String(position !== index));
  });
  const selected = specimenTrack.children[index];
  $('specimen-announcement').textContent = selected.querySelector('img').alt + ', ' + selected.querySelector('.measure').textContent;
});
specimenButtons.forEach((button, index) => {
  button.addEventListener('click', () => showSpecimen(index));
});

const findForm = $('find-form');
for (const [value, label] of Object.entries(categories)) if (value !== 'service') findForm.elements.category.add(new Option(label, value));
$('find-link').addEventListener('click', () => {
  if (!findForm.elements.category.value && category) findForm.elements.category.value = category;
});
findForm.elements.details.addEventListener('input', () => {
  findForm.elements.details.setCustomValidity(findForm.elements.details.value.trim() ? '' : 'Укажи модель или размеры детали.');
});
findForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const values = new FormData(findForm);
  const budget = values.get('budget');
  const message = [
    'Привет! Ищу деталь для трюкового самоката.',
    categories[values.get('category')],
    values.get('details').trim(),
    budget ? 'Бюджет до ' + rubles(Number(budget)) : '',
  ].filter(Boolean).join('\n');
  location.assign(telegramContact + '?text=' + encodeURIComponent(message));
});
