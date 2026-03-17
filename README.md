<div align="center">

![GHOSTCHAT Banner](img/ghostchat_banner_1.png)

### *The invisible messenger. Your conversations exist only between you and your peer.*

<br/>

[![Stars](https://img.shields.io/github/stars/yourusername/ghostchat?style=for-the-badge&logo=github&color=58a6ff&labelColor=0d1117)](https://github.com/yourusername/ghostchat/stargazers)
[![Forks](https://img.shields.io/github/forks/yourusername/ghostchat?style=for-the-badge&logo=github&color=8b949e&labelColor=0d1117)](https://github.com/yourusername/ghostchat/network)
[![WebRTC](https://img.shields.io/badge/WebRTC-DataChannels-orange?style=for-the-badge&logo=webrtc&logoColor=white&labelColor=0d1117)](https://webrtc.org)
[![React](https://img.shields.io/badge/React-19-61dafb?style=for-the-badge&logo=react&logoColor=61dafb&labelColor=0d1117)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6?style=for-the-badge&logo=typescript&logoColor=white&labelColor=0d1117)](https://typescriptlang.org)
[![AES-GCM-256](https://img.shields.io/badge/Encryption-AES--GCM--256-22c55e?style=for-the-badge&logo=letsencrypt&logoColor=white&labelColor=0d1117)](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto)
[![No Tracking](https://img.shields.io/badge/Tracking-ZERO-f85149?style=for-the-badge&logo=adblock&logoColor=white&labelColor=0d1117)](#)
[![PRs Welcome](https://img.shields.io/badge/PRs-Welcome-3fb950?style=for-the-badge&logo=git&logoColor=white&labelColor=0d1117)](https://github.com/yourusername/ghostchat/pulls)

<br/>

> 💡 **No accounts. No phone numbers. No servers storing your data. Just pure, encrypted, peer-to-peer chat.**

<br/>

[✨ Features](#-features) · [🔐 Security](#-security-model) · [🏗️ Architecture](#️-architecture) · [🚀 Getting Started](#-getting-started) · [📊 How it Works](#-how-it-works) · [🤝 Contributing](#-contributing)

</div>

---

## ✨ Features

<table>
<tr>
<td width="50%">

### 🔒 Privacy First
| Feature | Status |
|---|:---:|
| End-to-End Encryption (AES-GCM-256) | ✅ |
| Perfect Forward Secrecy (Ephemeral ECDH) | ✅ |
| Zero server-side message storage | ✅ |
| No accounts / No sign-ups | ✅ |
| No analytics / No telemetry | ✅ |
| No IP logging | ✅ |
| Open Source & Auditable | ✅ |

</td>
<td width="50%">

### ⚡ Power Features
| Feature | Status |
|---|:---:|
| Direct P2P via WebRTC DataChannels | ✅ |
| ECDSA Identity & Signature Verification | ✅ |
| Offline Message Queueing (IndexedDB) | ✅ |
| Auto-reconnect signaling | ✅ |
| Delayed delivery acknowledgement | ✅ |
| STUN/TURN NAT traversal | ✅ |
| Mobile-friendly responsive UI | ✅ |

</td>
</tr>
</table>

---

## 🔐 Security Model

<div align="center">
  <img src="img/ghostchat_security_layers_1.png" alt="GHOSTCHAT Security Layers" width="800">
</div>

### 🛡️ Threat Model

| Adversary | Attack Vector | GhostChat's Defense | Impact |
|:---:|---|---|:---:|
| 🕵️ Compromised Signaling Server | Read relayed blobs | All blobs are E2EE — server sees nothing | 🟢 **Nil** |
| 🦹 Man-in-the-Middle (Active) | Intercept & replace keys | ECDSA signatures bind keys to identities | 🟡 **Mitigated** |
| 🔓 Session Key Leak | Recover past sessions | Ephemeral keys discarded on disconnect (PFS) | 🟢 **No history** |
| 💻 Physical Device Access | Extract IndexedDB keys | Long-term identity exposed — no message history | 🟠 **Identity only** |
| 📵 DoS via Signaling | Drop/block registration | Signaling reconnects automatically every 5s | 🟡 **Temporary** |

---

## 🏗️ Architecture

<div align="center">
  <img src="img/ghostchat_architecture_1.png" alt="GHOSTCHAT Architecture" width="800">
</div>

---

## 📊 How it Works

### Phase 1 — Identity Generation (One-time)

```mermaid
flowchart LR
    A([🌐 Browser Opens]) --> B{IndexedDB\nhas keys?}
    B -- Yes --> C[Load ECDSA\nPrivate Key]
    B -- No --> D[Generate ECDSA\nP-256 Keypair]
    D --> E[Store in\nIndexedDB]
    C --> F([✅ Identity Ready\nPublic Key = Your ID])
    E --> F
```

### Phase 2 — Authenticated Handshake

```mermaid
sequenceDiagram
    participant A as 👤 Alice
    participant S as 🛰️ Relay Server
    participant B as 👤 Bob

    A->>S: register { peerId: PK_A }
    B->>S: register { peerId: PK_B }

    Note over A: Generate ephemeral ECDH keypair
    Note over A: Sign ephemeralPubKey with ECDSA identity key

    A->>S: signal { target: PK_B, offer_sdp, ephemeralKey, sig }
    S->>B: forward payload (opaque blob)

    Note over B: Verify sig using PK_A ✅
    Note over B: Import Alice's ephemeralKey (ECDH)
    Note over B: Generate own ephemeral ECDH keypair
    Note over B: Derive shared AES-GCM-256 secret 🔑
    Note over B: Sign its own ephemeralKey with ECDSA

    B->>S: signal { target: PK_A, answer_sdp, ephemeralKey, sig }
    S->>A: forward payload (opaque blob)

    Note over A: Verify sig using PK_B ✅
    Note over A: Derive same shared AES-GCM-256 secret 🔑

    A-->>B: ⚡ Direct WebRTC DataChannel (P2P)
    Note over A,B: All messages: Encrypted + Signed. Server is now silent.
```

### Phase 3 — Message Flow

```mermaid
flowchart LR
    subgraph Alice
        A1[📝 Type message] --> A2[🔐 AES-GCM Encrypt]
        A2 --> A3[✍️ ECDSA Sign]
        A3 --> A4[📡 Send via DataChannel]
    end

    subgraph Bob
        B1[📡 Receive DataChannel] --> B2[✅ Verify ECDSA Sig]
        B2 --> B3[🔓 AES-GCM Decrypt]
        B3 --> B4[💬 Display message]
    end

    A4 -.->|P2P — no server| B1
```

---

## 🚀 Getting Started

### Prerequisites

```
✅ Node.js v18+
✅ Modern browser (Chrome 90+, Firefox 90+, Safari 15+, Edge 90+)
✅ npm or yarn
```

### ⚡ Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/yourusername/ghostchat-p2p.git
cd ghostchat-p2p
```

```bash
# 2. Start the Signaling Relay Server
cd server
npm install
npm start
# ✅ Signaling server running on ws://localhost:3001
```

```bash
# 3. Launch the Client (new terminal)
cd ../client
npm install
npm run dev
# ✅ App running at http://localhost:5173
```

### 🔗 Connect Two Peers

```
Step 1 ─── Open http://localhost:5173 in WINDOW A
           → Copy "Your Secure Identity Key" 📋

Step 2 ─── Open http://localhost:5173 in WINDOW B
           → Paste Window A's key into the input field
           → Click "Connect" 🔌

Step 3 ─── Start chatting! 💬
           Both ends are now end-to-end encrypted and P2P.
```

---

## 📁 Project Structure

```
ghostchat-p2p/
│
├── 📂 client/                  # React + Vite frontend
│   └── 📂 src/
│       ├── 📄 App.tsx           # Main UI component
│       ├── 📄 PrivacyChatClient.ts  # WebRTC + Crypto orchestration
│       ├── 📄 crypto.ts         # WebCrypto API wrappers
│       ├── 📄 db.ts             # IndexedDB (keys + offline queue)
│       └── 📄 index.css         # Glassmorphism dark UI
│
├── 📂 server/                  # Node.js signaling relay
│   └── 📄 server.ts             # Stateless WS relay server
│
└── 📄 README.md                # You are here 👀
```

---

## 🧠 Technology Stack

```
Frontend ──── React 19 + TypeScript + Vite 8
Crypto ─────── Web Crypto API (native browser)
               ├─ ECDSA P-256  (identity & signatures)
               ├─ ECDH P-256   (ephemeral key exchange)
               └─ AES-GCM-256  (message encryption)
P2P ─────────── WebRTC DataChannels + ICE/STUN
Signaling ───── Node.js + Express + WebSockets (ws)
Storage ─────── IndexedDB (keys + offline queue)
```

---

## 📉 Known Limitations

> These are by-design tradeoffs, not bugs.

| Limitation | Why | Workaround |
|---|---|---|
| No cross-device sync | Private key lives in browser IndexedDB | Export key manually |
| No group chats | 1-to-1 WebRTC DataChannel model | Fork & extend! |
| Initial key sharing | No discovery directory | Share via QR code / OOB |
| Online requirement | WebRTC requires NAT traversal | Messages queue offline for delivery |

---

## 🤝 Contributing

Contributions, issues, and feature requests are welcome! ⭐

```bash
# Fork → Clone → Create Feature Branch
git checkout -b feat/your-amazing-feature

# Commit with semantic messages
git commit -m "feat: add group chat support"

# Push and open a Pull Request 🚀
git push origin feat/your-amazing-feature
```

**Ways to support the project:**
- ⭐ **Star this repo** — it helps more than you think!
- 🐛 **Report bugs** via [Issues](https://github.com/yourusername/ghostchat/issues)
- 💡 **Suggest features** or improvements
- 🔀 **Submit PRs** for fixes or enhancements

---

## 📜 License

```
MIT License — free to use, modify, and distribute.
See LICENSE file for full text.
```

---

<div align="center">

![GhostChat Footer](img/ghostchat_footer_1.png)

<br/>

### 🌟 If this project helped you, please give it a star! 🌟
### *It takes 1 second and means the world to open-source developers.*

<br/>

**[⬆ Back to top](#)**

</div>
