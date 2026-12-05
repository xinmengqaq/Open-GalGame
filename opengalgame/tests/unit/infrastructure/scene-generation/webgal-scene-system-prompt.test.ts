import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

import { estimateTokens } from '@infrastructure/ai/context/contextBudget'
import { FilePromptLoader } from '@infrastructure/ai/prompts/FilePromptLoader'
import { FileSkillLoader } from '@infrastructure/ai/skills/FileSkillLoader'
import { composeSystemPrompt } from '@infrastructure/scene-generation/pi/PiSceneGenerationSupport'

const opengalgameRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

it('系统提示词包含决策分层与默认字色规则', async () => {
  const prompt = await new FilePromptLoader(resolve(opengalgameRoot, 'resources/ai/prompts')).load({
    agentId: 'webgal-scene'
  })
  const body = prompt.body

  expect(body).toContain('四、决策与取舍')
  expect(body).toContain('简单问题')
  expect(body).toContain('自行权衡')
  expect(body).toContain('不为此提问')
  expect(body).toContain('影响整篇走向')
  expect(body).toContain('requestClarification 提问')
  expect(body).toContain('-left`/`-right')
  expect(body).toContain('不做默认左右钉死')
  expect(body).toContain('普通对白和旁白使用默认字色')
  expect(body).toContain('白色文字加深色描边')
  expect(body).toContain('不逐句重复标色')
  expect(body).toContain('只有作者明确指定其他字色')
  expect(body).toContain('style=color~#hex')
  expect(body).toContain('恢复默认')
  expect(body).not.toContain('台词沿用模板默认字色')
  expect(body).not.toContain('确实无法从已确认输入推导时，才可在首次写入前')
})

it('提问的结构性口径保持不变', async () => {
  const prompt = await new FilePromptLoader(resolve(opengalgameRoot, 'resources/ai/prompts')).load({
    agentId: 'webgal-scene'
  })
  expect(prompt.body).toContain('一次性提出 1 到 4 个问题')
  expect(prompt.body).toContain('恰好三个可执行选项')
  expect(prompt.body).toContain('提问是只读动作，不写文件')
})

it('组装后的系统提示词在 24,000 输入预算内留有余量', async () => {
  const skill = await new FileSkillLoader(resolve(opengalgameRoot, 'resources/ai/skills')).load(
    'webgal-scene'
  )
  const prompt = await new FilePromptLoader(resolve(opengalgameRoot, 'resources/ai/prompts')).load({
    agentId: 'webgal-scene'
  })
  const assembled = composeSystemPrompt(prompt.body, skill)
  const tokens = estimateTokens(assembled)
  expect(tokens).toBeGreaterThan(0)
  expect(tokens).toBeLessThan(20000)
})
