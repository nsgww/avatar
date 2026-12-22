/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "http" (default) or "mock" */
  readonly VITE_AVATAR_API?: string
  /** Base URL of the avatar HTTP backend, e.g. http://192.168.1.179:8765 */
  readonly VITE_AVATAR_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
