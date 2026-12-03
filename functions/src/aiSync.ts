// Đồng bộ loài cây với máy chủ AI Vision (houseplant_api) để nhận diện LOÀI MỚI không cần huấn luyện lại.
//
// Nguồn ảnh mẫu = bộ ảnh loài admin đã tải lên (species/{id}/images, file display.webp) – KHÔNG cần sửa form/giao diện.
// Với mỗi loài mà model chưa có sẵn (aiLabel không nằm trong model_species của server):
//   bộ ảnh hoặc aiLabel thay đổi → POST /species/enroll (replace=true, tối đa 25 ảnh) → ghi kết quả vào species.aiSync.
// Xóa loài → DELETE /species/prototypes/{aiLabel}. Đổi aiLabel → xóa nguyên mẫu nhãn cũ rồi enroll nhãn mới.
//
// Chạy: định kỳ 10 phút (syncSpeciesAiScheduled) hoặc gọi tay bằng callable runSpeciesAiSync (admin).
// Cấu hình (functions/.env + Secret Manager): AI_SERVER_URL, AI_API_KEY (tùy chọn), secret AI_ADMIN_KEY
// (= LEAFY_ADMIN_KEY của server). AI_SERVER_URL rỗng → tắt đồng bộ.
import { createHash } from 'node:crypto';
import { FieldValue, getFirestore, type DocumentSnapshot } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions';
import { defineSecret, defineString } from 'firebase-functions/params';
import { onDocumentDeleted } from 'firebase-functions/v2/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { z } from 'zod';
import { OPTIONS, fail, guard, parseOrFail } from './common.js';

const AI_SERVER_URL = defineString('AI_SERVER_URL', { default: '' });
const AI_API_KEY = defineString('AI_API_KEY', { default: '' });
const AI_ADMIN_KEY = defineSecret('AI_ADMIN_KEY');

/** Khớp houseplant_api/prototypes.py: MIN_SHOTS = 3, MAX_SHOTS = 50 vector = 25 ảnh (mỗi ảnh + bản lật). */
export const AI_MIN_IMAGES = 3;
export const AI_MAX_IMAGES = 25;
const LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9 _.\-'()]{1,79}$/;
/** Số ảnh mỗi request enroll (≥ AI_MIN_IMAGES để đợt đầu replace=true hợp lệ). Giữ mỗi request < ~5 phút. */
const AI_BATCH = Math.max(AI_MIN_IMAGES, 3);
/** ngrok gói free cắt kết nối ở ~300 s: chờ tối đa 290 s mỗi đợt. */
const ENROLL_TIMEOUT_MS = 290 * 1000;
/** Dừng nhận loài mới khi đã chạy quá lâu (để còn thời gian ghi kết quả trước timeout của function). */
const RUN_BUDGET_MS = 20 * 60 * 1000;

// maxInstances 1 + concurrency 1: chỉ một lượt đồng bộ chạy tại một thời điểm (lượt trùng bị từ chối, lần sau chạy tiếp),
// tránh gửi trùng ảnh và làm quá tải máy chủ AI chạy CPU.
const RUN_OPTIONS = { ...OPTIONS, maxInstances: 1, concurrency: 1, timeoutSeconds: 1800, memory: '1GiB' as const, secrets: [AI_ADMIN_KEY] };

export type AiStatus = 'model' | 'insufficient' | 'ready' | 'failed' | 'invalid_label';
export type AiSync = {
  status: AiStatus;
  label: string;
  /** Hash(aiLabel + danh sách ảnh đã enroll): không đổi → không gọi lại server. */
  signature: string | null;
  images: number;
  shots?: number;
  cohesion?: number;
  warnings?: string[];
  error?: string;
  syncedAt: FieldValue;
};

class AiHttpError extends Error {
  constructor(readonly status: number, detail: string) {
    super(detail);
  }
}

function baseUrl(): string {
  return AI_SERVER_URL.value().trim().replace(/\/+$/, '');
}

