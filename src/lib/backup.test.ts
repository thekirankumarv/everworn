import { expect, it } from 'vitest';
import { readBackup } from './backup';

const item = { id: 'a', name: 'Shirt', category: 'top', colour: '#ffffff', worn: [], seasons: [], occasions: [] };
const file = (p: object) =>
  JSON.stringify({ app: 'everworn', version: 1, items: [item], looks: [], trips: [], photos: [], ...p });

it('accepts a valid backup', () => {
  expect(readBackup(file({})).items).toHaveLength(1);
  expect(
    readBackup(
      file({ photos: [{ id: 'a', original: 'data:image/jpeg;base64,AAAA', cutout: 'data:image/webp;base64,AAAA' }] }),
    ).photos,
  ).toHaveLength(1);
});

it('refuses other files, damaged items and unsafe pictures', () => {
  expect(() => readBackup('hello')).toThrow();
  expect(() => readBackup('null')).toThrow();
  expect(() => readBackup(file({ app: 'other' }))).toThrow();
  expect(() => readBackup(file({ items: [{ ...item, category: 'car' }] }))).toThrow();
  expect(() =>
    readBackup(
      file({ photos: [{ id: 'a', original: 'https://example.com/x.jpg', cutout: 'data:text/html;base64,AAAA' }] }),
    ),
  ).toThrow();
});
