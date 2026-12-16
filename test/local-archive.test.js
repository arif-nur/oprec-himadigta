const test = require('node:test');
const assert = require('node:assert/strict');
const {
  APPLICANTS_KEY,
  DRAFT_KEY,
  createArchive,
  validateArchive,
  prepareMerge,
  applyMerge
} = require('../lib/local-archive');

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    key(index) {
      return Array.from(values.keys())[index] ?? null;
    },
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(String(key), String(value));
    },
    removeItem(key) {
      values.delete(key);
    },
    snapshot() {
      return Object.fromEntries(values);
    }
  };
}

function applicant(id, extra = {}) {
  return {
    id,
    namaLengkap: `Pendaftar ${id}`,
    dynamicAnswers: { kominfo_q1: 'Jawaban' },
    ...extra
  };
}

function archiveFor(storage) {
  return createArchive(storage, '2026-12-16T12:00:00.000Z');
}

test('exports an empty archive without writing to local storage', () => {
  const storage = createStorage();
  const before = storage.snapshot();
  const archive = archiveFor(storage);

  assert.deepEqual(archive.exportedKeys, []);
  assert.deepEqual(archive.entries, []);
  assert.deepEqual(storage.snapshot(), before);
  assert.equal(validateArchive(JSON.stringify(archive)).summary.applicantCount, 0);
});

test('exports multiple applicants with original raw storage content', () => {
  const raw = JSON.stringify([applicant('a-1'), applicant('a-2')]);
  const storage = createStorage({ [APPLICANTS_KEY]: raw, unrelated: 'leave-me' });
  const archive = archiveFor(storage);

  assert.deepEqual(archive.exportedKeys, [APPLICANTS_KEY]);
  assert.equal(archive.entries[0].rawValue, raw);
  assert.equal(validateArchive(archive).summary.applicantCount, 2);
  assert.equal(storage.getItem('unrelated'), 'leave-me');
});

test('exports an available draft and related OPREC keys', () => {
  const storage = createStorage({
    [DRAFT_KEY]: JSON.stringify({ nim: 'draft', dynamicAnswers: { q1: 'a' } }),
    himadigta_oprec_preferences: JSON.stringify({ theme: 'light' })
  });
  const validation = validateArchive(archiveFor(storage));

  assert.equal(validation.valid, true);
  assert.equal(validation.summary.draftIncluded, true);
  assert.deepEqual(validation.summary.otherKeys, ['himadigta_oprec_preferences']);
});

test('rejects malformed JSON and unknown archive versions', () => {
  assert.equal(validateArchive('{broken').valid, false);
  const archive = archiveFor(createStorage());
  archive.formatVersion = 2;
  assert.match(validateArchive(archive).errors.join(' '), /versi format/i);
});

test('rejects invalid applicant and draft structures', () => {
  const invalidApplicants = archiveFor(createStorage({
    [APPLICANTS_KEY]: JSON.stringify([{ namaLengkap: 'Tanpa ID' }])
  }));
  assert.equal(validateArchive(invalidApplicants).valid, false);

  const invalidDraft = archiveFor(createStorage({
    [DRAFT_KEY]: JSON.stringify({ dynamicAnswers: [] })
  }));
  assert.equal(validateArchive(invalidDraft).valid, false);
});

test('counts same-ID identical records as duplicates and different records as conflicts', () => {
  const existing = applicant('same-id');
  const storage = createStorage({ [APPLICANTS_KEY]: JSON.stringify([existing]) });
  const source = createStorage({
    [APPLICANTS_KEY]: JSON.stringify([
      applicant('same-id'),
      applicant('same-id'),
      applicant('conflicting-id', { motivasi: 'versi pertama' }),
      applicant('conflicting-id', { motivasi: 'versi kedua' }),
      applicant('new-id')
    ])
  });
  const plan = prepareMerge(archiveFor(source), storage);

  assert.equal(plan.duplicateRecords, 2);
  assert.equal(plan.conflicts.length, 1);
  assert.ok(plan.conflicts[0].fields.includes('motivasi'));
  assert.equal(plan.newRecords, 1);
});

