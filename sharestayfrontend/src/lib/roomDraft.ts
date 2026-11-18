// src/lib/roomDraft.ts
// 룸 등록 임시저장: 글자·선택값은 localStorage, 사진은 IndexedDB (새로고침·창 닫힘에도 유지)
const KEY = (owner: string) => `sharestay.roomDraft.v1:${owner}`;
const DB = "sharestay-drafts";
const STORE = "roomImages";

export interface RoomDraft<V> {
  values: V;
  lifestyle: string[];
  facilities: string[];
  savedAt: string;
}

export function loadDraft<V>(owner: string): RoomDraft<V> | null {
  try {
    const raw = localStorage.getItem(KEY(owner));
    return raw ? (JSON.parse(raw) as RoomDraft<V>) : null;
  } catch {
    return null;
  }
}

export function saveDraft<V>(owner: string, draft: Omit<RoomDraft<V>, "savedAt">): string | null {
  try {
    const savedAt = new Date().toISOString();
    localStorage.setItem(KEY(owner), JSON.stringify({ ...draft, savedAt }));
    return savedAt;
  } catch {
    return null;
  }
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

type StoredImage = { name: string; type: string; lastModified: number; blob: Blob };

export async function saveDraftImages(owner: string, files: File[]) {
  const db = await openDb();
  if (!db) return;
  const items: StoredImage[] = files.map((f) => ({ name: f.name, type: f.type, lastModified: f.lastModified, blob: f }));
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(items, owner);
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

export async function loadDraftImages(owner: string): Promise<File[]> {
  const db = await openDb();
  if (!db) return [];
  const items = await new Promise<StoredImage[] | undefined>((resolve) => {
    try {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(owner);
      req.onsuccess = () => resolve(req.result as StoredImage[] | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
  db.close();
  return (items ?? []).map((i) => new File([i.blob], i.name, { type: i.type, lastModified: i.lastModified }));
}

export async function clearDraft(owner: string) {
  try {
    localStorage.removeItem(KEY(owner));
  } catch {
    /* ignore */
  }
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(owner);
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}
