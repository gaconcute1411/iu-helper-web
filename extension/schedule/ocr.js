// Đọc mã môn từ chữ dán hoặc ảnh chụp (OCR chạy hoàn toàn trên máy – lấy từ IU Helper 3.1).
(() => {
  "use strict";
  const distinct = arr => [...new Set(arr)];
  function codeOf(value) {
    const c = String(value || "").trim().toUpperCase();
    if (!/^[A-Z]{2,5}\d{3,4}[A-Z]{0,3}$/.test(c)) return "";
    return /\d$/.test(c) ? c + "IU" : c;
  }
  // Ký tự Tesseract hay đọc nhầm: ở chỗ phải là CHỮ và ở chỗ phải là SỐ của mã môn.
  const AS_LETTER = { "0": "O", "1": "I", "|": "I", "5": "S", "2": "Z", "8": "B", "6": "G", "4": "A", "7": "T" };
  const AS_DIGIT = { O: "0", Q: "0", D: "0", U: "0", I: "1", L: "1", "|": "1", "!": "1", T: "7", Z: "2", S: "5", B: "8", G: "6", A: "4" };
  function extractCodes(text, ocr = false) {
    const raw = String(text || "").normalize("NFKC").toUpperCase().slice(0, 200000);
    if (!ocr) return distinct((raw.match(/\b[A-Z]{2,4}\d{3,4}(?:IU|UN)?\b/g) || []).map(codeOf));
    return distinct(ocrMatches(raw));
  }
  function ocrMatches(text) {
    const raw = String(text || "").normalize("NFKC").toUpperCase().slice(0, 200000);
    // Ảnh: mã môn luôn có đuôi IU/UN (đọc nhầm thành LU, 1U, |U…). Không nhận chuỗi thiếu đuôi để khỏi bắt nhầm số phòng (A2.402).
    const out = [];
    // Mã HCMIU: 2 chữ (IS, IT, MA…) hoặc 4 chữ (MAFE) + 3 số + IU/UN.
    const re = /(?:^|[^A-Z0-9])([A-Z0-9|]{2}|[A-Z0-9|]{4})\s?([0-9OQDILTZSBGA|!]{3})\s?([1LI|!]U|UN)(?![A-Z0-9])/g;
    let m;
    while ((m = re.exec(raw))) {
      const pref = [...m[1]].map((ch) => AS_LETTER[ch] || ch).join("").replace(/^L(?=[ST]$)/, "I");
      const num = [...m[2]].map((ch) => AS_DIGIT[ch] || ch).join("");
      if (!/^[A-Z]{2,4}$/.test(pref) || !/^\d{3}$/.test(num) || (m[1].length === 4 && !/^[A-Z]{4}$/.test(m[1]))) continue;
      out.push(pref + num + (m[3] === "UN" ? "UN" : "IU"));
      re.lastIndex = m.index + m[0].length - 1;
    }
    return out;
  }

  globalThis.IUSchedule = { codeOf, extractCodes, ocrMatches };
})();
// Nhận dạng nội bộ. Worker, wasm, ngôn ngữ và ảnh không rời máy.
(() => {
  "use strict";
  const local = path => new URL("schedule/vendor/" + path, document.baseURI).href;
  let runtime;
  function loadRuntime() {
    if (!runtime) runtime = new Promise((resolve, reject) => {
      const js = document.createElement("script");
      js.src = local("tesseract.min.js");
      js.onload = () => resolve(globalThis.Tesseract);
      js.onerror = () => { runtime = null; reject(new Error("Thiếu thư viện đọc ảnh.")); };
      document.head.append(js);
    });
    return runtime;
  }

  // Đặt nền trắng, đưa chữ về cỡ Tesseract đọc tốt nhất (~34 px/dòng), bỏ các đường kẻ liền của bảng.
  function binarize(bitmap, factor, lineH = 0) {
    const w = bitmap.width, h = bitmap.height;
    const frame = document.createElement("canvas");
    frame.width = Math.round(w * factor) + 28;
    frame.height = Math.round(h * factor) + 28;
    const ctx = frame.getContext("2d", {willReadFrequently: true});
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, frame.width, frame.height);
    ctx.drawImage(bitmap, 14, 14, frame.width - 28, frame.height - 28);
    const W = frame.width - 28, H = frame.height - 28;
    const img = ctx.getImageData(14, 14, W, H), pixels = img.data;
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 128) sum += pixels[i + 1];
    const dark = sum < Math.ceil(pixels.length / 128) * 112;
    const white = i => { pixels[i] = pixels[i + 1] = pixels[i + 2] = 255; };
    for (let i = 0; i < pixels.length; i += 4) {
      let n = (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) / 4;
      if (dark) n = 255 - n;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = n < 160 ? 0 : 255;
    }
    function rule(count, length, step, stride, threshold) {
      for (let a = 0; a < count; a++) {
        let run = 0;
        for (let b = 0; b <= length; b++) {
          const index = (a * stride + b * step) * 4;
          if (b < length && !pixels[index]) { run++; continue; }
          if (run >= threshold) for (let k = 1; k <= run; k++) white(index - k * step * 4);
          run = 0;
        }
      }
    }
    if (lineH) {   // đã biết cỡ chữ: xoá mọi nét dọc cao hơn ~1,35 dòng và nét ngang dài hơn ~3 dòng (kẻ ô bảng)
      rule(H, W, 1, W, Math.max(40, lineH * 3));
      rule(W, H, W, 1, Math.max(12, lineH * 1.35));
    } else {
      rule(H, W, 1, W, Math.max(60 * factor, W * .18));
      rule(W, H, W, 1, Math.max(40 * factor, Math.min(H * .4, 60 * factor)));
    }
    ctx.putImageData(img, 14, 14);
    return { frame, pixels, W, H };
  }
  // Chiều cao dòng chữ (trung vị các dải hàng có chữ), tính trên ảnh đã bỏ kẻ bảng.
  function lineHeight({ pixels, W, H }) {
    const rows = new Array(H).fill(0);
    for (let y = 0; y < H; y++) { let c = 0; for (let x = 0, i = y * W * 4; x < W; x++, i += 4) if (!pixels[i]) c++; rows[y] = c; }
    const sorted = rows.filter(Boolean).sort((a, b) => a - b);
    if (!sorted.length) return 0;
    const thr = Math.max(2, sorted[Math.floor(sorted.length * .9)] * .12);
    const runs = []; let run = 0;
    for (let y = 0; y <= H; y++) { if (y < H && rows[y] >= thr) run++; else { if (run >= 5) runs.push(run); run = 0; } }
    if (!runs.length) return 0;
    runs.sort((a, b) => a - b);
    return runs[Math.floor(runs.length / 2)];
  }
  async function prepare(file, boost = 1) {
    if (!file || !/^image\/(png|jpeg|webp|bmp)$/i.test(file.type) || file.size > 12 * 1024 * 1024)
      throw new Error("Chọn ảnh PNG, JPG, WebP hoặc BMP không quá 12 MB.");
    const bitmap = await createImageBitmap(file);
    const w = bitmap.width, h = bitmap.height;
    if (!w || !h || w * h > 24000000 || w > 12000 || h > 12000) {
      bitmap.close();
      throw new Error("Hãy cắt ảnh vừa phần bảng lớp cần đọc.");
    }
    const cap = Math.min(4, Math.sqrt(9000000 / (w * h)), 6000 / w, 6000 / h);
    const lh = lineHeight(binarize(bitmap, 1));
    let factor = lh ? 34 / lh : 2;
    factor = Math.max(.35, Math.min(cap, factor * boost));
    const out = binarize(bitmap, factor, lh ? lh * factor : 0).frame;
    bitmap.close();
    return out;
  }

  async function read(file, onProgress = () => {}, asList = false) {
    const image = await prepare(file);
    const api = await loadRuntime();
    let worker, failed = false, timeout;
    const run = async () => {
      worker = await api.createWorker("eng", 1, {
        workerPath: local("worker.min.js"),
        corePath: local("tesseract-core-lstm.js"),
        langPath: local("").replace(/\/$/, ""), gzip:false, cacheMethod:"none",
        workerBlobURL: false,
        errorHandler: () => {},
        logger: msg => { if (!failed) onProgress(msg.status === "recognizing text"
          ? Math.round(30 + 68 * msg.progress) : 18); }
      });
      if (failed) return worker.terminate();
      await worker.setParameters({tessedit_pageseg_mode: "6", preserve_interword_spaces: "1", user_defined_dpi: "300"});
      // Đọc ở 2 cỡ chữ; lần đọc thứ hai chỉ để bù mã bị sót/đọc sai ở lần đầu.
      const texts = [(await worker.recognize(image)).data.text];
      if (failed) return texts[0];
      onProgress(70);
      const second = await prepare(file, 1.35);
      texts.push((await worker.recognize(second)).data.text);
      if (!texts.some((t) => IUSchedule.extractCodes(t, true).length)) {
        await worker.setParameters({tessedit_pageseg_mode: "11"});
        texts.push((await worker.recognize(image)).data.text);
      }
      return texts;
    };
    try {
      const texts = await Promise.race([run(), new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Đọc ảnh quá lâu. Hãy cắt bớt ảnh rồi thử lại.")), 60000);
      })]);
      const list = Array.isArray(texts) ? texts : [String(texts || "")];
      return asList ? list : list.join("\n");
    } finally {
      failed = true;
      clearTimeout(timeout);
      if (worker) await worker.terminate();
    }
  }
  // Mã chắc chắn: thấy ở ≥ 2 lần đọc, hoặc có trong CTĐT/danh sách đã biết. Còn lại là "có thể" để người dùng tự xem.
  async function readCodes(file, onProgress, known) {
    const texts = await read(file, onProgress, true);
    const per = texts.map((t) => IUSchedule.ocrMatches(t));   // giữ cả lần lặp (mỗi mã thường hiện ở nhiều dòng lớp)
    const K = new Set(known || []), count = new Map();
    per.forEach((list) => list.forEach((c) => count.set(c, (count.get(c) || 0) + 1)));
    const passes = per.filter((l) => l.length).length, sure = [], unsure = [];
    for (const [c, n] of count) (n >= 2 || K.has(c) || passes <= 1 ? sure : unsure).push(c);
    return { sure, unsure, text: texts.join("\n") };
  }
  globalThis.IUOCR = {read, readCodes};
})();
