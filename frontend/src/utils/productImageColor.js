// Tách trọn phần màu của tên ảnh để Admin và trang khách nhận diện giống nhau.
export function toSlug(text) {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isUploadedImage(url) {
  return /^\/storage\/products\/\d+\/[a-zA-Z0-9]+(?:-[a-z0-9-]+)?\.(?:jpg|jpeg|png|webp)$/.test(url);
}

export function imageColorSlugs(urls) {
  const names = urls.map((url) => url.split(/[?#]/)[0].split('/').pop().replace(/\.[^.]+$/, '').toLowerCase());
  // Ảnh mẫu dùng chung phần tên đứng trước "-ava", ảnh góc chụp có đuôi số.
  const prefixes = names.filter((name) => name.endsWith('-ava')).map((name) => name.slice(0, -3));
  return names.map((name, i) => {
    if (isUploadedImage(urls[i])) return name.split('-').slice(1).join('-');
    const prefix = prefixes.find((part) => name.startsWith(part));
    const suffix = prefix ? name.slice(prefix.length) : '';
    return suffix === 'ava' || /^\d/.test(suffix) ? '' : suffix;
  });
}

export function findImageIndexForColor(images, color, variants) {
  const slugs = imageColorSlugs(images);
  const slug = toSlug(color);
  const sameSlug = new Set(variants.filter((v) => toSlug(v.color) === slug)
    .map((v) => (v.color || '').trim().replace(/\s+/g, ' ').toLowerCase()));
  const match = slug && sameSlug.size === 1 ? slugs.indexOf(slug) : -1;
  return match >= 0 ? match : slugs.indexOf('');
}
