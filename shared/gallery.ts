// Bộ ảnh loài cây (imageSchemaVersion 2) – cùng cấu trúc dữ liệu đang có trên production:
//   Firestore: species/{speciesId}/images/{imageId}  (+ coverImage, coverImageId, imageCount trên species)
//   Storage:   species/{speciesId}/{imageId}/v1/{original.bin, display.webp, thumb.webp}
import { z } from 'zod';

/** Số ảnh tối thiểu khi THÊM loài mới. Sửa loài cũ chỉ cảnh báo khi thiếu. */
export const MIN_SPECIES_IMAGES = 15;
export const GALLERY_SCHEMA_VERSION = 2;
/** Ảnh gốc gửi lên function (sau khi web thu nhỏ nếu cần). Callable giới hạn ~10 MB/yêu cầu kể cả base64. */
export const MAX_GALLERY_UPLOAD_BYTES = 6 * 1024 * 1024;
export const GALLERY_INPUT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Kích thước cạnh dài tối đa của ảnh hiển thị / ảnh nhỏ. */
export const DISPLAY_MAX_PX = 1920;
export const THUMB_MAX_PX = 480;

const speciesId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const imageId = z.string().regex(/^[0-9a-f]{24}$/);

export const SpeciesImagesInput = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('upload'),
    speciesId,
    contentType: z.enum(GALLERY_INPUT_TYPES),
    /** Ảnh gốc mã hóa base64. */
    data: z.string().min(1).max(Math.ceil((MAX_GALLERY_UPLOAD_BYTES * 4) / 3) + 4),
    setCover: z.boolean().optional(),
  }).strict(),
  z.object({ action: z.literal('delete'), speciesId, imageId }).strict(),
  z.object({ action: z.literal('setCover'), speciesId, imageId }).strict(),
]);
export type SpeciesImagesRequest = z.infer<typeof SpeciesImagesInput>;
export type SpeciesImagesResult = { imageId: string; imageCount: number; duplicate?: boolean };

/** ID ảnh = 24 ký tự hex đầu của SHA-256 ảnh gốc (cùng ảnh → cùng ID, không tải trùng). */
export const imageIdFromHash = (sha256Hex: string) => sha256Hex.slice(0, 24);

export function galleryPaths(species: string, image: string) {
  const storagePath = `species/${species}/${image}/v1`;
  return {
    storagePath,
    original: `${storagePath}/original.bin`,
    display: `${storagePath}/display.webp`,
    thumb: `${storagePath}/thumb.webp`,
  };
}

/** Chỉ cho phép xóa đúng thư mục ảnh của loài (chặn đường dẫn tùy ý). */
export function isGalleryStoragePath(species: string, path: unknown): path is string {
  return typeof path === 'string' && new RegExp(`^species/${species.replace(/[^A-Za-z0-9_-]/g, '')}/[0-9a-f]{24}/v1$`).test(path);
}

/** Link tải có token (dạng Firebase Storage dùng trên production; ảnh không public). */
export function downloadUrl(bucket: string, path: string, token: string): string {
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

export type GalleryImageDoc = { displayUrl: string; thumbnailUrl: string; storagePath: string };

/** Các trường ảnh bìa ghi lên species/{id} – đồng bộ cả kiểu ảnh đơn cũ (imageUrl/imagePath) để app cũ vẫn đọc được. */
export function coverFields(image: string, doc: GalleryImageDoc) {
  return {
    coverImage: { displayUrl: doc.displayUrl, thumbnailUrl: doc.thumbnailUrl },
    coverImageId: image,
    imagePath: `${doc.storagePath}/display.webp`,
    imageUrl: doc.displayUrl,
    imageSchemaVersion: GALLERY_SCHEMA_VERSION,
  };
}
