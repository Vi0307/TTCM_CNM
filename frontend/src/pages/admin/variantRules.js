// Dùng chung cho bảng phân loại và phần thêm nhanh.
export function cleanLabel(value) {
  return value.trim().replace(/\s+/gu, ' ');
}

export function labelKey(value) {
  return cleanLabel(value).toLowerCase();
}

export function pairKey(row) {
  return labelKey(row.size) + '\0' + labelKey(row.color);
}

export function sizeFits(rule, value) {
  const size = cleanLabel(value);
  if (!rule) return true;
  if (size.length > 50) return false;
  if (rule.options) return rule.options.includes(size);
  return new RegExp(`^(?:${rule.pattern})$`).test(size);
}

export function heightErrors(row, first) {
  const errors = {};
  for (const field of ['min_height', 'max_height']) {
    const n = Number(row[field]);
    if (!Number.isInteger(n) || n < 100 || n > 230) {
      errors[field] = 'Nhập số nguyên từ 100 đến 230 cm.';
    } else if (first && n !== Number(first[field])) {
      errors[field] = 'Các màu cùng size phải có cùng khoảng chiều cao.';
    }
  }
  if (!errors.min_height && !errors.max_height && Number(row.min_height) >= Number(row.max_height)) {
    errors.max_height = 'Chiều cao đến phải lớn hơn chiều cao từ.';
  }
  return errors;
}
