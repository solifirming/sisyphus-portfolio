import { ASSETS_ORIGIN } from '../config/site';

/**
 * 统一媒体 URL 解析器：
 * - 生产构建（默认）输出 https://assets.srzf.asia/media/...（或 PUBLIC_ASSETS_ORIGIN 覆盖）
 * - 本地离线预览（PUBLIC_USE_LOCAL_MEDIA=true，即 npm run build:local / dev:local）保留 /media/...
 */
export function mediaUrl(path: string): string {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;

  const clean = path.startsWith('/') ? path : `/${path}`;
  const useLocal =
    process.env.PUBLIC_USE_LOCAL_MEDIA === 'true' ||
    import.meta.env.PUBLIC_USE_LOCAL_MEDIA === 'true';
  if (useLocal) return clean;

  const base = (
    process.env.PUBLIC_ASSETS_ORIGIN ||
    import.meta.env.PUBLIC_ASSETS_ORIGIN ||
    ASSETS_ORIGIN
  ).replace(/\/+$/, '');

  return `${base}${clean}`;
}
