import { describe, it, expect, beforeEach } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';
import { composePdf, isOriginalLayout } from '../pdfComposer';
import type { PageItem } from '../../types';

// 1x1 transparent PNG
const PNG_BYTES = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0)
);

const pdfPage = (sourceIndex: number): PageItem => ({ id: `pdf-${sourceIndex}`, kind: 'pdf', sourceIndex });

const imagePage = (id: string): PageItem => ({
  id,
  kind: 'image',
  file: new File([PNG_BYTES], `${id}.png`, { type: 'image/png' }),
  previewUrl: `blob:${id}`,
});

async function getSizes(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const { width, height } = page.getSize();
    return [width, height];
  });
}

describe('pdfComposer utility', () => {
  let samplePdfBytes: Uint8Array;

  beforeEach(async () => {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.addPage([200, 210]);
    pdfDoc.addPage([300, 310]);
    pdfDoc.addPage([400, 500]).setRotation(degrees(90));
    samplePdfBytes = await pdfDoc.save();
  });

  it('detects an unchanged layout', () => {
    expect(isOriginalLayout([pdfPage(0), pdfPage(1)], 2)).toBe(true);
    expect(isOriginalLayout([pdfPage(1), pdfPage(0)], 2)).toBe(false);
    expect(isOriginalLayout([pdfPage(0)], 2)).toBe(false);
    expect(isOriginalLayout([pdfPage(0), imagePage('a')], 2)).toBe(false);
  });

  it('reorders and deletes pages', async () => {
    const result = await composePdf(samplePdfBytes, [pdfPage(1), pdfPage(0)]);

    expect(await getSizes(result)).toEqual([
      [300, 310],
      [200, 210],
    ]);
  });

  it('inserts images at the start, middle and end using the neighbouring page width', async () => {
    const result = await composePdf(samplePdfBytes, [
      imagePage('start'),
      pdfPage(0),
      imagePage('middle'),
      pdfPage(1),
      pdfPage(2),
      imagePage('end'),
    ]);

    expect(await getSizes(result)).toEqual([
      [200, 200],
      [200, 210],
      [200, 200],
      [300, 310],
      [400, 500],
      [500, 500], // previous page is rotated, so its visible width is 500
    ]);
  });

  it('keeps working when every original page is removed', async () => {
    const result = await composePdf(samplePdfBytes, [imagePage('only')]);

    expect(await getSizes(result)).toEqual([[200, 200]]);
  });
});
