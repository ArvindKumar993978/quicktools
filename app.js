// QuickTools Unlimited — 11 Client-Side PDF & Image Tools

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// Configure pdf.js worker (use main thread on file:// to avoid CORS)
function getPdfJs() {
  const lib = window.pdfjsLib;
  if (!lib) throw new Error('PDF.js library not loaded');
  if (location.protocol !== 'file:') {
    lib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
  }
  return lib;
}

function getPdfJsDoc(bytes) {
  const lib = getPdfJs();
  return lib.getDocument({
    data: bytes,
    disableWorker: location.protocol === 'file:',
  }).promise;
}

// ---------- Helpers ----------
function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

function showToast(msg, isError = false) {
  const toast = $('#status-toast');
  toast.textContent = msg;
  toast.classList.toggle('error', isError);
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add('hidden'), 4500);
}

function trackEvent(name, params = {}) {
  if (typeof window.gtag === 'function') {
    window.gtag('event', name, params);
  }
}

function downloadBlob(blob, filename) {
  trackEvent('file_downloaded', { filename });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 10000);
}

function setupDropzone(dropEl, inputEl, onFiles) {
  ['dragenter', 'dragover'].forEach((evt) => {
    dropEl.addEventListener(evt, (e) => {
      e.preventDefault();
      dropEl.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    dropEl.addEventListener(evt, (e) => {
      e.preventDefault();
      dropEl.classList.remove('dragover');
    });
  });
  dropEl.addEventListener('drop', (e) => {
    if (e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files));
  });
  inputEl.addEventListener('change', () => {
    if (inputEl.files.length) {
      onFiles(Array.from(inputEl.files));
      inputEl.value = '';
    }
  });
}

function parsePageRange(input, maxPages) {
  const pages = new Set();
  const parts = input.split(',').map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const [a, b] = part.split('-').map((n) => parseInt(n.trim(), 10));
      if (isNaN(a) || isNaN(b) || a < 1 || b > maxPages || a > b) {
        throw new Error(`Invalid range "${part}". Pages must be 1-${maxPages}.`);
      }
      for (let i = a; i <= b; i++) pages.add(i - 1);
    } else {
      const n = parseInt(part, 10);
      if (isNaN(n) || n < 1 || n > maxPages) {
        throw new Error(`Invalid page "${part}". Pages must be 1-${maxPages}.`);
      }
      pages.add(n - 1);
    }
  }
  if (!pages.size) throw new Error('Please enter at least one page number.');
  return Array.from(pages).sort((a, b) => a - b);
}

function renderReorderList(files, listEl, controlsEl, icon, onChange) {
  listEl.innerHTML = '';
  if (!files.length) {
    controlsEl.classList.add('hidden');
    return;
  }
  controlsEl.classList.remove('hidden');

  files.forEach((file, idx) => {
    const item = document.createElement('div');
    item.className = 'file-item';
    item.innerHTML = `
      <div class="file-meta">
        <span>${icon}</span>
        <span class="file-name">${idx + 1}. ${file.name}</span>
        <span class="file-size">${formatBytes(file.size)}</span>
      </div>
      <div class="item-actions">
        <button class="mini-btn up" ${idx === 0 ? 'disabled' : ''} title="Move up">↑</button>
        <button class="mini-btn down" ${idx === files.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
        <button class="remove-btn">Remove</button>
      </div>
    `;
    item.querySelector('.up').addEventListener('click', () => {
      [files[idx - 1], files[idx]] = [files[idx], files[idx - 1]];
      onChange();
    });
    item.querySelector('.down').addEventListener('click', () => {
      [files[idx + 1], files[idx]] = [files[idx], files[idx + 1]];
      onChange();
    });
    item.querySelector('.remove-btn').addEventListener('click', () => {
      files.splice(idx, 1);
      onChange();
    });
    listEl.appendChild(item);
  });
}