async function aiFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Record<string, unknown>> {
  const headers = new Headers(init.headers);
  headers.set('X-Admin-Key', AI_ADMIN_KEY.value());
  headers.set('ngrok-skip-browser-warning', 'true');
  if (AI_API_KEY.value()) headers.set('X-API-Key', AI_API_KEY.value());
  const res = await fetch(`${baseUrl()}${path}`, { ...init, headers, signal: AbortSignal.timeout(init.timeoutMs ?? 30_000) });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    // Không phải JSON (thường là trang lỗi HTML của ngrok): giữ mã ERR_NGROK_* và tiêu đề để biết nguyên nhân.
    const code = text.match(/ERR_NGROK_\d+/)?.[0] ?? '';
    const title = text.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() ?? '';
    const err = new AiHttpError(res.ok ? 502 : res.status, `Phản hồi không phải JSON từ ${path}: HTTP ${res.status} ${code} ${title}`.trim());
    logger.error('Máy chủ AI trả về không phải JSON', { path, status: res.status, code, title, server: res.headers.get('server'), sample: text.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 500) });
    throw err;
  }
  if (!res.ok) throw new AiHttpError(res.status, String(body.detail ?? res.statusText));
  return body;
}

export function signatureOf(label: string, imageIds: string[]): string {
  return createHash('sha1').update(`${label}\n${imageIds.join(',')}`).digest('hex');
}

async function deletePrototype(label: string): Promise<void> {
  if (!label) return;
  try {
    await aiFetch(`/species/prototypes/${encodeURIComponent(label)}`, { method: 'DELETE' });
    logger.info('Đã xóa nguyên mẫu trên máy chủ AI', { label });
  } catch (e) {
    if (e instanceof AiHttpError && e.status === 404) return;
    throw e;
  }
}

type ServerState = { model: Set<string>; prototypes: Set<string> };

async function serverState(): Promise<ServerState> {
  const species = await aiFetch('/species');
  const protos = await aiFetch('/species/prototypes');
  const labels = (protos.species as { label: string }[] | undefined) ?? [];
  return {
    model: new Set((species.model_species as string[] | undefined) ?? []),
    prototypes: new Set(labels.map((p) => p.label)),
  };
}

/** Đồng bộ một loài. Trả về trạng thái đã ghi (null = không cần làm gì). */
async function syncOne(doc: DocumentSnapshot, state: ServerState, force: boolean): Promise<AiStatus | null> {
  const label = String(doc.get('aiLabel') ?? '').trim();
  const prev = (doc.get('aiSync') ?? null) as Partial<AiSync> | null;
  const write = (data: Omit<AiSync, 'syncedAt'>) => doc.ref.update({ aiSync: { ...data, syncedAt: FieldValue.serverTimestamp() } });

  // Nhãn đã đổi: bỏ nguyên mẫu của nhãn cũ (nếu là loài mới).
  if (prev?.label && prev.label !== label && state.prototypes.has(prev.label)) {
    await deletePrototype(prev.label);
    state.prototypes.delete(prev.label);
  }

  if (state.model.has(label)) {
    if (prev?.status === 'model' && prev.label === label) return null;
    await write({ status: 'model', label, signature: null, images: 0 });
    return 'model';
  }
  if (!LABEL_RE.test(label)) {
    if (prev?.status === 'invalid_label' && prev.label === label) return null;
    await write({ status: 'invalid_label', label, signature: null, images: 0, error: 'aiLabel chỉ gồm chữ không dấu, số, khoảng trắng, _ . - \' ( ) (2–80 ký tự)' });
    return 'invalid_label';
  }

  const images = await doc.ref.collection('images').orderBy('sortOrder').limit(AI_MAX_IMAGES).get();
  const usable = images.docs.filter((d) => typeof d.get('storagePath') === 'string');
  const signature = signatureOf(label, usable.map((d) => d.id));
  const upToDate = prev?.signature === signature && prev.label === label;
  if (!force && upToDate && (prev.status === 'insufficient' || (prev.status === 'ready' && state.prototypes.has(label)))) return null;

  if (usable.length < AI_MIN_IMAGES) {
    if (state.prototypes.has(label)) await deletePrototype(label);
    state.prototypes.delete(label);
    await write({ status: 'insufficient', label, signature, images: usable.length, error: `Cần ít nhất ${AI_MIN_IMAGES} ảnh loài` });
    return 'insufficient';
  }

  const bucket = getStorage().bucket();
  try {
    // Gửi theo đợt nhỏ: ngrok (gói free) cắt kết nối sau ~5 phút, server CPU mất 15–45 s/ảnh.
    // Đợt đầu replace=true (bỏ ảnh mẫu cũ, cần ≥ AI_MIN_IMAGES ảnh), các đợt sau replace=false (cộng dồn).
    let res: Record<string, unknown> = {};
    const warnings = new Set<string>();
    for (let i = 0; i < usable.length; i += AI_BATCH) {
      const batch = usable.slice(i, i + AI_BATCH);
      const form = new FormData();
      form.append('label', label);
      form.append('replace', i === 0 ? 'true' : 'false');
      for (const img of batch) {
        const [bytes] = await bucket.file(`${img.get('storagePath')}/display.webp`).download();
        form.append('files', new Blob([new Uint8Array(bytes)], { type: 'image/webp' }), `${img.id}.webp`);
      }
      res = await aiFetch('/species/enroll', { method: 'POST', body: form, timeoutMs: ENROLL_TIMEOUT_MS });
      for (const w of (res.warnings as string[] | undefined) ?? []) warnings.add(w);
      logger.info('Đã gửi đợt ảnh mẫu', { speciesId: doc.id, label, sent: Math.min(i + AI_BATCH, usable.length), total: usable.length });
    }
    const info = (res.species ?? {}) as { shots?: number; cohesion?: number };
    state.prototypes.add(label);
    await write({
      status: 'ready', label, signature, images: usable.length,
      shots: Number(info.shots ?? 0), cohesion: Number(info.cohesion ?? 0), warnings: [...warnings],
    });
    logger.info('Đã enroll loài mới', { speciesId: doc.id, label, images: usable.length, cohesion: info.cohesion });
    return 'ready';
  } catch (e) {
    // 4xx = dữ liệu không hợp lệ (giữ signature để không gọi lặp); lỗi mạng/5xx/401/403 = thử lại lần sau.
    const permanent = e instanceof AiHttpError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 403;
    await write({ status: 'failed', label, signature: permanent ? signature : null, images: usable.length, error: String((e as Error).message).slice(0, 500) });
    logger.error('Enroll thất bại', { speciesId: doc.id, label, error: String(e) });
    return 'failed';
  }
}

