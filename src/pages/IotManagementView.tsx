import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { iotAdmin, iotAdminConfigured, iotAdminWritable, iotOnboardingWritable, iotLifecycleWritable, type IotCommand, type IotDetail, type IotDevice } from '../services/iotAdmin';
import { DevicePreparationDialog } from './iot/DevicePreparationDialog';
import { RetireDeviceDialog } from './iot/RetireDeviceDialog';

const errorText = (e: unknown) => e instanceof Error ? e.message : 'Không tải được dữ liệu IoT.';
const date = (ms?: number) => ms ? new Date(ms).toLocaleString('vi-VN') : 'Chưa có dữ liệu';
const states: Record<string, string> = { QUEUED: 'Đang chờ gửi', SENT: 'Đã gửi', ACCEPTED: 'Thiết bị đã nhận', SUCCEEDED: 'Thiết bị xác nhận hoàn tất', FAILED: 'Thất bại', UNKNOWN: 'Chưa xác định kết quả', EXPIRED: 'Lệnh đã hết hạn' };

export function IotManagementView() {
  const [retiring, setRetiring] = useState<IotDevice | null>(null);
  const [preparation, setPreparation] = useState<{ device?: IotDevice } | null>(null);
  const [pairing, setPairing] = useState<{ code: string; expiresAtMs: number } | null>(null);
  const [confirmPairing, setConfirmPairing] = useState(false);
  const [rows, setRows] = useState<IotDevice[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [next, setNext] = useState<string | null>(null);
  const [detail, setDetail] = useState<IotDetail | null>(null);
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [stopNode, setStopNode] = useState<string | null>(null);
  const [command, setCommand] = useState<IotCommand | null>(null);
  const [pendingStop, setPendingStop] = useState<{ node: string; key: string; reason: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!iotAdminConfigured) return;
    setBusy(true); setError('');
    try { const result = await iotAdmin.list(cursor); setRows(result.items); setNext(result.nextCursor); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }, [cursor]);
  useEffect(() => { void load(); }, [load]);
  async function open(id: string) {
    setPairing(null); setConfirmPairing(false);
    setBusy(true); setError('');
    try { const value = await iotAdmin.detail(id); setDetail(value); setName(value.device.name); setReason(''); setCommand(null); setPendingStop(null); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  async function rename() {
    if (!detail) return;
    setBusy(true); setError('');
    try { const device = await iotAdmin.rename(detail.device, name, reason); setDetail({ ...detail, device }); setRows(r => r.map(x => x.id === device.id ? device : x)); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  async function stop() {
    if (!detail || !stopNode) return;
    const pending = pendingStop?.node === stopNode ? pendingStop : { node: stopNode, key: crypto.randomUUID(), reason };
    setPendingStop(pending); setBusy(true); setError('');
    try { setCommand(await iotAdmin.stop(detail.device.id, pending.node, pending.reason, pending.key)); setPendingStop(null); setStopNode(null); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  async function refreshCommand() {
    if (!detail || !command) return;
    setBusy(true); setError('');
    try { setCommand(await iotAdmin.command(detail.device.id, command.commandId)); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  async function issuePairing() {
    if (!detail) return;
    setBusy(true); setError(''); setPairing(null);
    try { setPairing(await iotAdmin.issueCode(detail.device.id)); setConfirmPairing(false); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  return <Stack spacing={2}>
    <Button variant="contained" disabled={busy || !iotAdminConfigured || !iotOnboardingWritable} onClick={() => setPreparation({})}>Chuẩn bị ESP32 mới</Button>
    <Typography variant="h4">Quản lý thiết bị IoT</Typography>
    {!iotAdminConfigured && <Alert severity="info">Chưa kết nối backend IoT dev. Cần cấu hình địa chỉ API trước khi quản lý thiết bị.</Alert>}
    {!iotAdminWritable && <Alert severity="info">{iotOnboardingWritable ? 'Đã mở chuẩn bị thiết bị và cấp mã trên production. Thiết bị được tạo sẽ lưu vào dữ liệu thật. Đổi tên và điều khiển từ admin vẫn bị khóa.' : 'Chế độ xem. Chức năng thay đổi thiết bị chưa được mở cho môi trường này.'}</Alert>}
    {error && <Alert severity="error">{error}</Alert>}
    <Button onClick={() => void load()} disabled={busy || !iotAdminConfigured}>Tải lại danh sách</Button>
    <Paper><Table><TableHead><TableRow>{['Thiết bị', 'Chủ sở hữu', 'Trạng thái', 'Đăng ký', ''].map(x => <TableCell key={x}>{x}</TableCell>)}</TableRow></TableHead>
      <TableBody>{rows.map(d => <TableRow key={d.id}><TableCell>{d.name}<Typography variant="caption" display="block">{d.id}</Typography></TableCell><TableCell>{d.ownerId || 'Chưa có chủ'}</TableCell><TableCell>{d.lifecycle === 'RETIRED' ? 'Đã ngừng sử dụng' : d.lifecycle === 'RETIRING' ? 'Đang thu hồi' : d.lifecycle === 'PREPARING' ? 'Đang chuẩn bị' : d.lifecycle === 'PREPARATION_FAILED' ? 'Cần thử lại' : d.lifecycle === 'UNCLAIMED' ? 'Chờ ghép nối' : 'Đã ghép nối'}</TableCell><TableCell>{date(d.createdAtMs)}</TableCell><TableCell><Button disabled={busy} onClick={() => void open(d.id)}>Chi tiết</Button></TableCell></TableRow>)}</TableBody>
    </Table>{!rows.length && !busy && <Box p={2}>Chưa có thiết bị được tải.</Box>}</Paper>
    <Stack direction="row" spacing={2}><Button disabled={!cursor || busy} onClick={() => setCursor(undefined)}>Trang đầu</Button><Button disabled={!next || busy} onClick={() => setCursor(next || undefined)}>Trang tiếp</Button></Stack>
    <Dialog open={!!detail} onClose={() => !busy && setDetail(null)} fullWidth maxWidth="md">
      <DialogTitle>{detail?.device.name}</DialogTitle><DialogContent dividers><Stack spacing={2}>
        <Alert severity={detail?.device.lifecycle === 'PREPARATION_FAILED' ? 'warning' : 'info'}>
          {detail?.device.lifecycle === 'RETIRED' ? 'Đã ngừng sử dụng. Lịch sử vẫn được giữ.' : detail?.device.lifecycle === 'RETIRING' ? 'Đang thu hồi kết nối.' : detail?.device.lifecycle === 'PREPARING' ? 'Đang chuẩn bị thiết bị.' : detail?.device.lifecycle === 'PREPARATION_FAILED' ? 'Chuẩn bị chưa hoàn tất. Có thể tiếp tục cùng thiết bị.' : detail?.device.lifecycle === 'UNCLAIMED' ? 'Thiết bị chưa có chủ. Nạp firmware và kiểm tra kết nối trước khi cấp mã.' : 'Thiết bị đã ghép nối với tài khoản người dùng.'}
        </Alert>
        <Button disabled={busy} onClick={() => detail && void open(detail.device.id)}>Cập nhật trạng thái thiết bị</Button>
        {detail && !['RETIRED', 'PREPARING', 'PREPARATION_FAILED'].includes(detail.device.lifecycle || '') && <Button color="error" variant="outlined" disabled={busy || !iotLifecycleWritable} onClick={() => setRetiring(detail.device)}>{detail.device.deviceOperationId ? 'Kiểm tra yêu cầu gỡ / ngừng sử dụng' : 'Ngừng sử dụng thiết bị'}</Button>}
        {!iotLifecycleWritable && <Typography variant="caption">Chức năng ngừng sử dụng chưa được bật cho môi trường này.</Typography>}
        {detail?.thingsboardDeviceId && <Typography variant="body2">ID ThingsBoard: {detail.thingsboardDeviceId}. Lấy token riêng từ ThingsBoard để cấu hình firmware; không nhập token vào admin web.</Typography>}
        {['PREPARING', 'PREPARATION_FAILED'].includes(detail?.device.lifecycle || '') && <Button disabled={busy || !iotOnboardingWritable} onClick={() => detail && setPreparation({ device: detail.device })}>Tiếp tục chuẩn bị</Button>}
        {detail?.device.lifecycle === 'UNCLAIMED' && <Button disabled={busy || !iotOnboardingWritable} onClick={() => setConfirmPairing(true)}>Cấp mã ghép nối</Button>}
        {pairing && <Alert severity="success"><Typography>Mã ghép nối (chỉ hiện trong phiên này):</Typography><Typography component="code" sx={{ overflowWrap: 'anywhere', userSelect: 'all' }}>{pairing.code}</Typography><Typography>Hết hạn: {date(pairing.expiresAtMs)}. Trong Leafy, mở Tưới cây → Thêm thiết bị và nhập mã. Không chia sẻ công khai.</Typography></Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        <Typography>Lần nhận dữ liệu: {date(detail?.status?.lastSeenAtMs)}. {detail?.status?.online && Date.now() - detail.status.lastSeenAtMs <= 45000 ? 'Đang kết nối' : 'Mất kết nối hoặc dữ liệu đã cũ'}</Typography>
        <TextField label="Tên thiết bị" value={name} onChange={e => setName(e.target.value)} disabled={!iotAdminWritable || busy} />
        <TextField label="Lý do hỗ trợ / thay đổi" value={reason} onChange={e => setReason(e.target.value)} disabled={busy} helperText="Bắt buộc khi đổi tên hoặc dừng node." />
        <Button disabled={!iotAdminWritable || busy || !name.trim() || reason.trim().length < 3} onClick={() => void rename()}>Lưu tên</Button>
        {detail?.nodes.map(n => <Paper key={n.nodeId} variant="outlined" sx={{ p: 2 }}><Typography variant="h6">{n.nodeId} — {n.hardwareMode === 'REAL' ? 'Phần cứng thật' : n.hardwareMode === 'SIMULATED' ? 'Mô phỏng' : 'Vô hiệu hóa'}</Typography>
          <Typography>Cây liên kết: {n.plantRef?.userPlantId || 'Chưa gắn cây'}</Typography><Typography>Chế độ: {n.desiredConfig?.wateringMode}; {n.desiredConfig?.enabled ? 'Đã yêu cầu bật' : 'Đã yêu cầu tắt'}. {n.appliedConfigVersion === n.desiredConfig?.version ? 'Cấu hình đã đồng bộ' : 'Đang chờ đồng bộ'}</Typography>
          <Button color="error" disabled={!iotAdminWritable || busy || reason.trim().length < 3} onClick={() => setStopNode(n.nodeId)}>Yêu cầu dừng</Button></Paper>)}
        {detail?.nodesTruncated && <Alert severity="warning">Danh sách node vượt giới hạn hiển thị. Chưa tải toàn bộ node.</Alert>}
        {command && <Alert severity="info">Lệnh dừng: {states[command.state] || command.state}. <Button disabled={busy} onClick={() => void refreshCommand()}>Kiểm tra kết quả</Button></Alert>}
      </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={() => setDetail(null)}>Đóng</Button></DialogActions>
    </Dialog>
    <Dialog open={confirmPairing} onClose={() => !busy && setConfirmPairing(false)}><DialogTitle>Cấp mã ghép nối mới?</DialogTitle><DialogContent>Mã cũ chưa dùng sẽ hết hiệu lực. Mã mới có hiệu lực 24 giờ và cho phép một tài khoản nhận thiết bị. Nếu mất phản hồi, hãy cấp lại mã mới.</DialogContent><DialogActions><Button disabled={busy} onClick={() => setConfirmPairing(false)}>Hủy</Button><Button disabled={busy} onClick={() => void issuePairing()}>Cấp mã</Button></DialogActions></Dialog>
    {retiring && <RetireDeviceDialog device={retiring} onClose={() => { setRetiring(null); void load(); }} onDone={() => { const id = retiring.id; setRetiring(null); void load(); void open(id); }} />}
    {preparation && <DevicePreparationDialog device={preparation.device} onClose={() => setPreparation(null)} onPrepared={id => { setPreparation(null); void load(); void open(id); }} />}
    <Dialog open={!!stopNode} onClose={() => !busy && setStopNode(null)}><DialogTitle>Yêu cầu dừng {stopNode}?</DialogTitle><DialogContent>Backend sẽ gửi lệnh và chờ thiết bị xác nhận. Gửi thành công chưa có nghĩa bơm đã dừng.</DialogContent><DialogActions><Button disabled={busy} onClick={() => setStopNode(null)}>Hủy</Button><Button color="error" disabled={busy} onClick={() => void stop()}>Gửi yêu cầu dừng</Button></DialogActions></Dialog>
  </Stack>;
}
