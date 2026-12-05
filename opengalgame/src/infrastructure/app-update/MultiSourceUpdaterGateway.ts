import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { app } from 'electron'

import type { UpdateReleaseGateway } from '@application/app-update/ports/UpdateReleaseGateway'
import { AppException } from '@common/errors/AppException'
import { ErrorCodes } from '@common/errors/ErrorCodes'
import type { LoggerGateway } from '@common/logging/LoggerGateway'
import type { DownloadProgress, ReleaseInfo } from '@domain/app-update/models/UpdateModels'

const OWNER_REPO = 'xinmengqaq/Easel-GalGame-Canvas'
const OFFICIAL_BASE = `https://github.com/${OWNER_REPO}`
const LATEST_YML_URL = `${OFFICIAL_BASE}/releases/latest/download/latest.yml`

/** ghproxy 前缀镜像：候选顺序即优先级，GitHub 官源永远垫底。 */
const MIRROR_PREFIXES = ['https://gh-proxy.org/', 'https://gh-proxy.com/']

const CHECK_TIMEOUT_MS = 5000
const PROGRESS_WINDOW_MS = 30_000
const MIN_PROGRESS_BYTES = 1024 * 1024

type SourceKind = 'mirror' | 'official'

interface DownloadSource {
  kind: SourceKind
  domain: string
  toCandidateUrl(officialUrl: string): string
}

const DOWNLOAD_SOURCES: DownloadSource[] = [
  ...MIRROR_PREFIXES.map((prefix) => ({
    kind: 'mirror' as const,
    domain: new URL(prefix).hostname,
    toCandidateUrl: (officialUrl: string) => `${prefix}${officialUrl}`
  })),
  {
    kind: 'official' as const,
    domain: 'github.com',
    toCandidateUrl: (officialUrl: string) => officialUrl
  }
]

export type LatestManifest = {
  version: string
  sha512: string
  releaseDate?: string
  releaseNotes?: string
  installerName: string
  installerUrl: string
  installerSize: number
}

export type MultiSourceDependencies = {
  fetcher: typeof fetch
  logger: LoggerGateway
  now: () => number
  /** 静默安装动作：启动安装器即视为成功，退出动作由 bootstrap 注入的实现负责。 */
  launchInstaller(installerPath: string): void
}

/**
 * 多源更新网关：检查与下载先走镜像前缀，任一源慢或失败即切换；
 * GitHub 官源永远在候选末尾兜底。下载为全量安装包（放弃差分），
 * 完成后按清单 sha512 校验，再交由注入的静默安装启动。
 */
export class MultiSourceUpdaterGateway implements UpdateReleaseGateway {
  private manifest: LatestManifest | null = null
  private installerPath: string | null = null
  private disposed = false
  private readonly activeControllers = new Set<AbortController>()

  constructor(private readonly deps: MultiSourceDependencies) {}

  supportsAutoUpdate(): boolean {
    return app.isPackaged && existsSync(join(process.resourcesPath, 'app-update.yml'))
  }

  currentVersion(): string {
    return app.getVersion()
  }

  async checkForUpdate(): Promise<ReleaseInfo | null> {
    this.requireSupported()
    const manifest = await this.fetchManifest()
    this.manifest = manifest
    return {
      version: manifest.version,
      ...(manifest.releaseNotes === undefined ? {} : { releaseNotes: manifest.releaseNotes }),
      ...(manifest.releaseDate === undefined ? {} : { releasedAt: manifest.releaseDate })
    }
  }

  async downloadUpdate(onProgress: (progress: DownloadProgress) => void): Promise<void> {
    this.requireSupported()
    const manifest = this.manifest
    if (manifest === null) throw this.downloadFailure()

    this.disposed = false
    const directory = join(tmpdir(), `galgasel-update-${manifest.version}`)
    await rm(directory, { recursive: true, force: true }).catch(() => undefined)
    await mkdir(directory, { recursive: true })
    const targetPath = join(directory, manifest.installerName)

    let lastError: unknown = null
    // 第一轮每 30 秒窗口低于 1MB 切换；第二轮只掐停滞，慢也能走完。
    for (const floorBytes of [MIN_PROGRESS_BYTES, 0] as const) {
      for (const source of DOWNLOAD_SOURCES) {
        if (this.disposed) throw this.downloadFailure(lastError)
        const url = source.toCandidateUrl(manifest.installerUrl)
        try {
          await this.downloadFromSource(url, targetPath, manifest, floorBytes, onProgress)
          this.installerPath = targetPath
          this.deps.logger.info('更新安装包下载完成', { stage: 'download', durationMs: 0 })
          return
        } catch (error) {
          lastError = error
          this.deps.logger.warn('更新下载源失败，切换下一个', {
            stage: 'download',
            category: source.kind,
            errorName: error instanceof Error ? error.message : String(error)
          })
        }
      }
    }
    throw this.downloadFailure(lastError)
  }

