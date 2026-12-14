import React, { useState, useEffect, useRef } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  FileText,
  Scissors,
  Download,
  Archive,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  CheckSquare,
  Square,
  Sparkles,
  Layers,
  ArrowLeft,
  ArrowRight,
  Trash2,
  ImagePlus,
} from 'lucide-react';
import type { PageItem, SplitMode, SplitPdfResult } from '../types';
import { getPdfPageCount, parsePageRanges, splitPdfByRanges } from '../utils/pdfSplitter';
import { composePdf, isOriginalLayout } from '../utils/pdfComposer';

// Configure pdfjs worker URL
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

interface PageThumbnailProps {
  pdfFile: File;
  pageIndex: number; // 0-based page of the uploaded PDF, -1 for an inserted image
  pageNumber: number; // 1-based position in the current layout
  imageUrl?: string;
  isSelected: boolean;
  isFirst: boolean;
  isLast: boolean;
  onToggleSelect: () => void;
  onMove: (offset: -1 | 1) => void;
  onInsertImage: () => void;
  onDelete: () => void;
}

const PageThumbnail: React.FC<PageThumbnailProps> = ({
  pdfFile,
  pageIndex,
  pageNumber,
  imageUrl,
  isSelected,
  isFirst,
  isLast,
  onToggleSelect,
  onMove,
  onInsertImage,
  onDelete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderStatus, setRenderStatus] = useState<'loading' | 'rendered' | 'error'>('loading');

  useEffect(() => {
    let isCancelled = false;

    if (imageUrl) return;

    async function renderThumbnail() {
      try {
        setRenderStatus('loading');
        const buffer = await pdfFile.arrayBuffer();
        const pdfDoc = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
        if (isCancelled) return;

        const page = await pdfDoc.getPage(pageIndex + 1);
        if (isCancelled) return;

        const viewport = page.getViewport({ scale: 0.25 });
        const canvas = canvasRef.current;
        if (!canvas) return;

        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        await page.render({ canvasContext: ctx, viewport }).promise;
        if (!isCancelled) {
          setRenderStatus('rendered');
        }
      } catch (err) {
        if (!isCancelled) {
          setRenderStatus('error');
        }
      }
    }

    renderThumbnail();

    return () => {
      isCancelled = true;
    };
  }, [pdfFile, pageIndex, imageUrl]);

  return (
    <div
      onClick={onToggleSelect}
      className={`relative rounded-2xl border-2 p-2.5 transition-all cursor-pointer select-none flex flex-col items-center justify-between ${
        isSelected
          ? 'border-indigo-600 bg-indigo-50/50 shadow-2xs ring-2 ring-indigo-500/10'
          : 'border-slate-200 bg-white hover:border-slate-300'
      }`}
    >
      <div className="w-full flex items-center justify-between text-xs font-bold mb-1.5 px-1">
        <span className="text-slate-700">Page {pageNumber}</span>
        {isSelected ? (
          <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
        ) : (
          <Square className="w-4 h-4 text-slate-300 shrink-0" />
        )}
      </div>

      <div className="w-full h-32 sm:h-36 bg-slate-100/80 rounded-xl flex items-center justify-center overflow-hidden border border-slate-200/80 my-1">
        {imageUrl ? (
          <img src={imageUrl} alt={`Page ${pageNumber}`} className="max-w-full max-h-full object-contain" />
        ) : (
          <>
            {renderStatus === 'loading' && (
              <div className="text-slate-400 text-xs flex flex-col items-center gap-1.5">
                <div className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                <span>Loading...</span>
              </div>
            )}
            <canvas
              ref={canvasRef}
              className={`max-w-full max-h-full object-contain ${
                renderStatus === 'rendered' ? 'block' : 'hidden'
              }`}
            />
            {renderStatus === 'error' && (
              <div className="text-slate-400 text-xs flex flex-col items-center gap-1">
                <FileText className="w-6 h-6 text-slate-400" />
                <span>Page {pageNumber}</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Page Controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full flex items-center justify-between pt-1.5 border-t border-slate-100 cursor-default"
      >
        <button type="button" disabled={isFirst} onClick={() => onMove(-1)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-indigo-600 disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-slate-600 cursor-pointer disabled:cursor-not-allowed transition-colors" title={`Move page ${pageNumber} left`}>
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button type="button" onClick={onInsertImage} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-indigo-600 disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-slate-600 cursor-pointer disabled:cursor-not-allowed transition-colors" title={`Insert image before page ${pageNumber}`}>
          <ImagePlus className="w-4 h-4" />
        </button>
        <button type="button" onClick={onDelete} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-600 hover:text-red-600 cursor-pointer transition-colors" title={`Delete page ${pageNumber}`}>
          <Trash2 className="w-4 h-4" />
        </button>
        <button type="button" disabled={isLast} onClick={() => onMove(1)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-indigo-600 disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-slate-600 cursor-pointer disabled:cursor-not-allowed transition-colors" title={`Move page ${pageNumber} right`}>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export const SplitPdf: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [isLoadingFile, setIsLoadingFile] = useState<boolean>(false);
  const [splitMode, setSplitMode] = useState<SplitMode>('select');
  const [pageItems, setPageItems] = useState<PageItem[]>([]); // pages in export order
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [rangeInput, setRangeInput] = useState<string>('');
  const [outputFilename, setOutputFilename] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [splitResult, setSplitResult] = useState<SplitPdfResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const insertIndexRef = useRef<number>(0);
  const nextImageIdRef = useRef<number>(0);
  const pageItemsRef = useRef<PageItem[]>([]);
  pageItemsRef.current = pageItems;

  // 0-based positions of the selected pages in the current layout
  const selectedPages = pageItems.flatMap((item, i) => (selectedIds.includes(item.id) ? [i] : []));

  const revokeImageUrls = (items: PageItem[]) => {
    items.forEach((item) => item.kind === 'image' && URL.revokeObjectURL(item.previewUrl));
  };

  useEffect(() => () => revokeImageUrls(pageItemsRef.current), []);

  const handleFileSelect = async (file: File) => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMessage('Please select a valid PDF file.');
      return;
    }

    setErrorMessage(null);
    setIsLoadingFile(true);
    setSplitResult(null);

    try {
      const count = await getPdfPageCount(file);
      setSelectedFile(file);
      setPageCount(count);

      // Default select all pages
      const items: PageItem[] = Array.from({ length: count }, (_, i) => ({
        id: `pdf-${i}`,
        kind: 'pdf',
        sourceIndex: i,
      }));
      setPageItems(items);
      setSelectedIds(items.map((item) => item.id));
      setRangeInput(count === 1 ? '1' : `1-${count}`);

      const cleanName = file.name.replace(/\.pdf$/i, '');
      setOutputFilename(cleanName);
    } catch (err: any) {
      console.error(err);
      setErrorMessage('Failed to load PDF file. Ensure the file is not corrupted or password-protected.');
    } finally {
      setIsLoadingFile(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  // Keeps the range input text in step with the selection
  const applyLayout = (items: PageItem[], ids: string[]) => {
    setPageItems(items);
    setSelectedIds(ids);

    const pageNums = items.flatMap((item, i) => (ids.includes(item.id) ? [i + 1] : []));
    if (pageNums.length > 1 && pageNums.length === items.length) {
      setRangeInput(`1-${items.length}`);
    } else {
      setRangeInput(pageNums.join(', '));
    }
  };

  const togglePageSelect = (id: string) => {
    const updated = selectedIds.includes(id) ? selectedIds.filter((s) => s !== id) : [...selectedIds, id];
    setSelectedIds(updated);

    // Update range input text representation
    const pageNums = pageItems.flatMap((item, i) => (updated.includes(item.id) ? [i + 1] : []));
    setRangeInput(pageNums.join(', '));
  };

  const handleSelectAll = () => {
    applyLayout(pageItems, pageItems.map((item) => item.id));
  };

  const handleDeselectAll = () => {
    applyLayout(pageItems, []);
  };

  const movePage = (index: number, offset: -1 | 1) => {
    const items = [...pageItems];
    [items[index], items[index + offset]] = [items[index + offset], items[index]];
    applyLayout(items, selectedIds);
  };

  const deletePage = (id: string) => {
    revokeImageUrls(pageItems.filter((item) => item.id === id));
    applyLayout(
      pageItems.filter((item) => item.id !== id),
      selectedIds.filter((s) => s !== id)
    );
  };

  const openImagePicker = (insertIndex: number) => {
    insertIndexRef.current = insertIndex;
    imageInputRef.current?.click();
  };

  const handleImagesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ''; // allow picking the same file again
    const images = files.filter(
      (file) => /^image\/(jpeg|png|webp)$/.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name)
    );
    setErrorMessage(images.length < files.length ? 'Only JPG, JPEG, PNG, and WEBP images can be inserted.' : null);
    if (images.length === 0) return;

    const added: PageItem[] = images.map((file) => ({
      id: `image-${nextImageIdRef.current++}`,
      kind: 'image',
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    const items = [...pageItems];
    items.splice(insertIndexRef.current, 0, ...added);

    // New pages start out selected, like the pages of a freshly loaded PDF
    applyLayout(items, [...selectedIds, ...added.map((item) => item.id)]);
  };

  const handleSplit = async () => {
    if (!selectedFile || pageCount === 0) return;

    setIsProcessing(true);
    setErrorMessage(null);

    try {
      const totalPages = pageItems.length;
      if (totalPages === 0) {
        throw new Error('There are no pages to export. Add an image or choose another file.');
      }

      let rangesToSplit: number[][] = [];

      if (splitMode === 'every_page') {
        // Split every single page into individual PDF
        rangesToSplit = Array.from({ length: totalPages }, (_, i) => [i]);
      } else if (splitMode === 'range') {
        rangesToSplit = parsePageRanges(rangeInput, totalPages);
      } else {
        // 'select' mode: extract selected pages as single PDF or individual pages
        if (selectedPages.length === 0) {
          throw new Error('Please select at least one page to split.');
        }
        rangesToSplit = [selectedPages];
      }

      // Rebuild the PDF only when pages were added, removed, or reordered
      const source = isOriginalLayout(pageItems, pageCount)
        ? selectedFile
        : await composePdf(selectedFile, pageItems);

      const result = await splitPdfByRanges(source, rangesToSplit, outputFilename || 'split_pdf');
      setSplitResult(result);
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || 'An error occurred while splitting the PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setPageCount(0);
    revokeImageUrls(pageItems);
    setPageItems([]);
    setSelectedIds([]);
    setRangeInput('');
    setOutputFilename('');
    setSplitResult(null);
    setErrorMessage(null);
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <div className="space-y-6">
      {errorMessage && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-4 rounded-xl flex items-center justify-between shadow-2xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-xs font-semibold underline ml-2 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Result View */}
      {splitResult ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xs space-y-6 text-center max-w-2xl mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto shadow-2xs">
            <CheckCircle2 className="w-7 h-7" />
          </div>

          <div>
            <h2 className="text-xl font-bold text-slate-900">PDF Split Successfully!</h2>
            <p className="text-xs text-slate-500 mt-1">
              Generated {splitResult.files.length} split PDF file{splitResult.files.length > 1 ? 's' : ''}.
            </p>
          </div>

          <div className="max-w-md mx-auto space-y-3">
            {/* If single PDF generated, show Download PDF button */}
            {splitResult.isSingle && splitResult.pdf && (
              <a
                href={splitResult.pdf.url}
                download={splitResult.pdf.filename}
                className="w-full py-3.5 px-5 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 active:scale-98 text-white font-bold text-sm rounded-xl shadow-md shadow-indigo-200 transition-all flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Download PDF ({formatBytes(splitResult.pdf.sizeBytes)})</span>
              </a>
            )}

            {/* ZIP download option available for both single and multiple PDF split results */}
            {splitResult.zip && (
              <a
                href={splitResult.zip.url}
                download={splitResult.zip.filename}
                className={`w-full py-3.5 px-5 text-white font-bold text-sm rounded-xl transition-all flex items-center justify-center gap-2 ${
                  splitResult.isSingle
                    ? 'bg-slate-800 hover:bg-slate-900 shadow-md shadow-slate-200 active:scale-98'
                    : 'bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 shadow-md shadow-indigo-200 active:scale-98'
                }`}
              >
                <Archive className="w-4 h-4" />
                <span>Download ZIP Archive ({formatBytes(splitResult.zip.sizeBytes)})</span>
              </a>
            )}

            {/* List of generated split files */}
            {splitResult.files.length > 1 && (
              <div className="pt-4 border-t border-slate-100 text-left space-y-2">
                <h3 className="text-xs font-bold text-slate-700">Individual Split Files:</h3>
                <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                  {splitResult.files.map((file, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200/80 rounded-xl text-xs"
                    >
                      <div className="flex items-center gap-2 truncate pr-2">
                        <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                        <span className="font-bold text-slate-800 truncate">{file.filename}</span>
                        <span className="text-slate-400 shrink-0">({file.pagesLabel})</span>
                      </div>
                      <a
                        href={file.url}
                        download={file.filename}
                        className="p-1.5 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded-lg cursor-pointer shrink-0 transition-colors"
                        title="Download file"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pt-2">
            <button
              onClick={handleReset}
              className="py-2.5 px-5 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs rounded-xl transition-all inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Split Another PDF</span>
            </button>
          </div>
        </div>
      ) : !selectedFile ? (
        /* Empty Dropzone State */
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-3xl p-8 sm:p-12 text-center transition-all cursor-pointer shadow-2xs ${
            isDragOver
              ? 'border-indigo-500 bg-indigo-50/50'
              : 'border-slate-300 bg-white hover:border-indigo-400 hover:bg-indigo-50/10'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
            className="hidden"
          />

          <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-4 shadow-2xs">
            {isLoadingFile ? (
              <div className="w-7 h-7 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Scissors className="w-7 h-7" />
            )}
          </div>

          <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-1">
            {isLoadingFile ? 'Loading PDF Document...' : 'Upload PDF File to Split'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-sm mx-auto mb-4">
            Drag & drop a PDF document here, or click to browse from your device.
          </p>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            <span>Preserves 100% Original Vector & Text Quality</span>
          </div>
        </div>
      ) : (
        /* PDF Options & Pages Grid State */
        <div className="space-y-6">
          {/* File Overview Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 shadow-2xs">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 truncate max-w-xs sm:max-w-md">
                  {selectedFile.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatBytes(selectedFile.size)} • {pageItems.length} page{pageItems.length > 1 ? 's' : ''}
                </p>
              </div>
            </div>

            <button
              onClick={handleReset}
              className="py-2 px-3.5 text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-xl cursor-pointer transition-colors"
            >
              Change File
            </button>
          </div>

          {/* Split Mode Selector & Settings */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 shadow-2xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-600" />
                <span>Split Mode</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setSplitMode('select')}
                className={`p-4 text-left rounded-2xl border transition-all cursor-pointer ${
                  splitMode === 'select'
                    ? 'border-indigo-600 bg-indigo-50/50 text-indigo-950 font-bold shadow-2xs ring-2 ring-indigo-500/10'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold">Extract Selected Pages</div>
                <div className="text-[11px] text-slate-500 font-medium mt-1 leading-relaxed">
                  Choose specific pages to extract into a PDF.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSplitMode('range')}
                className={`p-4 text-left rounded-2xl border transition-all cursor-pointer ${
                  splitMode === 'range'
                    ? 'border-indigo-600 bg-indigo-50/50 text-indigo-950 font-bold shadow-2xs ring-2 ring-indigo-500/10'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold">Split by Page Ranges</div>
                <div className="text-[11px] text-slate-500 font-medium mt-1 leading-relaxed">
                  Define custom ranges (e.g. 1-3, 4-6).
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSplitMode('every_page')}
                className={`p-4 text-left rounded-2xl border transition-all cursor-pointer ${
                  splitMode === 'every_page'
                    ? 'border-indigo-600 bg-indigo-50/50 text-indigo-950 font-bold shadow-2xs ring-2 ring-indigo-500/10'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold">Split Every Page</div>
                <div className="text-[11px] text-slate-500 font-medium mt-1 leading-relaxed">
                  Separates each page into its own PDF file.
                </div>
              </button>
            </div>

            {/* Inputs & Controls based on mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              {splitMode === 'range' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Page Range Expression
                  </label>
                  <input
                    type="text"
                    value={rangeInput}
                    onChange={(e) => setRangeInput(e.target.value)}
                    placeholder={`e.g. 1-2, 3-${pageItems.length}`}
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 outline-hidden bg-slate-50/50 focus:bg-white text-slate-900 font-medium"
                  />
                  <p className="text-[10px] text-slate-400 mt-1 font-medium">
                    Separate ranges with commas (e.g., 1-5, 6-10).
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Base Output Filename
                </label>
                <input
                  type="text"
                  value={outputFilename}
                  onChange={(e) => setOutputFilename(e.target.value)}
                  placeholder="split_document"
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 outline-hidden bg-slate-50/50 focus:bg-white text-slate-900 font-medium"
                />
              </div>
            </div>
          </div>

          {/* Pages Grid Header & Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold text-slate-800">
                Pages ({selectedPages.length} of {pageItems.length} selected)
              </span>
              <button
                type="button"
                onClick={handleSelectAll}
                className="text-xs text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer"
              >
                Select All
              </button>
              <span className="text-slate-300">•</span>
              <button
                type="button"
                onClick={handleDeselectAll}
                className="text-xs text-slate-500 hover:text-slate-700 font-medium cursor-pointer"
              >
                Deselect All
              </button>
              <span className="text-slate-300">•</span>
              <button
                type="button"
                onClick={() => openImagePicker(pageItems.length)}
                className="text-xs text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer"
              >
                Add Image
              </button>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                multiple
                onChange={handleImagesSelected}
                className="hidden"
              />
            </div>

            <button
              onClick={handleSplit}
              disabled={isProcessing}
              className="py-2.5 px-6 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 active:scale-98 disabled:opacity-50 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md shadow-indigo-200 transition-all flex items-center gap-2 cursor-pointer"
            >
              {isProcessing ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Scissors className="w-4 h-4" />
              )}
              <span>{isProcessing ? 'Processing PDF...' : 'Split PDF'}</span>
            </button>
          </div>

          {/* Page Cards Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3.5">
            {pageItems.map((item, idx) => (
              <PageThumbnail
                key={item.id}
                pdfFile={selectedFile}
                pageIndex={item.kind === 'pdf' ? item.sourceIndex : -1}
                pageNumber={idx + 1}
                imageUrl={item.kind === 'image' ? item.previewUrl : undefined}
                isSelected={selectedIds.includes(item.id)}
                isFirst={idx === 0}
                isLast={idx === pageItems.length - 1}
                onToggleSelect={() => togglePageSelect(item.id)}
                onMove={(offset) => movePage(idx, offset)}
                onInsertImage={() => openImagePicker(idx)}
                onDelete={() => deletePage(item.id)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
