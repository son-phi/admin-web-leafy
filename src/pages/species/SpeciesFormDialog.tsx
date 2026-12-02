import { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, MenuItem, TextField, Typography,
} from '@mui/material';
import { GalleryField, type CoverChoice, type PendingImage } from '../../components/GalleryField';
import { ThresholdFields } from '../../components/ThresholdFields';
import { speciesController } from '../../controllers';
import type { GalleryPlan } from '../../controllers/SpeciesController';
import type { GalleryImage, SpeciesRecord } from '../../entities/SpeciesRepository';
import { AppError, MSG, messageOf } from '../../utils/messages';
import { ValidationError } from '../../utils/validation';
import { LIGHT_LABELS, LIGHT_NEEDS, fromDraft, toDraft, type SpeciesDraft } from './speciesDraft';

type Props = {
  /** null = thêm mới; bản ghi = chỉnh sửa (điền sẵn). */
  record: SpeciesRecord | null;
  onClose: () => void;
  onSaved: (message: string) => void;
};

type TextKey = Exclude<keyof SpeciesDraft, 'threshold' | 'lightNeed'>;

/** Biểu mẫu dùng chung thêm/sửa loài cây (kịch bản 2.2.5.3 bước 5). */
export function SpeciesFormDialog({ record, onClose, onSaved }: Props) {
  const [draft, setDraft] = useState<SpeciesDraft>(() => toDraft(record?.data));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Bộ ảnh: ảnh đang có (khi sửa), ảnh bỏ đi, ảnh mới chọn, ảnh bìa.
  const [existing, setExisting] = useState<GalleryImage[]>([]);
  const [loadingImages, setLoadingImages] = useState(Boolean(record));
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<PendingImage[]>([]);
  const [cover, setCover] = useState<CoverChoice>(record?.coverImageId ? { existing: record.coverImageId } : null);
  const [galleryError, setGalleryError] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    if (!record) return;
    let alive = true;
    speciesController.getImages(record.id)
      .then((images) => { if (alive) setExisting(images); })
      .catch((e) => { if (alive) setGalleryError(messageOf(e)); })
      .finally(() => { if (alive) setLoadingImages(false); });
    return () => { alive = false; };
  }, [record]);

  /** Ảnh bìa bị bỏ → chuyển sang ảnh còn lại đầu tiên. */
  function fallbackCover(nextExisting: GalleryImage[], nextAdded: PendingImage[], current: CoverChoice): CoverChoice {
    const stillThere = current && ('existing' in current
      ? nextExisting.some((i) => i.id === current.existing)
      : nextAdded.some((i) => i.key === current.added));
    if (stillThere) return current;
    if (nextExisting[0]) return { existing: nextExisting[0].id };
    return nextAdded[0] ? { added: nextAdded[0].key } : null;
  }
  const kept = (ids: string[]) => existing.filter((i) => !ids.includes(i.id));

  const set = (key: keyof SpeciesDraft, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const field = (key: TextKey, label: string, extra: { multiline?: boolean; type?: string; required?: boolean } = {}) => (
    <TextField
      label={label}
      required={extra.required ?? true}
      type={extra.type}
      multiline={extra.multiline}
      minRows={extra.multiline ? 3 : undefined}
      disabled={busy}
      value={draft[key]}
      error={Boolean(fieldErrors[key])}
      helperText={fieldErrors[key]}
      onChange={(e) => set(key, e.target.value)}
    />
  );

  async function submit() {
    setBusy(true);
    setError('');
    setFieldErrors({});
    try {
      const raw = fromDraft(draft);
      const plan: GalleryPlan = {
        add: added.map((a) => a.file),
        remove: removed,
        cover: cover && 'added' in cover ? { added: added.findIndex((a) => a.key === cover.added) } : cover,
      };
      const onProgress = (done: number, total: number) => setProgress(total ? { done, total } : null);
      if (record) {
        await speciesController.updateSpecies(record.id, raw, record.fingerprint, plan, record, onProgress);
      } else {
        await speciesController.addSpecies(raw, plan, onProgress);
      }
      onSaved(record ? MSG.UPDATED : MSG.SPECIES_ADDED);
    } catch (e) {
      if (e instanceof AppError && e.key === 'IMAGE_UPLOAD_INCOMPLETE') {
        onSaved(e.message); // thông tin loài đã lưu; danh sách cần tải lại
        return;
      }
      if (e instanceof ValidationError) {
        setFieldErrors(e.fields);
        setGalleryError(e.fields.images ?? '');
      }
      setError(messageOf(e, 'UPDATE_FAILED'));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <Dialog open onClose={() => !busy && onClose()} maxWidth="md" fullWidth>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
        <DialogTitle>{record ? 'Chỉnh sửa loài cây' : 'Thêm loài cây'}</DialogTitle>
        <DialogContent dividers>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <Typography className="form-group-title">Thông tin chung</Typography>
          <div className="fields">
            {field('commonName', 'Tên thông thường')}
            {field('scientificName', 'Tên khoa học')}
            {field('aiLabel', 'Mã nhãn trong mô hình AI')}
          </div>
          <Box mt={3}>
            <GalleryField
              existing={existing}
              removed={removed}
              added={added}
              cover={cover}
              required={!record}
              disabled={busy}
              loading={loadingImages}
              error={galleryError}
              onAdd={(images, rejected) => {
                const nextAdded = [...added, ...images];
                setAdded(nextAdded);
                setCover((c) => fallbackCover(kept(removed), nextAdded, c));
                setGalleryError(rejected ? `${rejected} tệp bị bỏ qua: chỉ nhận ảnh JPG, PNG, WebP tối đa 30 MB.` : '');
              }}
              onRemoveExisting={(id) => {
                const nextRemoved = [...removed, id];
                setRemoved(nextRemoved);
                setCover((c) => fallbackCover(kept(nextRemoved), added, c));
              }}
              onRemoveAdded={(key) => {
                const gone = added.find((a) => a.key === key);
                if (gone) URL.revokeObjectURL(gone.url);
                const nextAdded = added.filter((a) => a.key !== key);
                setAdded(nextAdded);
                setCover((c) => fallbackCover(kept(removed), nextAdded, c));
              }}
              onCover={setCover}
            />
          </Box>
          <Typography className="form-group-title">Đặc tính chăm sóc</Typography>
          <div className="fields">
            {field('description', 'Mô tả', { multiline: true })}
            <TextField
              select required label="Nhu cầu ánh sáng" disabled={busy} value={draft.lightNeed}
              error={Boolean(fieldErrors.lightNeed)} helperText={fieldErrors.lightNeed}
              onChange={(e) => set('lightNeed', e.target.value)}
            >
              {LIGHT_NEEDS.map((v) => <MenuItem key={v} value={v}>{LIGHT_LABELS[v]}</MenuItem>)}
            </TextField>
            {field('wateringCycleDays', 'Chu kỳ tưới gợi ý (ngày)', { type: 'number' })}
            {field('fertilizingCycleDays', 'Chu kỳ bón phân gợi ý (ngày)', { type: 'number' })}
          </div>
          <Typography className="form-group-title">Ngưỡng môi trường</Typography>
          <ThresholdFields
            values={draft.threshold}
            errors={fieldErrors}
            disabled={busy}
            onChange={(key, value) => setDraft((d) => ({ ...d, threshold: { ...d.threshold, [key]: value } }))}
          />
          {progress && (
            <Box mt={3}>
              <Typography variant="body2" mb={0.5}>Đang xử lý ảnh {progress.done}/{progress.total}…</Typography>
              <LinearProgress variant="determinate" value={(progress.done / progress.total) * 100} />
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button type="submit" variant="contained" disabled={busy}>{progress ? `Đang tải ảnh ${progress.done}/${progress.total}…` : busy ? 'Đang lưu…' : 'Lưu'}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
