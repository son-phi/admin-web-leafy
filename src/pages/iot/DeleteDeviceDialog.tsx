import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { deleteIotDevice } from '../../controllers';
import type { IotDevice } from '../../services/iotAdmin';
import { messageOf } from '../../utils/messages';

export function DeleteDeviceDialog({ device, onClose, onDeleted }: { device: IotDevice; onClose: () => void; onDeleted: () => void }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setBusy(true); setError('');
    try { await deleteIotDevice({ id: device.id }); onDeleted(); }
    catch (e) { setError(messageOf(e, 'IOT_DELETE_INCOMPLETE')); setBusy(false); }
  }
  return <Dialog open onClose={() => !busy && onClose()} fullWidth maxWidth="sm">
    <DialogTitle>Xóa vĩnh viễn thiết bị</DialogTitle>
    <DialogContent><Stack spacing={2} mt={1}>
      <Typography fontWeight={600}>{device.name} · {device.id}</Typography>
      <Alert severity="error">Không thể khôi phục. Toàn bộ số đo cảm biến, lịch sử tưới, lệnh và cảnh báo của thiết bị sẽ bị xóa. Lịch sử tưới này cũng biến mất khỏi các cây từng gắn với thiết bị trong ứng dụng Leafy.</Alert>
      <Typography variant="body2">Cây và tài khoản người dùng không bị xóa. Thiết bị trên ThingsBoard vẫn còn, cần xóa riêng nếu không dùng nữa.</Typography>
      <TextField label="Nhập mã thiết bị để xác nhận" value={typed} disabled={busy} onChange={e => setTyped(e.target.value)} helperText={device.id} />
      {error && <Alert severity="error">{error}</Alert>}
    </Stack></DialogContent>
    <DialogActions><Button disabled={busy} onClick={onClose}>Hủy</Button>
      <Button color="error" variant="contained" disabled={busy || typed !== device.id} onClick={() => void submit()}>{busy ? 'Đang xóa…' : 'Xóa vĩnh viễn'}</Button>
    </DialogActions>
  </Dialog>;
}
