import Peer, { DataConnection } from 'peerjs';
import {
  StocktakeConnectedPhone,
  StocktakePeerClientMessage,
  StocktakePeerHostMessage,
  StocktakeSection,
} from '../types';

const PEER_PREFIX = 'pharplus-st-';

export function generateRoomCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

const PEER_CONFIG = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  },
};

export interface HostCallbacks {
  getSessionMeta: () => {
    title: string;
    branchName: string;
    blindCount: boolean;
    sections: StocktakeSection[];
    currencyCode: string;
  };
  onClientLookup?: (
    peerId: string,
    msg: Extract<StocktakePeerClientMessage, { type: 'CLIENT_LOOKUP' }>
  ) => Promise<Extract<StocktakePeerHostMessage, { type: 'LOOKUP_RESULT' }>>;
  onClientCommitCount?: (
    peerId: string,
    msg: Extract<StocktakePeerClientMessage, { type: 'CLIENT_COMMIT_COUNT' }>
  ) => Promise<Extract<StocktakePeerHostMessage, { type: 'SCAN_ACK' }>>;
  onClientScan: (
    peerId: string,
    msg: Extract<StocktakePeerClientMessage, { type: 'CLIENT_SCAN' }>
  ) => Promise<Extract<StocktakePeerHostMessage, { type: 'SCAN_ACK' }>>;
  onClientUndoScan: (
    peerId: string,
    msg: Extract<StocktakePeerClientMessage, { type: 'CLIENT_UNDO_SCAN' }>
  ) => Promise<Extract<StocktakePeerHostMessage, { type: 'SCAN_ACK' }>>;
  onClientCreateSection: (name: string) => StocktakeSection | null;
  onPhonesChanged: (phones: StocktakeConnectedPhone[]) => void;
  onHostStatusChange: (status: { ready: boolean; roomCode: string; error?: string }) => void;
}

export class StocktakePeerHost {
  private peer: Peer | null = null;
  private connections = new Map<string, DataConnection>();
  private phones = new Map<string, StocktakeConnectedPhone>();
  private roomCode: string;
  private callbacks: HostCallbacks;
  private destroyed = false;

  constructor(roomCode: string, callbacks: HostCallbacks) {
    this.roomCode = roomCode;
    this.callbacks = callbacks;
  }

