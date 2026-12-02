import { describe, expect, it } from 'vitest';
import {
  MIN_SPECIES_IMAGES, SpeciesImagesInput, coverFields, downloadUrl, galleryPaths, imageIdFromHash, isGalleryStoragePath,
} from '../shared/gallery';
import { createSpeciesController } from '../src/controllers/SpeciesController';
import { isGalleryFile } from '../src/services/galleryFile';
import { ValidationError } from '../src/utils/validation';

const HASH = 'a86a631501f3f9ef490634b4';

describe('bộ ảnh loài cây – cấu trúc giống production', () => {
  it('tạo đúng đường dẫn Storage species/<slug>/<hash>/v1/*', () => {
    expect(imageIdFromHash(`${HASH}ffffffffffffffffffffffffffffffffffffffff`)).toBe(HASH);
    expect(galleryPaths('aloe-vera', HASH)).toEqual({
      storagePath: `species/aloe-vera/${HASH}/v1`,
      original: `species/aloe-vera/${HASH}/v1/original.bin`,
      display: `species/aloe-vera/${HASH}/v1/display.webp`,
      thumb: `species/aloe-vera/${HASH}/v1/thumb.webp`,
    });
    expect(downloadUrl('b.app', `species/aloe-vera/${HASH}/v1/thumb.webp`, 't1'))
      .toBe(`https://firebasestorage.googleapis.com/v0/b/b.app/o/species%2Faloe-vera%2F${HASH}%2Fv1%2Fthumb.webp?alt=media&token=t1`);
  });

  it('chỉ cho xóa đúng thư mục ảnh của loài', () => {
    expect(isGalleryStoragePath('aloe-vera', `species/aloe-vera/${HASH}/v1`)).toBe(true);
    expect(isGalleryStoragePath('aloe-vera', `species/tulip/${HASH}/v1`)).toBe(false);
    expect(isGalleryStoragePath('aloe-vera', 'species/aloe-vera')).toBe(false);
    expect(isGalleryStoragePath('aloe-vera', `species/aloe-vera/${HASH}/v1/../../x`)).toBe(false);
  });

  it('ảnh bìa ghi cả coverImage lẫn imageUrl/imagePath như dữ liệu hiện có', () => {
    const doc = { displayUrl: 'https://d', thumbnailUrl: 'https://t', storagePath: `species/aloe-vera/${HASH}/v1` };
    expect(coverFields(HASH, doc)).toEqual({
      coverImage: { displayUrl: 'https://d', thumbnailUrl: 'https://t' }, coverImageId: HASH,
      imagePath: `species/aloe-vera/${HASH}/v1/display.webp`, imageUrl: 'https://d', imageSchemaVersion: 2,
    });
  });

  it('validate yêu cầu gửi function', () => {
    expect(SpeciesImagesInput.safeParse({ action: 'delete', speciesId: 'aloe-vera', imageId: HASH }).success).toBe(true);
    expect(SpeciesImagesInput.safeParse({ action: 'delete', speciesId: 'aloe-vera', imageId: '../x' }).success).toBe(false);
    expect(SpeciesImagesInput.safeParse({ action: 'upload', speciesId: 'a', contentType: 'image/gif', data: 'AA==' }).success).toBe(false);
  });
});

const file = (name = 'a.jpg', type = 'image/jpeg') => new File([new Uint8Array([1, 2, 3])], name, { type });
const raw = {
  commonName: 'Cây thử', scientificName: 'Testus', aiLabel: 'Test Plant', imageUrl: '', imagePath: '', description: 'Mô tả',
  lightNeed: 'LOW', wateringCycleDays: 7, fertilizingCycleDays: 30,
  threshold: { soilMoistureMin: 1, soilMoistureMax: 2, temperatureMin: 1, temperatureMax: 2, airHumidityMin: 1, airHumidityMax: 2, lightMin: 1, lightMax: 2 },
};

function setup() {
  const calls: string[] = [];
  const callables = {
    saveSpecies: async () => { calls.push('save'); return { id: 'test-plant' }; },
    speciesImages: async (input: { action: string }) => { calls.push(input.action); return { imageId: HASH, imageCount: 1 }; },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { calls, controller: createSpeciesController({} as any, callables as any) };
}

describe('thêm loài cây cần tối thiểu 15 ảnh', () => {
  it('chặn khi thiếu ảnh và không ghi gì', async () => {
    const { calls, controller } = setup();
    const plan = { add: Array.from({ length: MIN_SPECIES_IMAGES - 1 }, () => file()), remove: [], cover: null };
    const error = await controller.addSpecies(raw, plan).catch((e) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).fields.images).toBe('Loài cây mới cần ít nhất 15 ảnh');
    expect(calls).toEqual([]);
  });

  it('chặn tệp không phải ảnh', () => {
    expect(isGalleryFile(file('a.gif', 'image/gif'))).toBe(false);
    expect(isGalleryFile(file())).toBe(true);
  });

  it('sửa loài cũ ít ảnh vẫn lưu được (chỉ cảnh báo)', async () => {
    const { calls, controller } = setup();
    await controller.updateSpecies('aloe-vera', raw, 'fp', { add: [], remove: [], cover: null }, { coverImageId: HASH, imageCount: 1 });
    expect(calls).toEqual(['save']);
  });
});
