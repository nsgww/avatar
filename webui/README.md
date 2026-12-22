# Avatar 数字人推理 WebUI

`model-zoo-avatar` 组件的 React + TypeScript 前端：选择人物、上传语音、配置推理与渲染选项、提交渲染任务并预览 MP4 结果。

## 运行

```bash
npm install

# 演示模式（无需后端，模拟完整渲染流水线与进度）：
VITE_AVATAR_API=mock npm run dev

# 真实模式（后端跑在 K3 板上，经 Vite 代理转发 /api）：
AVATAR_BACKEND=http://192.168.1.179:8765 npm run dev

# 或直接指向后端地址（无代理）：
VITE_AVATAR_API_URL=http://192.168.1.179:8765 npm run dev
```

## 后端（FastAPI 薄封装）

`server/avatar_server.py` 把 `avatar_worker` 包成上述 HTTP 契约：任务落盘到 `AVATAR_DATA_DIR`，后台依次执行 `extract`（阶段 `feature`）和 `render`（阶段 `infer`/`compose`/`encode`），渲染串行执行（锁），多任务排队。`framesTotal` 取自 extract 输出的精确窗口数；render 期间 `framesDone` 为按 `AVATAR_RENDER_FPS` 估算值（worker 只在结束时打印汇总）。

在 K3 板上运行：

```bash
pip install -r server/requirements.txt

# 配置（均有默认值）：
#   AVATAR_WORKER       avatar_worker 可执行文件路径，默认从 PATH 查找
#   AVATAR_CONFIG_DIR   人物配置目录，默认 <仓库根>/configs
#   AVATAR_MODELS_DIR   模型目录，默认 ~/.cache/models/avatar
#   AVATAR_ASSETS_DIR   素材目录，默认 ~/.cache/assets/avatar
#   AVATAR_DATA_DIR     任务/结果目录，默认 ~/.cache/avatar-webui
#   AVATAR_RENDER_FPS   渲染进度估算帧率，默认 25
python3 -m uvicorn webui.server.avatar_server:app --host 0.0.0.0 --port 8765
```

`webui/dist` 存在时（先 `npm run build`），同一进程也会托管前端页面，浏览器直接访问 `http://<K3板IP>:8765` 即可。

## 环境变量

| 变量 | 说明 |
| ---- | ---- |
| `VITE_AVATAR_API` | `mock` 启用内置模拟后端，缺省为 `http` |
| `VITE_AVATAR_API_URL` | 后端 Base URL；缺省走同源 `/api`（经 dev proxy） |
| `AVATAR_BACKEND` | dev proxy 目标，仅 `npm run dev` 生效 |

## HTTP 后端契约

前端通过 `src/api/client.ts` 访问以下接口（字段定义见 `src/api/types.ts`，与 `include/avatar_service.h` 的 `RuntimeOptions` / `RenderOptions` 对应）：

| 方法 | 路径 | 请求 | 响应 |
| ---- | ---- | ---- | ---- |
| GET | `/api/status` | — | `AvatarStatus`：版本、SpaceMIT EP 是否可用、人物列表、模型文件清单 |
| POST | `/api/jobs` | `multipart/form-data`：`persona`、 `runtime`(JSON)、 `render`(JSON)、 `audio`(WAV 文件或字符串 `"builtin"`) | `{ "id": "..." }` |
| GET | `/api/jobs/:id` | — | `JobStatus`：`state`(queued/running/done/error)、`progress`(`stage`: decode/feature/infer/compose/encode, `framesDone`, `framesTotal`)、`error`、`resultUrl` |
| GET | `/api/jobs/:id/result` | — | 渲染完成的 MP4（`resultUrl` 指向此处） |

后端可作为一个薄封装：接收上传的 WAV 后调用 `avatar_worker render`（或 `AvatarService.render_file()`），轮询其进度并以 `25 fps` 帧数换算 `framesDone/framesTotal`。

## 目录

```
src/
  api/            HTTP 客户端 + Mock 后端 + WAV 头校验
  hooks/          任务提交与轮询
  components/     人物选择 / 音频输入 / 选项表单 / 任务面板 / 运行状态
  App.tsx         页面骨架（渲染任务 / 运行状态两个标签页）
```

音频要求与组件一致：16 kHz 单声道 PCM16 WAV，每 640 样本（25 fps）对应一帧输出。
