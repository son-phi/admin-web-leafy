import { createFirebaseLockLogRepository } from '../entities/AccountLockLogRepository';
import { createFirebaseDiseaseRepository } from '../entities/DiseaseRepository';
import { createFirebaseIotNameRepository } from '../entities/IotNameRepository';
import { createFirebaseSpeciesRepository } from '../entities/SpeciesRepository';
import { createFirebaseDeviceStat } from '../entities/stats/DeviceStat';
import { createFirebasePlantStat } from '../entities/stats/PlantStat';
import { createFirebaseUserStat } from '../entities/stats/UserStat';
import { createFirebaseUserRepository } from '../entities/UserRepository';
import { FUNCTIONS_ENABLED } from '../utils/features';
import { AppError } from '../utils/messages';
import { createFirebaseAuth } from './auth';
import type { Backend } from './backend';
import { createFirebaseCallables, type Callables } from './callables';
import { createFirestoreCatalogWrites } from './catalogFirestore';
import { auth, db, functions, storage } from './firebase';
import { iotAdmin, iotAdminConfigured } from './iotAdmin';
import { createFirebaseStorage } from './storage';

/**
 * Thêm/sửa/xóa loài cây và bệnh cây: ghi trực tiếp Firestore bằng Web SDK (Rules cho admin ghi danh mục).
 * Khóa/mở khóa tài khoản và đọc thông tin Auth BẮT BUỘC qua Cloud Functions (cần Admin SDK);
 * khi chưa triển khai Functions (VITE_ENABLE_FUNCTIONS khác 'true') báo rõ thay vì gọi một hàm không tồn tại.
 */
export function createFirebaseBackend(): Backend {
  const storageService = createFirebaseStorage(storage);
  const remote = createFirebaseCallables(functions);
  const needsFunctions = async (): Promise<never> => { throw new AppError('FUNCTIONS_REQUIRED'); };
  const speciesImages = FUNCTIONS_ENABLED ? remote.speciesImages : needsFunctions;
  const callables: Callables = {
    ...createFirestoreCatalogWrites(db, auth, storageService, speciesImages),
    setAccountStatus: FUNCTIONS_ENABLED ? remote.setAccountStatus : needsFunctions,
    getUserAuthInfo: FUNCTIONS_ENABLED ? remote.getUserAuthInfo : needsFunctions,
    speciesImages,
    deleteIotDevice: FUNCTIONS_ENABLED ? remote.deleteIotDevice : needsFunctions,
  };
  return {
    auth: createFirebaseAuth(auth),
    callables,
    storage: storageService,
    species: createFirebaseSpeciesRepository(db),
    diseases: createFirebaseDiseaseRepository(db),
    users: createFirebaseUserRepository(db),
    lockLogs: createFirebaseLockLogRepository(db),
    userStat: createFirebaseUserStat(db),
    plantStat: createFirebasePlantStat(db),
    iotNames: createFirebaseIotNameRepository(db),
    // Trạng thái online lấy qua backend IoT (Rules production không cho admin đọc iotShadows).
    deviceStat: createFirebaseDeviceStat(db, async (id) => (iotAdminConfigured ? (await iotAdmin.detail(id)).status : null)),
  };
}