test('does not import either copy when one archive contains conflicting records for the same ID', () => {
  const storage = createStorage();
  const source = createStorage({
    [APPLICANTS_KEY]: JSON.stringify([
      applicant('conflicting-id', { motivasi: 'versi pertama' }),
      applicant('conflicting-id', { motivasi: 'versi kedua' })
    ])
  });
  const plan = prepareMerge(archiveFor(source), storage);

  assert.equal(plan.newRecords, 0);
  assert.equal(plan.conflicts.length, 1);
  assert.equal(plan.writes.length, 0);
});

test('merges new records without losing old fields or dynamic answers', () => {
  const oldRecord = applicant('old-id', { legacyField: 'tetap ada' });
  const newRecord = applicant('new-id', { dynamicAnswers: { q2: 'Jawaban baru' } });
  const storage = createStorage({ [APPLICANTS_KEY]: JSON.stringify([oldRecord]) });
  const plan = prepareMerge(archiveFor(createStorage({
    [APPLICANTS_KEY]: JSON.stringify([newRecord])
  })), storage);

  applyMerge(plan, storage);
  const merged = JSON.parse(storage.getItem(APPLICANTS_KEY));
  assert.deepEqual(merged, [oldRecord, newRecord]);
  assert.deepEqual(merged[0].dynamicAnswers, oldRecord.dynamicAnswers);
  assert.deepEqual(merged[1].dynamicAnswers, newRecord.dynamicAnswers);
});

test('does not replace conflicting drafts or unrelated OPREC keys', () => {
  const storage = createStorage({
    [DRAFT_KEY]: JSON.stringify({ nim: 'local-draft' }),
    himadigta_oprec_preferences: '{"theme":"dark"}'
  });
  const source = createStorage({
    [DRAFT_KEY]: JSON.stringify({ nim: 'imported-draft' }),
    himadigta_oprec_preferences: '{"theme":"light"}'
  });
  const plan = prepareMerge(archiveFor(source), storage);

  assert.equal(plan.writes.length, 0);
  assert.deepEqual(plan.keyConflicts, [
    { key: DRAFT_KEY, kind: 'conflict' },
    { key: 'himadigta_oprec_preferences', kind: 'conflict' }
  ]);
  assert.equal(storage.getItem(DRAFT_KEY), '{"nim":"local-draft"}');
});

test('refuses to apply a stale preview', () => {
  const storage = createStorage();
  const plan = prepareMerge(archiveFor(createStorage({
    [APPLICANTS_KEY]: JSON.stringify([applicant('new-id')])
  })), storage);
  storage.setItem(APPLICANTS_KEY, JSON.stringify([applicant('changed-after-preview')]));

  assert.throws(() => applyMerge(plan, storage), /berubah setelah pratinjau/i);
});

test('rolls back earlier writes if a later archive key cannot be stored', () => {
  const initial = { unrelated: 'untouched' };
  const baseStorage = createStorage(initial);
  const storage = {
    get length() {
      return baseStorage.length;
    },
    key(index) {
      return baseStorage.key(index);
    },
    getItem(key) {
      return baseStorage.getItem(key);
    },
    setItem(key, value) {
      if (key === DRAFT_KEY) throw new Error('quota exceeded');
      baseStorage.setItem(key, value);
    },
    removeItem(key) {
      baseStorage.removeItem(key);
    }
  };
  const source = createStorage({
    [APPLICANTS_KEY]: JSON.stringify([applicant('new-id')]),
    [DRAFT_KEY]: JSON.stringify({ nim: 'draft' })
  });
  const plan = prepareMerge(archiveFor(source), storage);

  assert.throws(() => applyMerge(plan, storage), /perubahan yang sempat dilakukan telah dipulihkan/i);
  assert.deepEqual(baseStorage.snapshot(), initial);
});
