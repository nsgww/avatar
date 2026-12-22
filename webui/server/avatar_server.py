#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Thin FastAPI wrapper around avatar_worker for the avatar WebUI.

Implements the HTTP contract documented in webui/README.md:

  GET  /api/status            -> AvatarStatus
  POST /api/jobs              multipart(persona, runtime JSON, render JSON, audio)
  GET  /api/jobs/{id}         -> JobStatus
  GET  /api/jobs/{id}/result  -> rendered MP4

Each job runs the two avatar_worker stages in a background task:
extract (WAV -> FTF1 features, stage "feature") then render (features ->
MP4, stages "infer"/"compose"/"encode"). Render progress is a documented
time-based estimate: avatar_worker only prints a summary when it finishes,
so framesDone uses elapsed render time x AVATAR_RENDER_FPS once framesTotal
is known exactly from the extract stage.

Configuration is via environment variables, see CONFIG below. Renders are
serialized with a lock; surplus jobs stay "queued".
"""

from __future__ import annotations

import asyncio
import ctypes.util
import json
import os
import re
import shutil
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

import yaml
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

# --- Configuration (environment variables) ---------------------------------

# webui/server/avatar_server.py -> webui -> repository root; resolves the
# shipped configs no matter which working directory uvicorn starts from.
REPO_ROOT = Path(__file__).resolve().parents[2]
WORKER = os.environ.get("AVATAR_WORKER") or shutil.which("avatar_worker") or ""
CONFIG_DIR = Path(os.environ.get("AVATAR_CONFIG_DIR", REPO_ROOT / "configs"))
MODELS_DIR = Path(os.environ.get("AVATAR_MODELS_DIR", "~/.cache/models/avatar")).expanduser()
ASSETS_DIR = Path(os.environ.get("AVATAR_ASSETS_DIR", "~/.cache/assets/avatar")).expanduser()
DATA_DIR = Path(os.environ.get("AVATAR_DATA_DIR", "~/.cache/avatar-webui")).expanduser()
# Frames-per-second assumption used to estimate render progress before the
# worker's summary is available. K3 sustains roughly 29 fps per README.
ESTIMATED_RENDER_FPS = float(os.environ.get("AVATAR_RENDER_FPS", "25"))
JOB_TIMEOUT_S = float(os.environ.get("AVATAR_JOB_TIMEOUT_S", "1800"))
KEEP_JOBS = int(os.environ.get("AVATAR_KEEP_JOBS", "20"))

JOB_RE = re.compile(r"^[A-Za-z0-9_-]+$")
WINDOWS_RE = re.compile(r"(\d+)\s+feature windows")

# --- API types (mirror webui/src/api/types.ts) ------------------------------


class Progress(BaseModel):
    stage: str  # queued | decode | feature | infer | compose | encode
    framesDone: int
    framesTotal: int


class JobStatus(BaseModel):
    id: str
    persona: str
    state: str  # queued | running | done | error
    progress: Progress
    error: str | None = None
    resultUrl: str | None = None
    submittedAt: str


class PersonaInfo(BaseModel):
    id: str
    name: str
    frames: int
    hasBuiltinAudio: bool


class ModelInfo(BaseModel):
    id: str
    path: str
    present: bool


class AvatarStatus(BaseModel):
    version: str
    spacemitEp: bool
    personas: list[PersonaInfo]
    models: list[ModelInfo]


# --- In-memory job store -----------------------------------------------------


class Job:
    def __init__(self, persona: str):
        self.id = uuid.uuid4().hex[:12]
        self.persona = persona
        self.state = "queued"
        self.progress = Progress(stage="queued", framesDone=0, framesTotal=0)
        self.error: str | None = None
        self.submittedAt = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        self.dir = DATA_DIR / self.id
        self.render_started_at: float | None = None

    def status(self) -> JobStatus:
        return JobStatus(
            id=self.id,
            persona=self.persona,
            state=self.state,
            progress=self.progress,
            error=self.error,
            resultUrl=f"/api/jobs/{self.id}/result" if self.state == "done" else None,
            submittedAt=self.submittedAt,
        )


JOBS: dict[str, Job] = {}
RENDER_LOCK = asyncio.Lock()


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    if not WORKER or not Path(WORKER).exists():
        raise RuntimeError(
            f"avatar_worker not found (AVATAR_WORKER={WORKER or '<unset>'}); "
            "install it or add it to PATH"
        )
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    yield


app = FastAPI(title="avatar-webui-server", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve the built frontend (npm run build) when it exists, so a single
# uvicorn process can host UI + API on the K3 board.
DIST = Path(__file__).resolve().parent.parent / "dist"
if DIST.is_dir():
    from fastapi.staticfiles import StaticFiles

    app.mount("/", StaticFiles(directory=DIST, html=True), name="ui")


# --- Helpers -----------------------------------------------------------------


def fail(message: str) -> HTTPException:
    return HTTPException(status_code=400, detail=message)


def persona_config_path(persona: str) -> Path:
    if not JOB_RE.match(persona):
        raise fail("invalid persona id")
    path = CONFIG_DIR / f"{persona}.yaml"
    if not path.is_file():
        raise fail(f"unknown persona '{persona}' (no {path})")
    return path


def check_wav(path: Path) -> None:
    """Validate the 16 kHz mono PCM16 contract before touching the worker."""
    with path.open("rb") as f:
        head = f.read(44)
    if len(head) < 44 or head[0:4] != b"RIFF" or head[8:12] != b"WAVE":
        raise fail("audio is not a RIFF/WAVE file")
    fmt = int.from_bytes(head[20:22], "little")
    channels = int.from_bytes(head[22:24], "little")
    rate = int.from_bytes(head[24:28], "little")
    bits = int.from_bytes(head[34:36], "little")
    if fmt != 1 or channels != 1 or rate != 16000 or bits != 16:
        raise fail(f"need 16 kHz mono PCM16, got {rate} Hz / {channels} ch / {bits} bit")


def write_job_config(job: Job, runtime: dict[str, Any], render: dict[str, Any]) -> Path:
    """Load the shipped persona config and overlay API overrides.

    Maps camelCase API fields onto the worker's snake_case YAML keys:
    provider/threads/epThreads -> unet.*; render options -> render.*.
    """
    with persona_config_path(job.persona).open(encoding="utf-8") as f:
        config = yaml.safe_load(f)
    if not isinstance(config, dict) or config.get("schema") != 1:
        raise fail(f"{job.persona}.yaml is not a schema=1 config")

    unet = config.setdefault("unet", {})
    if runtime.get("provider") in ("cpu", "spacemit"):
        unet["provider"] = runtime["provider"]
    if isinstance(runtime.get("threads"), int) and runtime["threads"] >= 1:
        unet["threads"] = runtime["threads"]
    if isinstance(runtime.get("epThreads"), int) and runtime["epThreads"] >= 1:
        unet["ep_threads"] = runtime["epThreads"]

    render_map = {
        "feather": "feather",
        "mouthOnlyBlend": "mouth_only_blend",
        "nativePasteback": "native_pasteback",
        "temporalSmooth": "temporal_smooth",
        "mouthSharpen": "mouth_sharpen",
        "smoothAlpha": "smooth_alpha",
        "patchLowpass": "patch_lowpass",
    }
    section = config.setdefault("render", {})
    for api_key, yaml_key in render_map.items():
        if api_key in render:
            section[yaml_key] = render[api_key]

    path = job.dir / "config.yaml"
    with path.open("w", encoding="utf-8") as f:
        yaml.safe_dump(config, f, allow_unicode=True, sort_keys=False)
    return path


async def run_worker(args: list[str]) -> tuple[int, str, str]:
    """Run avatar_worker, returning (exit code, stdout, stderr)."""
    proc = await asyncio.create_subprocess_exec(
        WORKER, *args, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(), timeout=JOB_TIMEOUT_S)
    except asyncio.TimeoutError:
        proc.kill()
        await proc.wait()
        raise fail(f"avatar_worker timed out after {JOB_TIMEOUT_S:.0f}s")
    return proc.returncode or 0, out.decode("utf-8", "replace"), err.decode("utf-8", "replace")


def extract_frame_count(stdout: str, stderr: str) -> int:
    """The extract stage prints {"ok":true,"frames":N,...} on stdout."""
    for line in stdout.splitlines():
        line = line.strip()
        if line.startswith('{"ok"'):
            try:
                value = int(json.loads(line).get("frames", 0))
                if value > 0:
                    return value
            except (ValueError, AttributeError):
                pass
    match = WINDOWS_RE.search(stderr)
    return int(match.group(1)) if match else 0


def prune_jobs() -> None:
    done = [j for j in JOBS.values() if j.state in ("done", "error")]
    for job in sorted(done, key=lambda j: j.submittedAt)[: max(0, len(done) - KEEP_JOBS)]:
        JOBS.pop(job.id, None)
        shutil.rmtree(job.dir, ignore_errors=True)


# --- Background pipeline -------------------------------------------------------


async def run_job(job: Job, audio_path: Path, runtime: dict[str, Any], render: dict[str, Any]) -> None:
    job.state = "running"
    try:
        async with RENDER_LOCK:  # renders are serialized; queued jobs wait here
            config = write_job_config(job, runtime, render)
            features = job.dir / "features.ftf"
            result = job.dir / "result.mp4"

            job.progress.stage = "feature"
            code, out, err = await run_worker(
                ["extract", "--config", str(config), "--audio", str(audio_path), "--output", str(features)]
            )
            if code != 0 or not features.is_file():
                raise RuntimeError(f"extract failed ({code}): {err.strip()[-400:]}")
            frames = extract_frame_count(out, err)
            if frames > 0:
                job.progress.framesTotal = frames

            job.progress.stage = "infer"
            job.render_started_at = time.monotonic()
            code, out, err = await run_worker(
                [
                    "render",
                    "--config",
                    str(config),
                    "--features",
                    str(features),
                    "--output",
                    str(result),
                    "--audio",
                    str(audio_path),
                ]
            )
            if code != 0 or not result.is_file():
                raise RuntimeError(f"render failed ({code}): {err.strip()[-400:]}")

            job.progress.stage = "encode"
            if job.progress.framesTotal == 0:
                total = extract_frame_count(out, err)
                job.progress.framesTotal = total
            job.progress.framesDone = job.progress.framesTotal
            job.state = "done"
    except HTTPException as exc:
        job.state = "error"
        job.error = str(exc.detail)
    except Exception as exc:  # noqa: BLE001 - surfaced to the client as job.error
        job.state = "error"
        job.error = str(exc)


# --- Endpoints -----------------------------------------------------------------


@app.get("/api/status")
async def status() -> AvatarStatus:
    version = os.environ.get("AVATAR_VERSION", "")
    version_file = CONFIG_DIR.parent / "VERSION"
    if not version and version_file.is_file():
        version = version_file.read_text(encoding="utf-8").strip()

    spacemit_ep = bool(ctypes.util.find_library("spacemit_ep"))

    personas: list[PersonaInfo] = []
    models: dict[str, ModelInfo] = {}
    for config_path in sorted(CONFIG_DIR.glob("*.yaml")):
        try:
            with config_path.open(encoding="utf-8") as f:
                config = yaml.safe_load(f) or {}
        except yaml.YAMLError:
            continue
        persona = config_path.stem
        person_dir = Path(str(config.get("assets", {}).get("person", ""))).expanduser()
        frames_dir = person_dir / "full_body_img"
        frames = len(list(frames_dir.glob("*.jpg"))) if frames_dir.is_dir() else 0
        builtin = (ASSETS_DIR / "audio" / f"{persona}_test.wav").is_file()
        personas.append(PersonaInfo(id=persona, name=persona, frames=frames, hasBuiltinAudio=builtin))
        for section in ("hubert", "unet"):
            model_path = str(config.get(section, {}).get("model", ""))
            if model_path and model_path not in models:
                expanded = Path(model_path).expanduser()
                models[model_path] = ModelInfo(
                    id=expanded.name, path=model_path, present=expanded.is_file()
                )

    return AvatarStatus(
        version=version or "unknown",
        spacemitEp=spacemit_ep,
        personas=personas,
        models=list(models.values()),
    )


@app.post("/api/jobs")
async def submit_job(request: Request) -> dict[str, str]:
    # Parsed manually so one field accepts either an uploaded file or the
    # literal string "builtin" (server-side test audio), matching the contract.
    form = await request.form()
    persona = str(form.get("persona") or "")
    runtime = str(form.get("runtime") or "{}")
    render = str(form.get("render") or "{}")
    audio_field = form.get("audio")

    persona_config_path(persona)  # validates persona early
    try:
        runtime_json = json.loads(runtime)
        render_json = json.loads(render)
    except json.JSONDecodeError as exc:
        raise fail(f"invalid JSON option: {exc}") from exc

    job = Job(persona)
    job.dir.mkdir(parents=True)

    audio_path = job.dir / "input.wav"
    if isinstance(audio_field, str) and audio_field == "builtin":
        builtin = ASSETS_DIR / "audio" / f"{persona}_test.wav"
        if not builtin.is_file():
            shutil.rmtree(job.dir, ignore_errors=True)
            raise fail(f"no builtin test audio for persona '{persona}'")
        shutil.copyfile(builtin, audio_path)
    elif audio_field is not None and hasattr(audio_field, "read"):
        content = await audio_field.read()
        if not content:
            shutil.rmtree(job.dir, ignore_errors=True)
            raise fail("empty audio upload")
        audio_path.write_bytes(content)
    else:
        shutil.rmtree(job.dir, ignore_errors=True)
        raise fail("missing audio (WAV file or 'builtin')")
    try:
        check_wav(audio_path)
    except HTTPException:
        shutil.rmtree(job.dir, ignore_errors=True)
        raise

    JOBS[job.id] = job
    prune_jobs()
    asyncio.create_task(run_job(job, audio_path, runtime_json, render_json))
    return {"id": job.id}


@app.get("/api/jobs/{job_id}")
async def job_status(job_id: str) -> JobStatus:
    job = JOBS.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"unknown job '{job_id}'")
    if job.state == "running" and job.render_started_at is not None and job.progress.framesTotal > 0:
        # Time-based estimate: the worker reports exact numbers only at exit.
        elapsed = time.monotonic() - job.render_started_at
        estimated = min(int(elapsed * ESTIMATED_RENDER_FPS), job.progress.framesTotal)
        job.progress.framesDone = max(job.progress.framesDone, estimated)
        job.progress.stage = "compose" if job.progress.framesDone > job.progress.framesTotal // 2 else "infer"
    return job.status()


@app.get("/api/jobs/{job_id}/result")
async def job_result(job_id: str) -> FileResponse:
    job = JOBS.get(job_id)
    if job is None or job.state != "done":
        raise HTTPException(status_code=404, detail="result not available")
    return FileResponse(job.dir / "result.mp4", media_type="video/mp4", filename=f"avatar-{job.persona}-{job.id}.mp4")
