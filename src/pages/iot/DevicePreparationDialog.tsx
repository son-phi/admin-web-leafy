import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { iotAdmin, type IotDevice } from '../../services/iotAdmin';

type Props = { device?: IotDevice; onClose: () => void; onPrepared: (id: string) => void };
export function DevicePreparationDialog({ device, onClose, onPrepared }: Props) {
  // Persist only non-secret preparation inputs. Pairing codes/tokens never enter storage.
  const [draft] = useState(() => {
    if (device) return { id: device.id, name: device.name, profile: device.hardwareProfile || 'BARE_BOARD', submitted: true };
    try {
      const saved = JSON.parse(sessionStorage.getItem('leafy-iot-draft') || 'null');
      if (saved && typeof saved.id === 'string' && typeof saved.name === 'string' && ['BARE_BOARD', 'DUAL_RELAY'].includes(saved.profile)) {
        return { id: saved.id as string, name: saved.name as string, profile: saved.profile as 'BARE_BOARD' | 'DUAL_RELAY', submitted: true };
      }
    } catch { /* An invalid local draft can be safely replaced before submission. */ }
    return { id: `esp32_${crypto.randomUUID().replaceAll('-', '')}`, name: '', profile: 'BARE_BOARD' as const, submitted: false };
  });
  const id = draft.id;
  const [name, setName] = useState(draft.name);
  const [profile, setProfile] = useState<'BARE_BOARD' | 'DUAL_RELAY'>(draft.profile);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(draft.submitted);
  const [error, setError] = useState('');
  async function submit() {
    setBusy(true); setError(''); setSubmitted(true);
    try {
      sessionStorage.setItem('leafy-iot-draft', JSON.stringify({ id, name: name.trim(), profile }));
      await iotAdmin.prepare(id, name.trim(), profile);
      sessionStorage.removeItem('leafy-iot-draft');
      onPrepared(id);
    } catch (e) { setError(e instanceof Error ? e.message : 'Không chuẩn bị được thiết bị.'); }
    finally { setBusy(false); }
  }
  return <Dialog open onClose={() => !busy && onClose()} fullWidth maxWidth="sm">
    <DialogTitle>{device ? 'Tiếp tục chuẩn bị thiết bị' : 'Chuẩn bị ESP32 mới'}</DialogTitle>
    <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
      <Alert severity="info">Backend sẽ tạo thiết bị ThingsBoard riêng và lưu thiết bị chưa có chủ. Chưa cấp quyền tưới.</Alert>
      {error && <Alert severity="error">{error}</Alert>}
      <TextField label="Tên thiết bị" value={name} onChange={e => setName(e.target.value)} disabled={busy || submitted} slotProps={{ htmlInput: { maxLength: 100 } }} />
      <TextField select label="Phần cứng đã lắp" value={profile} onChange={e => setProfile(e.target.value as typeof profile)} disabled={busy || submitted}>
        <MenuItem value="BARE_BOARD">Chỉ ESP32 — chưa có cảm biến, bơm</MenuItem>
        <MenuItem value="DUAL_RELAY">Hai relay + hai cảm biến đất + DHT11</MenuItem>
      </TextField>
      <Typography variant="body2">{profile === 'BARE_BOARD' ? 'Hai node được vô hiệu hóa, không có khả năng tưới hoặc đo cảm biến.' : 'Sơ đồ cố định: relay GPIO25/26, cảm biến đất GPIO34/35, DHT11 GPIO14. Chỉ chọn khi phần cứng khớp sơ đồ.'}</Typography>
      <Typography variant="body2">Sau khi tạo: cấu hình Wi-Fi và token riêng trong firmware → nạp board → kiểm tra kết nối → cấp mã để nhập trong Leafy.</Typography>
      <Typography variant="caption">Mã thiết bị: {id}</Typography>
      {submitted && <Typography variant="body2">Nếu mất kết nối, thử lại sẽ tiếp tục cùng thiết bị. Có thể đóng hộp thoại và tìm thiết bị trong danh sách.</Typography>}
    </Stack></DialogContent>
    <DialogActions><Button disabled={busy} onClick={onClose}>Đóng</Button><Button variant="contained" disabled={busy || !name.trim()} onClick={() => void submit()}>{busy ? 'Đang chuẩn bị…' : submitted ? 'Thử lại' : 'Tạo thiết bị'}</Button></DialogActions>
  </Dialog>;
}
