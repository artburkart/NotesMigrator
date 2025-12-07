// converters/enex-converter.js
class EnexConverter {
  // Implemented the logic to parse .enex files.
  async parse(files) {
    const notes = [];
    for (const file of files) {
      try {
        const fileContent = await this.readFileAsText(file);
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(fileContent, 'application/xml');

        const noteNodes = xmlDoc.getElementsByTagName('note');
        for (const noteNode of noteNodes) {
          const title = noteNode.getElementsByTagName('title')[0]?.textContent ?? null;
          const contentHTML = noteNode.getElementsByTagName('content')[0]?.textContent ?? '';

          // --- START OF DATE PARSING FIX ---
          // Safely get date strings, providing a fallback for missing tags.
          const createdStr = noteNode.getElementsByTagName('created')[0]?.textContent;
          const updatedStr = noteNode.getElementsByTagName('updated')[0]?.textContent;

          // Use dayjs to parse, but only if the string is valid. Otherwise, use the current time.
          const created =
            createdStr && dayjs(createdStr).isValid() ? dayjs(createdStr).toISOString() : new Date().toISOString();
          const updated = updatedStr && dayjs(updatedStr).isValid() ? dayjs(updatedStr).toISOString() : created;
          // --- END OF DATE PARSING FIX ---

          const tagNodes = noteNode.getElementsByTagName('tag');
          const tags = Array.from(tagNodes).map((tag) => tag.textContent);

          // The content inside .enex is wrapped in its own XML structure.
          // A simple regex can often extract the inner HTML body for re-use.
          const contentMatch = /<en-note[^>]*>([\s\S]*)<\/en-note>/.exec(contentHTML);
          const content = contentMatch ? contentMatch[1] : '';

          notes.push({
            title,
            content,
            created,
            updated,
            tags,
            attachments: [], // Note: Parsing embedded attachments is a more complex task not included here.
          });
          console.log(`[PARSE] Successfully parsed ENEX note: '${title}'`);
        }
      } catch (e) {
        console.error(`[ERROR] Failed to parse ENEX file '${file.name}':`, e);
      }
    }
    return notes;
  }

