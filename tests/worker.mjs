import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const { default: worker } = await import(pathToFileURL(resolve('dist/_worker.js')));
const db = new DatabaseSync(':memory:');
db.exec(await readFile('migrations/0001_object_storage.sql', 'utf8'));
const database = {
  prepare(sql) {
    const query = db.prepare(sql);
    return {
      bind(...args) {
        return {
          first: async () => query.get(...args),
          all: async () => ({ results: query.all(...args) }),
          execute: () => ({ meta: query.run(...args) })
        };
      }
    };
  },
  async batch(statements) {
    db.exec('BEGIN');
    try {
      const results = statements.map((statement) => statement.execute());
      db.exec('COMMIT');
      return results;
    } catch (issue) {
      db.exec('ROLLBACK');
      throw issue;
    }
  }
};
const origin = 'https://local-gallery.test';
const password = randomUUID();
const env = { DB: database, JSS_DEMO: '1', JSS_ADMIN_HASH: createHash('sha256').update(password).digest('hex') };
let cookie = '';
const get = (url, method = 'GET') => worker.fetch(new Request(origin + url, { method, headers: { Cookie: cookie } }), env);
const post = (action, data) => worker.fetch(new Request(origin + '/workbench/' + action, {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(data)
}), env);
assert.match((await get('/workbench')).headers.get('Content-Security-Policy'), /img-src [^;]*blob:/);
assert.doesNotMatch((await get('/')).headers.get('Content-Security-Policy'), /blob:/);
assert.equal((await get('/photo.mjs')).status, 200);
assert.equal((await get('/api/products').then((r) => r.json())).demo, true);
const login = await post('login', { password });
assert.equal(login.status, 200);
cookie = login.headers.get('Set-Cookie').split(';')[0];
const initial = Buffer.from(await readFile('public/media/wheel.webp'));
const photos = await Promise.all(['wheel','deck','fork','wheel','clamp'].map(async (key) => 'data:image/webp;base64,' + (await readFile('public/media/' + key + '.webp')).toString('base64')));
const id = randomUUID();
const listing = { id, title:'Gallery test', category:'wheels', price:'3500', description:'Local test', photos };
const result = await Promise.all([post('publish', listing), post('publish', listing)]);
assert.deepEqual(result.map((r) => r.status), [201,201]);
let { items } = await get('/api/products').then((r) => r.json());
assert.equal(items.length, 1);
assert.deepEqual(items[0].images, ['/uploads/'+id,...[2,3,4,5].map((n) => '/uploads/'+id+'/'+n)]);
assert.equal(items[0].image, items[0].images[0]);
assert.deepEqual(Buffer.from(await get(items[0].images[3]).then((r) => r.arrayBuffer())), initial);
assert.equal((await get(items[0].images[1],'HEAD')).status, 200);
assert.equal((await get('/uploads/'+id+'/6')).status, 404);
await post('hide', { id });
assert.equal((await get('/uploads/'+id+'/2')).status, 404);
await post('restore', { id });
assert.equal((await get('/uploads/'+id+'/2')).status, 200);

// Remove the gallery metadata to simulate a pre-upgrade production listing with a single stored photo.
const catalogPart = db.prepare("SELECT content FROM object_parts WHERE key='catalog.json'").get();
const catalog = JSON.parse(Buffer.from(catalogPart.content,'base64'));
delete catalog.listings[0].photoKeys;
db.prepare("UPDATE object_parts SET content=? WHERE key='catalog.json'").run(Buffer.from(JSON.stringify(catalog)).toString('base64'));
({ items } = await get('/api/products').then((r) => r.json()));
assert.deepEqual(items[0].images, ['/uploads/'+id]);
assert.deepEqual(Buffer.from(await get(items[0].image).then((r) => r.arrayBuffer())), initial);
assert.equal((await post('publish', {...listing,id:randomUUID(), photos:[...photos,photos[0]]})).status,400);