  public start(): void {
    this.destroyed = false;
    const peerId = `${PEER_PREFIX}${this.roomCode}`;
    const peer = new Peer(peerId, PEER_CONFIG);
    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed) return;
      this.callbacks.onHostStatusChange({ ready: true, roomCode: this.roomCode });
    });

    peer.on('connection', (conn) => {
      if (this.destroyed) {
        conn.close();
        return;
      }
      this.attachConnection(conn);
    });

    peer.on('error', (err) => {
      if (this.destroyed) return;
      const errType = (err as any)?.type || '';
      if (errType === 'unavailable-id') {
        this.roomCode = generateRoomCode();
        this.peer?.destroy();
        this.start();
        return;
      }
      this.callbacks.onHostStatusChange({
        ready: false,
        roomCode: this.roomCode,
        error: err?.message || 'Peer connection error',
      });
    });

    peer.on('disconnected', () => {
      if (!this.destroyed && this.peer && !this.peer.destroyed) {
        try {
          this.peer.reconnect();
        } catch {
          // ignore
        }
      }
    });
  }

  private attachConnection(conn: DataConnection): void {
    const pid = conn.peer;
    this.connections.set(pid, conn);

    const meta = this.callbacks.getSessionMeta();
    const defaultSec = meta.sections[0];

    this.phones.set(pid, {
      peerId: pid,
      deviceName: 'هاتف',
      sectionId: defaultSec?.id || '',
      sectionName: defaultSec?.name || '',
      scanCount: 0,
      connectedAt: Date.now(),
      lastSeenAt: Date.now(),
      online: true,
    });
    this.emitPhones();

    conn.on('open', () => {
      const m = this.callbacks.getSessionMeta();
      const welcome: StocktakePeerHostMessage = {
        type: 'HOST_WELCOME',
        sessionTitle: m.title,
        branchName: m.branchName,
        blindCount: m.blindCount,
        sections: m.sections,
        currencyCode: m.currencyCode,
      };
      conn.send(welcome);
    });

    conn.on('data', async (raw) => {
      const msg = raw as StocktakePeerClientMessage;
      if (!msg || typeof msg !== 'object') return;
      const phone = this.phones.get(pid);
      if (phone) {
        phone.lastSeenAt = Date.now();
        phone.online = true;
      }

      if (msg.type === 'CLIENT_HELLO') {
        if (phone) {
          const m = this.callbacks.getSessionMeta();
          const sec = m.sections.find((s) => s.id === msg.sectionId) || m.sections[0];
          phone.deviceName = msg.deviceName || phone.deviceName;
          if (sec) {
            phone.sectionId = sec.id;
            phone.sectionName = sec.name;
          }
          this.emitPhones();
        }
      } else if (msg.type === 'CLIENT_CREATE_SECTION') {
        const created = this.callbacks.onClientCreateSection(msg.name);
        if (created && phone) {
          phone.sectionId = created.id;
          phone.sectionName = created.name;
          this.emitPhones();
        }
        this.broadcastSections();
      } else if (msg.type === 'CLIENT_LOOKUP' && this.callbacks.onClientLookup) {
        if (phone) {
          const m = this.callbacks.getSessionMeta();
          const sec = m.sections.find((s) => s.id === msg.sectionId);
          phone.deviceName = msg.deviceName || phone.deviceName;
          if (sec) {
            phone.sectionId = sec.id;
            phone.sectionName = sec.name;
          }
          this.emitPhones();
        }
        const lookupRes = await this.callbacks.onClientLookup(pid, msg);
        try {
          if (conn.open) conn.send(lookupRes);
        } catch {
          // ignore
        }
      } else if (msg.type === 'CLIENT_COMMIT_COUNT' && this.callbacks.onClientCommitCount) {
        if (phone) {
          const m = this.callbacks.getSessionMeta();
          const sec = m.sections.find((s) => s.id === msg.sectionId);
          phone.deviceName = msg.deviceName || phone.deviceName;
          if (sec) {
            phone.sectionId = sec.id;
            phone.sectionName = sec.name;
          }
          phone.scanCount += 1;
          this.emitPhones();
        }
        const ack = await this.callbacks.onClientCommitCount(pid, msg);
        try {
          if (conn.open) conn.send(ack);
        } catch {
          // ignore
        }
      } else if (msg.type === 'CLIENT_SCAN') {
        if (phone) {
          const m = this.callbacks.getSessionMeta();
          const sec = m.sections.find((s) => s.id === msg.sectionId);
          phone.deviceName = msg.deviceName || phone.deviceName;
          if (sec) {
            phone.sectionId = sec.id;
            phone.sectionName = sec.name;
          }
          phone.scanCount += 1;
          this.emitPhones();
        }
        const ack = await this.callbacks.onClientScan(pid, msg);
        try {
          if (conn.open) conn.send(ack);
        } catch {
          // ignore
        }
      } else if (msg.type === 'CLIENT_UNDO_SCAN') {
        const ack = await this.callbacks.onClientUndoScan(pid, msg);
        try {
          if (conn.open) conn.send(ack);
        } catch {
          // ignore
        }
      }
    });

    conn.on('close', () => {
      const phone = this.phones.get(pid);
      if (phone) {
        phone.online = false;
        this.emitPhones();
      }
      this.connections.delete(pid);
    });

    conn.on('error', () => {
      const phone = this.phones.get(pid);
      if (phone) {
        phone.online = false;
        this.emitPhones();
      }
    });
  }

  public broadcastSections(): void {
    const m = this.callbacks.getSessionMeta();
    const payload: StocktakePeerHostMessage = {
      type: 'SECTIONS_SYNC',
      sections: m.sections,
      blindCount: m.blindCount,
    };
    for (const conn of this.connections.values()) {
      try {
        if (conn.open) conn.send(payload);
      } catch {
        // ignore
      }
    }
  }

  public disconnectPhone(peerId: string): void {
    const conn = this.connections.get(peerId);
    if (conn) {
      try {
        conn.close();
      } catch {
        // ignore
      }
      this.connections.delete(peerId);
    }
    this.phones.delete(peerId);
    this.emitPhones();
  }

  private emitPhones(): void {
    this.callbacks.onPhonesChanged(Array.from(this.phones.values()));
  }

  public getRoomCode(): string {
    return this.roomCode;
  }

  public destroy(): void {
    this.destroyed = true;
    for (const conn of this.connections.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.connections.clear();
    this.phones.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }
}

