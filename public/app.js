const { PDFDocument, rgb, degrees, StandardFonts } = PDFLib;
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

let state = {
  img2pdf: [],
  merge: [],
  split: null,
  compress: null,
  rotate: null,
  pdf2img: null,
  wmAdd: null,
  wmRemove: null
};

function notify(msg) {
  const t = document.getElementById('statusToast');
  t.textContent = msg;
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 3500);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function parsePageRanges(rangeStr, totalPages) {
  if (!rangeStr || !rangeStr.trim()) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const indices = new Set();
  const parts = rangeStr.split(',');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.includes('-')) {
      const [start, end] = trimmed.split('-').map(n => parseInt(n.trim(), 10));
      if (!isNaN(start) && !isNaN(end)) {
        for (let p = Math.max(1, start); p <= Math.min(totalPages, end); p++) {
          indices.add(p - 1);
        }
      }
    } else {
      const p = parseInt(trimmed, 10);
      if (!isNaN(p) && p >= 1 && p <= totalPages) {
        indices.add(p - 1);
      }
    }
  }
  return Array.from(indices).sort((a, b) => a - b);
}

document.getElementById('themeToggle').addEventListener('click', (e) => {
  const root = document.documentElement;
  const isDark = root.getAttribute('data-theme') === 'dark';
  root.setAttribute('data-theme', isDark ? 'light' : 'dark');
  e.target.textContent = isDark ? '🌙 Dark Mode' : '☀️ Light Mode';
});

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tool-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`panel-${btn.dataset.tool}`).classList.add('active');
  });
});

document.getElementById('purgeMemoryBtn').addEventListener('click', () => {
  state = { img2pdf: [], merge: [], split: null, compress: null, rotate: null, pdf2img: null, wmAdd: null, wmRemove: null };
  document.getElementById('preview-img2pdf').innerHTML = '';
  document.getElementById('list-merge').innerHTML = '';
  ['split', 'compress', 'rotate', 'pdf2img', 'wm-add', 'wm-remove'].forEach(id => {
    document.getElementById(`info-${id}`).textContent = '';
    document.getElementById(`btn-${id}`).disabled = true;
  });
  document.getElementById('btn-img2pdf').disabled = true;
  document.getElementById('btn-merge').disabled = true;
  notify('🗑️ All in-memory files purged!');
});

function setupDropzone(dzId, inputId, onFiles) {
  const dz = document.getElementById(dzId);
  const inp = document.getElementById(inputId);
  dz.addEventListener('click', () => inp.click());
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', e => {
    e.preventDefault();
    dz.classList.remove('dragover');
    if (e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files));
  });
  inp.addEventListener('change', e => {
    if (e.target.files.length) onFiles(Array.from(e.target.files));
    inp.value = '';
  });
}

// 1. IMAGES TO PDF CONVERTER
setupDropzone('dz-img2pdf', 'input-img2pdf', files => {
  files.forEach(file => {
    if (file.type.startsWith('image/')) {
      state.img2pdf.push({ file, url: URL.createObjectURL(file) });
    }
  });
  renderImg2Pdf();
});

function renderImg2Pdf() {
  const grid = document.getElementById('preview-img2pdf');
  grid.innerHTML = '';
  state.img2pdf.forEach((item, idx) => {
    const card = document.createElement('div');
    card.className = 'preview-card';
    card.innerHTML = `
      <img src="${item.url}" alt="preview" />
      <div class="preview-actions">
        <button class="mini-btn" onclick="moveImg(${idx}, -1)">◀</button>
        <button class="mini-btn" onclick="removeImg(${idx})">✕</button>
        <button class="mini-btn" onclick="moveImg(${idx}, 1)">▶</button>
      </div>
    `;
    grid.appendChild(card);
  });
  document.getElementById('btn-img2pdf').disabled = state.img2pdf.length === 0;
}

window.moveImg = (idx, dir) => {
  const target = idx + dir;
  if (target < 0 || target >= state.img2pdf.length) return;
  [state.img2pdf[idx], state.img2pdf[target]] = [state.img2pdf[target], state.img2pdf[idx]];
  renderImg2Pdf();
};

window.removeImg = (idx) => {
  URL.revokeObjectURL(state.img2pdf[idx].url);
  state.img2pdf.splice(idx, 1);
  renderImg2Pdf();
};