const editView = await get('/workbench/listing?id='+id).then((r) => r.json());
assert.equal(editView.revision, 0);
assert.deepEqual(editView.images, ['/workbench/photo/'+id]);
assert.equal((await get(editView.images[0])).status, 200);
assert.equal((await get('/part/'+id)).status, 200);
assert.match(await get('/part/'+id).then((r) => r.text()), /og:title.*Gallery test/);
const patch = {
  ...listing, title: '<title> & "safe"', revision: 0, status:'reserved', condition:'good', contents:'Ось в комплекте',
  compatibility:{diameter:'110', width:'24,5'}, photos:[{index:0, caption:'<износ> & подпись'}, {data:photos[1], caption:'Обратная сторона'}]
};
const concurrent = await Promise.all([post('edit', patch), post('edit', {...patch, title:'Obsolete concurrent edit'})]);
assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409]);
assert.equal(concurrent[0].status, 200);
({ items } = await get('/api/products').then((r) => r.json()));
assert.equal(items[0].price, 3500);
assert.deepEqual(items[0].compatibility, {diameter:110, width:24.5});
assert.equal(items[0].captions[0], '<износ> & подпись');
assert.deepEqual(Buffer.from(await get(items[0].image).then((r) => r.arrayBuffer())), initial);
const page = await get('/part/'+id).then((r) => r.text());
assert.ok(page.includes('Бронь'));
assert.ok(page.includes('&lt;title&gt; &amp; &quot;safe&quot;'));
assert.ok(page.includes('&lt;износ&gt; &amp; подпись'));
assert.ok(page.includes('24,5 мм'));
assert.match(page, /https:\/\/t.me\/Dragonnn6666\?text=/);
assert.equal((await post('edit', patch)).status, 409);
await post('hide', {id});
assert.equal((await get('/part/'+id)).status,404);
assert.equal((await get('/workbench/photo/'+id+'/2')).status,200);
const hiddenCookie = cookie;
cookie='';
assert.equal((await get('/workbench/photo/'+id+'/2')).status,401);
cookie=hiddenCookie;
assert.equal((await post('edit', {...patch, revision:1, status:'sold', photos:[{index:1,caption:'Новый первый кадр'}]})).status,200);
assert.equal((await get('/part/'+id)).status,404);
await post('restore',{id});
assert.match(await get('/part/'+id).then((r) => r.text()), /Продано/);
assert.equal((await get('/uploads/'+id+'/2')).status,404);
assert.equal((await get('/part/'+id,'HEAD')).status,200);
console.log('Worker: legacy migration, rendered listing, gallery edit with revision conflict, hide/restore and status passed');

const service = { id:randomUUID(), title:'Сборка самоката', category:'service', description:'Под заказ', price:'', visibility:'draft' };
assert.equal((await post('publish', service)).status,201);
assert.equal((await get('/part/'+service.id)).status,404);
assert.equal((await post('restore',{id:service.id})).status,200);
const servicePage = await get('/part/'+service.id).then(r=>r.text());
assert.match(servicePage,/Цена по запросу/);
assert.match(servicePage,/Обсудить услугу/);
assert.match(servicePage,/https:\/\/t.me\/otzivijustscootershop/);
assert.equal((await post('hide',{id:service.id})).status,200);
assert.equal((await get('/part/'+service.id)).status,404);
const offer = { id:randomUUID(), title:'Дека', category:'decks', price:'2990', description:'Проверка', featured:true };
for (const previousPrice of ['0','2000','2990','4000.1']) {
  assert.equal((await post('publish', {...offer,previousPrice})).status,400);
}
assert.equal((await post('publish', {...offer,price:''})).status,400);
assert.equal((await post('publish', {...offer,previousPrice:'3500'})).status,201);
assert.match(await get('/part/'+offer.id).then(r=>r.text()),/<del>3\s?500 ₽<\/del>/);
for (const [section,expected] of [['offers',offer.id],['catalog',id],['services',service.id]]) {
  const match = await get('/workbench/list?section='+section).then(r=>r.json());
  assert.deepEqual(match.items.map(item => item.id),[expected]);
}
const publicView = await get('/api/products');
assert.equal(publicView.headers.get('access-control-allow-origin'),'https://yakutc.github.io');
assert.equal((await publicView.json()).items.some(item=>item.id===service.id),false);
assert.equal((await get('/workbench/list')).headers.get('access-control-allow-origin'),null);
cookie = '';
assert.equal((await get('/workbench/list?section=services')).status,401);
assert.equal((await post('edit',offer)).status,401);
console.log('Winter storefront: sections, drafts, price validation, reviews, visibility and auth passed');
