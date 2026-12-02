// Bộ ảnh loài cây: tải ảnh, xóa ảnh, đổi ảnh bìa (Admin SDK, vì Storage Rules production chặn mọi ghi từ client).
// Ghi đúng cấu trúc production: Storage species/{id}/{imageId}/v1/* + Firestore species/{id}/images/{imageId}.
import { createHash, randomUUID } from 'node:crypto';
import { FieldValue, getFirestore, type DocumentReference } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions';
import { onCall } from 'firebase-functions/v2/https';
import sharp from 'sharp';
import {
  DISPLAY_MAX_PX, MAX_GALLERY_UPLOAD_BYTES, SpeciesImagesInput, THUMB_MAX_PX, coverFields, downloadUrl, galleryPaths,
  imageIdFromHash, isGalleryStoragePath, type GalleryImageDoc, type SpeciesImagesResult,
} from '../../shared/gallery.js';
import { OPTIONS as BASE_OPTIONS, fail, guard, parseOrFail } from './common.js';

const OPTIONS = { ...BASE_OPTIONS, invoker: 'public', memory: '1GiB', timeoutSeconds: 120 } as const;

async function render(bytes: Buffer, maxPx: number, quality: number) {
  const { data, info } = await sharp(bytes, { failOn: 'error' })
    .rotate() // xoay theo EXIF
    .resize({ width: maxPx, height: maxPx, fit: 'inside', withoutEnlargement: true })
    .webp({ quality })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function recount(speciesRef: DocumentReference): Promise<number> {
  const imageCount = (await speciesRef.collection('images').count().get()).data().count;
  await speciesRef.update({ imageCount });
  return imageCount;
}

export const speciesImages = onCall(OPTIONS, async (request): Promise<SpeciesImagesResult> => {
  const adminId = guard(request, { allowProduction: true });
  const input = parseOrFail(SpeciesImagesInput.safeParse(request.data));
  const db = getFirestore();
  const speciesRef = db.collection('species').doc(input.speciesId);
  const species = await speciesRef.get();
  if (!species.exists) fail('not-found', 'SPECIES_NOT_FOUND');
  const touched = { updatedAt: FieldValue.serverTimestamp(), updatedBy: adminId };

  if (input.action === 'setCover') {
    const image = await speciesRef.collection('images').doc(input.imageId).get();
    if (!image.exists) fail('not-found', 'NOT_FOUND');
    await speciesRef.update({ ...coverFields(image.id, image.data() as GalleryImageDoc), ...touched });
    return { imageId: image.id, imageCount: Number(species.get('imageCount') ?? 0) };
  }

  if (input.action === 'delete') {
    const imageRef = speciesRef.collection('images').doc(input.imageId);
    const image = await imageRef.get();
    if (!image.exists) fail('not-found', 'NOT_FOUND');
    const storagePath = image.get('storagePath');
    if (!isGalleryStoragePath(input.speciesId, storagePath)) fail('failed-precondition', 'INVALID_INPUT');
    let cover = {};
    if (species.get('coverImageId') === input.imageId) {
      const rest = await speciesRef.collection('images').orderBy('sortOrder').limit(2).get();
      const next = rest.docs.find((d) => d.id !== input.imageId);
      cover = next
        ? coverFields(next.id, next.data() as GalleryImageDoc)
        : { coverImage: FieldValue.delete(), coverImageId: FieldValue.delete(), imagePath: '', imageUrl: null };
    }
    await db.runTransaction(async (tx) => {
      tx.delete(imageRef);
      tx.update(speciesRef, { ...cover, ...touched });
    });
    await getStorage().bucket().deleteFiles({ prefix: `${storagePath}/` })
      .catch((error) => logger.warn('Không xóa được file ảnh', { storagePath, error: String(error) }));
    return { imageId: input.imageId, imageCount: await recount(speciesRef) };
  }

  // upload
  const bytes = Buffer.from(input.data, 'base64');
  if (bytes.length === 0 || bytes.length > MAX_GALLERY_UPLOAD_BYTES) fail('invalid-argument', 'IMAGE_TOO_LARGE');
  const imageId = imageIdFromHash(createHash('sha256').update(bytes).digest('hex'));
  const imageRef = speciesRef.collection('images').doc(imageId);
  if ((await imageRef.get()).exists) {
    return { imageId, imageCount: Number(species.get('imageCount') ?? 0), duplicate: true };
  }

  let display: Awaited<ReturnType<typeof render>>;
  let thumb: Awaited<ReturnType<typeof render>>;
  try {
    display = await render(bytes, DISPLAY_MAX_PX, 82);
    thumb = await render(bytes, THUMB_MAX_PX, 75);
  } catch {
    return fail('invalid-argument', 'INVALID_IMAGE');
  }

  const bucket = getStorage().bucket();
  const paths = galleryPaths(input.speciesId, imageId);
  const save = async (path: string, data: Buffer, contentType: string) => {
    const token = randomUUID();
    await bucket.file(path).save(data, {
      resumable: false,
      metadata: { contentType, cacheControl: 'public, max-age=31536000', metadata: { firebaseStorageDownloadTokens: token } },
    });
    return downloadUrl(bucket.name, path, token);
  };

  try {
    await save(paths.original, bytes, input.contentType);
    const [displayUrl, thumbnailUrl] = await Promise.all([
      save(paths.display, display.data, 'image/webp'),
      save(paths.thumb, thumb.data, 'image/webp'),
    ]);
    const last = await speciesRef.collection('images').orderBy('sortOrder', 'desc').limit(1).get();
    const sortOrder = last.empty ? 0 : Number(last.docs[0].get('sortOrder') ?? 0) + 1;
    const doc = {
      caption: '',
      category: 'whole_plant',
      contentType: 'image/webp',
      createdAt: FieldValue.serverTimestamp(),
      displayUrl,
      thumbnailUrl,
      width: display.width,
      height: display.height,
      license: 'UNVERIFIED',
      originalPath: paths.original,
      sortOrder,
      source: 'admin_web',
      storagePath: paths.storagePath,
      uploadedBy: adminId,
    };
    await db.runTransaction(async (tx) => {
      const current = await tx.get(speciesRef);
      if (!current.exists) fail('not-found', 'SPECIES_NOT_FOUND');
      const needsCover = input.setCover === true || !current.get('coverImageId');
      tx.create(imageRef, doc);
      tx.update(speciesRef, { ...(needsCover ? coverFields(imageId, doc) : { imageSchemaVersion: 2 }), ...touched });
    });
  } catch (error) {
    await bucket.deleteFiles({ prefix: `${paths.storagePath}/` }).catch(() => undefined);
    if (error && typeof error === 'object' && 'httpErrorCode' in error) throw error; // HttpsError đã có thông báo
    logger.error('Không tải được ảnh loài cây', { speciesId: input.speciesId, error: String(error) });
    return fail('internal', 'UPDATE_FAILED');
  }
  return { imageId, imageCount: await recount(speciesRef) };
});
