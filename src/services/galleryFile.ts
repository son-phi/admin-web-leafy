// Chuẩn bị ảnh trước khi gửi cho function speciesImages: kiểm tra loại, thu nhỏ ảnh quá lớn, mã hóa base64.
import { GALLERY_INPUT_TYPES, MAX_GALLERY_UPLOAD_BYTES } from '../../shared/gallery';
import { AppError } from '../utils/messages';

/** Ảnh đầu vào tối đa người dùng chọn (ảnh lớn hơn ngưỡng gửi sẽ được thu nhỏ trong trình duyệt). */
export const MAX_GALLERY_PICK_BYTES = 30 * 1024 * 1024;
const RESIZE_MAX_PX = 2560;

export type GalleryInputType = (typeof GALLERY_INPUT_TYPES)[number];
export type PreparedImage = { contentType: GalleryInputType; data: string };

export const isGalleryFile = (file: File) =>
  (GALLERY_INPUT_TYPES as readonly string[]).includes(file.type) && file.size > 0 && file.size <= MAX_GALLERY_PICK_BYTES;

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, RESIZE_MAX_PX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob) throw new AppError('IMAGE_TOO_LARGE');
  return blob;
}

export async function prepareGalleryFile(file: File): Promise<PreparedImage> {
  if (!isGalleryFile(file)) throw new AppError('INVALID_IMAGE');
  let blob: Blob = file;
  let contentType = file.type as GalleryInputType;
  if (file.size > MAX_GALLERY_UPLOAD_BYTES) {
    try { blob = await shrink(file); } catch { throw new AppError('IMAGE_TOO_LARGE'); }
    contentType = 'image/jpeg';
    if (blob.size > MAX_GALLERY_UPLOAD_BYTES) throw new AppError('IMAGE_TOO_LARGE');
  }
  return { contentType, data: toBase64(await blob.arrayBuffer()) };
}
