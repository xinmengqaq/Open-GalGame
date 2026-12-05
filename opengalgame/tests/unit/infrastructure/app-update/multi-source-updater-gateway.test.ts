import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

// electron 的 process.resourcesPath 在测试里不存在；通过全局桩提供稳定目录，
// 目录内在 beforeEach 放置 app-update.yml 以满足 supportsAutoUpdate 的安装版判定。
const resourcesDirectory = await mkdtemp(join(tmpdir(), 'galgasel-mst-resources-'))
;(globalThis as { process: NodeJS.Process }).process.resourcesPath = join(resourcesDirectory, 'app')

vi.mock('electron', () => ({
  app: {
    isPackaged: true,
    getVersion: () => '0.3.0'
  }
}))

import {
  MultiSourceUpdaterGateway,
  parseLatestYml
} from '@infrastructure/app-update/MultiSourceUpdaterGateway'

const realYml = `version: 0.3.1
files:
  - url: galgasel-canvas-0.3.1-setup.exe
    sha512: omB357QSeb7HPXD6HhNcFATz9th6aR0XasaHyQ7Tymz4WymiEJzZ4HkO8G90nlcKMOZCsn2+Lt9ST3+gjq9gEg==
    size: 172894562
path: galgasel-canvas-0.3.1-setup.exe
sha512: omB357QSeb7HPXD6HhNcFATz9th6aR0XasaHyQ7Tymz4WymiEJzZ4HkO8G90nlcKMOZCsn2+Lt9ST3+gjq9gEg==
releaseDate: '2026-11-29T08:20:59.053Z'
`

type RequestLog = { url: string }

interface FakeFetchPlan {
  status: number
  body?: Buffer
}

/** 按域名路由的假 fetcher：每个域名的响应按请求次数依次取 plan；请求全部记录入 log。 */
function createFakeFetcher(routes: Record<string, FakeFetchPlan[]>): {
  fetcher: typeof fetch
  log: RequestLog[]
} {
  const log: RequestLog[] = []
  const counters = new Map<string, number>()
  const fetcher = ((url: string | URL | Request): Promise<Response> => {
    const href = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url
    log.push({ url: href })
    const domain = new URL(href).hostname
    const plan = (routes[domain] ?? [{ status: 502 }])[counters.get(domain) ?? 0]
    counters.set(domain, (counters.get(domain) ?? 0) + 1)
    if (plan === undefined) return Promise.resolve(fakeResponse(502))
    return Promise.resolve(fakeResponse(plan.status, plan.body))
  }) as typeof fetch
  return { fetcher, log }
}

function fakeResponse(status: number, body?: Buffer): Response {
  const payload = body ?? Buffer.alloc(0)
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(payload))
      controller.close()
    }
  })
  return new Response(stream, {
    status,
    headers: { 'content-length': String(payload.length) }
  })
}

class FakeLogger {
  readonly warnings: string[] = []
  readonly infos: string[] = []
  info(message: string): void {
    this.infos.push(message)
  }
  warn(message: string): void {
    this.warnings.push(message)
  }
  error(message: string): void {
    void message
  }
  debug(message: string): void {
    void message
  }
}

function fakeYml(bytes: Buffer, version = '0.4.0', notes = '"注入的发布说明"'): string {
  const sha512 = createHash('sha512').update(bytes).digest('base64')
  return `version: ${version}
files:
  - url: galgasel-canvas-${version}-setup.exe
    sha512: ${sha512}
    size: ${bytes.length}
path: galgasel-canvas-${version}-setup.exe
sha512: ${sha512}
releaseDate: '2026-12-05T08:00:00.000Z'
releaseNotes: ${notes}
`
}

