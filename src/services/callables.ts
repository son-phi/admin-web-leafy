// Interface thao tác quản trị. Danh mục ghi trực tiếp Firestore (catalogFirestore.ts);
// tài khoản (khóa/mở khóa, thông tin Auth) gọi Cloud Functions callable.
import { httpsCallable, type Functions } from 'firebase/functions';
import type { SaveDiseaseRequest, SaveSpeciesRequest } from '../../shared/catalog';
import type { SpeciesImagesRequest, SpeciesImagesResult } from '../../shared/gallery';
import type { AccountStatus, SetAccountStatusRequest, UserAuthInfo } from '../../shared/accounts';
import { toAppError } from '../utils/messages';

export type SaveResult = { id: string };

export interface Callables {
  saveSpecies(input: SaveSpeciesRequest): Promise<SaveResult>;
  deleteSpecies(input: { id: string }): Promise<void>;
  saveDisease(input: SaveDiseaseRequest): Promise<SaveResult>;
  deleteDisease(input: { id: string }): Promise<void>;
  setAccountStatus(input: SetAccountStatusRequest): Promise<{ status: AccountStatus; changed: boolean }>;
  getUserAuthInfo(input: { uid: string }): Promise<UserAuthInfo>;
  /** Bộ ảnh loài cây: tải / xóa / đổi ảnh bìa (Cloud Function, Admin SDK). */
  speciesImages(input: SpeciesImagesRequest): Promise<SpeciesImagesResult>;
  /** Xóa vĩnh viễn thiết bị IoT đã ngừng sử dụng / chuẩn bị lỗi cùng lịch sử của thiết bị. */
  deleteIotDevice(input: { id: string }): Promise<{ id: string }>;
}

export function createFirebaseCallables(functions: Functions): Pick<Callables, 'setAccountStatus' | 'getUserAuthInfo' | 'speciesImages' | 'deleteIotDevice'> {
  const call = <I, O>(name: string, timeout?: number) => async (input: I): Promise<O> => {
    try {
      return (await httpsCallable<I, O>(functions, name, timeout ? { timeout } : undefined)(input)).data;
    } catch (error) {
      throw toAppError(error, 'UPDATE_FAILED');
    }
  };
  return {
    setAccountStatus: call<SetAccountStatusRequest, { status: AccountStatus; changed: boolean }>('setAccountStatus'),
    getUserAuthInfo: call<{ uid: string }, UserAuthInfo>('getUserAuthInfo'),
    speciesImages: call<SpeciesImagesRequest, SpeciesImagesResult>('speciesImages'),
    // Thiết bị nhiều lịch sử xóa lâu hơn 70 giây mặc định của SDK.
    deleteIotDevice: call<{ id: string }, { id: string }>('deleteIotDevice', 540_000),
  };
}
