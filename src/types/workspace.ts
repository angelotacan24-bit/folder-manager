export type Section = 'Dashboard' | 'Subjects' | 'Code Studio' | 'Files' | 'Settings';

export type SettingsTab =
  | 'account'
  | 'appearance'
  | 'storage'
  | 'history'
  | 'privacy'
  | 'security'
  | 'bridge';

export type FileCategory = 'code' | 'web' | 'pdf' | 'docx' | 'image' | 'png' | 'file';
export type SeasonalThemeId = 'classic' | 'auto' | 'spring' | 'summer' | 'autumn' | 'winter';
export type FileSortMode = 'locked-asc' | 'name-asc' | 'name-desc' | 'newest' | 'size-desc';

export interface WorkspaceFile {
  id: number;
  file_name: string;
  file_type: FileCategory;
  language: string;
  subject: string;
  file_size: number;
  mime_type?: string;
  source_device: string;
  content: string;
  created_at?: string;
  updated_at?: string;
  isBuiltIn?: boolean;
  isReadOnly?: boolean;
  assetUrl?: string;
  isPortal?: boolean;
  portalTitle?: string;
  portalSubtitle?: string;
  portalDescription?: string;
  linkedCssName?: string;
}

export interface Subject {
  id: number;
  subject_code: string;
  subject_name: string;
  semester: string;
  instructor: string;
}

export interface ActivityEntry {
  action_type: string;
  file_name: string;
  details: string;
  timestamp: string;
}

export interface DeviceConnection {
  platform: 'android' | 'huawei' | 'windows' | 'macos';
  device_name: string;
  folder_path: string;
  last_synced_at: string;
}

export interface CustomFolder {
  id: number;
  name: string;
}

export interface UserProfile {
  first_name: string;
  middle_name?: string;
  last_name: string;
  course: string;
  year: string;
  section: string;
  email: string;
  bio?: string;
  school?: string;
  coverAccent?: 'blue' | 'amber' | 'emerald' | 'slate';
  avatar?: string;
}

export type BotRole = 'generator' | 'debugger' | 'explainer' | 'algorithms';
export type BotMode = 'auto' | 'online' | 'offline';

export interface WorkspaceData {
  subjects: Subject[];
  files: WorkspaceFile[];
  deletedBuiltInIds?: number[];
  activity: ActivityEntry[];
  user: UserProfile;
  devices: DeviceConnection[];
  folders: CustomFolder[];
  theme: 'light' | 'dark';
  seasonalTheme?: SeasonalThemeId;
  background: '' | 'Subtle Dot Matrix';
  fontSize: number;
}

export interface LocalAccountRecord {
  email: string;
  salt: string;
  digest: string;
}

export type ModalState =
  | null
  | { type: 'folder' }
  | { type: 'rename-folder'; id: number }
  | { type: 'subject' }
  | { type: 'file'; folder: string }
  | { type: 'rename'; id: number }
  | { type: 'move'; id: number }
  | { type: 'batch-move'; ids: number[] }
  | { type: 'share'; id: number }
  | { type: 'menu'; id: number }
  | { type: 'quick-actions'; id: number }
  | { type: 'document'; id: number; docType: 'pdf' | 'docx' | 'text' }
  | { type: 'review-studio'; id: number }
  | { type: 'web-studio'; id: number }
  | { type: 'image'; id: number }
  | { type: 'properties'; id: number }
  | { type: 'convert-txt'; id: number }
  | { type: 'save-options' }
  | { type: 'it-folder' }
  | { type: 'credits' }
  | { type: 'verify-sensitive'; actionLabel: string }
  | { type: 'output' }
  | {
      type: 'confirm';
      title: string;
      message: string;
      confirmLabel: string;
      onConfirm: () => void;
    };
