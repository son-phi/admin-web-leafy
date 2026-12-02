import { describe, expect, it } from 'vitest';
import {
  DiseaseSchema, SPECIES_FIELDS, isImagePath, SaveSpeciesInput, SpeciesSchema, fingerprint, requireAdmin, type Species,
} from '../shared/catalog';
import { PRODUCTION_PROJECT, validateEnvironment } from '../shared/environment';
import { normalizeSearch, searchPrefixes } from '../shared/normalize';
import { createRequire } from 'node:module';

const requireCjs = createRequire(import.meta.url);
const { checkArgs } = requireCjs('../functions/scripts/grant-admin.cjs') as {
  checkArgs: (argv: string[], env: Record<string, string | undefined>) => { project: string; uid: string; useEmulator: boolean };
};

export const species: Species = {
  commonName: 'Cây thử', scientificName: 'Testus plantus', aiLabel: 'test_plant',
  imageUrl: 'https://example.test/a.png', imagePath: 'species/a.png', description: 'Mô tả',
  lightNeed: 'MEDIUM', wateringCycleDays: 5, fertilizingCycleDays: 30,
  threshold: { soilMoistureMin: 30, soilMoistureMax: 60, temperatureMin: 18, temperatureMax: 30, airHumidityMin: 40, airHumidityMax: 80, lightMin: 100, lightMax: 1000 },
};

describe('authorization', () => {
  it('rejects unauthenticated and non-boolean claims', () => {
    expect(() => requireAdmin(undefined)).toThrow('unauthenticated');
    for (const admin of [false, 'true', 1, undefined]) expect(() => requireAdmin({ uid: 'u', token: { admin } })).toThrow('permission-denied');
    expect(requireAdmin({ uid: 'u', token: { admin: true } })).toBe('u');
  });
});

describe('catalog validation (whitelist)', () => {
  it('accepts a valid species and rejects unknown fields, bad URLs and empty names', () => {
    expect(SpeciesSchema.safeParse(species).success).toBe(true);
    for (const bad of [
      { ...species, role: 'admin' },
      { ...species, imageUrl: 'javascript:alert(1)' },
      { ...species, commonName: '  ' },
      { ...species, wateringCycleDays: 1.5 },
      { ...species, lightNeed: 'SUPER' },
    ]) expect(SpeciesSchema.safeParse(bad).success).toBe(false);
  });

  it('reports INVALID_THRESHOLD when min > max (ngoại lệ 7b)', () => {
    const result = SpeciesSchema.safeParse({ ...species, threshold: { ...species.threshold, temperatureMin: 40 } });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.message === 'INVALID_THRESHOLD')).toBe(true);
  });

  it('requires at least one affected species and rejects path-like ids', () => {
    const disease = {
      nameVi: 'Bệnh', scientificName: null, aiLabel: 'x', imageUrl: 'https://example.test/b.png', imagePath: '',
      affectedSpeciesIds: ['trau-ba'], causes: 'a', symptoms: 'b', treatmentMild: 'c', treatmentModerate: 'd', treatmentSevere: 'e', prevention: null,
    };
    expect(DiseaseSchema.safeParse(disease).success).toBe(true);
    expect(DiseaseSchema.safeParse({ ...disease, affectedSpeciesIds: [] }).success).toBe(false);
    expect(DiseaseSchema.safeParse({ ...disease, affectedSpeciesIds: ['../users/x'] }).success).toBe(false);
    expect(SaveSpeciesInput.safeParse({ id: 'users/abc', data: species }).success).toBe(false);
  });

  it('fingerprints business fields only, independent of key order', () => {
    const reversed = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).reverse());
    const reordered = { searchName: 'x', updatedAt: 1, updatedBy: 'u', ...reversed(species), threshold: reversed(species.threshold) };
    expect(fingerprint(SPECIES_FIELDS, reordered)).toBe(fingerprint(SPECIES_FIELDS, species));
    expect(fingerprint(SPECIES_FIELDS, { ...species, description: 'khác' })).not.toBe(fingerprint(SPECIES_FIELDS, species));
  });

  it('normalizes Vietnamese text and builds prefixes for several names', () => {
    expect(normalizeSearch('  Trầu   Bà Đỏ ')).toBe('trau ba do');
    expect(searchPrefixes('Lá', 'Ab')).toEqual(['l', 'la', 'a', 'ab']);
  });

  it('accepts image paths only inside the catalog folder', () => {
    expect(isImagePath('species', 'species/abc_1.webp')).toBe(true);
    for (const p of ['species/../users/x.png', 'diseases/a.png', 'species/a.gif', 'species/a', '/species/a.png']) expect(isImagePath('species', p)).toBe(false);
  });
});

