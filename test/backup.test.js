// The backup and putting it back, with rows as large as real photos and a database that refuses large answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finished } from 'node:stream/promises';
import { startLocal } from './stand-in.js';
import { backup, restore } from '../scripts/backup.mjs';
import { createDb } from '../server/db.js';

const connect = async (local) => { const db = createDb({ url: local.env.OC_URL, token: local.env.OC_TOKEN }); await db.init(); return db; };

test('backup and restore: large photos, a small answer limit, and a file that was cut short', async () => {
  const from = await startLocal({ maxAnswer: 5e6 }), to = await startLocal({ maxAnswer: 5e6 }), dir = await mkdtemp(join(tmpdir(), 'copy-')), file = join(dir, 'rows.ndjson');
  try {
    const db = await connect(from), key = (i) => `p${String(i).padStart(3, '0')}`;
    for (let i = 0; i < 30; i++) await db.put('photo_bytes', { id: key(i), data: String(i % 10).repeat(934_000) });
    for (let i = 0; i < 1201; i++) await db.put('counters', { id: key(i), wedding_id: 'ಮದುವೆ', n: i, created: 1 });
    const out = createWriteStream(file); assert.equal(await backup({ env: from.env, out }), 1231); out.end(); await finished(out);
    const other = await connect(to);
    const text = await readFile(file, 'utf8'); await writeFile(`${file}.cut`, text.slice(0, -200)); await assert.rejects(restore({ env: to.env, file: `${file}.cut` }), /Nothing was restored/);
    await writeFile(`${file}.short`, text.split('\n').slice(1).join('\n')); await assert.rejects(restore({ env: to.env, file: `${file}.short` }), /not complete/);
    assert.equal(await other.get('photo_bytes', key(0)), null, 'a bad file changes nothing');
    assert.equal(await restore({ env: to.env, file }), 1231);
    assert.equal((await other.get('photo_bytes', key(29))).data, '9'.repeat(934_000)); assert.deepEqual(await other.find('counters', { wedding_id: 'ಮದುವೆ' }), await db.find('counters', { wedding_id: 'ಮದುವೆ' }));
    await appendFile(file, '{"end":0}\n'); await assert.rejects(restore({ env: to.env, file }), /after the end/);
    await assert.rejects(backup({ env: { ...from.env, OC_TOKEN: 'wrong-wrong-wrong' }, out: { write: () => true } }), /401/, 'an error ends the copy, so nothing incomplete is sent');
  } finally { await from.close(); await to.close(); await rm(dir, { recursive: true }); }
});
