import {
    generateIdentityKeys,
    exportKeyToBase64,
    exportPrivateKeyToJwk,
    importPrivateKeyFromJwk,
    importKeyFromBase64,
    encryptMessage,
    decryptMessage,
    deriveSharedSecret,
    signData,
    verifySignature,
    generateEphemeralKeys
} from './crypto';

import { getIdentityKeys, storeIdentityKeys } from './db';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface ChatMessage {
    id: string;
    sender: string;
    text: string;
    timestamp: number;
    isOfflinePending?: boolean;
    isDelayedDelivery?: boolean;
}

export class PrivacyChatClient {
    private signalingSocket: WebSocket | null = null;
    private peerConnection: RTCPeerConnection | null = null;
    private dataChannel: RTCDataChannel | null = null;
    private myPrivateKey: CryptoKey | null = null;
    public myPeerId: string = '';

    private targetPeerId: string | null = null;
    private targetIdentityPublicKey: CryptoKey | null = null;
    private mySessionKeys: CryptoKeyPair | null = null;
    private sharedSecretKey: CryptoKey | null = null; // Ephemeral shared secret for messaging encryption

    // Callbacks
    public onConnectionStateChange?: (state: ConnectionState) => void;
    public onMessageReceived?: (msg: ChatMessage) => void;
    public onError?: (err: Error) => void;

    private signalingServerUrl: string;

    constructor(signalingServerUrl: string) {
        this.signalingServerUrl = signalingServerUrl;
    }

    public async initialize(): Promise<string> {
        try {
            const stored = await getIdentityKeys();
            if (stored) {
                this.myPrivateKey = await importPrivateKeyFromJwk(stored.privateKey);
                this.myPeerId = stored.publicKey;
            } else {
                const keys = await generateIdentityKeys();
                this.myPrivateKey = keys.privateKey;

                const pubB64 = await exportKeyToBase64(keys.publicKey);
                const privJwk = await exportPrivateKeyToJwk(keys.privateKey);
                await storeIdentityKeys(pubB64, privJwk);

                this.myPeerId = pubB64;
            }

            this.connectSignalingServer();
            return this.myPeerId;
        } catch (e) {
            console.error('Failed to initialize keys', e);
            throw e;
        }
    }

    private connectSignalingServer() {
        this.signalingSocket = new WebSocket(this.signalingServerUrl);

        this.signalingSocket.onopen = () => {
            this.registerWithSignaling();
        };

        this.signalingSocket.onmessage = async (event) => {
            try {
                const data = JSON.parse(event.data);

                switch (data.type) {
                    case 'registered':
                        console.log('Registered on signaling server');
                        break;

                    case 'signal':
                        await this.handleSignalingMessage(data.sender, data.payload);
                        break;

                    case 'error':
                        console.error('Signaling error:', data.message);
                        this.onError?.(new Error(data.message));
                        if (this.onConnectionStateChange) this.onConnectionStateChange('error');
                        break;

                    case 'presence':
                        console.log('Presence check result:', data);
                        break;
                }
            } catch (e) {
                console.error('Error handling signaling message:', e);
            }
        };

        this.signalingSocket.onerror = (e) => {
            console.error('Signaling websocket error', e);
        };

        this.signalingSocket.onclose = () => {
            console.log('Signaling websocket closed. Reconnecting in 5s...');
            setTimeout(() => this.connectSignalingServer(), 5000);
        };
    }

    private registerWithSignaling() {
        if (this.signalingSocket && this.signalingSocket.readyState === WebSocket.OPEN && this.myPeerId) {
            this.signalingSocket.send(JSON.stringify({
                type: 'register',
                peerId: this.myPeerId
            }));
        }
    }

    private sendSignal(target: string, payload: any) {
        if (this.signalingSocket && this.signalingSocket.readyState === WebSocket.OPEN) {
            this.signalingSocket.send(JSON.stringify({
                type: 'signal',
                target,
                payload
            }));
        }
    }

    private async initializePeerConnection() {
        // Assuming public Google STUN and an untrusted TURN if we configure one
        this.peerConnection = new RTCPeerConnection({
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                // Could add TURN servers here
            ]
        });

        this.peerConnection.onicecandidate = (event) => {
            if (event.candidate && this.targetPeerId) {
                this.sendSignal(this.targetPeerId, {
                    type: 'candidate',
                    candidate: event.candidate,
                });
            }
        };

