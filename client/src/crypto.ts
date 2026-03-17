export async function generateIdentityKeys(): Promise<CryptoKeyPair> {
    return await window.crypto.subtle.generateKey(
        {
            name: 'ECDSA',
            namedCurve: 'P-256',
        },
        true,
        ['sign', 'verify']
    );
}

export async function generateEphemeralKeys(): Promise<CryptoKeyPair> {
    return await window.crypto.subtle.generateKey(
        {
            name: 'ECDH',
            namedCurve: 'P-256',
        },
        true,
        ['deriveKey', 'deriveBits']
    );
}

// Export key to string for sharing
export async function exportKeyToBase64(key: CryptoKey): Promise<string> {
    const exported = await window.crypto.subtle.exportKey('spki', key);
    const exportedArray = new Uint8Array(exported);
    return btoa(String.fromCharCode(...exportedArray));
}

// Export private key to JWK for local storage
export async function exportPrivateKeyToJwk(key: CryptoKey): Promise<JsonWebKey> {
    return await window.crypto.subtle.exportKey('jwk', key);
}

// Import private key from JWK
export async function importPrivateKeyFromJwk(jwk: JsonWebKey): Promise<CryptoKey> {
    return await window.crypto.subtle.importKey(
        'jwk',
        jwk,
        {
            name: 'ECDSA',
            namedCurve: 'P-256',
        },
        true,
        ['sign']
    );
}

export async function importKeyFromBase64(base64: string, type: 'ECDSA' | 'ECDH'): Promise<CryptoKey> {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }

    return await window.crypto.subtle.importKey(
        'spki',
        bytes.buffer,
        {
            name: type,
            namedCurve: 'P-256',
        },
        true,
        type === 'ECDSA' ? ['verify'] : []
    );
}

export async function signData(privateKey: CryptoKey, data: string): Promise<string> {
    const enc = new TextEncoder();
    const signature = await window.crypto.subtle.sign(
        {
            name: 'ECDSA',
            hash: { name: 'SHA-256' },
        },
        privateKey,
        enc.encode(data)
    );
    const signatureArray = new Uint8Array(signature);
    return btoa(String.fromCharCode(...signatureArray));
}

export async function verifySignature(publicKey: CryptoKey, signatureBase64: string, data: string): Promise<boolean> {
    const enc = new TextEncoder();
    const binaryString = atob(signatureBase64);
    const signatureBytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        signatureBytes[i] = binaryString.charCodeAt(i);
    }

    return await window.crypto.subtle.verify(
        {
            name: 'ECDSA',
            hash: { name: 'SHA-256' },
        },
        publicKey,
        signatureBytes,
        enc.encode(data)
    );
}

export async function deriveSharedSecret(privateKey: CryptoKey, publicKey: CryptoKey): Promise<CryptoKey> {
    return await window.crypto.subtle.deriveKey(
        {
            name: 'ECDH',
            public: publicKey,
        },
        privateKey,
        {
            name: 'AES-GCM',
            length: 256,
        },
        true,
        ['encrypt', 'decrypt']
    );
}

export async function encryptMessage(key: CryptoKey, message: string): Promise<{ ciphertext: string; iv: string }> {
    const enc = new TextEncoder();
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const ciphertextBuffer = await window.crypto.subtle.encrypt(
        {
            name: 'AES-GCM',
            iv: iv,
        },
        key,
        enc.encode(message)
    );

    const ciphertextArray = new Uint8Array(ciphertextBuffer);
    return {
        ciphertext: btoa(String.fromCharCode(...ciphertextArray)),
        iv: btoa(String.fromCharCode(...iv)),
    };
}

export async function decryptMessage(key: CryptoKey, ciphertextBase64: string, ivBase64: string): Promise<string> {
    const dec = new TextDecoder();

    const ctBinary = atob(ciphertextBase64);
    const ctBytes = new Uint8Array(ctBinary.length);
    for (let i = 0; i < ctBinary.length; i++) ctBytes[i] = ctBinary.charCodeAt(i);

    const ivBinary = atob(ivBase64);
    const ivBytes = new Uint8Array(ivBinary.length);
    for (let i = 0; i < ivBinary.length; i++) ivBytes[i] = ivBinary.charCodeAt(i);

    const decryptedBuffer = await window.crypto.subtle.decrypt(
        {
            name: 'AES-GCM',
            iv: ivBytes,
        },
        key,
        ctBytes
    );

    return dec.decode(decryptedBuffer);
}
