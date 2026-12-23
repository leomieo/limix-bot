"""Speech confidence gate regression tests. No weights or external requests required."""
import importlib.util
import pathlib
from types import SimpleNamespace
import unittest
from unittest.mock import Mock
import numpy as np

spec = importlib.util.spec_from_file_location("voice_adapter", pathlib.Path(__file__).with_name("phowhisper.py"))
adapter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(adapter)

def segment(text, logprob=-0.3, no_speech=0.05, compression=1.0):
    return SimpleNamespace(text=text, avg_logprob=logprob,
                           no_speech_prob=no_speech, compression_ratio=compression)

class ConfidenceGateTest(unittest.TestCase):
    def setUp(self):
        self.pcm = np.full(16000, 0.04, dtype=np.float32)
        self.model = Mock()

    def transcribe(self, segments, duration=0.5):
        self.model.transcribe.return_value = iter(segments), SimpleNamespace(duration_after_vad=duration)
        return adapter.recognize_pcm(self.pcm, self.model)

    def test_silence_skips_model(self):
        self.assertEqual(adapter.recognize_pcm(np.zeros(16000, dtype=np.float32), self.model), '')
        self.model.transcribe.assert_not_called()

    def test_injected_noise_or_empty_vad_does_not_send(self):
        self.assertEqual(self.transcribe([segment("tranh của hai khách hàng năm")], 0), '')
        self.assertTrue(self.model.transcribe.call_args.kwargs['vad_filter'])

    def test_short_vietnamese_greeting_kept(self):
        self.assertEqual(self.transcribe([segment("Xin chào.")]), 'Xin chào.')
        self.assertEqual(self.model.transcribe.call_args.kwargs['language'], 'vi')
        self.assertEqual(self.model.transcribe.call_args.kwargs['beam_size'], 3)

    def test_low_confidence_hallucination_rejected(self):
        self.assertEqual(self.transcribe([segment("tranh của hai khách hàng năm", logprob=-1.4)]), '')
        self.assertEqual(self.transcribe([segment("không đúng", no_speech=0.82)]), '')
        self.assertEqual(self.transcribe([segment("lặp", compression=3.5)]), '')

    def test_uncertain_qualifier_rejects_entire_turn(self):
        self.assertEqual(self.transcribe([segment("Chuẩn bị bản phát hành"),
                                         segment("chưa phát hành", logprob=-1.1)]), '')

    def test_empty_or_nonfinite_score_rejected(self):
        self.assertEqual(self.transcribe([]), '')
        self.assertEqual(self.transcribe([segment("x", logprob=float("nan"))]), '')

if __name__ == "__main__":
    unittest.main()
