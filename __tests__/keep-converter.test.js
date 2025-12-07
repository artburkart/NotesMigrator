const KeepConverter = require('../converters/keep-converter');

describe('KeepConverter parseJsonFile', () => {
  test('parses annotations, list, and timestamps', async () => {
    const conv = new KeepConverter();
    const sample = {
      title: 'Books',
      textContent: 'body',
      textContentHtml: 'body',
      listContent: [{ text: 'One', isChecked: false }],
      annotations: [{ description: 'Desc', title: 'T' }],
      createdTimestampUsec: 1710000000000000,
      userEditedTimestampUsec: 1710000100000000,
      labels: [{ name: 'tag1' }],
      isPinned: true,
    };

    const file = { name: 'note.json', relativePath: 'Keep/note.json' };
    conv.readFileAsText = jest.fn().mockResolvedValue(JSON.stringify(sample));

    const note = await conv.parseJsonFile(file, null, [], null);
    expect(note.title).toBe('Books');
    expect(note.listContent).toHaveLength(1);
    expect(note.annotations).toHaveLength(1);
    expect(note.tags).toContain('tag1');
    expect(note.tags).toContain('pinned');
    expect(note.created).toMatch(/^2024/);
    expect(note.updated).toMatch(/^2024/);
  });
});
