import { PDFDocument, type PDFImage, type PDFPage } from 'pdf-lib';
import type { PageItem } from '../types';

const MAX_PAGE_SIZE = 14400; // PDF limit in points

/** True when the layout is exactly the uploaded PDF, so it can be used as is. */
export function isOriginalLayout(items: PageItem[], pageCount: number): boolean {
  return (
    items.length === pageCount &&
    items.every((item, i) => item.kind === 'pdf' && item.sourceIndex === i)
  );
}

/** Reads the EXIF orientation of a JPEG (1 = upright or not specified). */
function getJpegOrientation(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;

  while (offset + 4 <= view.byteLength && view.getUint8(offset) === 0xff) {
    const marker = view.getUint8(offset + 1);
    if (marker === 0xda) break; // image data starts, no more metadata
    const length = view.getUint16(offset + 2);

    // APP1 segment starting with "Exif"
    if (marker === 0xe1 && offset + 18 <= view.byteLength && view.getUint32(offset + 4) === 0x45786966) {
      const tiff = offset + 10;
      const little = view.getUint16(tiff) === 0x4949;
      const ifd = tiff + view.getUint32(tiff + 4, little);
      if (ifd + 2 > view.byteLength) break;
      const entries = view.getUint16(ifd, little);

      for (let i = 0; i < entries; i++) {
        const entry = ifd + 2 + i * 12;
        if (entry + 12 > view.byteLength) break;
        if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little);
      }
    }
    offset += 2 + length;
  }

  return 1;
}

/** Redraws an image on a canvas (applies EXIF orientation) and encodes it as JPG or PNG. */
async function reencodeImage(file: File, type: 'image/jpeg' | 'image/png'): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available.');
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error('Image is too large to convert.');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Embeds a JPG, PNG or WEBP file. The format is detected from the content, not the file name. */
async function embedImageFile(doc: PDFDocument, file: File): Promise<PDFImage> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());

    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      return await doc.embedJpg(
        getJpegOrientation(bytes) === 1 ? bytes : await reencodeImage(file, 'image/jpeg')
      );
    }
    if (bytes[0] === 0x89 && bytes[1] === 0x50) {
      return await doc.embedPng(bytes);
    }
    // pdf-lib cannot embed WEBP directly
    return await doc.embedPng(await reencodeImage(file, 'image/png'));
  } catch (err) {
    console.error(err);
    throw new Error(`Failed to add image "${file.name}". Ensure it is a valid JPG, PNG, or WEBP file.`);
  }
}

/** Width of a page as displayed (crop box, with rotation applied). */
function getVisibleWidth(page: PDFPage): number {
  const { width, height } = page.getCropBox();
  return page.getRotation().angle % 180 === 0 ? width : height;
}

/**
 * Builds a new PDF following the order of `items`.
 * An image page takes the width of the nearest PDF page before it (or after it,
 * when it comes first) and a height that keeps the image's aspect ratio.
 */
export async function composePdf(
  fileOrBuffer: File | ArrayBuffer | Uint8Array,
  items: PageItem[]
): Promise<Uint8Array> {
  const buffer = fileOrBuffer instanceof File ? await fileOrBuffer.arrayBuffer() : fileOrBuffer;
  const srcDoc = await PDFDocument.load(buffer);
  const newDoc = await PDFDocument.create();

  // Copy all kept pages in one call so shared fonts and images are not duplicated
  const sourceIndices = items.flatMap((item) => (item.kind === 'pdf' ? [item.sourceIndex] : []));
  const copiedPages = await newDoc.copyPages(srcDoc, sourceIndices);

  let pageWidth = getVisibleWidth(copiedPages[0] ?? srcDoc.getPage(0));
  let nextCopied = 0;

  for (const item of items) {
    if (item.kind === 'pdf') {
      const page = copiedPages[nextCopied++];
      pageWidth = getVisibleWidth(page);
      newDoc.addPage(page);
      continue;
    }

    const image = await embedImageFile(newDoc, item.file);
    let width = pageWidth;
    let height = (width * image.height) / image.width;
    if (height > MAX_PAGE_SIZE) {
      width = (width * MAX_PAGE_SIZE) / height;
      height = MAX_PAGE_SIZE;
    }
    newDoc.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
  }

  return newDoc.save();
}