function setupSinglePdfTool(id, onLoaded) {
  const drop = $(`#drop-${id}`);
  const input = $(`#input-${id}`);
  const ws = $(`#workspace-${id}`);
  const info = $(`#${id}-info`);
  const clearBtn = $(`#clear-${id}`);
  const state = { file: null, bytes: null, pageCount: 0 };

  setupDropzone(drop, input, async (files) => {
    const file = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (!file) return showToast('Please select a valid PDF file.', true);
    try {
      const bytes = await file.arrayBuffer();
      const doc = await window.PDFLib.PDFDocument.load(bytes);
      state.file = file;
      state.bytes = bytes;
      state.pageCount = doc.getPageCount();
      info.textContent = `📄 ${file.name} • ${state.pageCount} pages • ${formatBytes(file.size)}`;
      drop.classList.add('hidden');
      ws.classList.remove('hidden');
      if (onLoaded) onLoaded(state);
    } catch (err) {
      showToast(`Could not read PDF: ${err?.message || err}`, true);
    }
  });

  clearBtn.addEventListener('click', () => {
    state.file = null;
    state.bytes = null;
    state.pageCount = 0;
    ws.classList.add('hidden');
    drop.classList.remove('hidden');
  });

  return state;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not load image'));
    };
    img.src = url;
  });
}

