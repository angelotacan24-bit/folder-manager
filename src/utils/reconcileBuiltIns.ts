import type { WorkspaceFile } from '../types/workspace';
import { IT111_BUILT_IN_FILES, IT111_BUILT_IN_IDS } from './it111BuiltIns';
import { IT112_LOCKED_BUILT_IN_FILES, IT112_LOCKED_IDS } from './it112Activities';

const LEGACY_REMOVED_BUILTIN_IDS = new Set<number>([
  802,
  101, 102, 103, 104, 105, 106, 107, 108, 109, 110,
  111, 112, 113, 114, 115, 116, 117, 118, 119, 120,
]);

const LEGACY_REMOVED_BUILTIN_SOURCES = new Set([
  'Built-in Portal',
  'Built-in Attachment',
  'Built-in System',
]);

/**
 * Reconciles workspace files:
 * - Always keeps all 3 protected undeleteable IT111 files (WebWise IoT Gateway Portal + 2 Group 8 PDFs)
 * - Always keeps all 21 protected undeleteable IT112 C activity files (activity01..20 + index.txt)
 * - Preserves all user-created / uploaded / duplicated files
 * - Strips removed legacy IT111 files, standalone style.css (#802), and the 20 extra IT112 starter files (#101..120)
 */
export function reconcileWorkspaceBuiltIns(
  rawFiles: WorkspaceFile[],
  _deletedBuiltInIds: number[] = []
): {
  files: WorkspaceFile[];
  changed: boolean;
} {
  const lockedList = [...IT111_BUILT_IN_FILES, ...IT112_LOCKED_BUILT_IN_FILES];
  const lockedIds = new Set<number>([...IT111_BUILT_IN_IDS, ...IT112_LOCKED_IDS]);

  const existingById = new Map<number, WorkspaceFile>();
  for (const f of rawFiles) {
    if (f && typeof f.id === 'number') {
      existingById.set(f.id, f);
    }
  }

  let changed = false;

  const userFiles = rawFiles.filter((f) => {
    if (lockedIds.has(f.id)) return false;
    if (LEGACY_REMOVED_BUILTIN_IDS.has(f.id)) {
      changed = true;
      return false;
    }
    if (LEGACY_REMOVED_BUILTIN_SOURCES.has(f.source_device || '')) {
      changed = true;
      return false;
    }
    if (
      f.isBuiltIn &&
      f.source_device !== 'Built-in IT111' &&
      f.source_device !== 'Built-in Activity'
    ) {
      changed = true;
      return false;
    }
    return true;
  });

  const hydratedLocked = lockedList.map((canonical) => {
    const ex = existingById.get(canonical.id);
    if (
      !ex ||
      !ex.isBuiltIn ||
      !ex.isReadOnly ||
      ex.file_name !== canonical.file_name ||
      ex.subject !== canonical.subject ||
      ex.assetUrl !== canonical.assetUrl ||
      ex.content !== canonical.content
    ) {
      changed = true;
    }
    return { ...canonical, isBuiltIn: true, isReadOnly: true };
  });

  return {
    files: [...hydratedLocked, ...userFiles],
    changed,
  };
}

export function getAllProtectedIds(): Set<number> {
  return new Set<number>([...IT111_BUILT_IN_IDS, ...IT112_LOCKED_IDS]);
}