  // Logic to WRITE .enex files
  async generate(notes) {
    const currentDate = dayjs().utc().format('YYYYMMDDTHHmmss[Z]');
    let enexContent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export3.dtd">
<en-export export-date="${currentDate}" application="NotesMigrator" version="1.0">`;

    for (const note of notes) {
      enexContent += await this.createNoteXml(note);
    }

    enexContent += '</en-export>';
    return enexContent;
  }

  async blobToBase64(blob) {
    // Robustly convert Blob to base64 without relying on btoa for large binaries
    const buffer = await blob.arrayBuffer();
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  async blobToMd5(blob) {
    const buffer = await blob.arrayBuffer();
    if (typeof SparkMD5 !== 'undefined' && SparkMD5.ArrayBuffer) {
      return SparkMD5.ArrayBuffer.hash(buffer);
    }
    throw new Error('SparkMD5 is required but not available.');
  }

  async formatResourcesForEnex(attachments) {
    let resourcesXml = '';
    let mediaTags = '';

    for (const file of attachments) {
      const md5 = await this.blobToMd5(file.blob);
      const base64 = await this.blobToBase64(file.blob);

      resourcesXml += `
      <resource>
        <data encoding="base64">${base64}</data>
        <mime>${this.escapeXml(file.type)}</mime>
        <resource-attributes>
          <attachment>true</attachment>
          <file-name>${this.escapeXml(file.name)}</file-name>
        </resource-attributes>
      </resource>
      `;

      // Embed inline; Apple Notes is picky about wrapping inside <div>
      mediaTags += `<en-media type="${this.escapeXml(file.type)}" hash="${md5}"/>`;
    }

    return { resourcesXml, mediaTags };
  }

  async createNoteXml(note) {
    const createdIso = this.formatEnexTimestamp(note.created || note.updated);
    const updatedIso = this.formatEnexTimestamp(note.updated || note.created);
    const createdXml = createdIso ? `<created>${createdIso}</created>` : '';
    const updatedXml = updatedIso ? `<updated>${updatedIso}</updated>` : '';

    const tagsXml = note.tags.map((tag) => `<tag>${this.escapeXml(tag)}</tag>`).join('');

    const bodyParts = [];

    if (note.contentHtml) {
      bodyParts.push(note.contentHtml);
    } else if (note.content) {
      bodyParts.push(this.escapeXml(note.content).replace(/\n/g, '<br/>'));
    }

    let listBlock = '';
    if (Array.isArray(note.listContent)) {
      listBlock = this.formatListForEnex(note.listContent);
    }

    if (listBlock) {
      bodyParts.push(listBlock);
    }

    if (Array.isArray(note.annotations) && note.annotations.length) {
      bodyParts.push(this.formatAnnotations(note.annotations));
    }

    const rawBody = bodyParts.length ? bodyParts.join('<br/><br/>\n') : '<div></div>';

    const content = this.formatContentForEnex(rawBody);

    // ✅ Attachment handling
    let resourcesXml = '';
    let mediaTags = '';

    if (note.attachments?.length) {
      try {
        const res = await this.formatResourcesForEnex(note.attachments);
        resourcesXml = res.resourcesXml;
        mediaTags = res.mediaTags;
      } catch (err) {
        console.error('[ATTACHMENT] Failed to embed attachments:', err);
      }
    }

    return `
    <note>
      <title>${this.escapeXml(note.title)}</title>

      <content><![CDATA[<?xml version="1.0" encoding="UTF-8" standalone="no"?>
  <!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd">
  <en-note>
    ${content}
    ${mediaTags}
  </en-note>]]></content>

      ${createdXml}
      ${updatedXml}
      ${tagsXml}
      ${resourcesXml}
    </note>`;
  }

  formatContentForEnex(htmlContent) {
    if (!htmlContent) return '<div></div>';

    // If we already have block elements, avoid an extra wrapper that can confuse Apple Notes.
    const hasBlocks = /<(div|en-todo|ul|ol|p|en-note)\b/i.test(htmlContent);
    if (hasBlocks) {
      return htmlContent.replace(/<br\s*\/?>/g, '<br/>');
    }

    return `<div>${htmlContent.replace(/<br\s*\/?>/g, '<br/>')}</div>`;
  }

  formatListForEnex(list) {
    return list
      .map((item) => `<en-todo${item.isChecked ? ' checked="true"' : ''}/>${this.escapeXml(item.text || '')}<br/>`)
      .join('\n');
  }

  formatAnnotations(annotations) {
    if (!Array.isArray(annotations) || !annotations.length) return '';
    let out = '---<br/>Annotations:<br/>';
    annotations.forEach((ann, idx) => {
      out += `<br/>[Annotation ${idx + 1}]<br/>`;
      Object.entries(ann || {}).forEach(([key, value]) => {
        out += `${this.escapeXml(key)}: ${this.escapeXml(value)}<br/>`;
      });
      out += '<br/>';
    });
    return out;
  }

  escapeXml(unsafe) {
    if (typeof unsafe !== 'string') return '';
    return unsafe.replace(/[<>&'"]/g, (c) => {
      switch (c) {
        case '<':
          return '&lt;';
        case '>':
          return '&gt;';
        case '&':
          return '&amp;';
        case "'":
          return '&apos;';
        case '"':
          return '&quot;';
      }
    });
  }

  formatEnexTimestamp(value) {
    if (!value) return null;
    const parsed = dayjs(value);
    if (!parsed.isValid()) return null;
    return parsed.utc().format('YYYYMMDDTHHmmss[Z]');
  }

  readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => resolve(event.target.result);
      reader.onerror = (error) => reject(error);
      reader.readAsText(file);
    });
  }
}

// Export for Node-based testing
if (typeof module !== 'undefined') {
  module.exports = EnexConverter;
}