document.getElementById('btn-img2pdf').addEventListener('click', async () => {
  notify('Building PDF...');
  const pdfDoc = await PDFDocument.create();
  const sizeOpt = document.getElementById('img2pdf-size').value;
  const orientOpt = document.getElementById('img2pdf-orient').value;
  const quality = parseFloat(document.getElementById('img2pdf-quality').value);

  for (const item of state.img2pdf) {
    const imgEl = await new Promise(res => {
      const i = new Image();
      i.onload = () => res(i);
      i.src = item.url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = imgEl.width;
    canvas.height = imgEl.height;
    canvas.getContext('2d').drawImage(imgEl, 0, 0);
    const jpegDataUrl = canvas.toDataURL('image/jpeg', quality);
    const jpegBytes = await fetch(jpegDataUrl).then(r => r.arrayBuffer());
    const embeddedImg = await pdfDoc.embedJpg(jpegBytes);

    let pageW, pageH;
    if (sizeOpt === 'FIT') {
      pageW = embeddedImg.width;
      pageH = embeddedImg.height;
    } else {
      const dims = sizeOpt === 'A4' ? [595.28, 841.89] : [612, 792];
      pageW = orientOpt === 'portrait' ? dims[0] : dims[1];
      pageH = orientOpt === 'portrait' ? dims[1] : dims[0];
    }

    const page = pdfDoc.addPage([pageW, pageH]);
    const scale = Math.min(pageW / embeddedImg.width, pageH / embeddedImg.height);
    const drawW = embeddedImg.width * scale;
    const drawH = embeddedImg.height * scale;
    page.drawImage(embeddedImg, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH
    });
  }

  const outBytes = await pdfDoc.save();
  downloadBlob(new Blob([outBytes], { type: 'application/pdf' }), 'converted-images.pdf');
  notify('✅ Images converted to PDF!');
});

// 2. PDF MERGER
setupDropzone('dz-merge', 'input-merge', files => {
  files.forEach(f => {
    if (f.type === 'application/pdf') state.merge.push(f);
  });
  renderMergeList();
});

function renderMergeList() {
  const ul = document.getElementById('list-merge');
  ul.innerHTML = '';
  state.merge.forEach((f, idx) => {
    const li = document.createElement('li');
    li.innerHTML = `
      <span>📄 ${f.name} (${(f.size / 1024).toFixed(1)} KB)</span>
      <div>
        <button class="mini-btn" onclick="movePdf(${idx}, -1)">▲</button>
        <button class="mini-btn" onclick="movePdf(${idx}, 1)">▼</button>
        <button class="mini-btn" onclick="removePdf(${idx})">✕</button>
      </div>
    `;
    ul.appendChild(li);
  });
  document.getElementById('btn-merge').disabled = state.merge.length < 2;
}

window.movePdf = (idx, dir) => {
  const t = idx + dir;
  if (t < 0 || t >= state.merge.length) return;
  [state.merge[idx], state.merge[t]] = [state.merge[t], state.merge[idx]];
  renderMergeList();
};
window.removePdf = (idx) => { state.merge.splice(idx, 1); renderMergeList(); };

document.getElementById('btn-merge').addEventListener('click', async () => {
  notify('Merging PDFs...');
  const merged = await PDFDocument.create();
  for (const file of state.merge) {
    const bytes = await file.arrayBuffer();
    const doc = await PDFDocument.load(bytes);
    const copied = await merged.copyPages(doc, doc.getPageIndices());
    copied.forEach(p => merged.addPage(p));
  }
  const out = await merged.save();
  downloadBlob(new Blob([out], { type: 'application/pdf' }), 'merged-document.pdf');
  notify('✅ PDFs merged successfully!');
});

// 3. PDF SPLITTER
setupDropzone('dz-split', 'input-split', async files => {
  const f = files[0];
  if (!f) return;
  const doc = await PDFDocument.load(await f.arrayBuffer());
  state.split = { file: f, count: doc.getPageCount() };
  document.getElementById('info-split').textContent = `Loaded: ${f.name} (${state.split.count} pages)`;
  document.getElementById('btn-split').disabled = false;
});

document.getElementById('split-mode').addEventListener('change', e => {
  document.getElementById('split-range-box').style.display = e.target.value === 'range' ? 'flex' : 'none';
});

document.getElementById('btn-split').addEventListener('click', async () => {
  const { file, count } = state.split;
  const mode = document.getElementById('split-mode').value;
  const srcDoc = await PDFDocument.load(await file.arrayBuffer());

  if (mode === 'range') {
    const indices = parsePageRanges(document.getElementById('split-range').value, count);
    if (!indices.length) return notify('⚠️ Enter a valid page range (e.g. 1-2)');
    const newDoc = await PDFDocument.create();
    const pages = await newDoc.copyPages(srcDoc, indices);
    pages.forEach(p => newDoc.addPage(p));
    downloadBlob(new Blob([await newDoc.save()], { type: 'application/pdf' }), 'split-pages.pdf');
    notify('✅ Extracted pages downloaded!');
  } else {
    notify('Creating ZIP of individual pages...');
    const zip = new JSZip();
    for (let i = 0; i < count; i++) {
      const single = await PDFDocument.create();
      const [p] = await single.copyPages(srcDoc, [i]);
      single.addPage(p);
      zip.file(`page-${i + 1}.pdf`, await single.save());
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(zipBlob, 'split-all-pages.zip');
    notify('✅ All split pages downloaded as ZIP!');
  }
});

// 4. PDF COMPRESSOR
setupDropzone('dz-compress', 'input-compress', files => {
  if (files[0]) {
    state.compress = files[0];
    document.getElementById('info-compress').textContent = `Loaded: ${files[0].name} (${(files[0].size / 1024).toFixed(1)} KB)`;
    document.getElementById('btn-compress').disabled = false;
  }
});

document.getElementById('btn-compress').addEventListener('click', async () => {
  const file = state.compress;
  const level = document.getElementById('compress-level').value;
  notify('Optimizing PDF size...');

  if (level === 'lossless') {
    const doc = await PDFDocument.load(await file.arrayBuffer());
    doc.setTitle(''); doc.setAuthor(''); doc.setSubject(''); doc.setProducer('');
    const out = await doc.save({ useObjectStreams: true });
    downloadBlob(new Blob([out], { type: 'application/pdf' }), `compressed-${file.name}`);
    notify(`✅ Done! Size: ${(out.byteLength / 1024).toFixed(1)} KB`);
    return;
  }

  const scale = level === 'medium' ? 1.1 : 0.85;
  const quality = level === 'medium' ? 0.65 : 0.42;
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const outDoc = await PDFDocument.create();

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    const jpgBytes = await fetch(canvas.toDataURL('image/jpeg', quality)).then(r => r.arrayBuffer());
    const img = await outDoc.embedJpg(jpgBytes);
    const p = outDoc.addPage([viewport.width, viewport.height]);
    p.drawImage(img, { x: 0, y: 0, width: viewport.width, height: viewport.height });
  }
  const outBytes = await outDoc.save();
  downloadBlob(new Blob([outBytes], { type: 'application/pdf' }), `compressed-${file.name}`);
  notify(`✅ Compressed from ${(file.size / 1024).toFixed(0)}KB to ${(outBytes.byteLength / 1024).toFixed(0)}KB!`);
});

// 5. PDF ROTATOR
setupDropzone('dz-rotate', 'input-rotate', async files => {
  if (files[0]) {
    const doc = await PDFDocument.load(await files[0].arrayBuffer());
    state.rotate = { file: files[0], count: doc.getPageCount() };
    document.getElementById('info-rotate').textContent = `Loaded: ${files[0].name} (${state.rotate.count} pages)`;
    document.getElementById('btn-rotate').disabled = false;
  }
});

document.getElementById('btn-rotate').addEventListener('click', async () => {
  const { file, count } = state.rotate;
  const angle = parseInt(document.getElementById('rotate-angle').value, 10);
  const indices = parsePageRanges(document.getElementById('rotate-pages').value, count);
  const doc = await PDFDocument.load(await file.arrayBuffer());
  indices.forEach(idx => {
    const page = doc.getPage(idx);
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + angle) % 360));
  });
  const out = await doc.save();
  downloadBlob(new Blob([out], { type: 'application/pdf' }), `rotated-${file.name}`);
  notify('✅ PDF rotated & downloaded!');
});

