// Chọn nhiều size và màu rồi thêm các cặp còn thiếu vào bảng, chưa ghi xuống database.
import { useState } from 'react';
import { cleanLabel, heightErrors, labelKey, pairKey, sizeFits } from './variantRules.js';

function uniqueLabels(values) {
  const labels = new Map();
  for (const value of values) {
    const key = labelKey(value);
    if (key && !labels.has(key)) labels.set(key, cleanLabel(value));
  }
  return [...labels.values()];
}

function Choices({ label, options, selected, onChange }) {
  return (
    <fieldset className="quick-choices">
      <legend>{label}</legend>
      {options.map((option) => (
        <label key={option} className="admin-checkbox">
          <input type="checkbox" checked={selected.includes(option)}
            onChange={(e) => onChange(e.target.checked
              ? [...selected, option] : selected.filter((item) => item !== option))} />
          {option}
        </label>
      ))}
    </fieldset>
  );
}

export default function QuickVariants({ rule, isAccessory, colors, variants, disabled, onAdd }) {
  const [sizes, setSizes] = useState([]);
  const [typedSizes, setTypedSizes] = useState('');
  const [selected, setSelected] = useState([]);
  const [other, setOther] = useState('');
  const [heights, setHeights] = useState({});
  const [message, setMessage] = useState('');
  const options = rule.options || rule.choices;
  const sizeList = options ? sizes : uniqueLabels(typedSizes.split(','));
  if (!options && !sizeList.length && sizeFits(rule, '')) sizeList.push('');
  const palette = uniqueLabels([...colors, ...variants.map((row) => row.color)]);
  const colorList = uniqueLabels([...selected, ...other.split(',')]);
  if (isAccessory && !colorList.length) colorList.push('');

  const groups = sizeList.map((size) => {
    const key = labelKey(size);
    const existing = variants.find((row) => labelKey(row.size) === key);
    const range = existing || heights[key] || {};
    return { size, key, existing, min_height: range.min_height ?? '', max_height: range.max_height ?? '' };
  });
  const seen = new Set(variants.map(pairKey));
  const rows = [];
  for (const { size, min_height, max_height } of groups) {
    for (const color of colorList) {
      if (!seen.has(pairKey({ size, color }))) {
        rows.push({ size, color, min_height: isAccessory ? '' : min_height, max_height: isAccessory ? '' : max_height });
      }
    }
  }

  function addRows() {
    if (!groups.length || groups.some(({ size }) => !sizeFits(rule, size))) return setMessage(rule.message);
    if (!colorList.length) return setMessage('Hãy chọn hoặc nhập màu xe.');
    if (colorList.some((color) => color.length > 50)) return setMessage('Mỗi màu tối đa 50 ký tự.');
    if (!isAccessory && groups.some((row) => Object.keys(heightErrors(row)).length)) {
      return setMessage('Kiểm tra chiều cao của từng size.');
    }
    if (!rows.length) return setMessage('Các cặp size và màu đã có trong bảng.');
    onAdd(rows);
    setMessage('');
    setSizes([]);
    setSelected([]);
    setTypedSizes('');
    setOther('');
    setHeights({});
  }

  return (
    <details className="quick-variants">
      <summary>Thêm nhanh nhiều phân loại</summary>
      <fieldset disabled={disabled} onChange={() => setMessage('')}
        onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}>
        {options ? (
          <Choices label="Size" options={options} selected={sizes} onChange={setSizes} />
        ) : !rule.locked && (
          <label>Size (cách nhau bằng dấu phẩy)
            <input className="admin-field__input" value={typedSizes} onChange={(e) => setTypedSizes(e.target.value)} />
          </label>
        )}
        <p className="admin-field__hint">{rule.hint}</p>
        {!isAccessory && groups.map((row) => (
          <div className="quick-range" key={row.key}>
            <strong>Size {row.size}</strong>
            {['min_height', 'max_height'].map((field, i) => (
              <label key={field}>{i ? 'Đến' : 'Từ'} (cm)
                <input type="number" min="100" max="230" className="admin-field__input"
                  aria-label={`Size ${row.size} cao ${i ? 'đến' : 'từ'}`} readOnly={Boolean(row.existing)}
                  value={row[field]} onChange={(e) => setHeights({ ...heights,
                    [row.key]: { ...heights[row.key], [field]: e.target.value } })} />
                {message && <span className="admin-field__error">{heightErrors(row)[field]}</span>}
              </label>
            ))}
            {row.existing && <small>Dùng chiều cao trong bảng. Có thể sửa tại dòng gốc.</small>}
          </div>
        ))}
        {!!palette.length && <Choices label="Màu" options={palette} selected={selected} onChange={setSelected} />}
        <label>Màu khác (cách nhau bằng dấu phẩy)
          <input className="admin-field__input" value={other} onChange={(e) => setOther(e.target.value)} />
        </label>
        {message && <p role="alert" className="admin-field__error">{message}</p>}
        <button type="button" className="admin-btn admin-btn--secondary" onClick={addRows}>
          Thêm {rows.length} dòng mới
        </button>
        <small>Chỉ thêm cặp chưa có. Tồn kho ban đầu bằng 0.</small>
      </fieldset>
    </details>
  );
}
