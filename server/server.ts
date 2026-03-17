import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';
import cors from 'cors';

const app = express();
app.use(cors());

// Basic health check
app.get('/', (req, res) => res.send('Signaling Server is up'));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Map of peerID -> WebSocket
const clients = new Map<string, WebSocket>();

// Custom type logic for keep-alive
interface ExtendedWebSocket extends WebSocket {
    isAlive: boolean;
}

const heartbeat = setInterval(() => {
    wss.clients.forEach((ws: WebSocket) => {
        const extWs = ws as ExtendedWebSocket;
        if (extWs.isAlive === false) return extWs.terminate();
        extWs.isAlive = false;
        extWs.ping();
    });
}, 30000);

wss.on('connection', (ws: WebSocket) => {
    const extWs = ws as ExtendedWebSocket;
    extWs.isAlive = true;
    extWs.on('pong', () => { extWs.isAlive = true; });

    let currentPeerId: string | null = null;

    extWs.on('message', (message: string) => {
        try {
            const data = JSON.parse(message.toString());

            switch (data.type) {
                case 'register':
                    if (data.peerId && typeof data.peerId === 'string') {
                        // Remove previous association if exists
                        if (currentPeerId && clients.get(currentPeerId) === extWs) {
                            clients.delete(currentPeerId);
                        }
                        currentPeerId = data.peerId;
                        clients.set(currentPeerId as string, extWs);
                        extWs.send(JSON.stringify({ type: 'registered', peerId: currentPeerId }));
                    }
                    break;

                case 'signal':
                    if (!currentPeerId) {
                        extWs.send(JSON.stringify({ type: 'error', message: 'Not registered' }));
                        break;
                    }
                    // Relay entirely encrypted payload
                    if (data.target && clients.has(data.target)) {
                        const targetWs = clients.get(data.target);
                        if (targetWs && targetWs.readyState === WebSocket.OPEN) {
                            targetWs.send(JSON.stringify({
                                type: 'signal',
                                sender: currentPeerId, // Provide sender so target knows who replies
                                payload: data.payload, // Encrypted payload
                            }));
                        }
                    } else {
                        extWs.send(JSON.stringify({ type: 'error', message: 'Target offline' }));
                    }
                    break;

                case 'check_presence':
                    const isOnline = clients.has(data.target);
                    extWs.send(JSON.stringify({ type: 'presence', target: data.target, online: isOnline }));
                    break;
            }
        } catch (e) {
            console.error('Invalid message format received');
        }
    });

    extWs.on('close', () => {
        if (currentPeerId && clients.get(currentPeerId) === extWs) {
            clients.delete(currentPeerId);
        }
    });
});

wss.on('close', () => {
    clearInterval(heartbeat);
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
    console.log(`Minimal signaling server running on port ${PORT}`);
});