export interface ClientCallbacks {
  onStatusChange: (status: 'connecting' | 'connected' | 'disconnected' | 'error', error?: string) => void;
  onWelcome: (msg: Extract<StocktakePeerHostMessage, { type: 'HOST_WELCOME' }>) => void;
  onSectionsSync: (msg: Extract<StocktakePeerHostMessage, { type: 'SECTIONS_SYNC' }>) => void;
  onLookupResult?: (msg: Extract<StocktakePeerHostMessage, { type: 'LOOKUP_RESULT' }>) => void;
  onScanAck: (msg: Extract<StocktakePeerHostMessage, { type: 'SCAN_ACK' }>) => void;
  onQueueChange?: (pendingCount: number) => void;
}

export class StocktakePeerClient {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private roomCode: string;
  private callbacks: ClientCallbacks;
  private pendingQueue: StocktakePeerClientMessage[] = [];
  private destroyed = false;

  constructor(roomCode: string, callbacks: ClientCallbacks) {
    this.roomCode = roomCode;
    this.callbacks = callbacks;
  }

  public connect(initialHello: Extract<StocktakePeerClientMessage, { type: 'CLIENT_HELLO' }>): void {
    this.destroyed = false;
    this.callbacks.onStatusChange('connecting');
    const peer = new Peer(PEER_CONFIG);
    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed) return;
      const targetId = `${PEER_PREFIX}${this.roomCode}`;
      const conn = peer.connect(targetId, { reliable: true });
      this.conn = conn;

      conn.on('open', () => {
        if (this.destroyed) return;
        this.callbacks.onStatusChange('connected');
        conn.send(initialHello);
        this.flushQueue();
      });

      conn.on('data', (raw) => {
        const msg = raw as StocktakePeerHostMessage;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'HOST_WELCOME') this.callbacks.onWelcome(msg);
        else if (msg.type === 'SECTIONS_SYNC') this.callbacks.onSectionsSync(msg);
        else if (msg.type === 'LOOKUP_RESULT') this.callbacks.onLookupResult?.(msg);
        else if (msg.type === 'SCAN_ACK') this.callbacks.onScanAck(msg);
      });

      conn.on('close', () => {
        if (!this.destroyed) {
          this.callbacks.onStatusChange('disconnected');
        }
      });

      conn.on('error', (err) => {
        if (!this.destroyed) {
          this.callbacks.onStatusChange('error', err?.message || 'Connection failed');
        }
      });
    });

    peer.on('error', (err) => {
      if (!this.destroyed) {
        this.callbacks.onStatusChange('error', err?.message || 'Peer error');
      }
    });
  }

  public send(msg: StocktakePeerClientMessage): boolean {
    if (this.conn && this.conn.open) {
      try {
        this.conn.send(msg);
        return true;
      } catch {
        // fall through to queue
      }
    }
    if (msg.type === 'CLIENT_SCAN' || msg.type === 'CLIENT_COMMIT_COUNT' || msg.type === 'CLIENT_UNDO_SCAN') {
      this.pendingQueue.push(msg);
      this.callbacks.onQueueChange?.(this.pendingQueue.length);
    }
    return false;
  }

  private flushQueue(): void {
    if (!this.conn || !this.conn.open || !this.pendingQueue.length) return;
    const toSend = [...this.pendingQueue];
    this.pendingQueue = [];
    this.callbacks.onQueueChange?.(0);
    for (const item of toSend) {
      try {
        this.conn.send(item);
      } catch {
        this.pendingQueue.push(item);
      }
    }
    this.callbacks.onQueueChange?.(this.pendingQueue.length);
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }
}