describe('多源更新网关', () => {
  const installerBytes = Buffer.alloc(1024 * 64, 7)
  const workDirectories: string[] = []

  async function buildGateway(
    routes: Record<string, FakeFetchPlan[]>,
    options: { launchInstaller?: (path: string) => void } = {}
  ): Promise<{
    gateway: MultiSourceUpdaterGateway
    logger: FakeLogger
    log: RequestLog[]
  }> {
    await mkdir(join(resourcesDirectory, 'app'), { recursive: true })
    await writeFile(join(resourcesDirectory, 'app', 'app-update.yml'), 'provider: github\n')
    const { fetcher, log } = createFakeFetcher(routes)
    const logger = new FakeLogger()
    const gateway = new MultiSourceUpdaterGateway({
      fetcher,
      logger: logger as never,
      now: () => 0,
      launchInstaller: options.launchInstaller ?? (() => undefined)
    })
    return { gateway, logger, log }
  }

  afterEach(async () => {
    for (const directory of workDirectories.splice(0))
      await rm(directory, { recursive: true, force: true })
  })

  it('解析真实格式的 latest.yml：版本、sha512、安装包名取自 path，大小取自 files', () => {
    const manifest = parseLatestYml(realYml, 'https://github.com/xinmengqaq/Easel-GalGame-Canvas')
    expect(manifest).not.toBeNull()
    expect(manifest?.version).toBe('0.3.1')
    expect(manifest?.sha512).toBe(realYml.match(/^sha512: (.+)$/m)?.[1])
    expect(manifest?.installerName).toBe('galgasel-canvas-0.3.1-setup.exe')
    expect(manifest?.installerUrl).toBe(
      'https://github.com/xinmengqaq/Easel-GalGame-Canvas/releases/download/0.3.1/galgasel-canvas-0.3.1-setup.exe'
    )
    expect(manifest?.installerSize).toBe(172894562)
    expect(manifest?.releaseDate).toBe('2026-11-29T08:20:59.053Z')
  })

  it('检查：官源失败按候选顺序回退到镜像，发布说明随清单到达', async () => {
    const yml = fakeYml(installerBytes)
    const { gateway, log } = await buildGateway({
      'github.com': [{ status: 502 }, { status: 200, body: Buffer.from(yml) }],
      'gh-proxy.org': [{ status: 200, body: Buffer.from(yml) }],
      'gh-proxy.com': [{ status: 200, body: Buffer.from(yml) }]
    })
    const release = await gateway.checkForUpdate()
    expect(release?.version).toBe('0.4.0')
    expect(release?.releaseNotes).toBe('注入的发布说明')
    expect(release?.releasedAt).toBe('2026-12-05T08:00:00.000Z')
    const domains = log.map((entry) => new URL(entry.url).hostname)
    expect(domains[0]).toBe('github.com')
    expect(domains[1]).toBe('gh-proxy.org')
  })

  it('检查：全部候选失败抛检查失败', async () => {
    const { gateway } = await buildGateway({
      'github.com': [{ status: 502 }],
      'gh-proxy.org': [{ status: 502 }],
      'gh-proxy.com': [{ status: 502 }]
    })
    await expect(gateway.checkForUpdate()).rejects.toMatchObject({
      code: 5102,
      message: '检查更新失败，请检查网络后重试'
    })
  })

  it('下载：镜像顺序尝试，首个可用镜像完成下载并校验，随后可安装', async () => {
    const yml = fakeYml(installerBytes)
    const launches: string[] = []
    const { gateway, log } = await buildGateway(
      {
        'github.com': [{ status: 200, body: Buffer.from(yml) }, { status: 502 }],
        'gh-proxy.org': [{ status: 500 }, { status: 200, body: installerBytes }],
        'gh-proxy.com': [{ status: 200, body: installerBytes }]
      },
      { launchInstaller: (path) => launches.push(path) }
    )
    await gateway.checkForUpdate()
    const seen: number[] = []
    await gateway.downloadUpdate((progress) => seen.push(progress.transferred))
    // 下载候选：org 第一次 500 → com 成功；github 官源不会被请求（前序已成功）
    const domains = log
      .map((entry) => new URL(entry.url).hostname)
      .filter((d) => d !== 'github.com')
    expect(domains[0]).toBe('gh-proxy.org')
    expect(domains[1]).toBe('gh-proxy.com')
    expect(seen.at(-1)).toBe(installerBytes.length)

    await gateway.installUpdate()
    expect(launches).toHaveLength(1)
    expect(existsSync(launches[0])).toBe(true)
  })

  it('下载：sha512 不匹配换下一候选', async () => {
    const badBytes = Buffer.alloc(1024 * 32, 3)
    const yml = fakeYml(installerBytes)
    const { gateway, log } = await buildGateway({
      'github.com': [{ status: 200, body: Buffer.from(yml) }],
      'gh-proxy.org': [{ status: 200, body: badBytes }],
      'gh-proxy.com': [{ status: 200, body: installerBytes }]
    })
    await gateway.checkForUpdate()
    await gateway.downloadUpdate(() => undefined)
    const domains = log.map((entry) => new URL(entry.url).hostname)
    expect(domains).toContain('gh-proxy.org')
    expect(domains).toContain('gh-proxy.com')
    await expect(gateway.installUpdate()).resolves.toBeUndefined()
  })

  it('下载：所有候选两轮全败后抛下载失败', async () => {
    const yml = fakeYml(installerBytes)
    const { gateway } = await buildGateway({
      'github.com': [
        { status: 200, body: Buffer.from(yml) },
        { status: 502 },
        { status: 502 },
        { status: 502 }
      ],
      'gh-proxy.org': [{ status: 502 }, { status: 502 }],
      'gh-proxy.com': [{ status: 502 }, { status: 502 }]
    })
    await gateway.checkForUpdate()
    await expect(gateway.downloadUpdate(() => undefined)).rejects.toMatchObject({
      code: 5103,
      message: '更新下载失败，请重试'
    })
  })

  it('没有清单时下载被拒；安装前网关要求已完成下载', async () => {
    const { gateway } = await buildGateway({
      'github.com': [{ status: 502 }, { status: 502 }, { status: 502 }],
      'gh-proxy.org': [{ status: 502 }],
      'gh-proxy.com': [{ status: 502 }]
    })
    // 检查失败后 manifest 为空 → downloadUpdate 拒绝
    await expect(gateway.checkForUpdate()).rejects.toMatchObject({ code: 5102 })
    await expect(gateway.downloadUpdate(() => undefined)).rejects.toMatchObject({
      code: 5103,
      message: '更新下载失败，请重试'
    })
    await expect(gateway.installUpdate()).rejects.toMatchObject({
      code: 5103,
      message: '更新安装失败，请重新下载或手动安装'
    })
  })
})
