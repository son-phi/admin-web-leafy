// Backend duy nhất: Firebase (dev hoặc production theo mode build).
import type { AccountLockLogRepository } from '../entities/AccountLockLogRepository';
import type { DiseaseRepository } from '../entities/DiseaseRepository';
import type { IotNameRepository } from '../entities/IotNameRepository';
import type { SpeciesRepository } from '../entities/SpeciesRepository';
import type { DeviceStat } from '../entities/stats/DeviceStat';
import type { PlantStat } from '../entities/stats/PlantStat';
import type { UserStat } from '../entities/stats/UserStat';
import type { UserRepository } from '../entities/UserRepository';
import type { AuthService } from './auth';
import type { Callables } from './callables';
import type { StorageService } from './storage';

export type Backend = {
  auth: AuthService;
  callables: Callables;
  storage: StorageService;
  species: SpeciesRepository;
  diseases: DiseaseRepository;
  users: UserRepository;
  lockLogs: AccountLockLogRepository;
  userStat: UserStat;
  plantStat: PlantStat;
  deviceStat: DeviceStat;
  iotNames: IotNameRepository;
};

import { createFirebaseBackend } from './backendFirebase';

export const backend: Backend = createFirebaseBackend();
