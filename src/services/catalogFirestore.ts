import type { Auth } from 'firebase/auth';
import {
  collection, doc, getDocs, limit, query, runTransaction, serverTimestamp, where, type Firestore,
} from 'firebase/firestore';
import {
  DISEASE_FIELDS, SPECIES_FIELDS, SaveDiseaseInput, SaveSpeciesInput, fingerprint, canSaveImage, isAdminOwnedImage,
  type ImageFolder, type SaveDiseaseRequest, type SaveSpeciesRequest,
} from '../../shared/catalog';
import { PRODUCTION_PROJECT } from '../../shared/environment';
import { normalizeSearch, searchPrefixes } from '../../shared/normalize';
import { AppError, toAppError } from '../utils/messages';
import type { StorageService } from './storage';

/** Dev/emulator: catalogue writes use Web SDK + Rules, without a callable dependency.
 * Name uniqueness is a bounded preflight query (not an atomic uniqueness constraint).
 * Disease label uniqueness IS enforced by its deterministic document ID.
 */
export function createFirestoreCatalogWrites(db: Firestore, auth: Auth, storage: StorageService) {
  async function save(folder: ImageFolder, raw: SaveSpeciesRequest | SaveDiseaseRequest) {
    if (db.app.options.projectId === PRODUCTION_PROJECT) throw new AppError('BACKEND_NOT_ALLOWED');
    const user = auth.currentUser;
    if (!user || (await user.getIdTokenResult()).claims.admin !== true) throw new AppError('PERMISSION_DENIED');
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
    const target = input.id ? doc(col, input.id) : folder === 'diseases' ? doc(col, data.aiLabel) : doc(col);
    const fields = folder === 'species' ? SPECIES_FIELDS : DISEASE_FIELDS;
    let previousImage = '';
    await runTransaction(db, async (tx) => {
      const old = await tx.get(target);
      if (input.id) {
        if (!old.exists()) throw new AppError('NOT_FOUND');
        if (folder === 'diseases' && old.get('aiLabel') !== data.aiLabel) throw new AppError('DISEASE_LABEL_IMMUTABLE');
        if (input.fingerprint !== fingerprint(fields, old.data())) throw new AppError('CONFLICT');
        previousImage = String(old.get('imagePath') ?? '');
      } else if (old.exists()) throw new AppError('DISEASE_EXISTS');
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
  return {
    saveSpecies: (input: SaveSpeciesRequest) => save('species', input).catch((e) => { throw toAppError(e, 'UPDATE_FAILED'); }),
    saveDisease: (input: SaveDiseaseRequest) => save('diseases', input).catch((e) => { throw toAppError(e, 'UPDATE_FAILED'); }),
  };
}