// 6. PDF TO IMAGES
setupDropzone('dz-pdf2img', 'input-pdf2img', files => {
  if (files[0]) {
    state.pdf2img = files[0];
    document.getElementById('info-pdf2img').textContent = `Loaded: ${files[0].name}`;
    document.getElementById('btn-pdf2img').disabled = false;
  }
});

document.getElementById('btn-pdf2img').addEventListener('click', async () => {
  const file = state.pdf2img;
  const format = document.getElementById('pdf2img-format').value;
  const scale = parseFloat(document.getElementById('pdf2img-scale').value);
  const ext = format === 'image/png' ? 'png' : 'jpg';
  notify('Rendering PDF pages to images...');

  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const zip = new JSZip();

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    const blob = await new Promise(res => canvas.toBlob(res, format, 0.92));
    zip.file(`slide-page-${i}.${ext}`, blob);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(zipBlob, `${file.name.replace('.pdf', '')}-images.zip`);
  notify('✅ Slides/Images exported as ZIP!');
});

// 7. WATERMARK ADDER
setupDropzone('dz-wm-add', 'input-wm-add', files => {
  if (files[0]) {
    state.wmAdd = files[0];
    document.getElementById('info-wm-add').textContent = `Loaded: ${files[0].name}`;
    document.getElementById('btn-wm-add').disabled = false;
  }
});

