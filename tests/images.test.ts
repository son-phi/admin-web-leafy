import { describe, expect, it } from 'vitest';
import { canSaveImage, catalogImageUrls, isGalleryManaged } from '../shared/catalog';

describe('tương thích ảnh danh mục với production', () => {
  it('ưu tiên ảnh bìa bộ ảnh Android, rồi imageUrl; bỏ qua giá trị không phải http(s)', () => {
    const gallery = { imageUrl: 'https://x.test/old.png', coverImage: { displayUrl: 'https://x.test/d.webp', thumbnailUrl: 'https://x.test/t.webp' }, imageSchemaVersion: 1 };
    expect(catalogImageUrls(gallery)).toEqual({ thumbnailUrl: 'https://x.test/t.webp', displayUrl: 'https://x.test/d.webp' });
    expect(catalogImageUrls({ imageUrl: 'https://x.test/a.png' })).toEqual({ thumbnailUrl: 'https://x.test/a.png', displayUrl: 'https://x.test/a.png' });
    expect(catalogImageUrls({ imageUrl: null })).toEqual({ thumbnailUrl: null, displayUrl: null });
    expect(catalogImageUrls({ imageUrl: 'gs://bucket/a.png', coverImage: { displayUrl: 42 } })).toEqual({ thumbnailUrl: null, displayUrl: null });
    expect(catalogImageUrls({ coverImage: { thumbnailUrl: 'https://x.test/t.webp' } })).toEqual({ thumbnailUrl: 'https://x.test/t.webp', displayUrl: 'https://x.test/t.webp' });
    expect(isGalleryManaged(gallery)).toBe(true);
    expect(isGalleryManaged({ imageUrl: null })).toBe(false);
  });

  it('giữ nguyên ảnh cũ của Android, cho bỏ ảnh, không cho thay bộ ảnh', () => {
    const legacy = { imageUrl: 'https://x.test/a.png', imagePath: 'species/android_a.png' };
    expect(canSaveImage('species', { ...legacy }, legacy)).toBe(true);
    expect(canSaveImage('species', { imageUrl: null, imagePath: '' }, legacy)).toBe(true);
    const gallery = { imageUrl: 'https://x.test/d.webp', imagePath: 'species/s1/images/cover/display.webp', coverImage: {}, imageSchemaVersion: 1 };
    expect(canSaveImage('species', { imageUrl: gallery.imageUrl, imagePath: gallery.imagePath }, gallery)).toBe(true);
    expect(canSaveImage('species', { imageUrl: null, imagePath: '' }, gallery)).toBe(false);
    expect(canSaveImage('species', { imageUrl: 'https://x.test/n.png', imagePath: 'species/admin_n.png' }, gallery)).toBe(false);
    expect(canSaveImage('species', { imageUrl: 'https://x.test/n.png', imagePath: gallery.imagePath })).toBe(false); // không giả mạo đường dẫn bộ ảnh
  });
});

describe('ID loài cây theo quy ước production', () => {
  it('lấy slug từ mã nhãn AI, bỏ phần trong ngoặc', async () => {
    const { speciesIdFromLabel } = await import('../shared/catalog');
    expect(speciesIdFromLabel('African Violet (Saintpaulia ionantha)')).toBe('african-violet');
    expect(speciesIdFromLabel('Aloe Vera')).toBe('aloe-vera');
    expect(speciesIdFromLabel('Monstera Deliciosa')).toBe('monstera-deliciosa');
    expect(speciesIdFromLabel('Trầu bà Đỏ')).toBe('trau-ba-do');
    expect(speciesIdFromLabel('ZZ  Plant!')).toBe('zz-plant');
    expect(speciesIdFromLabel('(chỉ ngoặc)')).toBe('');
  });
});
