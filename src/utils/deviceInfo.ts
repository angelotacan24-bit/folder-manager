export interface DeviceProfile {
  osName: string;
  osVersion: string;
  deviceBrand: string;
  formFactor: 'Phone' | 'Tablet' | 'Desktop';
  browser: string;
  isMobile: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isHuawei: boolean;
  isStandalonePWA: boolean;
  supportsDirectoryPicker: boolean;
  supportsFilePicker: boolean;
  supportsSavePicker: boolean;
  supportsOPFS: boolean;
  supportsWebShare: boolean;
  supportsPersistentStorage: boolean;
  storageHint: string;
}

export interface StorageEstimateInfo {
  usageBytes: number;
  quotaBytes: number;
  percentUsed: number;
  persisted: boolean;
  supported: boolean;
}

export function detectDeviceProfile(): DeviceProfile {
  if (typeof navigator === 'undefined') {
    return {
      osName: 'Unknown',
      osVersion: '',
      deviceBrand: 'Device',
      formFactor: 'Desktop',
      browser: 'Browser',
      isMobile: false,
      isIOS: false,
      isAndroid: false,
      isHuawei: false,
      isStandalonePWA: false,
      supportsDirectoryPicker: false,
      supportsFilePicker: false,
      supportsSavePicker: false,
      supportsOPFS: false,
      supportsWebShare: false,
      supportsPersistentStorage: false,
      storageHint: 'Local browser storage',
    };
  }

  const ua = navigator.userAgent || '';
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string; mobile?: boolean } })
    .userAgentData?.platform || navigator.platform || '';

  const isHuawei = /huawei|harmonyos|honor|hms/i.test(ua);
  const isIPad = /ipad/i.test(ua) || (platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isIPhone = /iphone|ipod/i.test(ua);
  const isIOS = isIPad || isIPhone;
  const isAndroid = /android/i.test(ua);
  const isWindows = /win/i.test(platform) || /windows/i.test(ua);
  const isMac = !isIOS && (/mac/i.test(platform) || /macintosh|mac os x/i.test(ua));
  const isChromeOS = /cros/i.test(ua);
  const isLinux = !isAndroid && !isChromeOS && /linux/i.test(platform + ' ' + ua);

  let osName = 'Unknown OS';
  let osVersion = '';
  let deviceBrand = 'Desktop Computer';
  let formFactor: 'Phone' | 'Tablet' | 'Desktop' = 'Desktop';
  let storageHint = 'Local hard drive / browser storage';

  if (isHuawei) {
    osName = /harmonyos/i.test(ua) ? 'HarmonyOS' : 'Android (Huawei)';
    const m = ua.match(/HarmonyOS[ /]?([\d.]+)|Android[ /]?([\d.]+)/i);
    osVersion = m ? m[1] || m[2] || '' : '';
    deviceBrand = /honor/i.test(ua) ? 'Honor Device' : 'Huawei Device';
    formFactor = /tablet|pad/i.test(ua) ? 'Tablet' : 'Phone';
    storageHint = 'Internal storage · Huawei Files / Downloads';
  } else if (isIOS) {
    osName = isIPad ? 'iPadOS' : 'iOS';
    const m = ua.match(/OS ([\d_]+)/i);
    osVersion = m ? m[1].replace(/_/g, '.') : '';
    deviceBrand = isIPad ? 'iPad' : 'iPhone';
    formFactor = isIPad ? 'Tablet' : 'Phone';
    storageHint = 'On My iPhone / iPad · Files app';
  } else if (isAndroid) {
    osName = 'Android';
    const m = ua.match(/Android[ /]?([\d.]+)/i);
    osVersion = m ? m[1] : '';
    if (/samsung|sm-/i.test(ua)) deviceBrand = 'Samsung Galaxy';
    else if (/pixel/i.test(ua)) deviceBrand = 'Google Pixel';
    else if (/xiaomi|redmi|poco/i.test(ua)) deviceBrand = 'Xiaomi / Redmi';
    else if (/oppo/i.test(ua)) deviceBrand = 'OPPO';
    else if (/vivo/i.test(ua)) deviceBrand = 'vivo';
    else if (/realme/i.test(ua)) deviceBrand = 'realme';
    else if (/oneplus/i.test(ua)) deviceBrand = 'OnePlus';
    else deviceBrand = 'Android Phone';
    formFactor = /mobile/i.test(ua) ? 'Phone' : 'Tablet';
    storageHint = 'Internal storage · Documents / Downloads';
  } else if (isWindows) {
    osName = 'Windows';
    if (/windows nt 10\.0/i.test(ua)) osVersion = '10 / 11';
    else if (/windows nt 6\.3/i.test(ua)) osVersion = '8.1';
    deviceBrand = 'Windows PC';
    storageHint = 'Local disk · Documents / Downloads';
  } else if (isMac) {
    osName = 'macOS';
    const m = ua.match(/Mac OS X ([\d_]+)/i);
    osVersion = m ? m[1].replace(/_/g, '.') : '';
    deviceBrand = 'Mac';
    storageHint = 'Macintosh HD · Finder / Documents';
  } else if (isChromeOS) {
    osName = 'ChromeOS';
    deviceBrand = 'Chromebook';
    storageHint = 'My files · Downloads';
  } else if (isLinux) {
    osName = 'Linux';
    deviceBrand = 'Linux Workstation';
    storageHint = 'Home directory · Downloads';
  }

  let browser = 'Web Browser';
  if (/edg/i.test(ua)) browser = 'Edge';
  else if (/opr|opera/i.test(ua)) browser = 'Opera';
  else if (/huaweibrowser/i.test(ua)) browser = 'Huawei Browser';
  else if (/samsungbrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/crios|chrome/i.test(ua)) browser = 'Chrome';
  else if (/fxios|firefox/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';

  const isStandalonePWA =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true);

  const w = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : {};

  return {
    osName,
    osVersion,
    deviceBrand,
    formFactor,
    browser,
    isMobile: isIOS || isAndroid || isHuawei || formFactor !== 'Desktop',
    isIOS,
    isAndroid,
    isHuawei,
    isStandalonePWA,
    supportsDirectoryPicker: typeof w.showDirectoryPicker === 'function',
    supportsFilePicker: typeof w.showOpenFilePicker === 'function',
    supportsSavePicker: typeof w.showSaveFilePicker === 'function',
    supportsOPFS: typeof navigator.storage?.getDirectory === 'function',
    supportsWebShare: typeof navigator.share === 'function',
    supportsPersistentStorage: typeof navigator.storage?.persist === 'function',
    storageHint,
  };
}

