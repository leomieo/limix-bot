import argparse, json, math, socketserver, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
import numpy as np
model = None
model_name = "PhoWhisper"
model_threads = 2
slots=threading.BoundedSemaphore(1)

def recognize_pcm(pcm, recognizer):
    """Do not turn silence or a dubious partial transcript into an AI instruction."""
    if pcm.size < 3200 or np.max(np.abs(pcm)) < 0.012:
        return ''
    segments, info = recognizer.transcribe(
        pcm, language='vi', beam_size=3, temperature=0,
        condition_on_previous_text=False, max_new_tokens=100,
        vad_filter=True, vad_parameters={
            'threshold': 0.5, 'min_speech_duration_ms': 160,
            'min_silence_duration_ms': 300, 'speech_pad_ms': 220,
        },
        no_speech_threshold=0.6, log_prob_threshold=-1.0,
        compression_ratio_threshold=2.4,
    )
    # The model can still generate fluent but spurious words. Refuse the whole
    # turn if any nonempty segment is uncertain, rather than dropping a qualifier.
    if not math.isfinite(info.duration_after_vad) or info.duration_after_vad < 0.16:
        return ''
    accepted = []
    for segment in segments:
        text = segment.text.strip()
        if not text:
            continue
        scores = (segment.avg_logprob, segment.no_speech_prob, segment.compression_ratio)
        if (not all(math.isfinite(score) for score in scores)
                or segment.avg_logprob < -1.0
                or segment.no_speech_prob > 0.75
                or segment.compression_ratio > 2.4):
            return ''
        accepted.append(text)
    return ' '.join(accepted).strip()[:2000]

class Server(socketserver.ThreadingMixIn, HTTPServer):
    daemon_threads=True
    request_queue_size=2
    busy=threading.BoundedSemaphore(3)
    def process_request(self, request, address):
        if not self.busy.acquire(False):
            self.shutdown_request(request)
            return
        try: super().process_request(request,address)
        except BaseException:
            self.busy.release()
            raise
    def process_request_thread(self, request, address):
        try: super().process_request_thread(request,address)
        finally: self.busy.release()
class Handler(BaseHTTPRequestHandler):
    def setup(self):
        self.request.settimeout(8)
        super().setup()
    def log_message(self,*args): pass
    def reply(self,status,data):
        blob=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(blob)))
        self.end_headers()
        self.wfile.write(blob)
    def do_GET(self):
        self.reply(200,{'ok':True,'model':model_name,'cpu_threads':model_threads}) if self.path=='/health' else self.reply(404,{'error':'not found'})
    def do_POST(self):
        if self.path!='/v1/transcribe': return self.reply(404,{'error':'not found'})
        if self.headers.get_content_type()!='application/octet-stream': return self.reply(415,{'error':'expected raw PCM16'})
        size=self.headers.get('Content-Length','')
        if not size.isascii() or not size.isdecimal() or len(size)>6: return self.reply(400,{'error':'invalid size'})
        n=int(size)
        if n<3200 or n>384000 or n%2: return self.reply(400,{'error':'invalid size'})
        if not slots.acquire(False): return self.reply(429,{'error':'busy'})
        try:
            raw=self.rfile.read(n)
            if len(raw)!=n: return self.reply(400,{'error':'incomplete input'})
            pcm=np.frombuffer(raw,dtype='<i2').astype(np.float32)/32768
            self.reply(200,{'text':recognize_pcm(pcm, model)})
        except (BrokenPipeError,ConnectionResetError): pass
        except Exception: self.reply(500,{'error':'recognition failed'})
        finally: slots.release()
def main():
    global model, model_name, model_threads
    cli = argparse.ArgumentParser(description="Loopback-only PhoWhisper Base adapter")
    cli.add_argument("--model-dir", required=True, help="Local PhoWhisper Base CTranslate2 model directory")
    cli.add_argument("--model-name", default="PhoWhisper", help="Health label for the loaded model")
    cli.add_argument("--cpu-threads", type=int, default=2, help="CPU inference worker threads")
    cli.add_argument("--port", type=int, default=18084)
    args = cli.parse_args()
    if not 1024 <= args.port <= 65535:
        cli.error("--port must be between 1024 and 65535")
    if not 1 <= args.cpu_threads <= 16:
        cli.error("--cpu-threads must be between 1 and 16")
    model_threads = args.cpu_threads
    model_name = args.model_name
    from faster_whisper import WhisperModel
    model = WhisperModel(args.model_dir, device="cpu", compute_type="int8", cpu_threads=model_threads, local_files_only=True)
    Server(("127.0.0.1", args.port), Handler).serve_forever()

if __name__ == "__main__":
    main()
