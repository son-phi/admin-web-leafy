// Control: quản lý loài cây (kịch bản 2.2.5.3, biểu đồ 2.3.2.3).
import { SpeciesSchema } from '../../shared/catalog';
import { MIN_SPECIES_IMAGES } from '../../shared/gallery';
import type { SpeciesRepository } from '../entities/SpeciesRepository';
import type { PageRequest } from '../entities/types';
import type { Callables } from '../services/callables';
import { isGalleryFile, prepareGalleryFile } from '../services/galleryFile';
import { AppError, MSG, toAppError } from '../utils/messages';
import { ValidationError, validate } from '../utils/validation';

/**
 * Thay đổi bộ ảnh trong một lần lưu.
 * cover: ảnh bìa là ảnh đang có (`existing`) hoặc ảnh mới thứ `added` trong `add`; null = giữ nguyên / tự chọn ảnh đầu.
 */
export type GalleryPlan = {
  add: File[];
  remove: string[];
  cover: { existing: string } | { added: number } | null;
};
export type GalleryProgress = (done: number, total: number) => void;

const rethrowWrite = (error: unknown): never => {
  if (error instanceof ValidationError) throw error;
  throw toAppError(error, 'UPDATE_FAILED');
};

/** Validate thông tin loài + bộ ảnh cùng lúc để biểu mẫu báo đủ lỗi một lần. */
function validateAll(raw: Record<string, unknown>, plan: GalleryPlan, remaining: number, isNew: boolean) {
  let fields: Record<string, string> = {};
  let key: ValidationError['key'];
  try {
    validate(SpeciesSchema, raw);
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    ({ fields, key } = e);
  }
  if (plan.add.some((f) => !isGalleryFile(f))) fields = { ...fields, images: MSG.INVALID_IMAGE };
  else if (isNew && remaining + plan.add.length < MIN_SPECIES_IMAGES) fields = { ...fields, images: MSG.SPECIES_MIN_IMAGES };
  if (key || Object.keys(fields).length) throw new ValidationError(fields, key);
  return validate(SpeciesSchema, raw);
}

export function createSpeciesController(species: SpeciesRepository, callables: Callables) {
  /** Xóa → tải lên (tuần tự, báo tiến độ) → đặt ảnh bìa. Lỗi giữa chừng: thông tin loài đã lưu, báo thiếu ảnh. */
  async function applyGallery(id: string, plan: GalleryPlan, currentCover: string | null, onProgress?: GalleryProgress) {
    const total = plan.remove.length + plan.add.length;
    let done = 0;
    onProgress?.(done, total);
    try {
      for (const imageId of plan.remove) {
        await callables.speciesImages({ action: 'delete', speciesId: id, imageId });
        onProgress?.(++done, total);
      }
      for (const [index, file] of plan.add.entries()) {
        const image = await prepareGalleryFile(file);
        const setCover = plan.cover !== null && 'added' in plan.cover && plan.cover.added === index;
        await callables.speciesImages({ action: 'upload', speciesId: id, ...image, setCover });
        onProgress?.(++done, total);
      }
      if (plan.cover && 'existing' in plan.cover && plan.cover.existing !== currentCover && !plan.remove.includes(plan.cover.existing)) {
        await callables.speciesImages({ action: 'setCover', speciesId: id, imageId: plan.cover.existing });
      }
    } catch (error) {
      const cause = toAppError(error, 'UPDATE_FAILED');
      throw cause.key === 'FUNCTIONS_REQUIRED' || cause.key === 'PERMISSION_DENIED' ? cause : new AppError('IMAGE_UPLOAD_INCOMPLETE');
    }
  }

  return {
    async getAllSpecies(request: PageRequest) {
      try { return await species.getAllSpecies(request); } catch (e) { throw toAppError(e, 'LOAD_FAILED'); }
    },
    async getSpeciesById(id: string) {
      try { return await species.getSpeciesById(id); } catch (e) { throw toAppError(e, 'LOAD_FAILED'); }
    },
    async getImages(id: string) {
      try { return await species.getImages(id); } catch (e) { throw toAppError(e, 'LOAD_FAILED'); }
    },
    /** Số cây đang trồng theo từng loài trên trang hiện tại (đếm song song, lỗi riêng lẻ hiển thị "—"). */
    async countPlantsBySpecies(ids: string[]): Promise<Record<string, number | null>> {
      const entries = await Promise.all(ids.map(async (id) => [id, await species.countPlantsBySpecies(id).catch(() => null)] as const));
      return Object.fromEntries(entries);
    },
    /** Thêm loài: bắt buộc ≥ MIN_SPECIES_IMAGES ảnh; lưu thông tin trước rồi tải từng ảnh vào bộ ảnh. */
    async addSpecies(raw: Record<string, unknown>, plan: GalleryPlan, onProgress?: GalleryProgress) {
      const data = validateAll({ ...raw, imageUrl: null, imagePath: '' }, plan, 0, true);
      const { id } = await callables.saveSpecies({ data }).catch(rethrowWrite);
      await applyGallery(id, { ...plan, remove: [] }, null, onProgress);
      return id;
    },
    /** Sửa loài: không bắt buộc đủ ảnh (loài cũ), chỉ cảnh báo ở giao diện. */
    async updateSpecies(
      id: string, raw: Record<string, unknown>, fingerprint: string, plan: GalleryPlan,
      current: { coverImageId: string | null; imageCount: number }, onProgress?: GalleryProgress,
    ) {
      const data = validateAll(raw, plan, current.imageCount - plan.remove.length, false);
      await callables.saveSpecies({ id, data, fingerprint }).catch(rethrowWrite);
      await applyGallery(id, plan, current.coverImageId, onProgress);
    },
    /** Bước 15–18: xác nhận ở giao diện → deleteSpecies; còn cây tham chiếu → SPECIES_IN_USE (18a). */
    async deleteSpecies(id: string) {
      try { await callables.deleteSpecies({ id }); } catch (e) { throw toAppError(e, 'UPDATE_FAILED'); }
      return MSG.SPECIES_DELETED;
    },
  };
}

export type SpeciesController = ReturnType<typeof createSpeciesController>;
