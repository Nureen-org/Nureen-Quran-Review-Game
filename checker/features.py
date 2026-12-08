"""Log-mel features in the layout the FastConformer model expects.

Written for this project from the standard FastConformer front end settings:
16 kHz, 25 ms window, 10 ms hop, 512-point FFT, 80 mel bands (Slaney scale),
pre-emphasis 0.97, natural log, then each band normalised over time.
"""

import numpy as np

SAMPLE_RATE = 16000
N_FFT = 512
WIN_LENGTH = 400
HOP = 160
N_MELS = 80
PREEMPH = 0.97
LOG_GUARD = 2.0**-24


def _hz_to_mel(f: np.ndarray) -> np.ndarray:
    f = np.asarray(f, dtype=np.float64)
    f_sp = 200.0 / 3
    mel = f / f_sp
    min_log_hz = 1000.0
    min_log_mel = min_log_hz / f_sp
    logstep = np.log(6.4) / 27.0
    return np.where(f >= min_log_hz, min_log_mel + np.log(np.maximum(f, 1e-10) / min_log_hz) / logstep, mel)


def _mel_to_hz(m: np.ndarray) -> np.ndarray:
    m = np.asarray(m, dtype=np.float64)
    f_sp = 200.0 / 3
    freqs = f_sp * m
    min_log_hz = 1000.0
    min_log_mel = min_log_hz / f_sp
    logstep = np.log(6.4) / 27.0
    return np.where(m >= min_log_mel, min_log_hz * np.exp(logstep * (m - min_log_mel)), freqs)


def mel_filterbank() -> np.ndarray:
    """Slaney-normalised triangular filters, shape (N_MELS, N_FFT // 2 + 1)."""
    fft_freqs = np.linspace(0, SAMPLE_RATE / 2, N_FFT // 2 + 1)
    mel_pts = np.linspace(_hz_to_mel(0.0), _hz_to_mel(SAMPLE_RATE / 2), N_MELS + 2)
    hz_pts = _mel_to_hz(mel_pts)
    fdiff = np.diff(hz_pts)
    ramps = hz_pts[:, None] - fft_freqs[None, :]
    lower = -ramps[:-2] / fdiff[:-1, None]
    upper = ramps[2:] / fdiff[1:, None]
    weights = np.maximum(0, np.minimum(lower, upper))
    enorm = 2.0 / (hz_pts[2 : N_MELS + 2] - hz_pts[:N_MELS])
    return (weights * enorm[:, None]).astype(np.float32)


_FILTERS = mel_filterbank()
# Symmetric Hann window of 400 samples, zero-padded to 512 in the centre.
_WIN = np.zeros(N_FFT, dtype=np.float32)
_off = (N_FFT - WIN_LENGTH) // 2
_WIN[_off : _off + WIN_LENGTH] = np.hanning(WIN_LENGTH).astype(np.float32)


def log_mel(wav: np.ndarray) -> np.ndarray:
    """Return features of shape (N_MELS, frames) for 16 kHz mono audio."""
    x = np.asarray(wav, dtype=np.float32)
    if x.size == 0:
        raise ValueError("empty audio")
    x = np.concatenate([x[:1], x[1:] - PREEMPH * x[:-1]])
    pad = N_FFT // 2
    x = np.pad(x, (pad, pad), mode="constant")
    n_frames = 1 + (len(x) - N_FFT) // HOP
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(n_frames)[:, None]
    frames = x[idx] * _WIN[None, :]
    spec = np.fft.rfft(frames, n=N_FFT, axis=1)
    power = (spec.real**2 + spec.imag**2).astype(np.float32)
    mel = np.log(power @ _FILTERS.T + LOG_GUARD).T  # (N_MELS, frames)
    valid = len(wav) // HOP + 1
    mel = mel[:, :valid]
    mean = mel.mean(axis=1, keepdims=True)
    std = mel.std(axis=1, ddof=1, keepdims=True) if mel.shape[1] > 1 else np.zeros_like(mean)
    return ((mel - mean) / (std + 1e-5)).astype(np.float32)