export async function runAiSync(options: { speciesId?: string; force?: boolean } = {}) {
  if (!baseUrl()) {
    logger.warn('Bỏ qua đồng bộ AI: chưa đặt AI_SERVER_URL');
    return { skipped: true, results: {} as Record<string, AiStatus | null> };
  }
  const started = Date.now();
  const state = await serverState();
  const db = getFirestore();
  const docs = options.speciesId
    ? [await db.collection('species').doc(options.speciesId).get()].filter((d) => d.exists)
    : (await db.collection('species').get()).docs;
  const results: Record<string, AiStatus | null> = {};
  for (const doc of docs) {
    if (Date.now() - started > RUN_BUDGET_MS) break; // phần còn lại để lần chạy sau
    try {
      results[doc.id] = await syncOne(doc, state, options.force === true);
    } catch (e) {
      logger.error('Không đồng bộ được loài', { speciesId: doc.id, error: String(e) });
      results[doc.id] = 'failed';
    }
  }
  return { skipped: false, results };
}

/** Định kỳ: phát hiện loài mới / ảnh mới / đổi aiLabel và đồng bộ sang máy chủ AI. */
export const syncSpeciesAiScheduled = onSchedule({ ...RUN_OPTIONS, schedule: 'every 10 minutes' }, async () => {
  await runAiSync();
});

const RunInput = z.object({ speciesId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(), force: z.boolean().optional() }).strict();

/** Gọi tay (admin): đồng bộ ngay một loài hoặc toàn bộ danh mục. */
export const runSpeciesAiSync = onCall(RUN_OPTIONS, async (request) => {
  guard(request, { allowProduction: true });
  const input = parseOrFail(RunInput.safeParse(request.data ?? {}));
  const out = await runAiSync(input);
  if (input.speciesId && !(input.speciesId in out.results) && !out.skipped) fail('not-found', 'SPECIES_NOT_FOUND');
  return out;
});

/** Xóa loài trên Firestore → xóa nguyên mẫu trên máy chủ AI (loài có sẵn trong model thì server trả 404, bỏ qua). */
export const onSpeciesDeletedAi = onDocumentDeleted({ document: 'species/{speciesId}', region: OPTIONS.region, secrets: [AI_ADMIN_KEY] }, async (event) => {
  if (!baseUrl()) return;
  const data = event.data?.data() ?? {};
  const labels = new Set([String(data.aiLabel ?? '').trim(), String(data.aiSync?.label ?? '').trim()].filter(Boolean));
  for (const label of labels) {
    try {
      await deletePrototype(label);
    } catch (e) {
      logger.error('Không xóa được nguyên mẫu khi xóa loài', { label, error: String(e) });
    }
  }
});
