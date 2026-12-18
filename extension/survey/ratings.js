'use strict';
(function () {
  const missing = 'Thiếu mức đánh giá của khách';
  const isLevel = (v) => Number.isInteger(v) && v >= 1 && v <= 5;
  const codePattern = /^[A-Z]{2,8}\d{2,5}[A-Z]{0,4}$/;
  function validate(value) {
    if (!value || value.rating == null || value.agreement == null) throw new TypeError(missing);
    if (!isLevel(value.rating) || !isLevel(value.agreement)) throw new TypeError('Mức đánh giá và mức đồng ý phải là số nguyên từ 1 đến 5.');
    if (value.confirmed !== true) throw new TypeError('Cần xác nhận đây là đánh giá của chính khách.');
    const raw = value.byCourse === undefined ? {} : value.byCourse;
    if (!raw || (Object.getPrototypeOf(raw) !== Object.prototype && Object.getPrototypeOf(raw) !== null)) throw new TypeError('Mức riêng theo môn không hợp lệ.');
    const entries = Object.entries(raw), byCourse = {};
    if (entries.length > 30) throw new TypeError('Chỉ nhập tối đa 30 mã môn.');
    for (const [key, level] of entries) {
      const code = key.trim().toUpperCase();
      if (!codePattern.test(code) || Object.hasOwn(byCourse, code) || !isLevel(level)) throw new TypeError('Mã môn trùng/không hợp lệ hoặc mức riêng không phải số nguyên từ 1 đến 5.');
      byCourse[code] = level;
    }
    return { rating: value.rating, agreement: value.agreement, byCourse, confirmed: true };
  }
  // Match semantic labels, not their position in a table (scales may be reversed).
  const agreementLabels = [
    /^(strongly disagree|totally disagree|hoàn toàn không đồng ý|very dissatisfied|rất không hài lòng)$/,
    /^(disagree|không đồng ý|dissatisfied|không hài lòng)$/,
    /^(neutral|neither agree nor disagree|neither satisfied nor dissatisfied|trung lập|bình thường|không đồng ý cũng không phản đối)$/,
    /^(agree|đồng ý|satisfied|hài lòng)$/,
    /^(strongly agree|totally agree|hoàn toàn đồng ý|very satisfied|rất hài lòng)$/
  ];
  const agreementLevel = (label) => agreementLabels.findIndex((rx) => rx.test(String(label).normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' '))) + 1;
  const scale = (levels) => levels.length === 5 && new Set(levels).size === 5 && levels.every(isLevel);
  function optionIndex(labels, rating, agreement) {
    const numeric = labels.map((v) => /^[1-5]$/.test(v) ? Number(v) : 0);
    if (scale(numeric)) return numeric.indexOf(rating);
    const levels = labels.map(agreementLevel);
    return scale(levels) ? levels.indexOf(agreement) : -1;
  }
  const api = Object.freeze({ isLevel, validate, missing, optionIndex, agreementLevel });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.iuSurveyRatings = api;
})();
