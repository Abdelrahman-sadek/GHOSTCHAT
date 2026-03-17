import { useState, useEffect, useRef } from 'react';
import { PrivacyChatClient, type ConnectionState, type ChatMessage } from './PrivacyChatClient';
import { storeOfflineMessage, getOfflineMessages, deleteOfflineMessage } from './db';

const SIGNALING_URL = 'ws://localhost:3001';

function App() {
  const [client, setClient] = useState<PrivacyChatClient | null>(null);
  const [myId, setMyId] = useState<string>('');
  const [targetId, setTargetId] = useState<string>('');
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [offlineQueueCount, setOfflineQueueCount] = useState<number>(0);
  const [inputText, setInputText] = useState('');
  const [copyFeedback, setCopyFeedback] = useState(false);

  const chatAreaRef = useRef<HTMLDivElement>(null);

  const checkOfflineMessages = async (target: string) => {
    try {
      const queue = await getOfflineMessages(target);
      setOfflineQueueCount(queue.length);
    } catch (e) {
      // DB not ready or empty
    }
  };

  useEffect(() => {
    if (targetId) {
      checkOfflineMessages(targetId);
    }
  }, [targetId, connectionState]);

  useEffect(() => {
    const initClient = async () => {
      const newClient = new PrivacyChatClient(SIGNALING_URL);

      newClient.onConnectionStateChange = (state) => {
        setConnectionState(state);
      };

      newClient.onMessageReceived = (msg) => {
        setMessages((prev) => [...prev, msg]);
      };

      try {
        const id = await newClient.initialize();
        setMyId(id);
        setClient(newClient);
      } catch (e) {
        console.error('Initialization error:', e);
      }
    };

    initClient();

    return () => {
      client?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (connectionState === 'disconnected' && targetId) {
       // Optional: reset target if disconnected for a while
    }
  }, [connectionState]);

  useEffect(() => {
    // Auto-scroll to bottom of chat
    if (chatAreaRef.current) {
      chatAreaRef.current.scrollTop = chatAreaRef.current.scrollHeight;
    }
  }, [messages]);

  const handleConnect = () => {
    if (!targetId.trim()) return;
    client?.connectToPeer(targetId.trim());
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !client) return;

    if (connectionState !== 'connected') {
      // Enqueue offline message locally
      const fakeId = crypto.randomUUID();
      const now = Date.now();

      await storeOfflineMessage({
        id: fakeId,
        targetId: targetId.trim(),
        text: inputText.trim(),
        timestamp: now
      });

      setMessages((prev) => [...prev, {
        id: fakeId,
        sender: myId,
        text: inputText.trim(),
        timestamp: now,
        isOfflinePending: true
      }]);
      setInputText('');
      checkOfflineMessages(targetId.trim());
      return;
    }

    try {
      const msg = await client.sendMessage(inputText.trim());
      setMessages((prev) => [...prev, msg]);
      setInputText('');
    } catch (e) {
      console.error('Failed to send:', e);
    }
  };

  const flushOfflineQueue = async () => {
    if (!client || connectionState !== 'connected' || !targetId) return;
    const pending = await getOfflineMessages(targetId);
    for (const p of pending) {
      try {
        await client.sendMessage(p.text, p.timestamp, p.id, true);
        await deleteOfflineMessage(p.id);
        setMessages((prev) => prev.map(m => m.id === p.id ? { ...m, isOfflinePending: false } : m));
      } catch (e) {
        console.error('Failed delayed send', e);
      }
    }
    checkOfflineMessages(targetId);
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(myId);
    setCopyFeedback(true);
    setTimeout(() => setCopyFeedback(false), 2000);
  };

  return (
    <div className="app-container">
      <div className="header">
        <div className="title-row">
          <h1 className="title">👻 GhostChat P2P</h1>
          <div className={`status-badge ${connectionState}`}>
            {connectionState === 'connected' ? 'Connected' :
              connectionState === 'connecting' ? 'Connecting…' : 'Disconnected'}
          </div>
        </div>

        <div className="my-id-card">
          <span>Your Secure Identity Key</span>
          <div className="id-text">{myId || 'Generating keys…'}</div>
          <button
            className="btn"
            style={{ padding: '7px 16px', fontSize: '0.8rem', background: copyFeedback ? '#3fb950' : undefined }}
            onClick={copyToClipboard}
          >
            {copyFeedback ? '✓ Copied!' : '📋 Copy My ID'}
          </button>
        </div>

        {connectionState !== 'connected' && (
          <div className="connect-row">
            <input
              type="text"
              className="connect-input"
              placeholder="Paste partner's identity key here..."
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              disabled={connectionState === 'connecting'}
            />
            <button
              className="btn"
              onClick={handleConnect}
              disabled={!targetId.trim() || connectionState === 'connecting'}
            >
              Connect
            </button>
          </div>
        )}

        {connectionState === 'connected' && offlineQueueCount > 0 && (
          <button
            className="btn"
            style={{ background: 'rgba(210,153,34,0.15)', color: '#d29922', border: '1px solid rgba(210,153,34,0.3)' }}
            onClick={flushOfflineQueue}
          >
            ⟳ Sync {offlineQueueCount} Offline Message{offlineQueueCount > 1 ? 's' : ''}
          </button>
        )}
      </div>

      <div className="chat-area" ref={chatAreaRef}>
        {messages.map((m) => {
          const isMine = m.sender === myId;
          return (
            <div key={m.id} className={`message-bubble ${isMine ? 'mine' : 'theirs'}`} style={{ opacity: m.isOfflinePending ? 0.55 : 1 }}>
              {m.text}
              {(m.isDelayedDelivery || m.isOfflinePending) && (
                <div className="message-meta">
                  {m.isOfflinePending
                    ? '🕒 Queued for delivery'
                    : `⏰ Sent ${new Date(m.timestamp).toLocaleTimeString()} · delivered late`}
                </div>
              )}
            </div>
          );
        })}
        {messages.length === 0 && connectionState === 'connected' && (
          <div style={{ alignSelf: 'center', color: '#8b949e', marginTop: 'auto', marginBottom: 'auto' }}>
            Connection established. Messages are strongly encrypted and P2P.
          </div>
        )}
      </div>

      <form className="input-area" onSubmit={handleSend}>
        <input
          type="text"
          placeholder="Type an untraceable message..."
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={connectionState !== 'connected'}
        />
        <button
          type="submit"
          className="btn"
          disabled={!inputText.trim() || !client || (connectionState !== 'connected' && !targetId)}
        >
          {connectionState === 'connected' ? 'Send' : 'Queue'}
        </button>
      </form>
    </div>
  );
}

export default App;