        this.peerConnection.onconnectionstatechange = () => {
            const state = this.peerConnection?.connectionState;
            if (state === 'connected') {
                if (this.onConnectionStateChange) this.onConnectionStateChange('connected');
            } else if (state === 'disconnected' || state === 'failed') {
                if (this.onConnectionStateChange) this.onConnectionStateChange('disconnected');
                // Reset secret
                this.sharedSecretKey = null;
            }
        };
    }

    private setupDataChannel() {
        if (!this.dataChannel) return;

        this.dataChannel.onopen = () => {
            if (this.onConnectionStateChange) this.onConnectionStateChange('connected');
        };

        this.dataChannel.onclose = () => {
            if (this.onConnectionStateChange) this.onConnectionStateChange('disconnected');
            this.sharedSecretKey = null;
        };

        this.dataChannel.onmessage = async (event) => {
            try {
                const data = JSON.parse(event.data);
                if (data.type === 'chat' && this.sharedSecretKey) {
                    // Verify and Decrypt
                    const isValid = await verifySignature(this.targetIdentityPublicKey!, data.signature, data.ciphertext + data.iv);
                    if (!isValid) throw new Error('Invalid signature');

                    const text = await decryptMessage(this.sharedSecretKey, data.ciphertext, data.iv);
                    if (this.onMessageReceived) {
                        this.onMessageReceived({
                            id: data.id,
                            sender: this.targetPeerId!,
                            text,
                            timestamp: data.timestamp,
                            isDelayedDelivery: data.isDelayedDelivery
                        });
                    }
                }
            } catch (e) {
                console.error('Failed to parse or decrypt message', e);
            }
        };
    }

    public async connectToPeer(targetPeerId: string) {
        if (this.onConnectionStateChange) this.onConnectionStateChange('connecting');
        this.targetPeerId = targetPeerId;

        try {
            // Import target's identity public key
            this.targetIdentityPublicKey = await importKeyFromBase64(targetPeerId, 'ECDSA');
            
            // Generate ephemeral keys for this session (PFS)
            this.mySessionKeys = await generateEphemeralKeys();

            await this.initializePeerConnection();

            this.dataChannel = this.peerConnection!.createDataChannel('chat');
            this.setupDataChannel();

            const offer = await this.peerConnection!.createOffer();
            await this.peerConnection!.setLocalDescription(offer);

            // Export our ephemeral public key and sign it with our Identity Key
            const ephemeralPubB64 = await exportKeyToBase64(this.mySessionKeys.publicKey);
            const signature = await signData(this.myPrivateKey!, ephemeralPubB64);

            this.sendSignal(targetPeerId, {
                type: 'offer',
                sdp: offer,
                ephemeralKey: ephemeralPubB64,
                signature: signature
            });
        } catch (e) {
            console.error('Connection failed', e);
            if (this.onConnectionStateChange) this.onConnectionStateChange('error');
        }
    }

    private async handleSignalingMessage(sender: string, payload: any) {
        if (!this.peerConnection) {
            await this.initializePeerConnection();
        }

        // Accept incoming connection
        if (payload.type === 'offer') {
            if (this.onConnectionStateChange) this.onConnectionStateChange('connecting');
            this.targetPeerId = sender;
            
            // 1. Verify target's identity and their ephemeral key
            this.targetIdentityPublicKey = await importKeyFromBase64(sender, 'ECDSA');
            const isValid = await verifySignature(this.targetIdentityPublicKey, payload.signature, payload.ephemeralKey);
            if (!isValid) throw new Error('Identity verification failed during handshake');

            const targetEphemeralKey = await importKeyFromBase64(payload.ephemeralKey, 'ECDH');
            
            // 2. Generate our own ephemeral keys
            this.mySessionKeys = await generateEphemeralKeys();
            
            // 3. Derive shared secret
            this.sharedSecretKey = await deriveSharedSecret(this.mySessionKeys.privateKey, targetEphemeralKey);

            this.peerConnection!.ondatachannel = (event) => {
                this.dataChannel = event.channel;
                this.setupDataChannel();
            };

            await this.peerConnection!.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            const answer = await this.peerConnection!.createAnswer();
            await this.peerConnection!.setLocalDescription(answer);

            // 4. Send back our ephemeral key and signature
            const ephemeralPubB64 = await exportKeyToBase64(this.mySessionKeys.publicKey);
            const signature = await signData(this.myPrivateKey!, ephemeralPubB64);

            this.sendSignal(sender, {
                type: 'answer',
                sdp: answer,
                ephemeralKey: ephemeralPubB64,
                signature: signature
            });
        } else if (payload.type === 'answer') {
            // 1. Double check identity and verify ephemeral key
            const isValid = await verifySignature(this.targetIdentityPublicKey!, payload.signature, payload.ephemeralKey);
            if (!isValid) throw new Error('Identity verification failed for session response');

            const targetEphemeralKey = await importKeyFromBase64(payload.ephemeralKey, 'ECDH');
            
            // 2. Derive shared secret from our already generated ephemeral key and their response
            this.sharedSecretKey = await deriveSharedSecret(this.mySessionKeys!.privateKey, targetEphemeralKey);

            await this.peerConnection!.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        } else if (payload.type === 'candidate') {
            try {
                await this.peerConnection!.addIceCandidate(new RTCIceCandidate(payload.candidate));
            } catch (e) {
                console.warn('ICE candidate error', e);
            }
        }
    }

    public async sendMessage(text: string, originalTimestamp?: number, customId?: string, isDelayedDelivery?: boolean) {
        if (this.dataChannel?.readyState === 'open' && this.sharedSecretKey && this.myPrivateKey) {
            const { ciphertext, iv } = await encryptMessage(this.sharedSecretKey, text);
            const signature = await signData(this.myPrivateKey, ciphertext + iv);

            const payload = {
                type: 'chat',
                id: customId || crypto.randomUUID(),
                timestamp: originalTimestamp || Date.now(),
                isDelayedDelivery,
                ciphertext,
                iv,
                signature
            };

            this.dataChannel.send(JSON.stringify(payload));

            // Echo back to UI
            const msg: ChatMessage = {
                id: payload.id,
                sender: this.myPeerId,
                text,
                timestamp: payload.timestamp,
                isDelayedDelivery
            };
            return msg;
        } else {
            throw new Error('Data channel not open or encryption keys not ready');
        }
    }

    public disconnect() {
        if (this.dataChannel) {
            this.dataChannel.close();
            this.dataChannel = null;
        }
        if (this.peerConnection) {
            this.peerConnection.close();
            this.peerConnection = null;
        }
        this.targetPeerId = null;
        this.targetIdentityPublicKey = null;
        this.mySessionKeys = null;
        this.sharedSecretKey = null;
        if (this.onConnectionStateChange) this.onConnectionStateChange('disconnected');
    }
}
