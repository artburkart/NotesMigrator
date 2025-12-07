const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const SparkMD5 = require('spark-md5');
const EnexConverter = require('../converters/enex-converter');

dayjs.extend(utc);
global.dayjs = dayjs;
global.SparkMD5 = SparkMD5;

describe('EnexConverter formatting', () => {
  test('contentHtml branch: annotations after checklist and todos formatted', async () => {
    const conv = new EnexConverter();
    const note = {
      title: 'Test',
      content: '',
      contentHtml: '<div>Html body</div>',
      listContent: [
        { text: 'Item 1', isChecked: false },
        { text: 'Item 2', isChecked: true },
      ],
      annotations: [{ description: 'Desc', title: 'T', url: 'http://example.com', source: 'WEBLINK' }],
      created: '2024-01-01T00:00:00Z',
      updated: '2024-01-02T00:00:00Z',
      tags: [],
      attachments: [],
    };

    const xml = await conv.createNoteXml(note);
    const annotationsIndex = xml.indexOf('Annotations:');
    const firstTodoIndex = xml.indexOf('<en-todo/>Item 1');

    expect(firstTodoIndex).toBeGreaterThan(0);
    expect(annotationsIndex).toBeGreaterThan(firstTodoIndex);
    expect(xml).toContain('<en-todo/>Item 1<br/>');
    expect(xml).toContain('<en-todo checked="true"/>Item 2<br/>');
  });

  test('content branch: escapes text and appends todos/annotations', async () => {
    const conv = new EnexConverter();
    const note = {
      title: 'Text Content',
      content: 'Line1\nLine2 & more',
      contentHtml: '',
      listContent: [{ text: 'Item', isChecked: false }],
      annotations: [{ description: 'Desc', title: 'T' }],
      created: '2024-01-01T00:00:00Z',
      updated: '2024-01-02T00:00:00Z',
      tags: [],
      attachments: [],
    };

    const xml = await conv.createNoteXml(note);
    expect(xml).toContain('Line1<br/>Line2 &amp; more');
    expect(xml).toContain('<en-todo/>Item<br/>');
    expect(xml.indexOf('Annotations:')).toBeGreaterThan(xml.indexOf('<en-todo/>Item'));
  });

  test('list-only branch: renders todos and annotations even without content', async () => {
    const conv = new EnexConverter();
    const note = {
      title: 'List Only',
      content: '',
      contentHtml: '',
      listContent: [{ text: 'Solo', isChecked: false }],
      annotations: [{ description: 'Desc', title: 'T' }],
      created: '2024-01-01T00:00:00Z',
      updated: '2024-01-02T00:00:00Z',
      tags: [],
      attachments: [],
    };

    const xml = await conv.createNoteXml(note);
    expect(xml).toContain('<en-todo/>Solo<br/>');
    expect(xml).toContain('Annotations:');
  });

  test('formats timestamps in ENEX style', async () => {
    const conv = new EnexConverter();
    const note = {
      title: 'Time Test',
      content: '',
      contentHtml: '',
      listContent: [],
      annotations: [],
      created: '2024-05-01T12:34:56Z',
      updated: null,
      tags: [],
      attachments: [],
    };

    const xml = await conv.createNoteXml(note);
    expect(xml).toContain('<created>20240501T123456Z</created>');
    expect(xml).toContain('<updated>20240501T123456Z</updated>');
  });
});
