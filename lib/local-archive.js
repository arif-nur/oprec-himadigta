(function (root, factory) {
  const archiveTools = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = archiveTools;
  } else {
    root.HimadigtaLocalArchive = archiveTools;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const APPLICATION = 'OPREC HIMADIGTA UNAIC';
  const FORMAT_VERSION = 1;
  const APPLICANTS_KEY = 'himadigta_oprec_applicants_v2';
  const DRAFT_KEY = 'himadigta_oprec_draft_v1';

  function isPlainObject(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  function isOprecStorageKey(key) {
    return typeof key === 'string' && /oprec|himadigta/i.test(key);
  }

  function createArchive(storage, exportedAt) {
    if (!storage || typeof storage.key !== 'function' || typeof storage.getItem !== 'function') {
      throw new Error('Penyimpanan browser tidak tersedia.');
    }

    const entries = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!isOprecStorageKey(key)) continue;
      const rawValue = storage.getItem(key);
      if (rawValue !== null) entries.push({ key, rawValue });
    }

    entries.sort((left, right) => left.key.localeCompare(right.key));
    return {
      application: APPLICATION,
      formatVersion: FORMAT_VERSION,
      exportedAt: new Date(exportedAt || Date.now()).toISOString(),
      exportedKeys: entries.map((entry) => entry.key),
      entries
    };
  }

  function parseJson(rawValue, label, errors) {
    try {
      return JSON.parse(rawValue);
    } catch (error) {
      errors.push(`${label} bukan JSON yang valid.`);
      return undefined;
    }
  }

  function validateApplicantList(value, label, errors) {
    if (!Array.isArray(value)) {
      errors.push(`${label} harus berupa daftar pendaftar.`);
      return 0;
    }

    value.forEach((record, index) => {
      const recordLabel = `${label}, record ${index + 1}`;
      if (!isPlainObject(record)) {
        errors.push(`${recordLabel} harus berupa objek.`);
        return;
      }
      if (typeof record.id !== 'string' || record.id.trim() === '') {
        errors.push(`${recordLabel} tidak memiliki ID pendaftar yang valid.`);
      }
      if (Object.prototype.hasOwnProperty.call(record, 'dynamicAnswers') && !isPlainObject(record.dynamicAnswers)) {
        errors.push(`${recordLabel} memiliki dynamicAnswers yang tidak valid.`);
      }
    });

    return value.length;
  }

  function validateDraft(value, label, errors) {
    if (!isPlainObject(value)) {
      errors.push(`${label} harus berupa objek draf.`);
      return;
    }
    if (Object.prototype.hasOwnProperty.call(value, 'dynamicAnswers') && !isPlainObject(value.dynamicAnswers)) {
      errors.push(`${label} memiliki dynamicAnswers yang tidak valid.`);
    }
  }

  function validateArchive(input) {
    const errors = [];
    let archive = input;

    if (typeof input === 'string') {
      try {
        archive = JSON.parse(input);
      } catch (error) {
        return { valid: false, errors: ['Berkas bukan JSON yang valid.'], archive: null };
      }
    }

    if (!isPlainObject(archive)) {
      return { valid: false, errors: ['Arsip harus berupa objek JSON.'], archive: null };
    }
    if (archive.application !== APPLICATION) errors.push('Nama aplikasi pada arsip tidak dikenali.');
    if (archive.formatVersion !== FORMAT_VERSION) errors.push('Versi format arsip tidak didukung.');
    if (typeof archive.exportedAt !== 'string' || Number.isNaN(Date.parse(archive.exportedAt))) {
      errors.push('Waktu ekspor arsip tidak valid.');
    }
    if (!Array.isArray(archive.exportedKeys) || !archive.exportedKeys.every((key) => typeof key === 'string')) {
      errors.push('Daftar key ekspor tidak valid.');
    }
    if (!Array.isArray(archive.entries)) errors.push('Daftar isi arsip tidak valid.');

    const entries = Array.isArray(archive.entries) ? archive.entries : [];
    const entryKeys = [];
    const valuesByKey = new Map();

    entries.forEach((entry, index) => {
      const label = `Isi arsip ke-${index + 1}`;
      if (!isPlainObject(entry) || typeof entry.key !== 'string' || typeof entry.rawValue !== 'string') {
        errors.push(`${label} harus memiliki key dan rawValue berupa teks.`);
        return;
      }
      if (!isOprecStorageKey(entry.key)) {
        errors.push(`${label} bukan key penyimpanan OPREC.`);
        return;
      }
      if (valuesByKey.has(entry.key)) {
        errors.push(`Key ${entry.key} tercantum lebih dari sekali.`);
        return;
      }

      entryKeys.push(entry.key);
      valuesByKey.set(entry.key, entry.rawValue);
    });

    if (Array.isArray(archive.exportedKeys)) {
      const declaredKeys = new Set(archive.exportedKeys);
      if (declaredKeys.size !== archive.exportedKeys.length ||
          declaredKeys.size !== entryKeys.length ||
          entryKeys.some((key) => !declaredKeys.has(key))) {
        errors.push('Daftar key ekspor tidak sesuai dengan isi arsip.');
      }
    }

    let applicantCount = 0;
    const applicantsRaw = valuesByKey.get(APPLICANTS_KEY);
    if (applicantsRaw !== undefined) {
      const applicants = parseJson(applicantsRaw, APPLICANTS_KEY, errors);
      if (applicants !== undefined) {
        applicantCount = validateApplicantList(applicants, APPLICANTS_KEY, errors);
      }
    }

    let draftIncluded = false;
    const draftRaw = valuesByKey.get(DRAFT_KEY);
    if (draftRaw !== undefined) {
      draftIncluded = true;
      const draft = parseJson(draftRaw, DRAFT_KEY, errors);
      if (draft !== undefined) validateDraft(draft, DRAFT_KEY, errors);
    }

    return {
      valid: errors.length === 0,
      errors,
      archive: errors.length === 0 ? archive : null,
      summary: {
        applicantCount,
        draftIncluded,
        otherKeys: entryKeys.filter((key) => key !== APPLICANTS_KEY && key !== DRAFT_KEY)
      }
    };
  }

  function normalizeForComparison(value) {
    if (Array.isArray(value)) return value.map(normalizeForComparison);
    if (!isPlainObject(value)) return value;
    return Object.keys(value).sort().reduce((normalized, key) => {
      normalized[key] = normalizeForComparison(value[key]);
      return normalized;
    }, {});
  }

  function equivalentJson(left, right) {
    try {
      return JSON.stringify(normalizeForComparison(JSON.parse(left))) ===
        JSON.stringify(normalizeForComparison(JSON.parse(right)));
    } catch (error) {
      return left === right;
    }
  }

  function changedFields(left, right) {
    const keys = new Set(Object.keys(left).concat(Object.keys(right)));
    return Array.from(keys).filter((key) =>
      JSON.stringify(normalizeForComparison(left[key])) !==
      JSON.stringify(normalizeForComparison(right[key]))
    );
  }

  function parseCurrentApplicants(rawValue) {
    if (rawValue === null) return [];
    let applicants;
    try {
      applicants = JSON.parse(rawValue);
    } catch (error) {
      throw new Error(`Data lokal ${APPLICANTS_KEY} bukan JSON yang valid; impor dihentikan agar data tidak berubah.`);
    }

    const errors = [];
    validateApplicantList(applicants, APPLICANTS_KEY, errors);
    if (errors.length) {
      throw new Error(`Data lokal ${APPLICANTS_KEY} tidak valid; impor dihentikan: ${errors[0]}`);
    }
    return applicants;
  }

  function prepareMerge(input, storage) {
    const validation = validateArchive(input);
    if (!validation.valid) {
      throw new Error(`Arsip tidak dapat digabungkan: ${validation.errors.join(' ')}`);
    }
    if (!storage || typeof storage.getItem !== 'function') {
      throw new Error('Penyimpanan browser tidak tersedia.');
    }

    const archive = validation.archive;
    const entriesByKey = new Map(archive.entries.map((entry) => [entry.key, entry.rawValue]));
    const writes = [];
    const baseValues = new Map();
    const conflicts = [];
    const keyConflicts = [];
    let duplicateRecords = 0;
    let newRecords = 0;

    const incomingApplicantsRaw = entriesByKey.get(APPLICANTS_KEY);
    if (incomingApplicantsRaw !== undefined) {
      const incomingApplicants = JSON.parse(incomingApplicantsRaw);
      const currentRaw = storage.getItem(APPLICANTS_KEY);
      const currentApplicants = parseCurrentApplicants(currentRaw);
      const existingById = new Map();
      const existingRecordsById = new Map();
      const ambiguousIds = new Set();
      currentApplicants.forEach((record) => {
        if (!existingById.has(record.id)) {
          existingById.set(record.id, record);
          existingRecordsById.set(record.id, [record]);
        } else {
          existingRecordsById.get(record.id).push(record);
          if (JSON.stringify(normalizeForComparison(existingById.get(record.id))) !==
              JSON.stringify(normalizeForComparison(record))) {
            ambiguousIds.add(record.id);
          }
        }
      });

      const addedRecords = [];
      const incomingById = new Map();
      incomingApplicants.forEach((record) => {
        const incomingCanonical = JSON.stringify(normalizeForComparison(record));
        const group = incomingById.get(record.id);
        if (!group) {
          incomingById.set(record.id, {
            record,
            canonical: incomingCanonical,
            count: 1,
            conflicting: false,
            conflictingFields: new Set()
          });
        } else {
          group.count += 1;
          if (group.canonical !== incomingCanonical) {
            group.conflicting = true;
            changedFields(group.record, record).forEach((field) => group.conflictingFields.add(field));
          }
        }
      });

      incomingById.forEach((group, id) => {
        if (group.conflicting) {
          conflicts.push({ id, key: APPLICANTS_KEY, fields: Array.from(group.conflictingFields) });
          return;
        }
        duplicateRecords += group.count - 1;
        if (ambiguousIds.has(id)) {
          const localRecords = existingRecordsById.get(id);
          const fields = new Set();
          localRecords.slice(1).forEach((record) => {
            changedFields(localRecords[0], record).forEach((field) => fields.add(field));
          });
          changedFields(localRecords[0], group.record).forEach((field) => fields.add(field));
          conflicts.push({ id, key: APPLICANTS_KEY, fields: Array.from(fields) });
          return;
        }
        if (existingById.has(id)) {
          const currentRecord = existingById.get(id);
          const currentCanonical = JSON.stringify(normalizeForComparison(currentRecord));
          if (currentCanonical === group.canonical) duplicateRecords += 1;
          else conflicts.push({ id, key: APPLICANTS_KEY, fields: changedFields(currentRecord, group.record) });
          return;
        }

        addedRecords.push(group.record);
        existingById.set(id, group.record);
      });

      if (addedRecords.length) {
        newRecords = addedRecords.length;
        baseValues.set(APPLICANTS_KEY, currentRaw);
        writes.push({
          key: APPLICANTS_KEY,
          rawValue: JSON.stringify(currentApplicants.concat(addedRecords))
        });
      }
    }

    archive.entries.forEach((entry) => {
      if (entry.key === APPLICANTS_KEY) return;
      const currentRaw = storage.getItem(entry.key);
      if (currentRaw === null) {
        baseValues.set(entry.key, null);
        writes.push({ key: entry.key, rawValue: entry.rawValue });
      } else if (equivalentJson(currentRaw, entry.rawValue)) {
        keyConflicts.push({ key: entry.key, kind: 'duplicate' });
      } else {
        keyConflicts.push({ key: entry.key, kind: 'conflict' });
      }
    });

    return {
      writes,
      baseValues,
      newRecords,
      duplicateRecords,
      conflicts,
      keyConflicts
    };
  }

  function applyMerge(plan, storage) {
    if (!plan || !Array.isArray(plan.writes) || !(plan.baseValues instanceof Map)) {
      throw new Error('Pratinjau penggabungan tidak valid.');
    }

    plan.writes.forEach((write) => {
      if (storage.getItem(write.key) !== plan.baseValues.get(write.key)) {
        throw new Error('Data lokal berubah setelah pratinjau. Periksa arsip kembali sebelum menggabungkan.');
      }
    });

    const applied = [];
    try {
      plan.writes.forEach((write) => {
        storage.setItem(write.key, write.rawValue);
        applied.push(write.key);
      });
    } catch (error) {
      const rollbackErrors = [];
      applied.reverse().forEach((key) => {
        try {
          const oldValue = plan.baseValues.get(key);
          if (oldValue === null) storage.removeItem(key);
          else storage.setItem(key, oldValue);
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
      });
      if (rollbackErrors.length) {
        throw new Error('Impor gagal dan pemulihan otomatis tidak lengkap. Jangan tutup halaman; segera ekspor ulang arsip lokal.');
      }
      throw new Error(`Penggabungan gagal; perubahan yang sempat dilakukan telah dipulihkan. ${error.message || ''}`.trim());
    }

    return { writtenKeys: applied, newRecords: plan.newRecords };
  }

  return {
    APPLICATION,
    FORMAT_VERSION,
    APPLICANTS_KEY,
    DRAFT_KEY,
    createArchive,
    validateArchive,
    prepareMerge,
    applyMerge
  };
});
