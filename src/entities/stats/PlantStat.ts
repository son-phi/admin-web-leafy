// Entity thống kê cây trồng (collection group `plants`): getPlantOverview / getPlantStat.
import { Timestamp, collectionGroup, getCountFromServer, query, where, type Firestore, type Query } from 'firebase/firestore';
import { type Bucket } from '../../utils/groupByPeriod';

export type SpeciesCount = { id: string; name: string; count: number };

export interface PlantStat {
  countPlants(): Promise<number>;
  /** Số cây tạo mới theo từng mốc. */
  countPlantByPeriod(list: Bucket[]): Promise<number[]>;
  /** countPlantBySpecies: tổng số cây hiện có theo từng loài trong danh mục (giảm dần). */
  countPlantBySpecies(species: { id: string; commonName: string }[]): Promise<SpeciesCount[]>;
}

const sortDesc = (rows: SpeciesCount[]) => rows.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'vi'));

export function createFirebasePlantStat(db: Firestore): PlantStat {
  // V2 plants have speciesId; exclude legacy garden plants from these metrics.
  const plants = query(collectionGroup(db, 'plants'), where('speciesId', '>', ''));
  const count = async (q: Query) => (await getCountFromServer(q)).data().count;
  return {
    countPlants: () => count(plants),
    // Chỉ lọc createdAt (một trường bất đẳng thức, dùng index collection group createdAt):
    // cây vườn schema cũ không có createdAt nên tự bị loại, không cần thêm điều kiện speciesId.
    countPlantByPeriod: (list) => Promise.all(list.map((b) =>
      count(query(collectionGroup(db, 'plants'), where('createdAt', '>=', Timestamp.fromDate(b.start)), where('createdAt', '<', Timestamp.fromDate(b.end)))))),
    async countPlantBySpecies(species) {
      const rows = await Promise.all(species.map(async (s) => ({
        id: s.id, name: s.commonName, count: await count(query(plants, where('speciesId', '==', s.id))),
      })));
      return sortDesc(rows);
    },
  };
}
