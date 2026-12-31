"""Local model checks. Run from the project root with the verified model directory as argv[1]."""
import runpy
import sys
import unittest
from pathlib import Path

import numpy as np


if len(sys.argv) != 2 or not Path(sys.argv[1], "sound-yamnet.onnx").is_file():
    raise SystemExit("Supply the verified local model directory.")
worker = runpy.run_path("scripts/memory-models.py")
sys.argv.pop()


class ReactionAudio(unittest.TestCase):
    def test_preserves_source_clock_and_samples(self):
        for count in (16000, 319984, 384000):
            source = np.zeros(count, dtype=np.float32)
            source[count // 3] = .05
            before = source.copy()
            filtered = worker["reduce_room_noise"](source)
            np.testing.assert_array_equal(source, before)
            self.assertEqual(filtered.shape, source.shape)
            self.assertEqual(filtered.dtype, np.float32)
            self.assertEqual(np.argmax(np.abs(filtered)), count // 3)
            self.assertTrue(np.isfinite(filtered).all())

    def test_reaction_requires_adjacent_windows_and_original_support(self):
        classes = ["Laughter", "Applause", "Music"] + ["Other"] * 12
        raw = np.zeros((3, len(classes)))
        enhanced = np.zeros_like(raw)
        def accepted():
            return worker["supported_reactions"](raw, enhanced, classes)

        enhanced[:2, 0] = .75
        self.assertFalse(accepted())
        raw[0, 0] = .03
        self.assertFalse(accepted())
        raw[:2, 0] = .03
        self.assertEqual(accepted(), {(0, 0), (1, 0)})
        raw[1, 3:] = .8
        self.assertFalse(accepted())
        raw[1, 3:] = 0
        enhanced[1, 0] = 0
        enhanced[2, 0] = .8
        raw[2, 0] = .03
        self.assertFalse(accepted())
        enhanced[1, 1] = raw[1, 1] = .8
        self.assertFalse(accepted())
        enhanced[:, 2] = raw[:, 2] = 1
        self.assertFalse(accepted())

    def test_no_reactions_in_nonvocal_controls(self):
        t = np.arange(16000 * 8) / 16000
        hiss = np.random.default_rng(24).normal(0, .008, len(t))
        for signal in (t * 0, hiss, hiss.cumsum() * .01, hiss + .028 * np.sin(t * 2 * np.pi * 60),
                       hiss + .09 * (t % 1 < .02), .07 * np.sin(2 * np.pi * 340 * t),
                       hiss * (1 + 8 * (t % .6 < .045))):
            labels = worker["sounds"](signal.astype("float32"), 8000)
            self.assertFalse([r for r in labels if r["text"] in worker["REACTIONS"]])

    def test_later_laugh_survives_trimming_without_captions(self):
        # Open development cases, two angles of the same event. Never score
        # these trims as new independent examples.
        for alias, start, end in (("room-02", 11400, 14300), ("seat-02", 13400, 16300)):
            audio = worker["wave"]("fixtures/cleared/" + alias + ".mp4")
            for trim in range(0, 480, 80):
                with self.subTest(angle=alias, trim=trim):
                    labels = worker["sounds"](audio[trim * 16:], 20000 - trim)
                    self.assertFalse(any(r["text"] in ("Applause", "Clapping") for r in labels))
                    times = {}
                    for row in labels:
                        at = row["at"] + trim
                        stamps = times.setdefault(row["text"], [])
                        if stamps:
                            self.assertGreaterEqual(at - stamps[-1], 480)
                        stamps.append(at)
                    self.assertTrue(any(
                        start <= a < b < end and b - a == 480
                        for label in ("Laughter", "Chuckle, chortle")
                        for a, b in zip(times.get(label, []), times.get(label, [])[1:])
                    ))


if __name__ == "__main__":
    unittest.main()