export async function getStorageEstimate(): Promise<StorageEstimateInfo> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { usageBytes: 0, quotaBytes: 0, percentUsed: 0, persisted: false, supported: false };
  }
  try {
    const estimate = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    const usageBytes = estimate.usage ?? 0;
    const quotaBytes = estimate.quota ?? 0;
    const percentUsed = quotaBytes > 0 ? Math.min(100, (usageBytes / quotaBytes) * 100) : 0;
    return { usageBytes, quotaBytes, percentUsed, persisted, supported: true };
  } catch {
    return { usageBytes: 0, quotaBytes: 0, percentUsed: 0, persisted: false, supported: false };
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return 'Just now';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function inferFileMeta(fileName: string, mimeType = ''): {
  file_type: 'code' | 'web' | 'pdf' | 'docx' | 'image' | 'png' | 'file';
  language: string;
} {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  if (ext === 'pdf' || mimeType === 'application/pdf') return { file_type: 'pdf', language: 'pdf' };
  if (ext === 'doc' || ext === 'docx') return { file_type: 'docx', language: 'docx' };
  if (ext === 'png') return { file_type: 'png', language: 'image' };
  if (['jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext) || mimeType.startsWith('image/')) {
    return { file_type: 'image', language: 'image' };
  }
  if (['html', 'htm'].includes(ext)) return { file_type: 'web', language: 'html' };
  if (ext === 'css') return { file_type: 'code', language: 'css' };
  if (['js', 'mjs', 'cjs'].includes(ext)) return { file_type: 'code', language: 'javascript' };
  if (['ts', 'tsx'].includes(ext)) return { file_type: 'code', language: 'typescript' };
  if (ext === 'jsx') return { file_type: 'code', language: 'javascript' };
  if (ext === 'py') return { file_type: 'code', language: 'python' };
  if (ext === 'c' || ext === 'h') return { file_type: 'code', language: 'c' };
  if (['cpp', 'cc', 'hpp'].includes(ext)) return { file_type: 'code', language: 'cpp' };
  if (ext === 'java') return { file_type: 'code', language: 'java' };
  if (ext === 'sql') return { file_type: 'code', language: 'sql' };
  if (ext === 'json') return { file_type: 'code', language: 'json' };
  if (ext === 'md' || ext === 'markdown') return { file_type: 'code', language: 'markdown' };
  if (ext === 'txt' || ext === 'csv' || ext === 'log' || ext === 'xml' || ext === 'yaml' || ext === 'yml') {
    return { file_type: 'code', language: ext === 'txt' ? 'plaintext' : ext };
  }
  return { file_type: 'file', language: ext || 'binary' };
}

export function isTextEditableFile(fileName: string, mimeType = ''): boolean {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const textExts = new Set([
    'txt', 'md', 'markdown', 'c', 'h', 'cpp', 'cc', 'hpp', 'py', 'js', 'jsx', 'ts', 'tsx',
    'mjs', 'css', 'html', 'htm', 'json', 'sql', 'xml', 'csv', 'yaml', 'yml', 'sh', 'java',
    'kt', 'go', 'rs', 'php', 'rb', 'ini', 'env', 'log', 'toml',
  ]);
  return textExts.has(ext) || mimeType.startsWith('text/') || mimeType === 'application/json';
}
