export interface LiveVoiceStream {
  push(text: string): void;
  end(): Promise<void>;
  cancel(): void;
}

const MAX_BLOCK = 320;
const MAX_BLOCKS = 24;

export class LiveLocalVoice {
  private text = "";
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stream?: LiveVoiceStream;
  private count = 0;
  private awaitingInput = false;
  private closed = false;
  private pending: string[] = [];

  constructor(private begin: () => LiveVoiceStream, private pauseMs = 500) {}

  get active(): boolean {
    return Boolean(this.stream || this.draining || this.text);
  }

  add(delta: string): void {
    if (this.closed || this.awaitingInput || !delta || this.count >= MAX_BLOCKS) return;
    this.text += delta.slice(0, MAX_BLOCK * 2);
    let end: number;
    while ((end = this.boundary()) > 0 && this.count < MAX_BLOCKS) {
      this.emit(this.text.slice(0, end));
      this.text = this.text.slice(end).trimStart();
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.pauseMs);
  }

  /** The caller has a final reply, not an ongoing stream. Drain it without the idle timer. */
  finishInput(): void {
    clearTimeout(this.timer);
    this.flush();
  }

  interrupt(): void {
    if (!this.active) return;
    this.awaitingInput = true;
    this.clear();
  }

  heard(): void {
    this.clear();
    this.awaitingInput = false;
  }

  close(): void {
    this.closed = true;
    this.clear();
  }

  private boundary(): number {
    const match = /[.!?…](?=\s)/u.exec(this.text.slice(0, MAX_BLOCK));
    if (match) return match.index + 1;
    if (this.text.length <= MAX_BLOCK) return 0;
    const space = this.text.lastIndexOf(" ", MAX_BLOCK);
    return space > MAX_BLOCK / 2 ? space : MAX_BLOCK;
  }

  private emit(text: string): void {
    if (!text.trim() || this.count >= MAX_BLOCKS) return;
    this.count += 1;
    if (this.draining) this.pending.push(text.trim());
    else (this.stream ??= this.begin()).push(text.trim());
  }

  private flush(): void {
    this.timer = undefined;
    if (!this.closed && !this.awaitingInput) this.emit(this.text);
    this.text = "";
    const stream = this.stream;
    if (stream) {
      this.stream = undefined;
      this.draining = stream;
      void stream.end().finally(() => {
        if (this.draining !== stream) return;
        this.draining = undefined;
        for (const block of this.pending.splice(0)) (this.stream ??= this.begin()).push(block);
        if (!this.timer && this.stream) this.flush();
      });
    }
  }

  private draining?: LiveVoiceStream;

  private clear(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.text = "";
    this.pending = [];
    this.count = 0;
    this.stream?.cancel();
    this.draining?.cancel();
    this.stream = this.draining = undefined;
  }
}

export function watchLiveSpeech(
  stream: MediaStream,
  shouldListen: () => boolean,
  onSpeech: () => void,
): () => void {
  if (typeof AudioContext === "undefined") return () => {};
  let context: AudioContext | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let frames = 0;
    timer = setInterval(() => {
      if (!shouldListen() || context?.state !== "running") {
        frames = 0;
        return;
      }
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
      frames = rms > 0.035 ? frames + 1 : 0;
      if (frames === 5) onSpeech();
    }, 32);
    void context.resume().catch(() => {});
  } catch {
    void context?.close().catch(() => {});
  }
  return () => {
    clearInterval(timer);
    if (context?.state !== "closed") void context?.close().catch(() => {});
  };
}
