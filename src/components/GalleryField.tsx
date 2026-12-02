import { useEffect, useRef } from 'react';
import { Alert, Box, Button, Chip, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { MIN_SPECIES_IMAGES } from '../../shared/gallery';
import type { GalleryImage } from '../entities/SpeciesRepository';
import { isGalleryFile } from '../services/galleryFile';

export type PendingImage = { key: string; file: File; url: string };
export type CoverChoice = { existing: string } | { added: string } | null;

type Props = {
  existing: GalleryImage[];
  removed: string[];
  added: PendingImage[];
  cover: CoverChoice;
  /** true = thêm loài mới: bắt buộc tối thiểu MIN_SPECIES_IMAGES ảnh. */
  required: boolean;
  disabled?: boolean;
  loading?: boolean;
  error?: string;
  onAdd: (images: PendingImage[], rejected: number) => void;
  onRemoveExisting: (id: string) => void;
  onRemoveAdded: (key: string) => void;
  onCover: (cover: CoverChoice) => void;
};

let seq = 0;

function Tile({ url, isCover, isNew, disabled, onCover, onRemove }: {
  url: string; isCover: boolean; isNew: boolean; disabled?: boolean; onCover: () => void; onRemove: () => void;
}) {
  return (
    <Box className={`gallery-tile${isCover ? ' is-cover' : ''}`}>
      <img src={url} alt="" loading="lazy" />
      {isCover && <Chip size="small" color="primary" label="Ảnh bìa" className="gallery-badge" />}
      {!isCover && isNew && <Chip size="small" label="Mới" className="gallery-badge" />}
      <Stack direction="row" className="gallery-actions">
        <Tooltip title="Đặt làm ảnh bìa">
          <span>
            <IconButton size="small" aria-label="Đặt làm ảnh bìa" disabled={disabled || isCover} onClick={onCover}>★</IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Bỏ ảnh">
          <span>
            <IconButton size="small" aria-label="Bỏ ảnh" disabled={disabled} onClick={onRemove}>✕</IconButton>
          </span>
        </Tooltip>
      </Stack>
    </Box>
  );
}

/** Bộ ảnh loài cây: lưới ảnh đang có + ảnh mới chọn, chọn ảnh bìa, bỏ ảnh, đếm số ảnh tối thiểu. */
export function GalleryField(props: Props) {
  const { existing, removed, added, cover, required, disabled, loading, error } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const kept = existing.filter((img) => !removed.includes(img.id));
  const total = kept.length + added.length;
  const missing = Math.max(0, MIN_SPECIES_IMAGES - total);

  // Giải phóng URL xem trước khi đóng biểu mẫu.
  const addedRef = useRef(added);
  addedRef.current = added;
  useEffect(() => () => addedRef.current.forEach((a) => URL.revokeObjectURL(a.url)), []);

  function pick(files: FileList | null) {
    if (!files) return;
    const list = [...files];
    const ok = list.filter(isGalleryFile).map((file) => ({ key: `n${++seq}`, file, url: URL.createObjectURL(file) }));
    props.onAdd(ok, list.length - ok.length);
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <Box>
      <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1} mb={1}>
        <Stack direction="row" alignItems="center" gap={1}>
          <Typography fontWeight={600}>Bộ ảnh</Typography>
          <Chip
            size="small"
            color={missing === 0 ? 'success' : required ? 'error' : 'warning'}
            label={`${total} / ${MIN_SPECIES_IMAGES} ảnh tối thiểu`}
          />
        </Stack>
        <Button variant="outlined" component="label" disabled={disabled}>
          Thêm ảnh
          <input ref={inputRef} hidden type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => pick(e.target.files)} />
        </Button>
      </Stack>
      <Typography variant="body2" color="text.secondary" mb={1}>
        Chọn được nhiều ảnh cùng lúc (JPG, PNG, WebP). Ảnh có dấu ★ là ảnh bìa hiển thị trong ứng dụng.
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {!error && missing > 0 && (
        <Alert severity={required ? 'info' : 'warning'} sx={{ mb: 1 }}>
          {required ? `Loài cây mới cần ít nhất ${MIN_SPECIES_IMAGES} ảnh – còn thiếu ${missing} ảnh.` : `Loài này mới có ${total} ảnh, nên bổ sung thêm ${missing} ảnh.`}
        </Alert>
      )}
      {loading ? (
        <Typography color="text.secondary">Đang tải bộ ảnh…</Typography>
      ) : total === 0 ? (
        <Box className="gallery-empty">Chưa có ảnh nào</Box>
      ) : (
        <div className="gallery-grid">
          {kept.map((img) => (
            <Tile
              key={img.id} url={img.thumbnailUrl || img.displayUrl} isNew={false} disabled={disabled}
              isCover={cover !== null && 'existing' in cover && cover.existing === img.id}
              onCover={() => props.onCover({ existing: img.id })} onRemove={() => props.onRemoveExisting(img.id)}
            />
          ))}
          {added.map((img) => (
            <Tile
              key={img.key} url={img.url} isNew disabled={disabled}
              isCover={cover !== null && 'added' in cover && cover.added === img.key}
              onCover={() => props.onCover({ added: img.key })} onRemove={() => props.onRemoveAdded(img.key)}
            />
          ))}
        </div>
      )}
    </Box>
  );
}
