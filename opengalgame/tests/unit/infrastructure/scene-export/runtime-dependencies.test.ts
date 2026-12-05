import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('Windows 导出的运行时依赖', () => {
  it('@electron/asar 是生产依赖，安装版本与声明一致并可用于打包', async () => {
    const manifest = JSON.parse(await readFile(join(process.cwd(), 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }
    expect(manifest.dependencies?.['@electron/asar']).toBeTruthy()
    expect(manifest.devDependencies?.['@electron/asar']).toBeUndefined()

    const require = createRequire(
      join(process.cwd(), 'src', 'infrastructure', 'scene-export', 'TerreWindowsScenePackager.ts')
    )
    const asar = require('@electron/asar') as {
      createPackageWithOptions(
        source: string,
        destination: string,
        options: { unpack: string }
      ): Promise<unknown>
    }
    expect(require('@electron/asar/package.json')).toMatchObject({
      version: manifest.dependencies?.['@electron/asar']
    })
    expect(typeof asar.createPackageWithOptions).toBe('function')

    const root = await mkdtemp(join(tmpdir(), 'scene-export-asar-'))
    roots.push(root)
    const source = join(root, 'app')
    await mkdir(join(source, 'public', 'game'), { recursive: true })
    await writeFile(join(source, 'main.js'), "require('electron')\n", 'utf8')
    await writeFile(join(source, 'public', 'game', 'config.txt'), 'Game_name:probe;\n', 'utf8')
    const packed = join(root, 'app.asar')
    await asar.createPackageWithOptions(source, packed, {
      unpack: '**/node_modules/steamworks.js/dist/**'
    })
    expect((await readFile(packed)).byteLength).toBeGreaterThan(0)
  })
})