describe('environment', () => {
  const env = { VITE_FIREBASE_PROJECT_ID: 'dev-only', VITE_DEV_PROJECT_ID: 'dev-only', VITE_FIREBASE_API_KEY: 'key', VITE_FIREBASE_AUTH_DOMAIN: 'domain', VITE_FIREBASE_APP_ID: 'app' };
  const prod = { ...env, VITE_FIREBASE_PROJECT_ID: PRODUCTION_PROJECT };
  it('requires explicit confirmation for production and rejects removed modes', () => {
    expect(() => validateEnvironment('production', prod)).toThrow('Chưa xác nhận');
    expect(validateEnvironment('production', { ...prod, VITE_CONFIRM_PRODUCTION: PRODUCTION_PROJECT }).kind).toBe('production');
    for (const mode of ['mock', 'emulator']) expect(() => validateEnvironment(mode, prod)).toThrow('Môi trường không hợp lệ');
  });
  it('fails closed for missing config or a dev config pointing to production', () => {
    expect(() => validateEnvironment('production', {})).toThrow('Thiếu cấu hình');
    expect(() => validateEnvironment('development', {})).toThrow();
    expect(() => validateEnvironment('development', { ...prod, VITE_DEV_PROJECT_ID: PRODUCTION_PROJECT })).toThrow();
    expect(validateEnvironment('development', env).kind).toBe('dev');
  });
});

describe('login (F0)', () => {
  it('maps Firebase Auth errors without leaking technical details', async () => {
    const { authErrorKey } = await import('../src/services/auth');
    expect(authErrorKey({ code: 'auth/invalid-credential' })).toBe('LOGIN_FAILED');
    expect(authErrorKey({ code: 'auth/user-not-found' })).toBe('LOGIN_FAILED');
    expect(authErrorKey({ code: 'auth/user-disabled' })).toBe('ACCOUNT_DISABLED');
    expect(authErrorKey({ code: 'auth/too-many-requests' })).toBe('TOO_MANY_ATTEMPTS');
    expect(authErrorKey(new Error('boom'))).toBe('LOGIN_FAILED');
  });
});

describe('grant-admin script arguments', () => {
  const emu = { FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' };
  it('requires confirmation and a matching dev project, blocks production', () => {
    expect(() => checkArgs(['dev-1', 'uid'], { ADMIN_DEV_PROJECT_ID: 'dev-1' })).toThrow();
    expect(() => checkArgs(['dev-1', 'uid', 'dev-2'], { ADMIN_DEV_PROJECT_ID: 'dev-1' })).toThrow();
    expect(() => checkArgs(['dev-1', 'uid', 'dev-1'], { ADMIN_DEV_PROJECT_ID: 'other' })).toThrow();
    expect(() => checkArgs([PRODUCTION_PROJECT, 'uid', PRODUCTION_PROJECT], { ADMIN_DEV_PROJECT_ID: PRODUCTION_PROJECT })).toThrow('Production');
    expect(checkArgs(['dev-1', 'uid', 'dev-1'], { ADMIN_DEV_PROJECT_ID: 'dev-1' })).toEqual({ project: 'dev-1', uid: 'uid', useEmulator: false });
  });
  it('refuses mixed emulator/cloud targets and demo projects outside the emulator', () => {
    expect(() => checkArgs(['dev-1', 'uid', 'dev-1'], { ADMIN_DEV_PROJECT_ID: 'dev-1', FIREBASE_AUTH_EMULATOR_HOST: 'x' })).toThrow();
    expect(() => checkArgs(['demo-a', 'uid', 'demo-a'], { ADMIN_DEV_PROJECT_ID: 'demo-a' })).toThrow('Emulator');
    expect(checkArgs(['demo-a', 'uid', 'demo-a'], { ADMIN_DEV_PROJECT_ID: 'demo-a', ...emu }).useEmulator).toBe(true);
  });
});
