import { Assembler, type ImageHeader, type Sealed, chunks, isImageHeader, toBase64Url } from "@/lib/imageTransfer";

/**
 * Direct phone-to-PC connection (WebRTC data channel) for the Bilder tab.
 * The connection is set up over a signalling channel (Supabase Realtime in the
 * app); after that the images go straight between the two browsers. They are
 * already encrypted with the key from the QR code, on top of WebRTC's own
 * encryption. If no direct connection can be made (strict firewalls), the
 * caller falls back to the stored path.
 */

export interface Signal {
  send(msg: SignalMsg): void;
  on(handler: (msg: SignalMsg) => void): () => void;
}

export type SignalMsg =
  | { t: "hello"; from: "phone"; nonce: string }
  | { t: "offer"; from: "pc"; nonce: string; sdp: string }
  | { t: "answer"; from: "phone"; nonce: string; sdp: string }
  | { t: "ice"; from: "pc" | "phone"; nonce: string; c: RTCIceCandidateInit }
  | { t: "stored"; from: "phone" };

/** Public STUN only tells each browser its own address; no TURN relay is used. */
export const ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.cloudflare.com:3478" }];

const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === "object";

/** PC side: answers a phone's hello with an offer and receives images. */
export class Receiver {
  private pc: RTCPeerConnection | null = null;
  private nonce = "";
  private off: () => void;
  private asm = new Assembler();

  constructor(
    private signal: Signal,
    private onImage: (header: ImageHeader, sealed: Sealed) => Promise<void>,
    private onState: (connected: boolean) => void = () => {}
  ) {
    this.off = signal.on((m) => void this.handle(m));
  }

  private async handle(m: SignalMsg) {
    if (!isObj(m) || m.from !== "phone") return;
    if (m.t === "hello" && typeof m.nonce === "string") return this.connect(m.nonce);
    if (m.t === "stored" || m.nonce !== this.nonce || !this.pc) return;
    try {
      if (m.t === "answer" && typeof m.sdp === "string") await this.pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
      if (m.t === "ice" && isObj(m.c)) await this.pc.addIceCandidate(m.c);
    } catch {
      /* a bad message only spoils the direct path; the stored path still works */
    }
  }

  private async connect(nonce: string) {
    this.closePeer();
    this.nonce = nonce;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pc = pc;
    const dc = pc.createDataChannel("bilder", { ordered: true });
    dc.binaryType = "arraybuffer";
    dc.onopen = () => this.onState(true);
    dc.onclose = () => this.onState(false);
    dc.onmessage = async (e) => {
      try {
        if (typeof e.data === "string") {
          const h = JSON.parse(e.data);
          if (!isImageHeader(h)) throw new Error("Ugyldig hode");
          this.asm.start(h);
          return;
        }
        const done = this.asm.add(new Uint8Array(e.data as ArrayBuffer));
        if (!done) return;
        await this.onImage(done.header, done.sealed);
        dc.send(JSON.stringify({ t: "ack", id: done.header.id }));
      } catch {
        dc.send(JSON.stringify({ t: "nack" }));
      }
    };
    pc.onicecandidate = (e) => {
      if (e.candidate) this.signal.send({ t: "ice", from: "pc", nonce, c: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") this.onState(false);
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.signal.send({ t: "offer", from: "pc", nonce, sdp: offer.sdp ?? "" });
  }

  private closePeer() {
    try {
      this.pc?.close();
    } catch {
      /* ignore */
    }
    this.pc = null;
    this.onState(false);
  }

  close() {
    this.off();
    this.closePeer();
  }
}

/** Phone side: says hello, accepts the PC's offer and sends images. */
export class Sender {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private nonce = toBase64Url(crypto.getRandomValues(new Uint8Array(9)));
  private off: () => void;
  private hello: ReturnType<typeof setInterval> | null = null;
  private waiting = new Map<string, (ok: boolean) => void>();

  constructor(
    private signal: Signal,
    private onState: (connected: boolean) => void = () => {}
  ) {
    this.off = signal.on((m) => void this.handle(m));
  }

  /** Says hello a few times, in case the PC was not listening yet. */
  start() {
    let tries = 0;
    const say = () => {
      if (this.open || tries++ >= 8) {
        if (this.hello) clearInterval(this.hello);
        this.hello = null;
        return;
      }
      this.signal.send({ t: "hello", from: "phone", nonce: this.nonce });
    };
    say();
    this.hello = setInterval(say, 2000);
  }

  get open() {
    return this.dc?.readyState === "open";
  }

  private async handle(m: SignalMsg) {
    if (!isObj(m) || m.from !== "pc" || m.nonce !== this.nonce) return;
    try {
      if (m.t === "offer" && typeof m.sdp === "string") {
        this.pc?.close();
        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
        this.pc = pc;
        pc.onicecandidate = (e) => {
          if (e.candidate) this.signal.send({ t: "ice", from: "phone", nonce: this.nonce, c: e.candidate.toJSON() });
        };
        pc.ondatachannel = (e) => {
          const dc = e.channel;
          dc.binaryType = "arraybuffer";
          this.dc = dc;
          dc.onopen = () => this.onState(true);
          dc.onclose = () => {
            this.onState(false);
            this.waiting.forEach((done) => done(false));
            this.waiting.clear();
          };
          dc.onmessage = (ev) => {
            if (typeof ev.data !== "string") return;
            try {
              const r = JSON.parse(ev.data);
              const [id, done] = r.t === "ack" ? [r.id, this.waiting.get(r.id)] : [null, null];
              if (done && id) {
                this.waiting.delete(id);
                done(true);
              } else if (r.t === "nack") {
                this.waiting.forEach((d) => d(false));
                this.waiting.clear();
              }
            } catch {
              /* ignore */
            }
          };
          if (dc.readyState === "open") this.onState(true);
        };
        await pc.setRemoteDescription({ type: "offer", sdp: m.sdp });
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.signal.send({ t: "answer", from: "phone", nonce: this.nonce, sdp: answer.sdp ?? "" });
      } else if (m.t === "ice" && isObj(m.c) && this.pc) {
        await this.pc.addIceCandidate(m.c);
      }
    } catch {
      /* direct path failed; images go the stored way */
    }
  }

  /** Waits up to `ms` for the direct connection. */
  async waitOpen(ms: number): Promise<boolean> {
    const until = Date.now() + ms;
    while (!this.open && Date.now() < until) await new Promise((r) => setTimeout(r, 150));
    return this.open;
  }

  /** Sends one encrypted image. Resolves true when the PC confirms it has it. */
  async send(id: string, sealed: Sealed, timeoutMs = 20000): Promise<boolean> {
    const dc = this.dc;
    if (!dc || dc.readyState !== "open") return false;
    const done = new Promise<boolean>((resolve) => {
      this.waiting.set(id, resolve);
      setTimeout(() => {
        if (this.waiting.delete(id)) resolve(false);
      }, timeoutMs);
    });
    try {
      const header: ImageHeader = { t: "img", id, iv: toBase64Url(sealed.iv), size: sealed.data.length };
      dc.send(JSON.stringify(header));
      for (const part of chunks(sealed.data)) {
        while (dc.bufferedAmount > 1024 * 1024) await new Promise((r) => setTimeout(r, 20));
        if (dc.readyState !== "open") throw new Error("Lukket");
        dc.send(part.slice().buffer as ArrayBuffer);
      }
    } catch {
      this.waiting.delete(id);
      return false;
    }
    return done;
  }

  close() {
    this.off();
    if (this.hello) clearInterval(this.hello);
    try {
      this.pc?.close();
    } catch {
      /* ignore */
    }
  }
}
