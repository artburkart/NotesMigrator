// converters/keep-converter.js
class KeepConverter {
  async parse(files, zip, allFiles = []) {
    const notes = [];
    const zipIndex = zip ? this.buildZipIndex(zip) : null;

    for (const file of files) {
      // ✅ Only parse JSON files
      if (!file.name.endsWith('.json')) continue;

      const note = await this.parseJsonFile(file, zip, allFiles, zipIndex);
      if (note) notes.push(note);
    }

    return notes;
  }

  async parseJsonFile(file, zip, allFiles, zipIndex) {
    try {
      const text = await this.readFileAsText(file);
      const raw = JSON.parse(text);
      const pathHint = file.relativePath || file.name;
      const baseDir = this.getDirname(pathHint);

      let title = raw.title ?? null;
      let content = raw.textContent || '';
      let contentHtml = raw.textContentHtml || '';
      const listContent = Array.isArray(raw.listContent) ? raw.listContent : null;

      // Dates (microseconds → ISO) with fallbacks so ENEX always carries timestamps
      const created = this.tsUsecToISO(raw.createdTimestampUsec);
      const updated = this.tsUsecToISO(raw.userEditedTimestampUsec);
      const normalizedCreated = created || updated || new Date().toISOString();
      const normalizedUpdated = updated || created || normalizedCreated;

      // Tags / labels
      const tags = new Set();
      if (raw.labels?.length) {
        raw.labels.forEach((l) => tags.add(l.name));
      }

      // System states as tags
      if (raw.isArchived) tags.add('archived');
      if (raw.isPinned) tags.add('pinned');
      if (raw.isTrashed) tags.add('trashed');
      if (raw.color && raw.color !== 'DEFAULT') tags.add(raw.color);

      // Attachment handling
      const attachments = [];

      if (Array.isArray(raw.attachments)) {
        for (const item of raw.attachments) {
          const path = item.filePath?.startsWith('/') ? item.filePath.slice(1) : item.filePath;
          let blob = null;
          if (zip && zipIndex) {
            const zipEntry = this.findZipEntry(zipIndex, path, baseDir);
            if (!zipEntry) {
              console.warn(`[ATTACHMENT] Could not find attachment '${path}' in ZIP.`);
            } else {
              blob = await zipEntry.async('blob');
            }
          }
          if (!blob) {
            const local = this.findLocalAttachment(allFiles, path);
            if (local) {
              blob = local;
            } else {
              console.warn(`[ATTACHMENT] Could not find attachment '${path}' in selected files.`);
              continue;
            }
          }

          attachments.push({
            name: item.fileName || path.split('/').pop(),
            type: item.mimetype || 'application/octet-stream',
            blob,
          });

          console.log(
            `[ATTACHMENT] Attached '${path}' as '${attachments[attachments.length - 1].name}' (${attachments[attachments.length - 1].type})`,
          );
        }
      }

      return {
        title,
        content,
        contentHtml,
        listContent,
        annotations: Array.isArray(raw.annotations) ? raw.annotations : [],
        created: normalizedCreated,
        updated: normalizedUpdated,
        tags: Array.from(tags),
        attachments,
      };
    } catch (e) {
      console.error(`[ERROR] Failed to parse JSON '${file.name}':`, e);
      return null;
    }
  }

  // Timestamp normalization
  tsUsecToISO(ts) {
    const value = Number(ts);
    if (!Number.isFinite(value) || value <= 0) return null;
    return new Date(value / 1000).toISOString();
  }

  // Build a lookup for fast path/basename resolution
  buildZipIndex(zip) {
    const byPath = new Map();
    const byBase = new Map();
    zip.forEach((relativePath, zipEntry) => {
      if (zipEntry.dir) return;
      const normPath = relativePath.replace(/\\+/g, '/');
      byPath.set(normPath, zipEntry);
      const base = normPath.split('/').pop();
      if (base && !byBase.has(base)) {
        byBase.set(base, zipEntry);
      }
    });
    return { byPath, byBase };
  }

  // Locate a zip entry by direct path, path with baseDir, then basename fallback
  findZipEntry(zipIndex, path, baseDir = '') {
    if (!zipIndex) return null;
    const basePrefix = baseDir ? `${baseDir.replace(/\\+/g, '/')}/` : '';
    const candidates = [
      path,
      basePrefix ? `${basePrefix}${path}` : null,
      path.startsWith('Keep/') ? path : `Keep/${path}`,
      path.startsWith('Takeout/Keep/') ? path : `Takeout/Keep/${path}`,
      path.startsWith('Takeout/') ? path : `Takeout/${path}`,
    ].filter(Boolean);

    for (const candidate of candidates) {
      const norm = candidate.replace(/\\+/g, '/');
      const direct = zipIndex.byPath.get(norm);
      if (direct) return direct;
    }

    const basename = path.split('/').pop();
    if (basename) {
      const byBase = zipIndex.byBase.get(basename);
      if (byBase) return byBase;
    }

    // Debug aid: log candidate paths and a small sample of zip entries to help diagnose missing attachments.
    const sample = Array.from(zipIndex.byPath.keys()).slice(0, 5);
    console.warn(
      `[ATTACHMENT] No match for '${path}'. Tried: ${candidates.join(', ')}. Sample entries: ${sample.join(', ')}`,
    );
    return null;
  }

  // Fallback when no zip: match attachments from the provided File list by exact name or basename
  findLocalAttachment(allFiles, path) {
    if (!allFiles?.length) return null;
    const basename = path.split('/').pop();
    return allFiles.find((f) => f.name === path || f.name === basename) || null;
  }

  getDirname(path = '') {
    if (!path.includes('/')) return '';
    const parts = path.split('/');
    parts.pop();
    return parts.join('/');
  }

  escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // File reader helper
  readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = (err) => reject(err);
      reader.readAsText(file);
    });
  }

  async generate(notes) {
    console.log('Generating Keep files...', notes);
    alert('Exporting to Google Keep format is not yet implemented.');
    return null;
  }
}

// Export for Node-based testing
if (typeof module !== 'undefined') {
  module.exports = KeepConverter;
}