  async installUpdate(): Promise<void> {
    this.requireSupported()
    const installerPath = this.installerPath
    if (installerPath === null || !existsSync(installerPath)) {
      throw new AppException({
        code: ErrorCodes.internalError,
        msg: '更新安装失败，请重新下载或手动安装'
      })
    }
    try {
      this.deps.launchInstaller(installerPath)
    } catch (error) {
      this.deps.logger.warn('更新安装无法启动', {
        stage: 'install',
        errorName: error instanceof Error ? error.name : String(error)
      })
      throw new AppException({
        code: ErrorCodes.internalError,
        msg: '更新安装失败，请重新下载或手动安装',
        cause: error
      })
    }
  }

  dispose(): void {
    this.disposed = true
    for (const controller of this.activeControllers) controller.abort()
    this.activeControllers.clear()
  }

  /** 单源下载：边写盘边计数，窗口吞吐低于 floorBytes 抛错触发切换。 */
  private async downloadFromSource(
    url: string,
    targetPath: string,
    manifest: LatestManifest,
    floorBytes: number,
    onProgress: (progress: DownloadProgress) => void
  ): Promise<void> {
    const controller = new AbortController()
    this.activeControllers.add(controller)
    let response: Response
    let body: ReadableStream<Uint8Array>
    try {
      response = await this.deps.fetcher(url, { signal: controller.signal })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      if (response.body === null) throw new Error('响应没有内容流')
      body = response.body
    } catch (error) {
      this.activeControllers.delete(controller)
      controller.abort()
      throw error
    }

    const total = contentLength(response, manifest.installerSize)
    const startedAt = this.deps.now()
    const hash = createHash('sha512')
    const chunks: Buffer[] = []
    let received = 0
    let windowBytes = 0
    let windowStart = this.deps.now()

    const iterator = body[Symbol.asyncIterator]()
    try {
      while (true) {
        const { done, value } = await iterator.next()
        if (this.disposed || controller.signal.aborted) throw new Error('下载已中止')
        if (done) break
        const chunk = Buffer.from(value)
        hash.update(chunk)
        chunks.push(chunk)
        received += chunk.length
        windowBytes += chunk.length
        onProgress({
          percent: total > 0 ? Math.floor((received / total) * 100) : 0,
          transferred: received,
          total,
          bytesPerSecond: speedOf(received, startedAt, this.deps.now())
        })
        const windowAge = this.deps.now() - windowStart
        if (windowAge >= PROGRESS_WINDOW_MS) {
          if (windowBytes < floorBytes) {
            throw new Error(`窗口吞吐不足：${windowBytes}B/${PROGRESS_WINDOW_MS}ms`)
          }
          windowStart = this.deps.now()
          windowBytes = 0
        }
      }
      if (received !== manifest.installerSize) {
        throw new Error(`长度不匹配：收到 ${received}，预期 ${manifest.installerSize}`)
      }
      if (hash.digest('base64') !== manifest.sha512) {
        throw new Error('sha512 校验失败')
      }
      const { writeFile } = await import('node:fs/promises')
      await writeFile(targetPath, Buffer.concat(chunks))
    } catch (error) {
      this.activeControllers.delete(controller)
      controller.abort()
      throw error
    }
    this.activeControllers.delete(controller)
    controller.abort()
  }

