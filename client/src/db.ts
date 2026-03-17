export const DB_NAME = 'PrivacyChatDB';
export const STORE_NAME = 'keys';
export const STORE_MESSAGES = 'offline_messages';

export interface OfflineMessage {
    id: string;
    targetId: string;
    text: string;
    timestamp: number;
}

export function openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 2);

        request.onupgradeneeded = (event) => {
            const db = (event.target as IDBOpenDBRequest).result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
                const msgStore = db.createObjectStore(STORE_MESSAGES, { keyPath: 'id' });
                msgStore.createIndex('targetId', 'targetId', { unique: false });
            }
        };

        request.onsuccess = (event) => {
            resolve((event.target as IDBOpenDBRequest).result);
        };

        request.onerror = (event) => {
            reject((event.target as IDBOpenDBRequest).error);
        };
    });
}

export async function storeIdentityKeys(publicKeyBase64: string, privateKeyJwk: JsonWebKey): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);

        const request = store.put({
            id: 'identity',
            publicKey: publicKeyBase64,
            privateKey: privateKeyJwk
        });

        request.onsuccess = () => resolve();
        request.onerror = (event) => reject((event.target as IDBRequest).error);
    });
}

export async function getIdentityKeys(): Promise<{ publicKey: string, privateKey: JsonWebKey } | null> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);

        const request = store.get('identity');

        request.onsuccess = (event) => {
            const result = (event.target as IDBRequest).result;
            resolve(result ? { publicKey: result.publicKey, privateKey: result.privateKey } : null);
        };

        request.onerror = (event) => reject((event.target as IDBRequest).error);
    });
}

export async function storeOfflineMessage(message: OfflineMessage): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_MESSAGES, 'readwrite');
        const store = tx.objectStore(STORE_MESSAGES);
        const request = store.put(message);

        request.onsuccess = () => resolve();
        request.onerror = (event) => reject((event.target as IDBRequest).error);
    });
}

export async function getOfflineMessages(targetId: string): Promise<OfflineMessage[]> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_MESSAGES, 'readonly');
        const store = tx.objectStore(STORE_MESSAGES);
        const index = store.index('targetId');

        const request = index.getAll(targetId);
        request.onsuccess = (event) => {
            resolve((event.target as IDBRequest).result);
        };
        request.onerror = (event) => reject((event.target as IDBRequest).error);
    });
}

export async function deleteOfflineMessage(id: string): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_MESSAGES, 'readwrite');
        const store = tx.objectStore(STORE_MESSAGES);
        const request = store.delete(id);

        request.onsuccess = () => resolve();
        request.onerror = (event) => reject((event.target as IDBRequest).error);
    });
}
