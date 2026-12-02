// Kiểm tra Security Rules thật trên Emulator (ADMIN_SPEC mục 7, B8).
// Chạy bằng `npm run test:emulator`; tự bỏ qua khi không có emulator.
import { readFileSync } from 'node:fs';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { ref as rtdbRef, get as rtdbGet, set as rtdbSet } from 'firebase/database';
import { getBytes, ref as storageRef, uploadBytes } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, it, expect } from 'vitest';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { createFirestoreCatalogWrites } from '../../src/services/catalogFirestore';
import { SPECIES_FIELDS, pickFields, type Species, DISEASE_FIELDS, fingerprint } from '../../shared/catalog';

import { createFirebaseDeviceStat } from '../../src/entities/stats/DeviceStat';
import { createFirebasePlantStat } from '../../src/entities/stats/PlantStat';
import { createFirebaseUserRepository } from '../../src/entities/UserRepository';

const ON_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const PROJECT = 'demo-leafy-admin';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe.skipIf(!ON_EMULATOR)('Security Rules trên Emulator', () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: PROJECT,
      firestore: { rules: readFileSync('firebase/firestore.dev.rules', 'utf8') },
      storage: { rules: readFileSync('firebase/storage.rules', 'utf8') },
      database: { rules: readFileSync('firebase/database.rules.json', 'utf8') },
    });
  });
  afterAll(async () => { await env?.cleanup(); });

  beforeEach(async () => {
    await env.clearFirestore();
    await env.clearDatabase();
    await env.clearStorage();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'species/s1'), { commonName: 'Trầu bà' });
      await setDoc(doc(db, 'diseases/d1'), { nameVi: 'Vàng lá' });
      await setDoc(doc(db, 'users/u1'), { role: 'user', status: 'active' });
      await setDoc(doc(db, 'users/u2'), { role: 'user', status: 'active' });
      await setDoc(doc(db, 'users/u1/lockHistory/l1'), { action: 'LOCK' });
      await setDoc(doc(db, 'users/u1/plants/p1'), { speciesId: 's1' });
      await setDoc(doc(db, 'users/u1/plants/p1/diagnoses/x1'), { diseaseId: 'd1' });
      await setDoc(doc(db, 'devices/dev1'), { userId: 'u1' });
      await setDoc(doc(db, 'devices/dev1/nodes/n1'), { plantId: 'p1' });
      await rtdbSet(rtdbRef(ctx.database(), 'devices/dev1/status/lastSeen'), Date.now());
      await uploadBytes(storageRef(ctx.storage(), 'species/a.png'), PNG, { contentType: 'image/png' });
    });
  });

  const anon = () => env.unauthenticatedContext();
  const user = () => env.authenticatedContext('u1');
  const admin = () => env.authenticatedContext('a1', { admin: true });

  describe('Firestore', () => {
    const validSpecies = () => ({
      commonName:'Test', scientificName:'Test plant', aiLabel:'test', imageUrl:'https://example.test/a.png', imagePath:'', description:'Test',
      lightNeed:'LOW', wateringCycleDays:7, fertilizingCycleDays:30,
      threshold:{soilMoistureMin:10,soilMoistureMax:70,temperatureMin:10,temperatureMax:40,airHumidityMin:20,airHumidityMax:90,lightMin:10,lightMax:500},
      searchName:'test', searchPrefixes:['t','te','tes','test'], createdAt:serverTimestamp(), updatedAt:serverTimestamp(), updatedBy:'a1',
    });
    const validDisease = () => ({
      nameVi:'Test disease', scientificName:null, aiLabel:'test_disease', imageUrl:'https://example.test/a.png', imagePath:'',
      affectedSpeciesIds:['s1'], causes:'Test', symptoms:'Test', treatmentMild:'Test', treatmentModerate:'Test', treatmentSevere:'Test', prevention:null,
      searchName:'test disease', createdAt:serverTimestamp(), updatedAt:serverTimestamp(), updatedBy:'a1',
    });
    it('admin creates/updates valid catalog directly; rejects invalid data, extension changes and delete', async () => {
      const db = admin().firestore();
      const ref = doc(db,'species/direct');
      await assertSucceeds(setDoc(ref,validSpecies()));
      await assertSucceeds(updateDoc(ref,{description:'Edited',updatedAt:serverTimestamp(),updatedBy:'a1'}));
      await assertFails(updateDoc(ref,{wateringCycleDays:0,updatedAt:serverTimestamp()}));
      await assertFails(updateDoc(ref,{threshold:{...validSpecies().threshold,lightMin:600},updatedAt:serverTimestamp()}));
      await assertFails(updateDoc(ref,{role:'admin',updatedAt:serverTimestamp()}));
      await assertFails(updateDoc(ref,{updatedBy:'someone-else',updatedAt:serverTimestamp()}));
      await assertFails(deleteDoc(ref));
      await assertFails(setDoc(doc(user().firestore(),'species/direct-user'),validSpecies()));
      await assertFails(setDoc(doc(anon().firestore(),'species/direct-anon'),validSpecies()));
    });
    it('enforces disease ID = immutable aiLabel and an array of distinct species ids', async () => {
      const db = admin().firestore();
      await assertFails(setDoc(doc(db,'diseases/random-id'),validDisease()));
      const ref = doc(db,'diseases/test_disease');
      await assertSucceeds(setDoc(ref,validDisease()));
      await assertFails(updateDoc(ref,{aiLabel:'changed',updatedAt:serverTimestamp()}));
      await assertFails(updateDoc(ref,{affectedSpeciesIds:'s1',updatedAt:serverTimestamp()}));
      await assertFails(updateDoc(ref,{affectedSpeciesIds:['s1','s1'],updatedAt:serverTimestamp()}));
      await assertFails(updateDoc(ref,{affectedSpeciesIds:[1],updatedAt:serverTimestamp()}));
      await assertFails(updateDoc(ref,{affectedSpeciesIds:[],updatedAt:serverTimestamp()}));
      await assertSucceeds(updateDoc(ref,{affectedSpeciesIds:['s1','s2'],updatedAt:serverTimestamp()}));
      await env.withSecurityRulesDisabled(async ctx => { await updateDoc(doc(ctx.firestore(),'diseases/test_disease'),{plans:{MILD:{note:'preserved'}}}); });
      await assertSucceeds(updateDoc(ref,{symptoms:'Updated',updatedAt:serverTimestamp()}));
      await assertFails(updateDoc(ref,{plans:{},updatedAt:serverTimestamp()}));
    });
    it('preserves Android gallery paths and metadata; allows null images but rejects forged paths', async () => {
      const db = admin().firestore() as unknown as Firestore;
      const auth = { currentUser:{uid:'a1',getIdTokenResult:async()=>({claims:{admin:true}})} } as unknown as Auth;
      const discarded: string[] = [];
      const writer = createFirestoreCatalogWrites(db,auth,{discardImage:async p=>{discarded.push(p);},uploadImage:async()=>{throw new Error('not used');}});
      const gallery = {...validSpecies(), imagePath:'species/s1/images/cover/display.webp', coverImage:{displayUrl:'https://example.test/a.png',thumbnailUrl:'https://example.test/t.png'}, coverImageId:'cover',imageCount:2,imageSchemaVersion:1};
      await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(),'species/gallery'),gallery); });
      const data = pickFields<Species>(SPECIES_FIELDS,gallery);
      await writer.saveSpecies({id:'gallery',data:{...data,description:'Edited'},fingerprint:fingerprint(SPECIES_FIELDS,gallery)});
      const saved = (await getDoc(doc(db,'species/gallery'))).data()!;
      expect(saved.coverImage).toEqual(gallery.coverImage);
      expect(saved.imagePath).toBe(gallery.imagePath);
      expect(discarded).toEqual([]);
      await assertFails(updateDoc(doc(db,'species/gallery'),{imagePath:'species/admin_new.png',imageUrl:'https://example.test/new.png',updatedAt:serverTimestamp()}));
      await expect(writer.saveSpecies({data:{...data,commonName:'Forged',aiLabel:'forged'}})).rejects.toMatchObject({key:'INVALID_IMAGE'});
      await assertFails(setDoc(doc(db,'species/forged'),{...validSpecies(),imagePath:gallery.imagePath}));
      await assertSucceeds(setDoc(doc(db,'species/no-image'),{...validSpecies(),imageUrl:null}));
      await assertSucceeds(setDoc(doc(db,'diseases/test_disease'),{...validDisease(),imageUrl:null}));
      await assertFails(updateDoc(doc(db,'species/no-image'),{imageUrl:'javascript:alert(1)',updatedAt:serverTimestamp()}));
    });

    it('queries production-shaped stats with millisecond boundaries and excludes legacy gardens', async () => {
      const now = new Date('2026-12-02T12:00:00Z');
      const start = now.getTime() - 3600000;
      await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db,'devices/dev1'),{name:'Device',ownerId:'u1',createdAtMs:start});
        await setDoc(doc(db,'devices/dev2'),{name:'Old',ownerId:'u2',createdAtMs:start-1});
        await setDoc(doc(db,'iotShadows/dev1'),{status:{online:true,lastSeenAtMs:now.getTime()-1000}});
        await setDoc(doc(db,'iotShadows/dev2'),{status:{online:false,lastSeenAtMs:now.getTime()-2*86400000}});
        for (const [id,reason,time] of [['a','AUTO',start],['m','MANUAL',start+1],['end','AUTO',now.getTime()],['other','UNKNOWN',start+2]] as const)
          await setDoc(doc(db,'devices/dev1/wateringLogs/'+id),{reason,startedAtMs:time});
        await setDoc(doc(db,'gardens/g1/plants/legacy'),{nickname:'Old',dateAdded:start});
      });
      const db = admin().firestore() as unknown as Firestore;
      const stat = createFirebaseDeviceStat(db);
      const list = [{label:'test',start:new Date(start),end:now}];
      expect(await stat.countDeviceByPeriod(list)).toEqual([1]);
      expect(await stat.countWateringByTrigger(list)).toEqual({auto:[1],manual:[1]});
      expect(await stat.countDevicesAndOnline(now)).toEqual({total:2,online:1});
      expect(await stat.getDisconnectedDevices(now,20)).toMatchObject([{id:'dev2',userId:'u2'}]);
      expect(await createFirebasePlantStat(db).countPlants()).toBe(1);
      expect((await createFirebaseUserRepository(db).countUsage('u1')).devices).toBe(1);
      await assertFails(getDocs(collection(user().firestore(),'iotShadows')));
      await assertFails(setDoc(doc(db,'iotShadows/forged'),{status:{online:true}}));
    });

    it('direct writer works without Functions and rejects duplicate, stale and missing species updates', async () => {
      const db = admin().firestore() as unknown as Firestore;
      const auth = { currentUser:{uid:'a1',getIdTokenResult:async()=>({claims:{admin:true}})} } as unknown as Auth;
      const writer = createFirestoreCatalogWrites(db,auth,{discardImage:async()=>{},uploadImage:async()=>{throw new Error('not used');}});
      const { nameVi,scientificName,aiLabel,imageUrl,imagePath,affectedSpeciesIds,causes,symptoms,treatmentMild,treatmentModerate,treatmentSevere,prevention } = validDisease();
      const data = {nameVi,scientificName,aiLabel,imageUrl,imagePath,affectedSpeciesIds,causes,symptoms,treatmentMild,treatmentModerate,treatmentSevere,prevention};
      expect(await writer.saveDisease({data})).toEqual({id:'test_disease'});
      await expect(writer.saveDisease({data})).rejects.toMatchObject({key:'DISEASE_EXISTS'});
      await expect(writer.saveDisease({id:'test_disease',data,fingerprint:'stale'})).rejects.toMatchObject({key:'CONFLICT'});
      const expected = fingerprint(DISEASE_FIELDS,data);
      await expect(writer.saveDisease({id:'test_disease',data:{...data,affectedSpeciesIds:['missing']},fingerprint:expected})).rejects.toMatchObject({key:'SPECIES_NOT_FOUND'});
      await writer.saveDisease({id:'test_disease',data:{...data,symptoms:'Changed'},fingerprint:expected});
      expect((await getDoc(doc(db,'diseases/test_disease'))).get('symptoms')).toBe('Changed');
    });
    it('người chưa đăng nhập không đọc được danh mục', async () => {
      await assertFails(getDoc(doc(anon().firestore(), 'species/s1')));
      await assertFails(getDoc(doc(anon().firestore(), 'diseases/d1')));
    });

    it('người dùng thường đọc được danh mục nhưng KHÔNG ghi được species / diseases', async () => {
      const db = user().firestore();
      await assertSucceeds(getDoc(doc(db, 'species/s1')));
      await assertSucceeds(getDoc(doc(db, 'diseases/d1')));
      await assertFails(setDoc(doc(db, 'species/new'), { commonName: 'Hack' }));
      await assertFails(updateDoc(doc(db, 'species/s1'), { commonName: 'Đổi' }));
      await assertFails(deleteDoc(doc(db, 'species/s1')));
      await assertFails(setDoc(doc(db, 'diseases/new'), { nameVi: 'Hack' }));
      await assertFails(deleteDoc(doc(db, 'diseases/d1')));
    });

    it('người dùng thường KHÔNG đọc được lockHistory (kể cả của mình), hồ sơ người khác, dữ liệu thống kê', async () => {
      const db = user().firestore();
      await assertSucceeds(getDoc(doc(db, 'users/u1')));
      await assertFails(getDoc(doc(db, 'users/u2')));
      await assertFails(getDoc(doc(db, 'users/u1/lockHistory/l1')));
      await assertFails(getDocs(collection(db, 'users/u1/lockHistory')));
      await assertFails(setDoc(doc(db, 'users/u1/lockHistory/fake'), { action: 'UNLOCK' }));
      await assertFails(updateDoc(doc(db, 'users/u1'), { status: 'active', role: 'admin' }));
      await assertFails(getDocs(collectionGroup(db, 'plants')));
      await assertFails(getDoc(doc(db, 'devices/dev1')));
    });

    it('admin đọc được hồ sơ, lịch sử khóa, collection group thống kê; vẫn KHÔNG ghi trực tiếp', async () => {
      const db = admin().firestore();
      await assertSucceeds(getDoc(doc(db, 'users/u2')));
      await assertSucceeds(getDocs(collection(db, 'users/u1/lockHistory')));
      await assertSucceeds(getDocs(collectionGroup(db, 'plants')));
      await assertSucceeds(getDocs(collectionGroup(db, 'diagnoses')));
      await assertSucceeds(getDocs(collectionGroup(db, 'nodes')));
      await assertSucceeds(getDoc(doc(db, 'devices/dev1')));
      await assertFails(setDoc(doc(db, 'species/new'), { commonName: 'Trực tiếp' }));
      await assertFails(setDoc(doc(db, 'users/u1/lockHistory/fake'), { action: 'UNLOCK' }));
      await assertFails(updateDoc(doc(db, 'users/u1'), { status: 'locked' }));
    });

    it('claim admin phải đúng boolean true', async () => {
      const db = env.authenticatedContext('a2', { admin: 'true' }).firestore();
      await assertFails(getDoc(doc(db, 'users/u2')));
    });
  });

  describe('Storage', () => {
    it('chỉ admin tải ảnh jpg/png/webp < 5 MB vào species/ và diseases/', async () => {
      await assertFails(uploadBytes(storageRef(user().storage(), 'species/x.png'), PNG, { contentType: 'image/png' }));
      await assertSucceeds(uploadBytes(storageRef(admin().storage(), 'species/x.png'), PNG, { contentType: 'image/png' }));
      await assertSucceeds(uploadBytes(storageRef(admin().storage(), 'diseases/x.webp'), PNG, { contentType: 'image/webp' }));
      await assertFails(uploadBytes(storageRef(admin().storage(), 'species/x.gif'), PNG, { contentType: 'image/gif' }));
      await assertFails(uploadBytes(storageRef(admin().storage(), 'species/big.png'), new Uint8Array(5 * 1024 * 1024 + 1), { contentType: 'image/png' }));
      await assertFails(uploadBytes(storageRef(admin().storage(), 'users/x.png'), PNG, { contentType: 'image/png' }));
    });

    it('ảnh danh mục: đã đăng nhập mới đọc được', async () => {
      await assertSucceeds(getBytes(storageRef(user().storage(), 'species/a.png')));
      await assertFails(getBytes(storageRef(anon().storage(), 'species/a.png')));
    });
  });

  describe('Realtime Database', () => {
    it('chỉ admin đọc trạng thái thiết bị; không ai ghi được từ web', async () => {
      await assertFails(rtdbGet(rtdbRef(user().database(), 'devices/dev1/status')));
      await assertFails(rtdbGet(rtdbRef(anon().database(), 'devices')));
      await assertSucceeds(rtdbGet(rtdbRef(admin().database(), 'devices')));
      await assertFails(rtdbSet(rtdbRef(admin().database(), 'devices/dev1/status/lastSeen'), 1));
    });
  });
});
