export function startCallRingback(audio: AudioContext): () => void {
  let tones: Array<{ tone: OscillatorNode; volume: GainNode }> = [];
  const silence = () => {
    for (const { tone, volume } of tones) {
      try { tone.stop(); } catch {}
      tone.disconnect();
      volume.disconnect();
    }
    tones = [];
  };
  const burst = () => {
    silence();
    if (audio.state !== "running") return;
    try {
      const now = audio.currentTime;
      for (const hz of [425, 480]) {
        const tone = audio.createOscillator(), volume = audio.createGain();
        tones.push({ tone, volume });
        tone.frequency.value = hz;
        volume.gain.setValueAtTime(0, now);
        volume.gain.linearRampToValueAtTime(0.035, now + 0.04);
        volume.gain.setValueAtTime(0.035, now + 0.40);
        volume.gain.linearRampToValueAtTime(0, now + 0.46);
        tone.connect(volume);
        volume.connect(audio.destination);
        tone.start(now);
        tone.stop(now + 0.48);
      }
    } catch { silence(); }
  };
  burst();
  const kickoff = audio.state === "running" ? undefined : setTimeout(burst, 120);
  const timer = setInterval(burst, 2100);
  return () => { clearTimeout(kickoff); clearInterval(timer); silence(); };
}