document.getElementById('btn-wm-add').addEventListener('click', async () => {
  const file = state.wmAdd;
  const text = document.getElementById('wm-text').value || 'CONFIDENTIAL';
  const opacity = parseFloat(document.getElementById('wm-opacity').value);
  const pos = document.getElementById('wm-pos').value;

  const doc = await PDFDocument.load(await file.arrayBuffer());
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();

  pages.forEach(page => {
    const { width, height } = page.getSize();
    if (pos === 'diagonal') {
      const fontSize = Math.max(24, Math.min(width, height) / 14);
      page.drawText(text, {
        x: width * 0.15,
        y: height * 0.45,
        size: fontSize,
        font,
        color: rgb(0.55, 0.55, 0.55),
        opacity,
        rotate: degrees(35)
      });
    } else {
      page.drawText(text, {
        x: 24,
        y: 18,
        size: 11,
        font,
        color: rgb(0.4, 0.4, 0.4),
        opacity
      });
    }
  });

  const out = await doc.save();
  downloadBlob(new Blob([out], { type: 'application/pdf' }), `watermarked-${file.name}`);
  notify('✅ Watermark applied!');
});

// 8. WATERMARK REMOVER
setupDropzone('dz-wm-remove', 'input-wm-remove', files => {
  if (files[0]) {
    state.wmRemove = files[0];
    document.getElementById('info-wm-remove').textContent = `Loaded: ${files[0].name}`;
    document.getElementById('btn-wm-remove').disabled = false;
  }
});

document.getElementById('btn-wm-remove').addEventListener('click', async () => {
  const file = state.wmRemove;
  const mode = document.getElementById('wm-clean-mode').value;
  notify('Cleaning PDF watermarks...');

  if (mode === 'annotations') {
    const doc = await PDFDocument.load(await file.arrayBuffer());
    doc.getPages().forEach(page => {
      page.node.delete(PDFLib.PDFName.of('Annots'));
    });
    const out = await doc.save();
    downloadBlob(new Blob([out], { type: 'application/pdf' }), `cleaned-${file.name}`);
    notify('✅ Annotation overlays removed!');
  } else {
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const outDoc = await PDFDocument.create();
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1.8 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;

      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;
      for (let p = 0; p < d.length; p += 4) {
        const lum = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
        if (lum > 185) {
          d[p] = 255; d[p + 1] = 255; d[p + 2] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
      const jpgBytes = await fetch(canvas.toDataURL('image/jpeg', 0.9)).then(r => r.arrayBuffer());
      const img = await outDoc.embedJpg(jpgBytes);
      const newPage = outDoc.addPage([viewport.width, viewport.height]);
      newPage.drawImage(img, { x: 0, y: 0, width: viewport.width, height: viewport.height });
    }
    const out = await outDoc.save();
    downloadBlob(new Blob([out], { type: 'application/pdf' }), `cleaned-${file.name}`);
    notify('✅ Background watermark cleaned!');
  }
});
