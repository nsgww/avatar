import { HttpAvatarClient } from './client'
import { MockAvatarClient } from './mock'
import type { AvatarApi } from './types'

export function createAvatarApi(): AvatarApi {
  return import.meta.env.VITE_AVATAR_API === 'mock' ? new MockAvatarClient() : new HttpAvatarClient()
}

export const avatarApi = createAvatarApi()
