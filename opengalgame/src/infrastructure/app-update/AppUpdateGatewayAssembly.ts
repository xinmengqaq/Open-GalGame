import type { UpdateReleaseGateway } from '@application/app-update/ports/UpdateReleaseGateway'
import type { LoggerGateway } from '@common/logging/LoggerGateway'

import { ElectronUpdaterGatewayImpl } from './ElectronUpdaterGatewayImpl'
import { MultiSourceUpdaterGateway, launchSilentInstaller } from './MultiSourceUpdaterGateway'

/**
 * 更新网关装配：优先多源网关（镜像前缀 + GitHub 官源兜底），
 * 构造期异常回退 electron-updater 原通道，两者不会同时活跃。
 */
export function createAppUpdateReleaseGateway(logger: LoggerGateway): UpdateReleaseGateway & {
  dispose(): void
} {
  try {
    return new MultiSourceUpdaterGateway({
      fetcher: fetch,
      logger,
      now: Date.now,
      launchInstaller: launchSilentInstaller
    })
  } catch (error) {
    logger.warn('多源更新网关初始化失败，回退 electron-updater', {
      errorName: error instanceof Error ? error.name : String(error)
    })
    return new ElectronUpdaterGatewayImpl(logger)
  }
}
