// Trang Thêm và Sửa sản phẩm (xe đạp & phụ kiện) dùng trang riêng theo Figma 1:3954.
// Hỗ trợ tải lần lượt từng ảnh kèm tiến độ, khôi phục khi ảnh lỗi không tạo trùng sản phẩm,
// giữ nguyên phân loại đang ẩn (làm mờ), ẩn địa hình/chiều cao với phụ kiện và giữ khóa thông số cũ.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  getAdminBrands,
  getAdminCategories,
} from '../../api/adminCatalogApi.js';
import {
  createAdminProduct,
  deleteAdminProductImage,
  getAdminProduct,
  reorderAdminProductImages,
  updateAdminProduct,
  updateAdminImageColor,
  uploadAdminProductImage,
} from '../../api/adminProductApi.js';
import axiosClient, { resolveAssetUrl } from '../../api/axiosClient.js';
import QuickVariants from './QuickVariants.jsx';
import { cleanLabel, heightErrors, labelKey, pairKey, sizeFits } from './variantRules.js';
import { imageColorSlugs, isUploadedImage, toSlug } from '../../utils/productImageColor.js';
import AdminIconButton from '../../components/admin/AdminIconButton.jsx';
import AdminToast from '../../components/admin/AdminToast.jsx';
import ConfirmDeleteModal from '../../components/admin/ConfirmDeleteModal.jsx';
import './ProductFormPage.css';

const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

let localUidCounter = 1;
function nextUid(prefix) {
  localUidCounter += 1;
  return `${prefix}-${localUidCounter}`;
}

function specStorageKey(row) {
  const label = cleanLabel(row.label);
  return row.originalKey && label === row.initialDisplayLabel ? row.originalKey : label;
}

function createEmptyVariant() {
  return {
    uid: nextUid('var'),
    id: null,
    size: '',
    color: '',
    stock: '0',
    min_height: '',
    max_height: '',
    is_active: true,
  };
}

function priceError(value, label) {
  if (!/^-?\d{1,13}([.,]\d{1,2})?$/.test(value)) {
    return label + ' tối đa 13 chữ số phần nguyên và 2 chữ số thập phân. Không dùng dấu phân cách hàng nghìn.';
  }
  return Number(value.replace(',', '.')) > 0 ? '' : label + ' phải lớn hơn 0.';
}

function parseApiError(error, fallbackMessage) {
  if (!error?.response) {
    return {
      message: 'Không thể kết nối tới máy chủ. Vui lòng thử lại sau.',
      fieldErrors: {},
    };
  }

  const { status, data } = error.response;
  const rawErrors = data?.errors || {};
  const fieldErrors = {};

  Object.keys(rawErrors).forEach((key) => {
    const val = rawErrors[key];
    fieldErrors[key] = Array.isArray(val) ? val[0] : String(val);
  });

  if (status === 401) {
    return {
      message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      fieldErrors,
    };
  }

  if (status === 403) {
    return {
      message: 'Bạn không có quyền thực hiện thao tác này.',
      fieldErrors,
    };
  }

  if (status === 413) {
    return {
      message: 'Dung lượng ảnh gửi lên vượt giới hạn máy chủ (tối đa 2MB/ảnh).',
      fieldErrors,
    };
  }

  return {
    message: data?.message || fallbackMessage,
    fieldErrors,
  };
}

function serializeFormSnapshot(info, variants, specs, queuedImageCount) {
  return JSON.stringify({
    info,
    variants: variants.map((v) => ({
      id: v.id,
      size: v.size,
      color: v.color,
      stock: String(v.stock),
      min_height: String(v.min_height),
      max_height: String(v.max_height),
      is_active: Boolean(v.is_active),
    })),
    specs: specs.map((s) => ({
      originalKey: s.originalKey,
      label: s.label,
      value: s.value,
    })),
    queuedImageCount,
  });
}

function ProductFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();

  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [loadingPage, setLoadingPage] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Dữ liệu biểu mẫu
  const [info, setInfo] = useState({
    name: '',
    slug: '',
    category_id: '',
    brand_id: '',
    price: '',
    sale_price: '',
    terrain: '',
    description: '',
    is_active: true,
    is_featured: false,
  });
  const [variants, setVariants] = useState([createEmptyVariant()]);
  const [colors, setColors] = useState([]);
  const [showSizeErrors, setShowSizeErrors] = useState(false);
  const [specs, setSpecs] = useState([]);

  // Ảnh đã lưu trên server (chế độ sửa) và ảnh chờ tải (chế độ thêm mới)
  const [serverImages, setServerImages] = useState([]);
  const [savedColors, setSavedColors] = useState([]);
  const [queuedImages, setQueuedImages] = useState([]);
  const [selectedPreviewKey, setSelectedPreviewKey] = useState('');
  const [draggingImageIndex, setDraggingImageIndex] = useState(null);
  const [dragOverImageIndex, setDragOverImageIndex] = useState(null);
  const [failedUploads, setFailedUploads] = useState([]);
  const [imageActionBusy, setImageActionBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const fileInputRef = useRef(null);

  // Trạng thái lưu, lỗi, hộp thoại xác nhận và toast
  const [formError, setFormError] = useState('');
  const [versionConflict, setVersionConflict] = useState(false);
  const versionRef = useRef(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState({ message: '', type: 'success' });

  const [deleteImageTarget, setDeleteImageTarget] = useState(null);
  const [isDeletingImage, setIsDeletingImage] = useState(false);

  const [pendingNavPath, setPendingNavPath] = useState(null);
  const initialSnapshotRef = useRef('');
  const skipLeaveGuardRef = useRef(false);

  // Giữ danh sách URL tạm đang mở để dọn bộ nhớ khi unmount.
  const queuedImagesRef = useRef([]);
  queuedImagesRef.current = queuedImages;
  useEffect(() => {
    return () => {
      queuedImagesRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []);

  // Nhận cảnh báo ảnh lỗi khi chuyển tự động từ Thêm mới sang Sửa.
  useEffect(() => {
    if (location.state?.failedImages?.length) {
      setFailedUploads(location.state.failedImages);
      setToast({
        type: 'error',
        message:
          location.state.uploadWarning ||
          'Sản phẩm đã được tạo nhưng có ảnh tải lỗi. Bạn hãy tải lại ảnh bị lỗi bên dưới.',
      });
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  // Tải danh mục, hãng và chi tiết sản phẩm (nếu đang sửa).
  useEffect(() => {
    let active = true;
    setLoadingPage(true);
    setLoadError('');
    setFormError('');
    setVersionConflict(false);
    setShowSizeErrors(false);

    const requests = [getAdminCategories(), getAdminBrands(), axiosClient.get('/admin/products/colors')];
    if (isEdit) {
      requests.push(getAdminProduct(id));
    }

    Promise.all(requests)
      .then(([catList, brandList, palette, product]) => {
        if (!active) return;
        setColors(palette.data.data);
        setCategories(catList);
        setBrands(brandList);

        if (isEdit && product) {
          versionRef.current = product.version;
          const loadedInfo = {
            name: product.name || '',
            slug: product.slug || '',
            category_id: String(product.category_id ?? ''),
            brand_id: String(product.brand_id ?? ''),
            price: product.price !== null && product.price !== undefined ? String(product.price) : '',
            sale_price:
              product.sale_price !== null && product.sale_price !== undefined
                ? String(product.sale_price)
                : '',
            terrain: product.terrain || '',
            description: product.description || '',
            is_active: Boolean(product.is_active),
            is_featured: Boolean(product.is_featured),
          };

          const loadedVariants =
            Array.isArray(product.variants) && product.variants.length > 0
              ? product.variants.map((v) => ({
                  uid: nextUid('var'),
                  id: v.id,
                  size: v.size ?? '',
                  color: v.color ?? '',
                  stock: String(v.stock ?? 0),
                  min_height:
                    v.min_height !== null && v.min_height !== undefined
                      ? String(v.min_height)
                      : '',
                  max_height:
                    v.max_height !== null && v.max_height !== undefined
                      ? String(v.max_height)
                      : '',
                  is_active: Boolean(v.is_active),
                }))
              : [createEmptyVariant()];

          const loadedSpecs =
            product.specifications && typeof product.specifications === 'object'
              ? Object.entries(product.specifications).map(([key, value]) => {
                  const friendly = product.specification_labels?.[key] ?? key;
                  return {
                    uid: nextUid('spec'),
                    originalKey: key,
                    initialDisplayLabel: friendly,
                    label: friendly,
                    value: value !== null && value !== undefined ? String(value) : '',
                  };
                })
              : [];

          const loadedImages = Array.isArray(product.images) ? product.images : [];

          setInfo(loadedInfo);
          setVariants(loadedVariants);
          setSpecs(loadedSpecs);
          setServerImages(loadedImages);
          setSavedColors(loadedVariants.map((row) => labelKey(row.color)));
          setSelectedPreviewKey(loadedImages[0] ? `srv-${loadedImages[0].id}` : '');
          initialSnapshotRef.current = serializeFormSnapshot(
            loadedInfo,
            loadedVariants,
            loadedSpecs,
            0
          );
        } else {
          const defaultInfo = {
            name: '',
            slug: '',
            category_id: catList[0] ? String(catList[0].id) : '',
            brand_id: brandList[0] ? String(brandList[0].id) : '',
            price: '',
            sale_price: '',
            terrain: '',
            description: '',
            is_active: true,
            is_featured: false,
          };
          const defaultVariants = [createEmptyVariant()];
          setInfo(defaultInfo);
          setVariants(defaultVariants);
          setSpecs([]);
          setServerImages([]);
          setQueuedImages([]);
          setSelectedPreviewKey('');
          initialSnapshotRef.current = serializeFormSnapshot(
            defaultInfo,
            defaultVariants,
            [],
            0
          );
        }
      })
      .catch((error) => {
        if (!active) return;
        setLoadError(
          parseApiError(error, 'Không thể tải dữ liệu trang sản phẩm.').message
        );
      })
      .finally(() => {
        if (active) setLoadingPage(false);
      });

    return () => {
      active = false;
    };
  }, [id, isEdit]);

  const selectedCategory = useMemo(
    () => categories.find((cat) => String(cat.id) === String(info.category_id)),
    [categories, info.category_id]
  );
  const isAccessory = selectedCategory?.type === 'accessory';
  const sizeRule = selectedCategory?.size_rule;
  const sizeErrors = variants.map((row) => sizeFits(sizeRule, row.size) ? '' : sizeRule.message);

  const currentSnapshot = useMemo(
    () => serializeFormSnapshot(info, variants, specs, queuedImages.length),
    [info, variants, specs, queuedImages.length]
  );

  const isDirty =
    !loadingPage &&
    !loadError &&
    initialSnapshotRef.current !== '' &&
    currentSnapshot !== initialSnapshotRef.current;

  // Chặn tải lại trang / đóng tab khi đang nhập dở.
  useEffect(() => {
    if (!isDirty) return undefined;

    const handleBeforeUnload = (event) => {
      if (skipLeaveGuardRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Chặn bấm link menu bên trái (hoặc link nội bộ) khi đang nhập dở mà không cần đổi BrowserRouter trong main.jsx.
  useEffect(() => {
    if (!isDirty) return undefined;

    const handleDocumentClick = (event) => {
      if (skipLeaveGuardRef.current || isSaving || imageActionBusy) return;
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!anchor) return;
      if (anchor.getAttribute('target') === '_blank') return;

      const href = anchor.getAttribute('href');
      if (!href || !href.startsWith('/')) return;

      const currentFullPath = `${location.pathname}${location.search}`;
      if (href === currentFullPath) return;

      event.preventDefault();
      event.stopPropagation();
      setPendingNavPath(href);
    };

    document.addEventListener('click', handleDocumentClick, true);
    return () => document.removeEventListener('click', handleDocumentClick, true);
  }, [isDirty, isSaving, imageActionBusy, location.pathname, location.search]);

  const requestLeaveTo = (targetPath) => {
    if (isSaving || imageActionBusy) return;
    if (isDirty) {
      setPendingNavPath(targetPath);
      return;
    }
    navigate(targetPath);
  };

  // ---------- Danh sách ảnh hợp nhất để hiển thị ----------

  const displayedImages = useMemo(() => {
    if (isEdit) {
      const slugs = imageColorSlugs(serverImages.map((img) => img.url));
      return serverImages.map((img, index) => ({
        key: `srv-${img.id}`,
        colorSlug: slugs[index],
        id: img.id,
        url: resolveAssetUrl(img.url),
        rawUrl: img.url,
        isQueued: false,
      }));
    }
    return queuedImages.map((img) => ({
      key: img.uid,
      colorSlug: toSlug(img.color),
      uid: img.uid,
      url: img.previewUrl,
      name: img.file.name,
      isQueued: true,
    }));
  }, [isEdit, serverImages, queuedImages]);

  const imageColors = [...new Map(variants.filter((row) => cleanLabel(row.color))
    .map((row) => [labelKey(row.color), cleanLabel(row.color)])).values()];
  const colorNames = new Map();
  const ambiguousSlugs = new Set();
  for (const color of imageColors) {
    const slug = toSlug(color);
    if (!slug || colorNames.has(slug)) ambiguousSlugs.add(slug);
    if (slug) colorNames.set(slug, color);
  }
  const missingColors = imageColors.filter((color) =>
    !displayedImages.some((img) => img.colorSlug && img.colorSlug === toSlug(color)));
  const orphanImages = displayedImages.filter((img) => img.colorSlug && !colorNames.has(img.colorSlug));
  const invalidQueuedColor = !isEdit && queuedImages.some((item) =>
    item.color && (ambiguousSlugs.has(toSlug(item.color)) || !colorNames.has(toSlug(item.color))));
  const hasNewColors = isEdit && imageColors.some((color) => !savedColors.includes(labelKey(color)));

  const activePreviewImage = useMemo(() => {
    if (displayedImages.length === 0) return null;
    return (
      displayedImages.find((img) => img.key === selectedPreviewKey) ||
      displayedImages[0]
    );
  }, [displayedImages, selectedPreviewKey]);

  // ---------- Xử lý chọn, tải lần lượt, đổi thứ tự và xóa ảnh ----------

  const handleImageColor = async (img, color) => {
    if (isSaving || imageActionBusy) return;
    if (img.isQueued) {
      setQueuedImages((prev) => prev.map((item) => item.uid === img.uid ? { ...item, color } : item));
      return;
    }
    setImageActionBusy(true);
    try {
      const updated = await updateAdminImageColor(img.id, color);
      setServerImages((prev) => prev.map((item) => item.id === img.id ? updated : item));
      setToast({ type: 'success', message: 'Đã lưu màu ảnh.' });
    } catch (error) {
      setToast({ type: 'error', message: parseApiError(error, 'Không thể đổi màu ảnh.').message });
    } finally {
      setImageActionBusy(false);
    }
  };

  const handleSelectImageFiles = async (event) => {
    const pickedFiles = Array.from(event.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (pickedFiles.length === 0) return;

    const validFiles = [];
    const rejected = [];

    pickedFiles.forEach((file) => {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        rejected.push({
          name: file.name,
          reason: 'Chỉ chấp nhận định dạng JPG, PNG hoặc WebP.',
        });
      } else if (file.size > MAX_IMAGE_SIZE_BYTES) {
        rejected.push({
          name: file.name,
          reason: 'Dung lượng vượt quá giới hạn tối đa 2MB.',
        });
      } else {
        validFiles.push(file);
      }
    });

    if (rejected.length > 0) {
      setFailedUploads(rejected);
    } else {
      setFailedUploads([]);
    }

    if (validFiles.length === 0) return;

    // Chế độ Thêm mới: đưa vào hàng chờ xem trước và sắp thứ tự trước khi bấm Lưu sản phẩm.
    if (!isEdit) {
      const added = validFiles.map((file) => ({
        uid: nextUid('qimg'),
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      setQueuedImages((prev) => {
        const next = [...prev, ...added];
        if (!selectedPreviewKey && added[0]) {
          setSelectedPreviewKey(added[0].uid);
        }
        return next;
      });
      return;
    }

    // Chế độ Sửa: tải LẦN LƯỢT từng ảnh lên API để không vượt giới hạn post_max_size 8MB của PHP.
    setImageActionBusy(true);
    const uploadFailures = [...rejected];
    let latestImages = serverImages;
    let uploadedCount = 0;

    for (let i = 0; i < validFiles.length; i += 1) {
      const file = validFiles[i];
      setUploadProgress({
        current: i + 1,
        total: validFiles.length,
        filename: file.name,
      });

      try {
        const res = await uploadAdminProductImage(id, file);
        if (Array.isArray(res?.images)) {
          latestImages = res.images;
          setServerImages(latestImages);
          if (i === 0 && latestImages.length > 0) {
            const newest = res.data?.[0];
            if (newest) setSelectedPreviewKey(`srv-${newest.id}`);
          }
        }
        uploadedCount += 1;
      } catch (error) {
        uploadFailures.push({
          name: file.name,
          reason: parseApiError(error, 'Tải ảnh thất bại.').message,
        });
      }
    }

    setUploadProgress(null);
    setImageActionBusy(false);
    setFailedUploads(uploadFailures);

    if (uploadedCount > 0 && uploadFailures.length === 0) {
      setToast({
        type: 'success',
        message: `Đã tải lên ${uploadedCount} ảnh thành công.`,
      });
    } else if (uploadedCount > 0 && uploadFailures.length > 0) {
      setToast({
        type: 'error',
        message: `Đã tải ${uploadedCount} ảnh, nhưng có ${uploadFailures.length} ảnh bị lỗi.`,
      });
    }
  };

  // Đổi vị trí ảnh từ fromIndex sang toIndex (dùng chung cho cả kéo thả chuột lẫn nút mũi tên).
  const reorderImages = async (fromIndex, toIndex) => {
    if (
      imageActionBusy ||
      isSaving ||
      fromIndex === null ||
      toIndex === null ||
      fromIndex === toIndex
    ) {
      return;
    }

    if (!isEdit) {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= queuedImages.length ||
        toIndex >= queuedImages.length
      ) {
        return;
      }
      setQueuedImages((prev) => {
        const next = [...prev];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return next;
      });
      return;
    }

    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= serverImages.length ||
      toIndex >= serverImages.length
    ) {
      return;
    }

    // Lưu thứ tự cũ để tự hoàn tác nếu API cập nhật thứ tự bị lỗi.
    const previousImages = serverImages;
    const reordered = [...serverImages];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);

    setServerImages(reordered);
    setImageActionBusy(true);

    try {
      const res = await reorderAdminProductImages(
        id,
        reordered.map((img) => img.id)
      );
      setServerImages(res?.data || reordered);
      setToast({
        type: 'success',
        message: 'Đã cập nhật thứ tự ảnh.',
      });
    } catch (error) {
      setServerImages(previousImages);
      setToast({
        type: 'error',
        message: parseApiError(
          error,
          'Không thể lưu thứ tự ảnh, đã khôi phục thứ tự cũ.'
        ).message,
      });
    } finally {
      setImageActionBusy(false);
    }
  };

  const handleMoveImage = (index, direction) => {
    reorderImages(index, index + direction);
  };

  const handleImageDragStart = (event, index) => {
    if (imageActionBusy || isSaving) {
      event.preventDefault();
      return;
    }
    setDraggingImageIndex(index);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(index));
  };

  const handleImageDragOver = (event, index) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (draggingImageIndex !== null && draggingImageIndex !== index) {
      setDragOverImageIndex(index);
    }
  };

  const handleImageDragLeave = (event, index) => {
    if (!event.currentTarget.contains(event.relatedTarget) && dragOverImageIndex === index) {
      setDragOverImageIndex(null);
    }
  };

  const handleImageDrop = (event, dropIndex) => {
    event.preventDefault();
    const fromIndex = draggingImageIndex;
    setDraggingImageIndex(null);
    setDragOverImageIndex(null);
    if (fromIndex !== null && fromIndex !== dropIndex) {
      reorderImages(fromIndex, dropIndex);
    }
  };

  const handleImageDragEnd = () => {
    setDraggingImageIndex(null);
    setDragOverImageIndex(null);
  };

  const handleConfirmDeleteImage = async () => {
    if (!deleteImageTarget || isDeletingImage) return;

    // Xóa ảnh trong hàng chờ (chế độ thêm mới)
    if (deleteImageTarget.isQueued) {
      setQueuedImages((prev) => {
        const target = prev.find((img) => img.uid === deleteImageTarget.uid);
        if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
        return prev.filter((img) => img.uid !== deleteImageTarget.uid);
      });
      setDeleteImageTarget(null);
      return;
    }

    // Xóa ảnh đã lưu trên server (chế độ sửa)
    setIsDeletingImage(true);
    try {
      await deleteAdminProductImage(deleteImageTarget.id);
      setServerImages((prev) =>
        prev.filter((img) => img.id !== deleteImageTarget.id)
      );
      setDeleteImageTarget(null);
      setToast({
        type: 'success',
        message: 'Đã xóa ảnh sản phẩm.',
      });
    } catch (error) {
      setDeleteImageTarget(null);
      setToast({
        type: 'error',
        message: parseApiError(error, 'Không thể xóa ảnh.').message,
      });
    } finally {
      setIsDeletingImage(false);
    }
  };

  // ---------- Xử lý Phân loại (variants) & Thông số kỹ thuật (specs) ----------

  const handleUpdateVariant = (uid, field, value, customColor) => {
    const index = variants.findIndex((row) => row.uid === uid);
    setFieldErrors((prev) => ({
      ...prev, variants: '', [`variants.${index}`]: '', [`variants.${index}.${field}`]: '',
    }));
    setVariants((prev) =>
      prev.map((item) => (item.uid === uid
        ? { ...item, [field]: value, customColor: customColor ?? item.customColor }
        : item))
    );
  };

  const addQuickVariants = (rows) => {
    const first = variants[0];
    const empty = variants.length === 1 && !first.id && !first.size && !first.color &&
      first.stock === '0' && !first.min_height && !first.max_height && first.is_active;
    setVariants([...(empty ? [] : variants), ...rows.map((row) => ({ ...createEmptyVariant(), ...row }))]);
    if (empty) setFieldErrors((prev) => Object.fromEntries(
      Object.entries(prev).filter(([key]) => !key.startsWith('variants'))
    ));
  };

  const handleRemoveVariant = (uid) => {
    if (variants.length <= 1) return;
    setFieldErrors((prev) => Object.fromEntries(
      Object.entries(prev).filter(([key]) => !key.startsWith('variants.'))
    ));
    setVariants((prev) => prev.filter((item) => item.uid !== uid));
  };

  const handleAddSpec = () => {
    setSpecs((prev) => [
      ...prev,
      {
        uid: nextUid('spec'),
        originalKey: null,
        initialDisplayLabel: '',
        label: '',
        value: '',
      },
    ]);
  };

  const handleUpdateSpec = (uid, field, value) => {
    const index = specs.findIndex((row) => row.uid === uid);
    setFieldErrors((prev) => ({
      ...prev, specifications: '', [`specifications.${index}.${field}`]: '',
    }));
    setSpecs((prev) =>
      prev.map((item) => (item.uid === uid ? { ...item, [field]: value } : item))
    );
  };

  const handleRemoveSpec = (uid) => {
    setFieldErrors((prev) => Object.fromEntries(
      Object.entries(prev).filter(([key]) => !key.startsWith('specifications'))
    ));
    setSpecs((prev) => prev.filter((item) => item.uid !== uid));
  };

  // ---------- Kiểm tra dữ liệu & Lưu sản phẩm ----------

  const validateBeforeSubmit = () => {
    const errors = {};

    if (!info.name.trim()) {
      errors.name = 'Vui lòng nhập tên sản phẩm.';
    }
    if (!info.category_id) {
      errors.category_id = 'Vui lòng chọn danh mục.';
    }
    if (!info.brand_id) {
      errors.brand_id = 'Vui lòng chọn hãng.';
    }

    const priceIssue = info.price ? priceError(info.price, 'Giá gốc') : 'Vui lòng nhập giá gốc.';
    if (priceIssue) errors.price = priceIssue;

    if (info.sale_price !== '') {
      const saleIssue = priceError(info.sale_price, 'Giá giảm');
      if (saleIssue) {
        errors.sale_price = saleIssue;
      } else if (!priceIssue && Number(info.sale_price.replace(',', '.')) >= Number(info.price.replace(',', '.'))) {
        errors.sale_price = 'Giá giảm phải nhỏ hơn giá gốc.';
      }
    }

    if (variants.length === 0) {
      errors.variants = 'Sản phẩm phải có ít nhất 1 phân loại.';
    }

    const seenIds = new Set();
    const seenPairs = new Set();
    const firstBySize = new Map();
    variants.forEach((v, index) => {
      if (sizeErrors[index]) errors[`variants.${index}.size`] = sizeErrors[index];
      if (v.id != null) {
        if (seenIds.has(String(v.id))) {
          errors[`variants.${index}.id`] = 'Không được gửi trùng mã phân loại.';
        }
        seenIds.add(String(v.id));
      }
      if (!/^\d+$/.test(v.stock) || Number(v.stock) > 2147483647) {
        errors[`variants.${index}.stock`] = 'Nhập số nguyên từ 0 đến 2.147.483.647.';
      }

      if (!isAccessory && !cleanLabel(v.color)) {
        errors[`variants.${index}.color`] = 'Vui lòng chọn hoặc nhập màu xe.';
      }
      if (!isAccessory) {
        const size = labelKey(v.size);
        const issues = heightErrors(v, firstBySize.get(size));
        for (const [field, message] of Object.entries(issues)) {
          errors[`variants.${index}.${field}`] = message;
        }
        if (!firstBySize.has(size)) firstBySize.set(size, v);
      }

      const key = pairKey(v);
      if (seenPairs.has(key)) {
        errors[`variants.${index}`] = 'Bị trùng cặp size và màu với dòng phía trên.';
      }
      seenPairs.add(key);
    });

    const seenSpecs = new Map();
    specs.forEach((row, index) => {
      const prefix = `specifications.${index}`;
      const name = labelKey(row.label.replaceAll('_', ' '));
      const key = labelKey(specStorageKey(row).replaceAll('_', ' '));
      const duplicate = seenSpecs.get(name) || seenSpecs.get(key);
      if (!name || /^-?\d+$/.test(name)) {
        errors[`${prefix}.label`] = 'Vui lòng nhập tên thông số, không chỉ nhập số.';
      } else if (duplicate) {
        errors[`${prefix}.label`] = `Tên thông số trùng với dòng ${duplicate}.`;
      } else {
        seenSpecs.set(name, index + 1);
        seenSpecs.set(key, index + 1);
      }
      if (!row.value.trim()) errors[`${prefix}.value`] = 'Vui lòng nhập giá trị thông số.';
    });

    return errors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSaving || imageActionBusy || versionConflict) return;

    setFormError('');
    setFieldErrors({});

    setShowSizeErrors(true);
    const clientErrors = validateBeforeSubmit();
    if (invalidQueuedColor) {
      clientErrors.images = 'Vui lòng chọn lại màu ảnh hoặc chọn Ảnh chung trước khi lưu.';
    }
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setFormError('Vui lòng kiểm tra lại các trường báo đỏ bên dưới.');
      return;
    }

    const payload = {
      category_id: Number(info.category_id),
      brand_id: Number(info.brand_id),
      name: info.name.trim(),
      slug: info.slug.trim() || null,
      description: info.description.trim() || null,
      price: info.price.replace(',', '.'),
      sale_price: info.sale_price !== '' ? info.sale_price.replace(',', '.') : null,
      terrain: isAccessory ? null : info.terrain.trim() || null,
      specifications: specs.length ? specs.map((row) => ({
        label: specStorageKey(row), value: row.value.trim(),
      })) : null,
      is_active: Boolean(info.is_active),
      is_featured: Boolean(info.is_featured),
      variants: variants.map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        size: cleanLabel(v.size),
        color: cleanLabel(v.color),
        stock: Number(v.stock),
        min_height:
          !isAccessory && v.min_height !== '' ? Number(v.min_height) : null,
        max_height:
          !isAccessory && v.max_height !== '' ? Number(v.max_height) : null,
        is_active: Boolean(v.is_active),
      })),
    };

    setIsSaving(true);
    try {
      if (isEdit) {
        const result = await updateAdminProduct(id, { ...payload, version: versionRef.current });
        skipLeaveGuardRef.current = true;
        navigate('/admin/products', {
          state: {
            toastMessage: result?.message || 'Cập nhật sản phẩm thành công.',
          },
        });
        return;
      }

      // 1. Tạo sản phẩm trước
      const createRes = await createAdminProduct(payload);
      const createdProduct = createRes?.data;

      // 2. Nếu có ảnh chờ tải -> tải LẦN LƯỢT từng ảnh theo đúng thứ tự người dùng đã sắp
      const failed = [];
      if (createdProduct?.id && queuedImages.length > 0) {
        for (let i = 0; i < queuedImages.length; i += 1) {
          const item = queuedImages[i];
          setUploadProgress({
            current: i + 1,
            total: queuedImages.length,
            filename: item.file.name,
          });
          try {
            await uploadAdminProductImage(createdProduct.id, item.file, colorNames.get(toSlug(item.color)) || '');
          } catch (uploadError) {
            failed.push({
              name: item.file.name,
              reason: parseApiError(uploadError, 'Tải ảnh thất bại.').message,
            });
          }
        }
        setUploadProgress(null);
      }

      skipLeaveGuardRef.current = true;

      // Nếu sản phẩm đã tạo thành công nhưng có ảnh lỗi -> chuyển sang trang Sửa để tải lại ảnh lỗi, tránh tạo trùng sản phẩm.
      if (failed.length > 0 && createdProduct?.id) {
        navigate(`/admin/products/${createdProduct.id}/edit`, {
          replace: true,
          state: {
            failedImages: failed,
            uploadWarning: `Đã tạo sản phẩm "${createdProduct.name}", nhưng có ${failed.length} ảnh tải thất bại. Bạn có thể tải lại các ảnh lỗi ngay tại đây.`,
          },
        });
        return;
      }

      navigate('/admin/products', {
        state: {
          toastMessage: createRes?.message || 'Tạo sản phẩm thành công.',
        },
      });
    } catch (error) {
      const parsed = parseApiError(error, 'Không thể lưu sản phẩm.');
      setVersionConflict(error.response?.status === 409 || Boolean(parsed.fieldErrors.version));
      setFieldErrors(parsed.fieldErrors);
      setFormError(parsed.message);
    } finally {
      setUploadProgress(null);
      setIsSaving(false);
    }
  };

  if (loadingPage) {
    return (
      <section>
        <div className="product-form-loading">Đang tải thông tin sản phẩm...</div>
      </section>
    );
  }

  if (loadError) {
    return (
      <section>
        <div className="product-form-alert product-form-alert--error" role="alert">
          <div>{loadError}</div>
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={() => navigate('/admin/products')}
            >
              Quay lại danh sách sản phẩm
            </button>
          </div>
        </div>
      </section>
    );
  }

  const pageTitle = isEdit
    ? `Sửa: ${info.name || 'Sản phẩm'}`
    : 'Thêm sản phẩm';

  return (
    <section>
      <header className="product-form-topbar">
        <div>
          <button
            type="button"
            className="product-form-topbar__back"
            onClick={() => requestLeaveTo('/admin/products')}
            disabled={isSaving || imageActionBusy}
          >
            ← Quay lại danh sách sản phẩm
          </button>
          <h1 className="product-form-topbar__title">{pageTitle}</h1>
        </div>

        <div className="product-form-topbar__actions">
          <button
            type="button"
            className="admin-btn admin-btn--secondary"
            onClick={() => requestLeaveTo('/admin/products')}
            disabled={isSaving || imageActionBusy}
          >
            Hủy
          </button>
          <button
            type="submit"
            form="admin-product-form"
            className="admin-btn admin-btn--primary"
            disabled={isSaving || imageActionBusy || versionConflict}
          >
            {isSaving
              ? uploadProgress
                ? `Đang tải ảnh ${uploadProgress.current}/${uploadProgress.total}...`
                : 'Đang lưu...'
              : 'Lưu sản phẩm'}
          </button>
        </div>
      </header>

      {formError && (
        <div className="product-form-alert product-form-alert--error" role="alert">
          {formError}
          {versionConflict && (
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              disabled={imageActionBusy}
              onClick={() => setPendingNavPath(location.pathname)}
            >
              Tải lại sản phẩm
            </button>
          )}
        </div>
      )}

      {failedUploads.length > 0 && (
        <div className="product-form-alert product-form-alert--warning" role="alert">
          <strong>Một số ảnh chưa tải lên được (hãy chọn tải lại):</strong>
          <ul className="product-form-alert__list">
            {failedUploads.map((item, idx) => (
              <li key={`${item.name}-${idx}`}>
                <strong>{item.name}:</strong> {item.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      <form id="admin-product-form" onSubmit={handleSubmit} noValidate>
        <div className="product-form-top-grid">
          {/* Cột trái: Thông tin cơ bản */}
          <div className="product-card">
            <div className="product-card__header">
              <h2 className="product-card__title">Thông tin cơ bản</h2>
            </div>

            <div className="admin-field">
              <label className="admin-field__label" htmlFor="prod-name">
                Tên sản phẩm
                <span className="admin-field__required" aria-hidden="true">*</span>
              </label>
              <input
                id="prod-name"
                type="text"
                className={`admin-field__input ${
                  fieldErrors.name ? 'admin-field__input--error' : ''
                }`}
                value={info.name}
                onChange={(event) => {
                  setFieldErrors((prev) => ({ ...prev, name: '' }));
                  setInfo((prev) => ({ ...prev, name: event.target.value }));
                }}
                placeholder="Ví dụ: Xe đạp địa hình Merida Warrior 300"
                disabled={isSaving}
              />
              {fieldErrors.name && (
                <p className="admin-field__error">{fieldErrors.name}</p>
              )}
            </div>

            <div className="admin-field">
              <label className="admin-field__label" htmlFor="prod-slug">
                Đường dẫn (slug)
              </label>
              <input
                id="prod-slug"
                type="text"
                className={`admin-field__input ${
                  fieldErrors.slug ? 'admin-field__input--error' : ''
                }`}
                value={info.slug}
                onChange={(event) => {
                  setFieldErrors((prev) => ({ ...prev, slug: '' }));
                  setInfo((prev) => ({ ...prev, slug: event.target.value }));
                }}
                placeholder="Để trống sẽ tự tạo từ tên sản phẩm"
                disabled={isSaving}
              />
              <p className="admin-field__hint">
                Không được trùng với sản phẩm khác.
              </p>
              {fieldErrors.slug && (
                <p className="admin-field__error">{fieldErrors.slug}</p>
              )}
            </div>

            <div className="product-form-row-2">
              <div className="admin-field">
                <label className="admin-field__label" htmlFor="prod-category">
                  Danh mục
                  <span className="admin-field__required" aria-hidden="true">*</span>
                </label>
                <select
                  id="prod-category"
                  className={`admin-field__select ${
                    fieldErrors.category_id ? 'admin-field__select--error' : ''
                  }`}
                  value={info.category_id}
                  onChange={(event) => {
                    setShowSizeErrors(true);
                    setFieldErrors((prev) => Object.fromEntries(
                      Object.entries(prev).filter(([key]) => key !== 'category_id' && !key.startsWith('variants'))
                    ));
                    setInfo((prev) => ({
                      ...prev,
                      category_id: event.target.value,
                    }));
                  }}
                  disabled={isSaving}
                >
                  <option value="">Chọn danh mục</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name} ({cat.type === 'accessory' ? 'Phụ kiện' : 'Xe đạp'})
                    </option>
                  ))}
                </select>
                {fieldErrors.category_id && (
                  <p className="admin-field__error">{fieldErrors.category_id}</p>
                )}
              </div>

              <div className="admin-field">
                <label className="admin-field__label" htmlFor="prod-brand">
                  Hãng
                  <span className="admin-field__required" aria-hidden="true">*</span>
                </label>
                <select
                  id="prod-brand"
                  className={`admin-field__select ${
                    fieldErrors.brand_id ? 'admin-field__select--error' : ''
                  }`}
                  value={info.brand_id}
                  onChange={(event) => {
                    setFieldErrors((prev) => ({ ...prev, brand_id: '' }));
                    setInfo((prev) => ({
                      ...prev,
                      brand_id: event.target.value,
                    }));
                  }}
                  disabled={isSaving}
                >
                  <option value="">Chọn hãng</option>
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </select>
                {fieldErrors.brand_id && (
                  <p className="admin-field__error">{fieldErrors.brand_id}</p>
                )}
              </div>
            </div>

            <div className="product-form-row-2">
              <div className="admin-field">
                <label className="admin-field__label" htmlFor="prod-price">
                  Giá gốc (₫)
                  <span className="admin-field__required" aria-hidden="true">*</span>
                </label>
                <input
                  id="prod-price"
                  type="text"
                  inputMode="decimal"
                  className={`admin-field__input ${
                    fieldErrors.price ? 'admin-field__input--error' : ''
                  }`}
                  value={info.price}
                  onChange={(event) => {
                    setFieldErrors((prev) => ({ ...prev, price: '' }));
                    setInfo((prev) => ({ ...prev, price: event.target.value }));
                  }}
                  placeholder="Ví dụ: 8990000"
                  disabled={isSaving}
                />
                {fieldErrors.price && (
                  <p className="admin-field__error">{fieldErrors.price}</p>
                )}
              </div>

              <div className="admin-field">
                <label className="admin-field__label" htmlFor="prod-sale-price">
                  Giá giảm (₫)
                </label>
                <input
                  id="prod-sale-price"
                  type="text"
                  inputMode="decimal"
                  className={`admin-field__input ${
                    fieldErrors.sale_price ? 'admin-field__input--error' : ''
                  }`}
                  value={info.sale_price}
                  onChange={(event) => {
                    setFieldErrors((prev) => ({ ...prev, sale_price: '' }));
                    setInfo((prev) => ({
                      ...prev,
                      sale_price: event.target.value,
                    }));
                  }}
                  placeholder="Để trống nếu không giảm"
                  disabled={isSaving}
                />
                {fieldErrors.sale_price && (
                  <p className="admin-field__error">{fieldErrors.sale_price}</p>
                )}
              </div>
            </div>

            {/* Tự động ẩn ô Địa hình khi chọn danh mục Phụ kiện */}
            {!isAccessory && (
              <div className="admin-field">
                <label className="admin-field__label" htmlFor="prod-terrain">
                  Địa hình phù hợp
                </label>
                <input
                  id="prod-terrain"
                  type="text"
                  className="admin-field__input"
                  value={info.terrain}
                  onChange={(event) =>
                    setInfo((prev) => ({ ...prev, terrain: event.target.value }))
                  }
                  placeholder="Ví dụ: Địa hình nhẹ / Đô thị, Đường trường..."
                  disabled={isSaving}
                />
              </div>
            )}

            <div className="admin-field">
              <label className="admin-field__label" htmlFor="prod-description">
                Mô tả sản phẩm
              </label>
              <textarea
                id="prod-description"
                className="admin-field__textarea"
                value={info.description}
                onChange={(event) =>
                  setInfo((prev) => ({
                    ...prev,
                    description: event.target.value,
                  }))
                }
                placeholder="Mô tả ngắn gọn điểm nổi bật và đối tượng sử dụng..."
                disabled={isSaving}
              />
            </div>

            <div className="product-checkbox-group">
              <label className="admin-checkbox">
                <input
                  type="checkbox"
                  checked={info.is_active}
                  onChange={(event) =>
                    setInfo((prev) => ({
                      ...prev,
                      is_active: event.target.checked,
                    }))
                  }
                  disabled={isSaving}
                />
                <span>Đang bán</span>
              </label>

              <label className="admin-checkbox">
                <input
                  type="checkbox"
                  checked={info.is_featured}
                  onChange={(event) =>
                    setInfo((prev) => ({
                      ...prev,
                      is_featured: event.target.checked,
                    }))
                  }
                  disabled={isSaving}
                />
                <span>Hiện ở mục nổi bật</span>
              </label>
            </div>
          </div>

          {/* Cột phải: Ảnh sản phẩm */}
          <div className="product-card">
            <div className="product-card__header">
              <div>
                <h2 className="product-card__title">Ảnh sản phẩm</h2>
                <p className="product-card__subtitle">
                  Tối đa 2MB/ảnh (JPG, PNG, WebP). Kéo thả ảnh hoặc bấm ← → để đổi thứ tự; ảnh đầu là ảnh chính.
                </p>
              </div>
            </div>

            <div className="product-image-stage">
              {activePreviewImage ? (
                <img
                  src={activePreviewImage.url}
                  alt="Xem trước ảnh sản phẩm"
                />
              ) : (
                <div className="product-image-stage__empty">
                  Chưa có ảnh sản phẩm.
                  <br />
                  Chọn một hoặc nhiều ảnh bên dưới để xem trước.
                </div>
              )}
            </div>

            {uploadProgress && (
              <div className="product-upload-progress" role="status">
                <div>
                  Đang tải ảnh {uploadProgress.current}/{uploadProgress.total}:{' '}
                  {uploadProgress.filename}
                </div>
                <div className="product-upload-progress__bar">
                  <div
                    className="product-upload-progress__fill"
                    style={{
                      width: `${Math.round(
                        (uploadProgress.current / uploadProgress.total) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {missingColors.length > 0 && (
              <p className="product-image-warning">Màu chưa có ảnh riêng: {missingColors.join(', ')}.</p>
            )}
            {orphanImages.length > 0 && (
              <p className="product-image-warning">Ảnh mang màu không còn trong phân loại: {orphanImages.map(
                (img) => `ảnh ${displayedImages.indexOf(img) + 1} (${img.colorSlug})`
              ).join(', ')}.</p>
            )}
            {ambiguousSlugs.size > 0 && (
              <p className="product-image-warning">Có màu trùng hoặc không có tên sau khi bỏ dấu. Hãy đổi tên màu để phân biệt ảnh.</p>
            )}
            {hasNewColors && <p className="product-image-warning">Hãy lưu phân loại mới rồi mở lại để gán ảnh cho màu mới.</p>}
            {invalidQueuedColor && fieldErrors.images && <p className="admin-field__error">{fieldErrors.images}</p>}
            {isEdit && displayedImages.some((img) => isUploadedImage(img.rawUrl)) && (
              <p className="admin-field__hint">Đổi màu ảnh đã tải sẽ lưu ngay.</p>
            )}
            {displayedImages.length > 0 && (
              <div className="product-image-grid">
                {displayedImages.map((img, index) => {
                  const isDragging = draggingImageIndex === index;
                  const isDropTarget =
                    dragOverImageIndex === index &&
                    draggingImageIndex !== null &&
                    draggingImageIndex !== index;

                  return (
                    <div
                      key={img.key}
                      draggable={!imageActionBusy && !isSaving}
                      onDragStart={(event) => handleImageDragStart(event, index)}
                      onDragOver={(event) => handleImageDragOver(event, index)}
                      onDragEnter={(event) => handleImageDragOver(event, index)}
                      onDragLeave={(event) => handleImageDragLeave(event, index)}
                      onDrop={(event) => handleImageDrop(event, index)}
                      onDragEnd={handleImageDragEnd}
                      className={`product-image-tile ${
                        activePreviewImage?.key === img.key
                          ? 'product-image-tile--selected'
                          : ''
                      } ${isDragging ? 'product-image-tile--dragging' : ''} ${
                        isDropTarget ? 'product-image-tile--drop-target' : ''
                      }`}
                    >
                      <button
                        type="button"
                        className="product-image-tile__preview"
                        onClick={() => setSelectedPreviewKey(img.key)}
                        title="Bấm để xem lớn hoặc kéo thả để đổi thứ tự"
                      >
                        {index === 0 && (
                          <span className="product-image-tile__badge">Chính</span>
                        )}
                        <img
                          src={img.url}
                          alt={`Ảnh ${index + 1}`}
                          draggable={false}
                        />
                      </button>

                      {img.isQueued || isUploadedImage(img.rawUrl) ? (
                        <select className="admin-field__select product-image-color"
                          aria-label={`Màu ảnh ${index + 1}`}
                          value={img.colorSlug}
                          disabled={imageActionBusy || isSaving || isDeletingImage}
                          onChange={(e) => handleImageColor(img, colorNames.get(e.target.value) || '')}>
                          <option value="">Ảnh chung</option>
                          {img.colorSlug && !colorNames.has(img.colorSlug) && (
                            <option value={img.colorSlug} disabled>{img.colorSlug} (cũ)</option>
                          )}
                          {[...colorNames].map(([slug, color]) => slug && (
                            <option key={slug} value={slug}
                              disabled={ambiguousSlugs.has(slug) || (isEdit && !savedColors.includes(labelKey(color)))}>
                              {color}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="admin-field__hint" title="Ảnh mẫu hoặc liên kết ngoài, không thể đổi màu">
                          {colorNames.get(img.colorSlug) || img.colorSlug || 'Ảnh chung'} (cố định)
                        </span>
                      )}
                      <div className="product-image-tile__controls">
                        <button
                          type="button"
                          className="product-image-mini-btn"
                          disabled={index === 0 || imageActionBusy || isSaving}
                          onClick={() => handleMoveImage(index, -1)}
                          title="Đưa ảnh lên trước"
                          aria-label={`Đưa ảnh ${index + 1} lên trước`}
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          className="product-image-mini-btn"
                          disabled={
                            index === displayedImages.length - 1 ||
                            imageActionBusy ||
                            isSaving
                          }
                          onClick={() => handleMoveImage(index, 1)}
                          title="Đưa ảnh xuống sau"
                          aria-label={`Đưa ảnh ${index + 1} xuống sau`}
                        >
                          →
                        </button>
                        <button
                          type="button"
                          className="product-image-mini-btn product-image-mini-btn--danger"
                          disabled={imageActionBusy || isSaving}
                          onClick={() => setDeleteImageTarget(img)}
                          title="Xóa ảnh"
                          aria-label={`Xóa ảnh ${index + 1}`}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <input
              ref={fileInputRef}
              id="prod-images-input"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="product-file-hidden"
              onChange={handleSelectImageFiles}
              disabled={imageActionBusy || isSaving}
            />
            <label
              htmlFor="prod-images-input"
              className={`product-upload-trigger ${
                imageActionBusy || isSaving
                  ? 'product-upload-trigger--disabled'
                  : ''
              }`}
            >
              <span>+ Chọn ảnh tải lên (có thể chọn nhiều ảnh)</span>
            </label>
          </div>
        </div>

        {/* Khối 2: Phân loại (size, màu) và tồn kho */}
        <div className="product-card">
          <div className="product-card__header">
            <div>
              <h2 className="product-card__title">Phân loại (size, màu)</h2>
              <p className="product-card__subtitle">
                {isAccessory
                  ? 'Nhập size theo hướng dẫn của danh mục. Màu phụ kiện có thể để trống.'
                  : 'Nhập từng cặp size, màu và tồn kho. Các phân loại đang ẩn vẫn được giữ nguyên khi lưu.'}
              </p>
            </div>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={() =>
                setVariants((prev) => [...prev, createEmptyVariant()])
              }
              disabled={isSaving}
            >
              + Thêm phân loại
            </button>
          </div>

          {sizeRule && (
            <QuickVariants key={info.category_id} rule={sizeRule} colors={colors} variants={variants}
              isAccessory={isAccessory} disabled={isSaving} onAdd={addQuickVariants} />
          )}
          {fieldErrors.variants && (
            <p className="admin-field__error" style={{ marginBottom: 12 }}>
              {fieldErrors.variants}
            </p>
          )}

          <div className="product-subtable-wrap">
            <table className="product-subtable">
              <thead>
                <tr>
                  <th>Size</th>
                  <th>Màu</th>
                  <th>Tồn kho</th>
                  {!isAccessory && <th>Cao từ (cm)</th>}
                  {!isAccessory && <th>Cao đến (cm)</th>}
                  <th>Trạng thái</th>
                  <th className="admin-data-table__actions">Xóa</th>
                </tr>
              </thead>
              <tbody>
                {variants.map((variant, index) => {
                  const custom = variant.customColor || (variant.color && !colors.includes(variant.color));
                  const colorError = fieldErrors[`variants.${index}.color`];
                  const rowError = fieldErrors[`variants.${index}.id`] || fieldErrors[`variants.${index}`];
                  const sizeError = fieldErrors[`variants.${index}.size`] ||
                    ((showSizeErrors || variant.size || variant.id) && sizeErrors[index]);
                  const sizeProps = {
                    'aria-label': `Size phân loại ${index + 1}`,
                    'aria-invalid': Boolean(sizeError),
                    value: variant.size,
                    disabled: isSaving || sizeRule?.locked,
                    onChange: (event) => handleUpdateVariant(variant.uid, 'size', event.target.value),
                  };
                  return (
                    <tr
                      key={variant.uid}
                      className={variant.is_active ? '' : 'variant-row--hidden'}
                    >
                      <td className="product-size-cell">
                        {sizeRule?.options ? (
                          <select {...sizeProps} className="admin-field__select product-cell-input">
                            <option value="">Chọn size</option>
                            {variant.size && !sizeRule.options.includes(variant.size) && (
                              <option value={variant.size} disabled>{variant.size} (size cũ)</option>
                            )}
                            {sizeRule.options.map((size) => <option key={size} value={size}>{size}</option>)}
                          </select>
                        ) : (
                          <input
                            {...sizeProps}
                            className="admin-field__input product-cell-input"
                            type="text"
                            inputMode={sizeRule?.numeric ? 'numeric' : 'text'}
                            maxLength={50}
                          />
                        )}
                        <p className="admin-field__hint">{sizeRule?.hint}</p>
                        {sizeRule?.locked && variant.size && (
                          <button type="button" className="admin-btn admin-btn--secondary" disabled={isSaving}
                            onClick={() => handleUpdateVariant(variant.uid, 'size', '')}>
                            Xóa size cũ
                          </button>
                        )}
                        {sizeError && <p className="admin-field__error">{sizeError}</p>}
                        {rowError && (
                          <p className="admin-field__error">{rowError}</p>
                        )}
                      </td>
                      <td className="product-color-cell">
                        <select className="admin-field__select product-cell-input" disabled={isSaving}
                          aria-label={`Màu phân loại ${index + 1}`} aria-invalid={Boolean(colorError)}
                          value={custom ? 'other' : variant.color ? 'color:' + variant.color : ''}
                          onChange={({ target }) => handleUpdateVariant(variant.uid, 'color',
                            target.value.slice(6), target.value === 'other')}>
                          <option value="">{isAccessory ? 'Không bắt buộc' : 'Chọn màu'}</option>
                          {colors.map((color) => <option key={color} value={'color:' + color}>{color}</option>)}
                          <option value="other">Màu khác</option>
                        </select>
                        {custom && (
                          <input className="admin-field__input product-cell-input" maxLength={50}
                            aria-label={`Màu khác phân loại ${index + 1}`} placeholder="Nhập màu khác"
                            value={variant.color} disabled={isSaving}
                            onChange={(e) => handleUpdateVariant(variant.uid, 'color', e.target.value, true)} />
                        )}
                        {colorError && <p className="admin-field__error">{colorError}</p>}
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max="2147483647"
                          aria-label={`Tồn kho phân loại ${index + 1}`}
                          step="1"
                          className={`admin-field__input product-cell-input product-cell-input--num ${
                            fieldErrors[`variants.${index}.stock`]
                              ? 'admin-field__input--error'
                              : ''
                          }`}
                          value={variant.stock}
                          onChange={(event) =>
                            handleUpdateVariant(
                              variant.uid,
                              'stock',
                              event.target.value
                            )
                          }
                          disabled={isSaving}
                        />
                        {fieldErrors[`variants.${index}.stock`] && (
                          <p className="admin-field__error">
                            {fieldErrors[`variants.${index}.stock`]}
                          </p>
                        )}
                      </td>
                      {!isAccessory && (
                        <td>
                          <input
                            type="number"
                            min="100"
                            max="230"
                            aria-label={`Cao từ phân loại ${index + 1}`}
                            aria-invalid={Boolean(fieldErrors[`variants.${index}.min_height`])}
                            className="admin-field__input product-cell-input product-cell-input--num"
                            value={variant.min_height}
                            onChange={(event) =>
                              handleUpdateVariant(
                                variant.uid,
                                'min_height',
                                event.target.value
                              )
                            }
                            placeholder="155"
                            disabled={isSaving}
                          />
                          {fieldErrors[`variants.${index}.min_height`] && (
                            <p className="admin-field__error">{fieldErrors[`variants.${index}.min_height`]}</p>
                          )}
                        </td>
                      )}
                      {!isAccessory && (
                        <td>
                          <input
                            type="number"
                            min="100"
                            max="230"
                            aria-label={`Cao đến phân loại ${index + 1}`}
                            className={`admin-field__input product-cell-input product-cell-input--num ${
                              fieldErrors[`variants.${index}.max_height`]
                                ? 'admin-field__input--error'
                                : ''
                            }`}
                            value={variant.max_height}
                            onChange={(event) =>
                              handleUpdateVariant(
                                variant.uid,
                                'max_height',
                                event.target.value
                              )
                            }
                            placeholder="175"
                            disabled={isSaving}
                          />
                          {fieldErrors[`variants.${index}.max_height`] && (
                            <p className="admin-field__error">
                              {fieldErrors[`variants.${index}.max_height`]}
                            </p>
                          )}
                        </td>
                      )}
                      <td>
                        <div className="product-variant-status">
                          <label className="admin-checkbox">
                            <input
                              type="checkbox"
                              checked={variant.is_active}
                              onChange={(event) =>
                                handleUpdateVariant(
                                  variant.uid,
                                  'is_active',
                                  event.target.checked
                                )
                              }
                              disabled={isSaving}
                            />
                            <span>Đang bán</span>
                          </label>
                          {!variant.is_active && (
                            <span className="variant-hidden-tag">Đang ẩn</span>
                          )}
                        </div>
                      </td>
                      <td className="admin-data-table__actions">
                        <AdminIconButton
                          icon="delete"
                          tooltip={
                            variants.length <= 1
                              ? 'Cần ít nhất 1 phân loại'
                              : 'Xóa phân loại'
                          }
                          ariaLabel={`Xóa phân loại dòng ${index + 1}`}
                          variant="danger"
                          disabled={variants.length <= 1 || isSaving}
                          onClick={() => handleRemoveVariant(variant.uid)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Khối 3: Thông số kỹ thuật */}
        <div className="product-card">
          <div className="product-card__header">
            <div>
              <h2 className="product-card__title">Thông số kỹ thuật</h2>
              <p className="product-card__subtitle">
                Ghi các đặc điểm nổi bật để hiển thị trên trang chi tiết sản phẩm (ví dụ: Tên thông số &ldquo;Chất liệu khung&rdquo; — Giá trị &ldquo;Hợp kim nhôm 6061&rdquo;, hoặc &ldquo;Hệ thống phanh&rdquo; — &ldquo;Phanh đĩa dầu&rdquo;).
              </p>
            </div>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={handleAddSpec}
              disabled={isSaving}
            >
              + Thêm thông số
            </button>
          </div>

          {fieldErrors.specifications && <p className="admin-field__error">{fieldErrors.specifications}</p>}
          {specs.length === 0 ? (
            <p className="product-card__subtitle">
              Chưa có thông số kỹ thuật. Bấm "+ Thêm thông số" để thêm (ví dụ: Khung, Phuộc, Phanh...).
            </p>
          ) : (
            <div className="product-spec-table-wrap">
              <table className="product-subtable product-spec-table">
                <thead>
                  <tr>
                    <th className="product-spec-table__col-label">Tên thông số</th>
                    <th className="product-spec-table__col-value">Giá trị</th>
                    <th className="product-spec-table__col-action admin-data-table__actions">
                      Xóa
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {specs.map((row, index) => (
                    <tr key={row.uid}>
                      <td>
                        <input
                          type="text"
                          className="admin-field__input product-cell-input"
                          aria-label={`Tên thông số dòng ${index + 1}`}
                          aria-invalid={Boolean(fieldErrors[`specifications.${index}.label`])}
                          value={row.label}
                          onChange={(event) =>
                            handleUpdateSpec(row.uid, 'label', event.target.value)
                          }
                          placeholder="Ví dụ: Chất liệu khung"
                          disabled={isSaving}
                        />
                        {fieldErrors[`specifications.${index}.label`] && (
                          <p className="admin-field__error">{fieldErrors[`specifications.${index}.label`]}</p>
                        )}
                      </td>
                      <td>
                        <input
                          type="text"
                          className="admin-field__input product-cell-input"
                          aria-label={`Giá trị thông số dòng ${index + 1}`}
                          aria-invalid={Boolean(fieldErrors[`specifications.${index}.value`])}
                          value={row.value}
                          onChange={(event) =>
                            handleUpdateSpec(row.uid, 'value', event.target.value)
                          }
                          placeholder="Ví dụ: Hợp kim nhôm 6061"
                          disabled={isSaving}
                        />
                        {fieldErrors[`specifications.${index}.value`] && (
                          <p className="admin-field__error">{fieldErrors[`specifications.${index}.value`]}</p>
                        )}
                      </td>
                      <td className="admin-data-table__actions">
                        <AdminIconButton
                          icon="delete"
                          tooltip="Xóa thông số"
                          ariaLabel={`Xóa thông số dòng ${index + 1}`}
                          variant="danger"
                          disabled={isSaving}
                          onClick={() => handleRemoveSpec(row.uid)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </form>

      {/* Hộp thoại xác nhận xóa ảnh */}
      <ConfirmDeleteModal
        open={Boolean(deleteImageTarget)}
        title="Xác nhận xóa ảnh"
        message="Bạn có chắc muốn xóa ảnh này khỏi sản phẩm không?"
        cancelLabel="Hủy"
        confirmLabel="Xóa"
        confirmBusyLabel="Đang xóa..."
        confirmVariant="danger"
        isDeleting={isDeletingImage}
        onCancel={() => setDeleteImageTarget(null)}
        onConfirm={handleConfirmDeleteImage}
      />

      {/* Hộp thoại xác nhận bỏ thay đổi đang nhập dở */}
      <ConfirmDeleteModal
        open={Boolean(pendingNavPath)}
        title="Bỏ các thay đổi chưa lưu?"
        message="Bạn đang nhập dở thông tin sản phẩm. Nếu rời trang bây giờ, các thay đổi chưa lưu sẽ bị mất."
        cancelLabel="Tiếp tục nhập"
        confirmLabel="Bỏ thay đổi"
        confirmVariant="warning"
        onCancel={() => setPendingNavPath(null)}
        onConfirm={() => {
          const target = pendingNavPath;
          setPendingNavPath(null);
          skipLeaveGuardRef.current = true;
          if (target === location.pathname) {
            window.location.reload();
          } else {
            navigate(target);
          }
        }}
      />

      <AdminToast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'success' })}
      />
    </section>
  );
}

export default ProductFormPage;