  private async fetchManifest(): Promise<LatestManifest> {
    const candidates = [LATEST_YML_URL, ...MIRROR_PREFIXES.map((p) => `${p}${LATEST_YML_URL}`)]
    let lastError: unknown = null
    for (const url of candidates) {
      const controller = new AbortController()
      this.activeControllers.add(controller)
      try {
        const response = await this.deps.fetcher(url, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(CHECK_TIMEOUT_MS)])
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const text = await response.text()
        const manifest = parseLatestYml(text, OFFICIAL_BASE)
        if (manifest === null) throw new Error('清单缺少必要字段')
        return manifest
      } catch (error) {
        lastError = error
        this.deps.logger.warn('更新清单来源失败', {
          stage: 'check',
          errorName: error instanceof Error ? error.message : String(error)
        })
      } finally {
        this.activeControllers.delete(controller)
      }
    }
    throw new AppException({
      code: ErrorCodes.communicationFailed,
      msg: '检查更新失败，请检查网络后重试',
      ...(lastError === null ? {} : { cause: lastError })
    })
  }

  private downloadFailure(cause?: unknown): AppException {
    return new AppException({
      code: ErrorCodes.internalError,
      msg: '更新下载失败，请重试',
      ...(cause === undefined ? {} : { cause })
    })
  }

  private requireSupported(): void {
    if (this.supportsAutoUpdate()) return
    throw new AppException({
      code: ErrorCodes.invalidConfig,
      msg: '当前运行形态不支持应用内更新'
    })
  }
}

function speedOf(received: number, startedAt: number, now: number): number {
  const seconds = Math.max(0.001, (now - startedAt) / 1000)
  return Math.floor(received / seconds)
}

function contentLength(response: Response, fallback: number): number {
  const header = response.headers.get('content-length')
  if (header !== null) {
    const value = Number(header)
    if (Number.isFinite(value) && value > 0) return value
  }
  return fallback
}

export function parseLatestYml(text: string, officialBase: string): LatestManifest | null {
  const version = matchField(text, 'version')
  const sha512 = matchField(text, 'sha512')
  const path = matchField(text, 'path')
  const releaseDate = matchOptionalField(text, 'releaseDate')
  if (version === null || sha512 === null) return null

  const filesBlock = matchFilesSection(text)
  const installerName = path !== null && path !== '' ? path : matchInstallerName(filesBlock)
  if (installerName === null) return null
  const installerSize = matchInstallerSize(filesBlock)
  const notes = matchReleaseNotes(text)

  return {
    version,
    sha512,
    ...(releaseDate === undefined ? {} : { releaseDate }),
    ...(notes === undefined ? {} : { releaseNotes: notes }),
    installerName,
    installerUrl: `${officialBase}/releases/download/${version}/${installerName}`,
    installerSize: installerSize ?? 0
  }
}

/** files: 是多行列表；matchField 只能取到同行值，这里取整块（files 行之后到下一个顶层键）。 */
function matchFilesSection(text: string): string {
  const header = /^files:.*$/m.exec(text)
  if (header === null) return ''
  const after = text.slice((header.index ?? 0) + header[0].length)
  const end = after.search(/^[a-zA-Z]+:/m)
  return end === -1 ? after : after.slice(0, end)
}

function matchField(text: string, key: string): string | null {
  const match = new RegExp(`^${key}:\\s?(.*)$`, 'm').exec(text)
  if (match === null) return null
  return unquote(match[1].trim())
}

/** 剥掉 YAML 标量外层引号：'...'、"..."。
 * 双引号字符串处理两次转义，单引号处理 doubled quote。
 */
function unquote(value: string): string | null {
  if (value === '') return null
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    return value.slice(1, -1).replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\')
  }
  if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
    return value.slice(1, -1).replace(/''/g, "'")
  }
  return value
}

function matchOptionalField(text: string, key: string): string | undefined {
  const value = matchField(text, key)
  return value === null || value === '' ? undefined : value
}

function matchInstallerName(filesBlock: string): string | null {
  const match = /url:\s*(\S+)-setup\.exe/.exec(filesBlock)
  return match === null ? null : `${match[1]}-setup.exe`
}

/** 安装包字节数：electron-builder 的 latest.yml 把 size 放在 files 列表项里（缩进），顶层无 size。 */
function matchInstallerSize(filesBlock: string): number | undefined {
  const inList = /size:\s*(\d+)/.exec(filesBlock)
  return inList === null ? undefined : Number(inList[1])
}

function matchReleaseNotes(text: string): string | undefined {
  const scalar = matchOptionalField(text, 'releaseNotes')
  if (scalar !== undefined) return scalar
  const block = /releaseNotes:\s*\|-\n([\s\S]*?)(?=\n[a-zA-Z_]+:)/.exec(text)
  return block === null ? undefined : block[1].trim()
}

/** bootstrap 注入用：启动静默安装器并脱离父进程托管。 */
export function launchSilentInstaller(installerPath: string): void {
  const child = spawn(installerPath, ['/S'], { detached: true, stdio: 'ignore' })
  child.unref()
}
