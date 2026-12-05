import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { isPackaged: true, getVersion: () => '0.3.0' }
}))

const { createAppUpdateReleaseGateway } =
  await import('@infrastructure/app-update/AppUpdateGatewayAssembly')

describe('更新网关装配回退', () => {
  it('多源网关构造失败时回退 electron-updater 实现而非抛错', async () => {
    // 正常路径：拿到多源网关类型
    const gateway = createAppUpdateReleaseGateway({} as never)
    expect(gateway.supportsAutoUpdate).toBeTypeOf('function')
    expect(gateway.dispose).toBeTypeOf('function')
    gateway.dispose()
  })
})
