import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, TextField, Typography } from '@mui/material';
import { iotAdmin, type DeviceOperation, type IotDevice } from '../../services/iotAdmin';

export function RetireDeviceDialog({ device, onClose, onDone }: { device: IotDevice; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [name, setName] = useState('');
  const [disconnected, setDisconnected] = useState(false);
  const [operation, setOperation] = useState<DeviceOperation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = useRef(crypto.randomUUID());
  const submittedReason = useRef<string | null>(null);
  const oid = operation?.operationId || device.deviceOperationId;
  useEffect(() => {
    if (!oid || operation?.state === 'COMPLETED') return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try { const value = await iotAdmin.operation(device.id, oid); if (alive) { setOperation(value); setError(''); } }
      catch (e) { if (alive) setError(e instanceof Error ? e.message : 'Chưa kiểm tra được kết quả.'); }
      finally { if (alive) timer = setTimeout(() => void poll(), 5000); }
    };
    void poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [device.id, oid, operation?.state]);
  async function submit() {
    setBusy(true); setError('');
    submittedReason.current ??= operation?.reason || reason.trim();
    try { setOperation(await iotAdmin.retire(device.id, submittedReason.current, key.current)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Chưa gửi được yêu cầu.'); }
    finally { setBusy(false); }
  }
  const completed = operation?.state === 'COMPLETED';
  return <Dialog open onClose={() => !busy && (completed ? onDone() : onClose())} fullWidth maxWidth="sm">
    <DialogTitle>Ngừng sử dụng thiết bị</DialogTitle>
    <DialogContent><Stack spacing={2} mt={1}>
      <Typography fontWeight={600}>{device.name} · {device.id}</Typography>
      <Typography>Thiết bị sẽ bị chặn kết nối và ghép nối lại, tháo khỏi các cây và bỏ quyền sở hữu. Lịch sử vẫn được giữ. Chức năng này không có nút khôi phục.</Typography>
      <Alert severity="warning">Phải ngắt nguồn bơm trước. Thao tác trên cloud không chứng minh bơm đang mất mạng đã dừng.</Alert>
      {!oid && <>
        <TextField label="Lý do ngừng sử dụng" value={reason} disabled={busy || !!submittedReason.current} onChange={e => setReason(e.target.value)} multiline inputProps={{ maxLength: 500 }} />
        <TextField label="Nhập mã thiết bị để xác nhận" value={name} onChange={e => setName(e.target.value)} helperText={device.id} />
        <FormControlLabel control={<Checkbox checked={disconnected} onChange={e => setDisconnected(e.target.checked)} />} label="Tôi đã ngắt nguồn bơm và cô lập thiết bị này." />
      </>}
      {operation && <Alert severity={completed ? 'success' : operation.state === 'RETRY_REQUIRED' ? 'error' : 'info'}>
        {completed ? 'Đã ngừng sử dụng. Kết nối và ghép nối đã bị vô hiệu hóa; lịch sử được giữ.' : operation.state === 'RETRY_REQUIRED' ? 'Chưa hoàn tất thu hồi kết nối. Thiết bị vẫn bị khóa trong Leafy. Hãy thử lại.' : operation.kind === 'RELEASE' ? 'Người dùng đang gỡ thiết bị; cần hoàn tất luồng này trước.' : 'Đang thu hồi kết nối. Bạn có thể đóng cửa sổ và kiểm tra lại sau.'}
      </Alert>}
      {error && <Alert severity="error">{error}</Alert>}
    </Stack></DialogContent>
    <DialogActions><Button disabled={busy} onClick={completed ? onDone : onClose}>{completed ? 'Hoàn tất' : 'Đóng'}</Button>
      {!completed && (!oid || operation?.state === 'RETRY_REQUIRED') && <Button color="error" variant="contained" disabled={busy || (!oid && (reason.trim().length < 3 || name !== device.id || !disconnected))} onClick={() => void submit()}>{busy ? 'Đang gửi…' : oid ? 'Thử lại' : 'Ngừng sử dụng'}</Button>}
    </DialogActions>
  </Dialog>;
}