async function fileToEmbeddableImage(pdfDoc, file) {
  try {
    const bytes = await file.arrayBuffer();
    if (file.type === 'image/jpeg') return await pdfDoc.embedJpg(bytes);
    if (file.type === 'image/png') return await pdfDoc.embedPng(bytes);
  } catch (_) {}

  const { img, url } = await loadImage(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    const pngBlob = await new Promise((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error('Canvas conversion failed'))), 'image/png')
    );
    return await pdfDoc.embedPng(await pngBlob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- Navigation, Search, Filter & Theme ----------
function switchTool(toolId) {
  $$('.tool-card').forEach((el) => el.classList.toggle('active', el.dataset.tool === toolId));
  $$('.tool-panel').forEach((panel) => panel.classList.toggle('active', panel.id === `panel-${toolId}`));
  $('#status-toast').classList.add('hidden');
  trackEvent('tool_selected', { tool_id: toolId });
}

$$('.tool-card').forEach((card) => {
  card.addEventListener('click', () => {
    switchTool(card.dataset.tool);
    $('#workspace-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
});

let activeFilter = 'all';
function applyToolFilter() {
  const q = $('#tool-search').value.trim().toLowerCase();
  $$('.tool-card').forEach((card) => {
    const matchCat = activeFilter === 'all' || card.dataset.cat === activeFilter;
    const matchText = card.textContent.toLowerCase().includes(q);
    card.classList.toggle('hidden', !(matchCat && matchText));
  });
}

$$('.filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeFilter = btn.dataset.filter;
    $$('.filter-btn').forEach((b) => b.classList.toggle('active', b === btn));
    applyToolFilter();
  });
});

$('#tool-search').addEventListener('input', applyToolFilter);

const themeBtn = $('#theme-toggle');
if (localStorage.getItem('qt-theme') === 'dark') {
  document.body.classList.add('dark');
  themeBtn.textContent = '☀️';
}
themeBtn.addEventListener('click', () => {
  const dark = document.body.classList.toggle('dark');
  themeBtn.textContent = dark ? '☀️' : '🌙';
  localStorage.setItem('qt-theme', dark ? 'dark' : 'light');
});

// ---------- 1. MERGE PDF ----------
let mergeFiles = [];
const renderMerge = () =>
  renderReorderList(mergeFiles, $('#list-merge-pdf'), $('#controls-merge-pdf'), '📑', renderMerge);

setupDropzone($('#drop-merge-pdf'), $('#input-merge-pdf'), (files) => {
  const valid = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
  if (!valid.length) return showToast('Please select valid PDF files.', true);
  mergeFiles.push(...valid);
  renderMerge();
});
$('#clear-merge-pdf').addEventListener('click', () => {
  mergeFiles = [];
  renderMerge();
});
$('#btn-merge-pdf').addEventListener('click', async () => {
  if (mergeFiles.length < 2) return showToast('Select at least 2 PDF files to merge.', true);
  const btn = $('#btn-merge-pdf');
  btn.disabled = true;
  btn.textContent = 'Merging...';
  try {
    const { PDFDocument } = window.PDFLib;
    const merged = await PDFDocument.create();
    for (const file of mergeFiles) {
      const pdf = await PDFDocument.load(await file.arrayBuffer());
      const pages = await merged.copyPages(pdf, pdf.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
    }
    downloadBlob(new Blob([await merged.save()], { type: 'application/pdf' }), 'quicktools-merged.pdf');
    showToast('PDFs merged & downloaded!');
  } catch (err) {
    showToast(`Failed to merge PDFs: ${err?.message || err}`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Merge & Download PDF';
  }
});

// ---------- 2. SPLIT PDF ----------
const splitState = setupSinglePdfTool('split-pdf', (s) => {
  $('#split-range').value = `1-${Math.min(2, s.pageCount)}`;
});
$('#split-mode').addEventListener('change', () => {
  $('#split-range-group').classList.toggle('hidden', $('#split-mode').value === 'all');
});
$('#btn-split-pdf').addEventListener('click', async () => {
  if (!splitState.bytes) return;
  const btn = $('#btn-split-pdf');
  btn.disabled = true;
  btn.textContent = 'Splitting...';
  try {
    const { PDFDocument } = window.PDFLib;
    const src = await PDFDocument.load(splitState.bytes);
    if ($('#split-mode').value === 'range') {
      const indices = parsePageRange($('#split-range').value, splitState.pageCount);
      const out = await PDFDocument.create();
      const pages = await out.copyPages(src, indices);
      pages.forEach((p) => out.addPage(p));
      downloadBlob(new Blob([await out.save()], { type: 'application/pdf' }), 'quicktools-extracted.pdf');
      showToast(`Extracted ${indices.length} page(s)!`);
    } else {
      const zip = new window.JSZip();
      for (let i = 0; i < splitState.pageCount; i++) {
        const out = await PDFDocument.create();
        const [p] = await out.copyPages(src, [i]);
        out.addPage(p);
        zip.file(`page-${i + 1}.pdf`, await out.save());
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(zipBlob, 'quicktools-split-pages.zip');
      showToast(`Split into ${splitState.pageCount} PDFs (ZIP)!`);
    }
  } catch (err) {
    showToast(`Split failed: ${err?.message || err}`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Split & Download';
  }
});

// ---------- 3. COMPRESS PDF ----------
const compressPdfState = setupSinglePdfTool('compress-pdf');
$('#btn-compress-pdf').addEventListener('click', async () => {
  if (!compressPdfState.bytes) return;
  const btn = $('#btn-compress-pdf');
  btn.disabled = true;
  btn.textContent = 'Compressing...';
  try {
    const quality = Number($('#compress-pdf-level').value);
    const pdfJsDoc = await getPdfJsDoc(new Uint8Array(compressPdfState.bytes.slice(0)));
    const { PDFDocument } = window.PDFLib;
    const outPdf = await PDFDocument.create();

    for (let i = 1; i <= pdfJsDoc.numPages; i++) {
      const page = await pdfJsDoc.getPage(i);
      const viewport = page.getViewport({ scale: quality >= 0.7 ? 1.4 : 1.1 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      const jpgBlob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
      const jpgImg = await outPdf.embedJpg(await jpgBlob.arrayBuffer());
      const outPage = outPdf.addPage([viewport.width, viewport.height]);
      outPage.drawImage(jpgImg, { x: 0, y: 0, width: viewport.width, height: viewport.height });
    }

    const outBytes = await outPdf.save();
    downloadBlob(new Blob([outBytes], { type: 'application/pdf' }), 'quicktools-compressed.pdf');
    showToast(`Compressed from ${formatBytes(compressPdfState.file.size)} to ${formatBytes(outBytes.byteLength)}!`);
  } catch (err) {
    showToast(`Compress failed: ${err?.message || err}`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Compress & Download PDF';
  }
});

// ---------- 4. PDF TO IMAGE ----------
const pdfToImgState = setupSinglePdfTool('pdf-to-img');
$('#btn-pdf-to-img').addEventListener('click', async () => {
  if (!pdfToImgState.bytes) return;
  const btn = $('#btn-pdf-to-img');
  btn.disabled = true;
  btn.textContent = 'Rendering...';
  try {
    const format = $('#pdf-img-format').value;
    const scale = Number($('#pdf-img-scale').value);
    const ext = format === 'image/png' ? 'png' : 'jpg';
    const pdfJsDoc = await getPdfJsDoc(new Uint8Array(pdfToImgState.bytes.slice(0)));
    const zip = new window.JSZip();

    for (let i = 1; i <= pdfJsDoc.numPages; i++) {
      const page = await pdfJsDoc.getPage(i);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      const blob = await new Promise((res) => canvas.toBlob(res, format, 0.92));
      zip.file(`page-${i}.${ext}`, blob);
    }

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(zipBlob, `quicktools-pages-${ext}.zip`);
    showToast(`Converted ${pdfJsDoc.numPages} pages to ${ext.toUpperCase()}!`);
  } catch (err) {
    showToast(`Conversion failed: ${err?.message || err}`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Convert & Download ZIP';
  }
});

// ---------- 5. IMAGE TO PDF ----------
let imgToPdfFiles = [];
const renderImgToPdf = () =>
  renderReorderList(imgToPdfFiles, $('#list-img-to-pdf'), $('#controls-img-to-pdf'), '🖼️', renderImgToPdf);

setupDropzone($('#drop-img-to-pdf'), $('#input-img-to-pdf'), (files) => {
  const valid = files.filter((f) => f.type.startsWith('image/'));
  if (!valid.length) return showToast('Please select valid image files.', true);
  imgToPdfFiles.push(...valid);
  renderImgToPdf();
});
$('#clear-img-to-pdf').addEventListener('click', () => {
  imgToPdfFiles = [];
  renderImgToPdf();
});
$('#btn-img-to-pdf').addEventListener('click', async () => {
  if (!imgToPdfFiles.length) return;
  const btn = $('#btn-img-to-pdf');
  btn.disabled = true;
  btn.textContent = 'Creating PDF...';
  try {
    const { PDFDocument } = window.PDFLib;
    const pdfDoc = await PDFDocument.create();
    const pageMode = $('#pdf-page-size').value;

    for (const file of imgToPdfFiles) {
      const embedded = await fileToEmbeddableImage(pdfDoc, file);
      if (pageMode === 'a4') {
        const [a4W, a4H] = [595.28, 841.89];
        const page = pdfDoc.addPage([a4W, a4H]);
        const scale = Math.min((a4W - 40) / embedded.width, (a4H - 40) / embedded.height);
        const w = embedded.width * scale;
        const h = embedded.height * scale;
        page.drawImage(embedded, { x: (a4W - w) / 2, y: (a4H - h) / 2, width: w, height: h });
      } else {
        const page = pdfDoc.addPage([embedded.width, embedded.height]);
        page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
      }
    }
    downloadBlob(new Blob([await pdfDoc.save()], { type: 'application/pdf' }), 'quicktools-images.pdf');
    showToast('PDF created & downloaded!');
  } catch (err) {
    showToast(`Failed to create PDF: ${err?.message || err}`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Convert & Download PDF';
  }
});

// ---------- 6. ROTATE PDF ----------
const rotateState = setupSinglePdfTool('rotate-pdf');
$('#btn-rotate-pdf').addEventListener('click', async () => {
  if (!rotateState.bytes) return;
  try {
    const { PDFDocument, degrees } = window.PDFLib;
    const doc = await PDFDocument.load(rotateState.bytes);
    const angle = Number($('#rotate-angle').value);
    doc.getPages().forEach((page) => {
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + angle) % 360));
    });
    downloadBlob(new Blob([await doc.save()], { type: 'application/pdf' }), 'quicktools-rotated.pdf');
    showToast(`Rotated all pages by ${angle}°!`);
  } catch (err) {
    showToast(`Rotate failed: ${err?.message || err}`, true);
  }
});

// ---------- 7. REMOVE PAGES ----------
const removeState = setupSinglePdfTool('remove-pages');
$('#btn-remove-pages').addEventListener('click', async () => {
  if (!removeState.bytes) return;
  try {
    const toRemove = new Set(parsePageRange($('#remove-pages-input').value, removeState.pageCount));
    if (toRemove.size >= removeState.pageCount) {
      return showToast('Cannot remove all pages from the PDF.', true);
    }
    const { PDFDocument } = window.PDFLib;
    const src = await PDFDocument.load(removeState.bytes);
    const keep = src.getPageIndices().filter((idx) => !toRemove.has(idx));
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, keep);
    pages.forEach((p) => out.addPage(p));
    downloadBlob(new Blob([await out.save()], { type: 'application/pdf' }), 'quicktools-trimmed.pdf');
    showToast(`Removed ${toRemove.size} page(s)!`);
  } catch (err) {
    showToast(`Remove failed: ${err?.message || err}`, true);
  }
});

// ---------- 8. WATERMARK PDF ----------
const watermarkState = setupSinglePdfTool('watermark-pdf');
$('#btn-watermark-pdf').addEventListener('click', async () => {
  if (!watermarkState.bytes) return;
  try {
    const text = $('#watermark-text').value.trim() || 'CONFIDENTIAL';
    const opacity = Math.min(1, Math.max(0.05, Number($('#watermark-opacity').value) || 0.25));
    const size = Math.min(120, Math.max(12, Number($('#watermark-size').value) || 48));
    const { PDFDocument, StandardFonts, rgb, degrees } = window.PDFLib;
    const doc = await PDFDocument.load(watermarkState.bytes);
    const font = await doc.embedFont(StandardFonts.HelveticaBold);

    doc.getPages().forEach((page) => {
      const { width, height } = page.getSize();
      const textWidth = font.widthOfTextAtSize(text, size);
      page.drawText(text, {
        x: Math.max(20, (width - textWidth * 0.7) / 2),
        y: height / 2,
        size,
        font,
        color: rgb(0.5, 0.5, 0.5),
        opacity,
        rotate: degrees(35),
      });
    });

    downloadBlob(new Blob([await doc.save()], { type: 'application/pdf' }), 'quicktools-watermarked.pdf');
    showToast('Watermark added & downloaded!');
  } catch (err) {
    showToast(`Watermark failed: ${err?.message || err}`, true);
  }
});

// ---------- 9. PAGE NUMBERS ----------
const pageNumState = setupSinglePdfTool('page-numbers');
$('#btn-page-numbers').addEventListener('click', async () => {
  if (!pageNumState.bytes) return;
  try {
    const pos = $('#page-num-pos').value;
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const doc = await PDFDocument.load(pageNumState.bytes);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();

    pages.forEach((page, i) => {
      const { width } = page.getSize();
      const label = `${i + 1} / ${pages.length}`;
      const tw = font.widthOfTextAtSize(label, 11);
      page.drawText(label, {
        x: pos === 'right' ? width - tw - 28 : (width - tw) / 2,
        y: 20,
        size: 11,
        font,
        color: rgb(0.3, 0.3, 0.3),
      });
    });

    downloadBlob(new Blob([await doc.save()], { type: 'application/pdf' }), 'quicktools-numbered.pdf');
    showToast('Page numbers added!');
  } catch (err) {
    showToast(`Failed: ${err?.message || err}`, true);
  }
});

// ---------- 10. COMPRESS IMAGE ----------
let compressState = { file: null, img: null, blob: null };
async function updateCompression() {
  if (!compressState.img) return;
  const quality = Number($('#compress-quality').value) / 100;
  $('#compress-quality-val').textContent = `${Math.round(quality * 100)}%`;

  const canvas = document.createElement('canvas');
  canvas.width = compressState.img.naturalWidth;
  canvas.height = compressState.img.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(compressState.img, 0, 0);

  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
  compressState.blob = blob;

  const newUrl = URL.createObjectURL(blob);
  const newImgEl = $('#compress-new-img');
  if (newImgEl.dataset.url) URL.revokeObjectURL(newImgEl.dataset.url);
  newImgEl.dataset.url = newUrl;
  newImgEl.src = newUrl;

  const savedPct = Math.max(0, Math.round((1 - blob.size / compressState.file.size) * 100));
  $('#compress-new-size').textContent = `${formatBytes(blob.size)} (${savedPct}% smaller)`;
}

setupDropzone($('#drop-compress-img'), $('#input-compress-img'), async (files) => {
  const file = files.find((f) => f.type.startsWith('image/'));
  if (!file) return showToast('Please select a valid image.', true);
  try {
    const { img, url } = await loadImage(file);
    compressState = { file, img, blob: null };
    $('#compress-orig-img').src = url;
    $('#compress-orig-size').textContent = formatBytes(file.size);
    $('#drop-compress-img').classList.add('hidden');
    $('#workspace-compress-img').classList.remove('hidden');
    await updateCompression();
  } catch (err) {
    showToast(err?.message || err, true);
  }
});
$('#compress-quality').addEventListener('input', updateCompression);
$('#clear-compress-img').addEventListener('click', () => {
  compressState = { file: null, img: null, blob: null };
  $('#workspace-compress-img').classList.add('hidden');
  $('#drop-compress-img').classList.remove('hidden');
});
$('#btn-compress-img').addEventListener('click', () => {
  if (!compressState.blob) return;
  const base = compressState.file.name.replace(/\.[^.]+$/, '');
  downloadBlob(compressState.blob, `${base}-compressed.jpg`);
  showToast('Compressed image downloaded!');
});

// ---------- 11. RESIZE & CONVERT IMAGE ----------
let resizeState = { file: null, img: null, ratio: 1 };
setupDropzone($('#drop-resize-img'), $('#input-resize-img'), async (files) => {
  const file = files.find((f) => f.type.startsWith('image/'));
  if (!file) return showToast('Please select a valid image.', true);
  try {
    const { img } = await loadImage(file);
    resizeState = { file, img, ratio: img.naturalWidth / img.naturalHeight };
    $('#resize-width').value = img.naturalWidth;
    $('#resize-height').value = img.naturalHeight;
    $('#drop-resize-img').classList.add('hidden');
    $('#workspace-resize-img').classList.remove('hidden');
  } catch (err) {
    showToast(err?.message || err, true);
  }
});
$('#resize-width').addEventListener('input', () => {
  if ($('#resize-lock-ratio').checked && resizeState.img) {
    const w = Number($('#resize-width').value);
    if (w > 0) $('#resize-height').value = Math.round(w / resizeState.ratio);
  }
});
$('#resize-height').addEventListener('input', () => {
  if ($('#resize-lock-ratio').checked && resizeState.img) {
    const h = Number($('#resize-height').value);
    if (h > 0) $('#resize-width').value = Math.round(h * resizeState.ratio);
  }
});
$('#clear-resize-img').addEventListener('click', () => {
  resizeState = { file: null, img: null, ratio: 1 };
  $('#workspace-resize-img').classList.add('hidden');
  $('#drop-resize-img').classList.remove('hidden');
});
$('#btn-resize-img').addEventListener('click', async () => {
  if (!resizeState.img) return;
  const w = Math.max(1, Number($('#resize-width').value));
  const h = Math.max(1, Number($('#resize-height').value));
  const format = $('#resize-format').value;
  const ext = format.split('/')[1] === 'jpeg' ? 'jpg' : format.split('/')[1];

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (format === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(resizeState.img, 0, 0, w, h);

  const blob = await new Promise((res) => canvas.toBlob(res, format, 0.92));
  const base = resizeState.file.name.replace(/\.[^.]+$/, '');
  downloadBlob(blob, `${base}-${w}x${h}.${ext}`);
  showToast(`Resized & saved as .${ext.toUpperCase()}!`);
});
