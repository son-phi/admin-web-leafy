import type { Auth } from 'firebase/auth';
import {
  collection, collectionGroup, deleteDoc, doc, getCountFromServer, getDoc, getDocs, limit, query, runTransaction,
  serverTimestamp, where, type Firestore,
} from 'firebase/firestore';
import {
  DISEASE_FIELDS, DeleteInput, SPECIES_FIELDS, speciesIdFromLabel, SaveDiseaseInput, SaveSpeciesInput, fingerprint, canSaveImage, isAdminOwnedImage,
  type ImageFolder, type SaveDiseaseRequest, type SaveSpeciesRequest,
} from '../../shared/catalog';
import { normalizeSearch, searchPrefixes } from '../../shared/normalize';
import { AppError, toAppError } from '../utils/messages';
import type { Callables } from './callables';
import type { StorageService } from './storage';

/** Thêm/sửa/xóa danh mục bằng Web SDK + Security Rules (Rules cho phép admin ghi species/diseases),
 * không cần Cloud Functions.
 * Name uniqueness is a bounded preflight query (not an atomic uniqueness constraint).
 * Disease label uniqueness IS enforced by its deterministic document ID.
 */
export function createFirestoreCatalogWrites(
  db: Firestore, auth: Auth, storage: StorageService, speciesImages: Callables['speciesImages'],
) {
  async function requireAdminUser() {
    const user = auth.currentUser;
    if (!user || (await user.getIdTokenResult()).claims.admin !== true) throw new AppError('PERMISSION_DENIED');
    return user;
  }

  async function save(folder: ImageFolder, raw: SaveSpeciesRequest | SaveDiseaseRequest) {
    const user = await requireAdminUser();
    const parsed = (folder === 'species' ? SaveSpeciesInput : SaveDiseaseInput).safeParse(raw);
    if (!parsed.success) throw new AppError('INVALID_INPUT');
    const input = parsed.data;
    const data = input.data;
    if (folder === 'diseases' && input.id && input.id !== data.aiLabel) throw new AppError('DISEASE_LABEL_IMMUTABLE');
    const name = 'commonName' in data ? data.commonName : data.nameVi;
    const searchName = normalizeSearch(name);
    const col = collection(db, folder);
    // Does not download the catalogue. Query only potential duplicate records.
    for (const [field, value] of [['searchName', searchName], ['aiLabel', data.aiLabel]]) {
      const matches = await getDocs(query(col, where(field, '==', value), limit(2)));
      if (matches.docs.some((d) => d.id !== input.id)) {
        throw new AppError(folder === 'diseases' ? 'DISEASE_EXISTS' : field === 'aiLabel' ? 'LABEL_USED' : 'SPECIES_EXISTS');
      }
    }
    // ID theo quy ước production: bệnh = aiLabel; loài = slug của aiLabel (vd. "aloe-vera").
    const newId = folder === 'diseases' ? data.aiLabel : speciesIdFromLabel(data.aiLabel);
    if (!input.id && !newId) throw new AppError('INVALID_INPUT');
    const target = doc(col, input.id ?? newId);
    const fields = folder === 'species' ? SPECIES_FIELDS : DISEASE_FIELDS;
    let previousImage = '';
    await runTransaction(db, async (tx) => {
      const old = await tx.get(target);
      if (input.id) {
        if (!old.exists()) throw new AppError('NOT_FOUND');
        if (folder === 'diseases' && old.get('aiLabel') !== data.aiLabel) throw new AppError('DISEASE_LABEL_IMMUTABLE');
        if (input.fingerprint !== fingerprint(fields, old.data())) throw new AppError('CONFLICT');
        previousImage = String(old.get('imagePath') ?? '');
      } else if (old.exists()) throw new AppError(folder === 'diseases' ? 'DISEASE_EXISTS' : 'LABEL_USED');
      if ('affectedSpeciesIds' in data) {
        for (const id of data.affectedSpeciesIds) {
          if (!(await tx.get(doc(db, 'species', id))).exists()) throw new AppError('SPECIES_NOT_FOUND');
        }
      }
      if (!canSaveImage(folder, data, old.exists() ? old.data() : undefined)) throw new AppError('INVALID_IMAGE');
      const payload = {
        ...data, searchName,
        ...('commonName' in data ? { searchPrefixes: searchPrefixes(data.commonName, data.scientificName) } : {}),
        updatedAt: serverTimestamp(), updatedBy: user.uid,
      };
      // update preserves Android extensions such as plans and careGuide.
      if (input.id) tx.update(target, payload);
      else tx.set(target, { ...payload, createdAt: serverTimestamp() });
    });
    if (previousImage && previousImage !== data.imagePath && isAdminOwnedImage(folder, previousImage)) {
      await storage.discardImage(previousImage).catch(() => undefined);
    }
    return { id: target.id };
  }
  /**
   * Xóa loài cây (18a): chặn khi còn cây người dùng trồng hoặc bệnh cây còn tham chiếu.
   * Bộ ảnh (species/{id}/images + file Storage) được xóa từng ảnh qua function trước, để không để lại ảnh mồ côi.
   */
  async function removeSpecies(raw: { id: string }) {
    await requireAdminUser();
    const { id } = DeleteInput.parse(raw);
    const target = doc(db, 'species', id);
    const snap = await getDoc(target);
    if (!snap.exists()) throw new AppError('NOT_FOUND');
    const plants = await getCountFromServer(query(collectionGroup(db, 'plants'), where('speciesId', '==', id)));
    if (plants.data().count > 0) throw new AppError('SPECIES_IN_USE');
    const diseases = await getDocs(query(collection(db, 'diseases'), where('affectedSpeciesIds', 'array-contains', id), limit(1)));
    if (!diseases.empty) throw new AppError('SPECIES_USED_BY_DISEASE');
    const images = await getDocs(collection(db, 'species', id, 'images'));
    for (const image of images.docs) await speciesImages({ action: 'delete', speciesId: id, imageId: image.id });
    const imagePath = String(snap.get('imagePath') ?? '');
    await deleteDoc(target);
    if (isAdminOwnedImage('species', imagePath)) await storage.discardImage(imagePath).catch(() => undefined);
  }

  /** Xóa bệnh cây: không sửa các lượt chẩn đoán cũ (kịch bản 2.2.5.4 bước 14). */
  async function removeDisease(raw: { id: string }) {
    await requireAdminUser();
    const { id } = DeleteInput.parse(raw);
    const target = doc(db, 'diseases', id);
    const snap = await getDoc(target);
    if (!snap.exists()) throw new AppError('NOT_FOUND');
    const imagePath = String(snap.get('imagePath') ?? '');
    await deleteDoc(target);
    if (isAdminOwnedImage('diseases', imagePath)) await storage.discardImage(imagePath).catch(() => undefined);
  }

  return {
    deleteSpecies: (input: { id: string }) => removeSpecies(input).catch((e) => { throw toAppError(e, 'UPDATE_FAILED'); }),
    deleteDisease: (input: { id: string }) => removeDisease(input).catch((e) => { throw toAppError(e, 'UPDATE_FAILED'); }),
    saveSpecies: (input: SaveSpeciesRequest) => save('species', input).catch((e) => { throw toAppError(e, 'UPDATE_FAILED'); }),
    saveDisease: (input: SaveDiseaseRequest) => save('diseases', input).catch((e) => { throw toAppError(e, 'UPDATE_FAILED'); }),
  };
}
