export const PRODUCTION_PROJECT = 'leafyapp-cf95a';

export type EnvironmentKind = 'dev' | 'production';
export type Environment = { kind: EnvironmentKind; projectId: string };

type Env = Record<string, string | undefined>;

function requireConfig(env: Env): string {
  const projectId = env.VITE_FIREBASE_PROJECT_ID;
  if (!projectId || !env.VITE_FIREBASE_API_KEY || !env.VITE_FIREBASE_AUTH_DOMAIN || !env.VITE_FIREBASE_APP_ID) {
    throw new Error('Thiếu cấu hình Firebase. Tạo .env.production.local theo .env.production.example.');
  }
  return projectId;
}

/**
 * Kiểm tra cấu hình theo mode của Vite. Không bao giờ tự chuyển project.
 * - production (mặc định `npm run dev`/`npm run build`): phải xác nhận đúng project production
 *   bằng VITE_CONFIRM_PRODUCTION; thay đổi trên web ghi thẳng vào dữ liệu thật.
 * - development: project dev riêng, phải khớp VITE_DEV_PROJECT_ID và khác production.
 */
export function validateEnvironment(mode: string, env: Env): Environment {
  if (mode !== 'development' && mode !== 'production') throw new Error('Môi trường không hợp lệ');
  const projectId = requireConfig(env);
  if (mode === 'production') {
    if (projectId !== PRODUCTION_PROJECT || env.VITE_CONFIRM_PRODUCTION !== PRODUCTION_PROJECT) {
      throw new Error('Chưa xác nhận đúng project production');
    }
    return { kind: 'production', projectId };
  }
  if (projectId === PRODUCTION_PROJECT || projectId !== env.VITE_DEV_PROJECT_ID) {
    throw new Error('Project dev không khớp hoặc trỏ vào production');
  }
  return { kind: 'dev', projectId };
}
