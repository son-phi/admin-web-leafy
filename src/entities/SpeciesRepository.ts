// Entity: loài cây – collection `species` (D1).
import {
  collection, collectionGroup, doc, getCountFromServer, getDoc, getDocs, limit, orderBy, query, where, type Firestore,
} from 'firebase/firestore';
import { SPECIES_FIELDS, catalogImageUrls, fingerprint, isGalleryManaged, pickFields, type Species } from '../../shared/catalog';
import { fetchPage } from './firestore';
import type { Page, PageRequest } from './types';

export type SpeciesRecord = {
  id: string; data: Species; fingerprint: string;
  /** Có bộ ảnh Android (coverImage): admin không thay/xóa ảnh. */
  galleryManaged?: boolean;
  /** URL hiển thị (ưu tiên ảnh bìa bộ ảnh, sau đó imageUrl). */
  thumbnailUrl: string | null; displayUrl: string | null;
  coverImageId: string | null; imageCount: number;
};
export type SpeciesOption = { id: string; commonName: string };
/** Một ảnh trong bộ ảnh species/{id}/images. */
export type GalleryImage = { id: string; thumbnailUrl: string; displayUrl: string; sortOrder: number };

export interface SpeciesRepository {
  /** Tìm tiền tố theo tên thông thường hoặc tên khoa học (bước 3). */
  getAllSpecies(request: PageRequest): Promise<Page<SpeciesRecord>>;
  getSpeciesById(id: string): Promise<SpeciesRecord | null>;
  /** Danh sách gọn (id, tên) cho bộ chọn loài; danh mục có giới hạn nên tải tối đa 500. */
  getSpeciesList(): Promise<SpeciesOption[]>;
  countSpecies(): Promise<number>;
  /** Số cây người dùng đang trồng thuộc loài (collection group `plants`, đếm bằng aggregation). */
  countPlantsBySpecies(id: string): Promise<number>;
  /** Bộ ảnh của loài, theo sortOrder. */
  getImages(id: string): Promise<GalleryImage[]>;
}

const toRecord = (id: string, raw: Record<string, unknown>): SpeciesRecord => ({
  id, galleryManaged: isGalleryManaged(raw), ...catalogImageUrls(raw),
  coverImageId: typeof raw.coverImageId === 'string' ? raw.coverImageId : null,
  imageCount: typeof raw.imageCount === 'number' ? raw.imageCount : 0,
  data: pickFields<Species>(SPECIES_FIELDS, raw), fingerprint: fingerprint(SPECIES_FIELDS, raw),
});

export function createFirebaseSpeciesRepository(db: Firestore): SpeciesRepository {
  return {
    async getAllSpecies(request) {
      const page = await fetchPage(db, 'species', request, { prefixArrayField: 'searchPrefixes' });
      return { items: page.docs.map((d) => toRecord(d.id, d.data())), cursor: page.cursor, more: page.more };
    },
    async getSpeciesById(id) {
      const snap = await getDoc(doc(db, 'species', id));
      return snap.exists() ? toRecord(snap.id, snap.data()) : null;
    },
    async getSpeciesList() {
      const snap = await getDocs(query(collection(db, 'species'), orderBy('searchName'), limit(500)));
      return snap.docs.map((d) => ({ id: d.id, commonName: String(d.get('commonName') ?? d.id) }));
    },
    async countSpecies() {
      return (await getCountFromServer(collection(db, 'species'))).data().count;
    },
    async countPlantsBySpecies(id) {
      return (await getCountFromServer(query(collectionGroup(db, 'plants'), where('speciesId', '==', id)))).data().count;
    },
    async getImages(id) {
      const snap = await getDocs(query(collection(db, 'species', id, 'images'), orderBy('sortOrder')));
      return snap.docs.map((d) => ({
        id: d.id, thumbnailUrl: String(d.get('thumbnailUrl') ?? ''), displayUrl: String(d.get('displayUrl') ?? ''),
        sortOrder: Number(d.get('sortOrder') ?? 0),
      }));
    },
  };
}
